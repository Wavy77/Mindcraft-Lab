import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readdir, appendFile } from 'node:fs/promises';
import path from 'node:path';

const copy = value => structuredClone(value);
const terminal = state => ['succeeded', 'completed', 'failed', 'cancelled'].includes(state);
const active = state => state && !['idle', 'unavailable', 'disabled', 'ready'].includes(state) && !terminal(state);
const contextKey = context => JSON.stringify([context?.world_id, context?.player_uuid, context?.dimension, context?.context_id]);
const positionKey = target => target && Number.isFinite(target.x) ? `${target.x},${target.y},${target.z}` : JSON.stringify(target ?? null);
const goalKey = (source, data) => `${source}:${positionKey(data.goal ?? data.target ?? data.target_block)}:${data.requested ?? ''}`;
const MAX_EVENTS = 2048, MAX_EPISODES = 128, MAX_SPANS = 256;

export function describeExperienceEvent(event) {
    const d=event.data;
    if(event.type==='motor.applied')return `Applied ${Object.entries(d.motor ?? {}).filter(([,v])=>v===true).map(([k])=>k).join(' + ') || 'neutral input'}; owner ${d.motor_source ?? 'unknown'}`;
    if(event.type==='safety.changed')return `Water safety ${d.active?'took control':'released control'}${d.detail?`: ${d.detail}`:''}`;
    if(event.type==='system.changed')return `${event.source}: ${d.state ?? ''} ${d.phase ?? ''}${d.reason||d.detail?` (${d.reason || d.detail})`:''}`.trim();
    if(event.type==='body.low_air')return `Submerged with low air (${d.air})`;
    if(event.type==='body.breathing_recovered')return `Observed breathing recovery; air ${d.air}`;
    if(event.type==='body.damage_observed')return `Observed health loss; remaining health ${d.health}`;
    if(event.type==='block.change_observed')return `Observed block at ${positionKey(d)} change from ${d.before} to ${d.after}`;
    if(event.type==='action.requested')return `Requested ${d.command_type}; result pending`;
    return event.type.replaceAll('.',' ');
}

/** A bounded, requestable projection of factual events. Activations never enter this stream. */
export class ExperienceStream extends EventEmitter {
    constructor({ now = Date.now, requestLatest } = {}) {
        super(); this.now = now; this.requestLatest = requestLatest;
        this.events = []; this.episodes = []; this.spans = []; this.ongoing = new Map();
        this.cursors = new Map(); this.current = null; this.context = null; this.motion = null;
        this.lastReceived = -Infinity; this.revision = 0; this.gaps = []; this.pending = [];
        this.journalError = null; this.writing = null; this.closed = false; this.fileBytes = 0;
    }

    async openJournal(directory) {
        await mkdir(directory, { recursive: true });
        const unfinished = new Map();
        const unfinishedSpans = new Map();
        // Read bounded tails, not whole historical logs. Archives are preserved for explicit inspection.
        const files = (await readdir(directory)).filter(f => /^experience_.*\.jsonl$/.test(f))
            .sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).slice(-4);
        for (const file of files) {
            const handle = await open(path.join(directory, file), 'r');
            try {
                const { size } = await handle.stat(); const start = Math.max(0, size - 2 * 1024 * 1024);
                const buffer = Buffer.alloc(size-start); await handle.read(buffer, 0, buffer.length, start);
                const lines = buffer.toString('utf8').split('\n'); if (start) lines.shift();
                for (const line of lines) {
                    let record; try { record = JSON.parse(line); } catch { continue; }
                    if (record.schema === 'andy_experience_event_v1') {
                        this.events.push(record); this.events = this.events.slice(-MAX_EVENTS);
                        this.cursors.set(record.stream_id, Math.max(this.cursors.get(record.stream_id) ?? 0, record.sequence));
                    } else if (record.schema === 'andy_experience_episode_v1') {
                        this.episodes.push(record); this.episodes = this.episodes.slice(-MAX_EPISODES);
                        unfinished.delete(record.id);
                    } else if (record.schema === 'andy_experience_span_v1') {
                        this.spans.push(record); this.spans = this.spans.slice(-MAX_SPANS);
                        unfinishedSpans.delete(record.id);
                    } else if (record.schema === 'andy_experience_checkpoint_v1' && record.episode) {
                        unfinished.set(record.episode.id,record.episode);
                    } else if (record.schema === 'andy_experience_span_checkpoint_v1' && record.span) {
                        unfinishedSpans.set(record.span.id,record.span);
                    }
                }
            } finally { await handle.close(); }
        }
        this.directory = directory; this.journalSession = `${new Date(this.now()).toISOString().replace(/[:.]/g, '-')}_${randomUUID()}`;
        this.part = 0; this.file = path.join(directory, `experience_${this.journalSession}_0.jsonl`);
        for (const episode of unfinished.values()) {
            const interrupted = { ...episode,schema:'andy_experience_episode_v1',outcome:'cognition_restarted',
                ended_at_ms:episode.last_observed_at_ms ?? episode.started_at_ms,
                summary:`${episode.source} interrupted: cognition restarted` };
            this.episodes.push(interrupted); this.persist(interrupted);
        }
        this.episodes = this.episodes.slice(-MAX_EPISODES);
        for (const span of unfinishedSpans.values()) {
            const interrupted={...span,schema:'andy_experience_span_v1',end_reason:'cognition_restarted',
                ended_at_ms:span.last_observed_at_ms ?? span.started_at_ms,
                duration_ms:Math.max(0,(span.last_observed_at_ms ?? span.started_at_ms)-span.started_at_ms),
                duration_source:'observed_window',summary:`${span.controls.join(' + ')} interrupted: cognition restarted`};
            delete interrupted.last_position;
            this.spans.push(interrupted);this.persist(interrupted);
        }
        this.spans=this.spans.slice(-MAX_SPANS);
        return this;
    }

    persist(record) {
        if (!this.directory || this.closed) return;
        if (this.pending.length >= 4096) {
            this.journalError = 'journal_queue_overflow'; return;
        }
        this.pending.push(`${JSON.stringify(record)}\n`);
        if (!this.writing) this.writing = this.drain();
    }
    async drain() {
        try {
            while (this.pending.length) {
                const batch = this.pending.splice(0, 128).join('');
                if (this.fileBytes >= 8 * 1024 * 1024) {
                    this.file = path.join(this.directory, `experience_${this.journalSession}_${++this.part}.jsonl`); this.fileBytes = 0;
                }
                await appendFile(this.file, batch); this.fileBytes += Buffer.byteLength(batch);
            }
        } catch (error) {
            this.journalError = String(error.message); this.pending = [];
            this.emit('journal.error', this.journalError);
        } finally { this.writing = null; }
    }
    async flush() { while (this.writing) await this.writing; }
    async close() { this.disconnect('cognition_shutdown'); await this.flush(); this.closed = true; }

    ingest(batch, receivedAt = this.now()) {
        if (batch?.schema !== 'andy_experience_batch_v1' || !Array.isArray(batch.events)) return false;
        let changed = false;
        const known = this.cursors.get(batch.stream_id) ?? 0;
        if (batch.gap && known < batch.first_available_sequence-1) this.gap('body_event_buffer_overflow', receivedAt);
        for (const original of batch.events.slice(0, 2048)) {
            if (original?.schema !== 'andy_experience_event_v1' || original.stream_id !== batch.stream_id
                || !Number.isSafeInteger(original.sequence) || !Number.isFinite(original.observed_at_ms)
                || !original.context || !original.data || typeof original.type !== 'string') continue;
            const cursor = this.cursors.get(original.stream_id) ?? 0;
            if (original.sequence <= cursor) continue;
            if (cursor && original.sequence !== cursor+1) this.gap('missing_body_events', receivedAt);
            // BODY events have an explicit schema; publication/assessment records cannot feed activation back.
            if (/concept|activation|assessment/i.test(original.type)) continue;
            const event = copy(original);
            event.summary = describeExperienceEvent(event);
            this.contextStreamId = event.stream_id;
            this.eventNanos = event.monotonic_nanos;
            this.cursors.set(event.stream_id, event.sequence);
            if (contextKey(event.context) !== contextKey(this.context)) {
                this.finishAll('context_changed', event.observed_at_ms);
                this.current = null; this.context = copy(event.context);
            }
            this.events.push(event); this.events = this.events.slice(-MAX_EVENTS); this.persist(event);
            this.apply(event); changed = true;
        }
        if (changed) { this.lastReceived = receivedAt; this.revision++; this.emit('change', this.revision); }
        return changed;
    }

    gap(reason, at = this.now()) {
        this.finishAll(reason, at); this.current = null;
        const gap = { schema: 'andy_experience_gap_v1', id: randomUUID(), reason, observed_at_ms: at, context: copy(this.context) };
        this.gaps.push(gap); this.gaps = this.gaps.slice(-32); this.persist(gap);
    }
    disconnect(reason = 'body_disconnected') {
        this.gap(reason); this.lastReceived = -Infinity; this.revision++; this.emit('change', this.revision);
    }

    recordLocal(type, data) {
        if (!this.context) return;
        this.localSequence=(this.localSequence ?? 0)+1;
        const event={schema:'andy_experience_event_v1',id:randomUUID(),type,source:'cognition',
            stream_id:`cognition:${this.journalSession ?? 'local'}`,sequence:this.localSequence,
            observed_at_ms:this.now(),context:copy(this.context),data:copy(data)};
        event.summary=describeExperienceEvent(event);
        this.events.push(event);this.events=this.events.slice(-MAX_EVENTS);this.persist(event);
        this.revision++;this.emit('change',this.revision);
    }

    apply(event) {
        const d = event.data, at = event.observed_at_ms;
        if (event.type === 'context.ended' || event.type === 'body.died') {
            this.finishAll(event.type, at); this.current = null;
        }
        if (event.type === 'body.sample') {
            this.current = { ...copy(d), observed_at_ms: at, event_id: event.id, context: copy(event.context) };
            if (typeof d.water_safety_active==='boolean') this.safetyActive=d.water_safety_active;
            if (!this.motion && Object.values(d.motor ?? {}).some(value=>value===true))
                this.startSpan({...event,data:{...d,position:Number.isFinite(d.x)?{x:d.x,y:d.y,z:d.z}:null}});
            if (this.motion) {
                if (Number.isFinite(d.x) && this.motion.last_position) {
                    const p = this.motion.last_position;
                    this.motion.distance += Math.hypot(d.x-p.x,d.y-p.y,d.z-p.z);
                }
                this.motion.last_position = Number.isFinite(d.x) ? { x:d.x,y:d.y,z:d.z } : null;
                this.motion.last_observed_at_ms = at;
                this.persist({schema:'andy_experience_span_checkpoint_v1',span:copy(this.motion)});
            }
        }
        if (event.type === 'motor.applied') this.startSpan(event);
        if (event.type === 'safety.changed' && d.active !== d.previous?.active) {
            this.finishSpan('safety_owner_changed',at);
            this.safetyActive = d.active === true;
        }
        if (event.type === 'body.low_air' || event.type === 'safety.changed' && d.active) {
            const source='incident:breathing';
            if (!this.ongoing.has(source)) this.ongoing.set(source,{
                schema:'andy_experience_episode_v1',id:randomUUID(),source,goal_key:'recover_breathing',context:copy(event.context),
                started_at_ms:at,state:'running',phase:'danger',event_ids:[],progress:[],start_observed:true,
                interrupted_episode_ids:[...this.ongoing.values()].filter(e=>e.source.startsWith('task:')).map(e=>e.id),
            });
        }
        const incident=this.ongoing.get('incident:breathing');
        if (incident && event.type!=='body.sample') {
            incident.event_ids=[...incident.event_ids.slice(-127),event.id];incident.last_observed_at_ms=at;
            this.persist({schema:'andy_experience_checkpoint_v1',episode:copy(incident)});
        }
        if (event.type==='body.breathing_recovered') this.finishEpisode('incident:breathing','recovered',at);
        if (event.type === 'system.changed') this.systemEpisode(event);
        if (event.type === 'block.change_observed' && this.motion && positionKey(d) === positionKey(this.motion.target)) {
            this.motion.observed_changes.push(event.id);
            this.motion.outcome = d.after_air && !d.before_air ? 'block_removal_observed' : 'block_change_observed';
        }
    }

    systemEpisode(event) {
        const d = event.data, source = event.source, at = event.observed_at_ms;
        if (!d.state || !source) return;
        let episode = this.ongoing.get(source);
        const nextKey = goalKey(source,d);
        if (episode && episode.goal_key !== nextKey) { this.finishEpisode(source,'goal_changed',at); episode = null; }
        if (!episode && (active(d.state) || terminal(d.state) && d.previous?.state && !terminal(d.previous.state))) {
            episode = { schema:'andy_experience_episode_v1',id:randomUUID(),context:copy(event.context),source,
                goal_key:nextKey,target:copy(d.goal ?? d.target ?? d.target_block ?? null),started_at_ms:at,
                state:d.state,phase:d.phase ?? null,event_ids:[], progress:[], start_observed:active(d.state) };
            this.ongoing.set(source,episode);
        }
        if (!episode) return;
        episode.event_ids.push(event.id); episode.event_ids = episode.event_ids.slice(-128);
        episode.state = d.state; episode.phase = d.phase ?? null; episode.reason = d.reason ?? d.detail ?? null;
        episode.last_observed_at_ms = at;
        const progress = Object.fromEntries(['collected','crafted','smelted','completed_breaks','completed_placements','waypoint_index']
            .filter(k => Number.isFinite(d[k])).map(k => [k,d[k]]));
        if (Object.keys(progress).length) episode.progress = [...episode.progress.slice(-15), { at_ms:at,...progress }];
        if (terminal(d.state)) this.finishEpisode(source,d.state,at);
        else if (!active(d.state)) this.finishEpisode(source,'interrupted',at);
        else this.persist({schema:'andy_experience_checkpoint_v1',episode:copy(episode)});
    }
    finishEpisode(source, outcome, at) {
        const episode = this.ongoing.get(source); if (!episode) return;
        episode.ended_at_ms = at; episode.duration_ms = Math.max(0,at-episode.started_at_ms); episode.outcome = outcome;
        episode.summary = `${source} ${outcome}${episode.reason ? `: ${episode.reason}` : ''}`;
        this.episodes.push(copy(episode)); this.episodes = this.episodes.slice(-MAX_EPISODES);
        this.persist(episode); this.ongoing.delete(source);
    }
    startSpan(event) {
        this.finishSpan('input_changed',event.observed_at_ms,event.data.position);
        const d = event.data, m = d.motor ?? {};
        const controls = Object.entries(m).filter(([key,value]) => value === true && !key.startsWith('mouse')).map(([key]) => key);
        if (!controls.length) return;
        const owner = this.safetyActive ? 'water_safety' : d.motor_source;
        const task = this.safetyActive ? this.ongoing.get('incident:breathing')
            : [...this.ongoing.values()].find(e => e.source.startsWith('task:'));
        this.motion = { schema:'andy_experience_span_v1',id:randomUUID(),context:copy(event.context),source:owner,
            episode_id:task?.id ?? null,goal_key:task?.goal_key ?? null,controls,target:copy(d.raycast ?? null),
            start_evidence:event.type,
            started_at_ms:event.observed_at_ms,started_nanos:event.monotonic_nanos,event_ids:[event.id],
            distance:0,last_position:copy(d.position ?? null),observed_changes:[],outcome:'unconfirmed' };
        this.persist({schema:'andy_experience_span_checkpoint_v1',span:copy(this.motion)});
    }
    finishSpan(reason, at, position = null) {
        const span = this.motion; if (!span) return;
        if (position && span.last_position) span.distance+=Math.hypot(position.x-span.last_position.x,position.y-span.last_position.y,position.z-span.last_position.z);
        span.ended_at_ms = at;
        const clockDuration = /^\d+$/.test(this.eventNanos ?? '') && /^\d+$/.test(span.started_nanos ?? '')
            ? Number(BigInt(this.eventNanos)-BigInt(span.started_nanos))/1e6 : NaN;
        span.duration_ms = Number.isFinite(clockDuration) && !/disconnect|shutdown|gap|overflow|missing/.test(reason)
            ? Math.max(0,clockDuration) : Math.max(0,(span.last_observed_at_ms ?? span.started_at_ms)-span.started_at_ms);
        span.duration_source = Number.isFinite(clockDuration) ? 'body_monotonic_clock' : 'observed_window'; span.end_reason = reason;
        span.summary = `${span.controls.join(' + ')} applied for ${(span.duration_ms/1000).toFixed(1)} sec; observed movement ${span.distance.toFixed(2)} blocks; ${span.outcome}`;
        delete span.last_position;
        this.spans.push(copy(span)); this.spans = this.spans.slice(-MAX_SPANS); this.persist(span); this.motion = null;
    }
    finishAll(reason, at) {
        this.finishSpan(reason,at);
        for (const source of this.ongoing.keys()) this.finishEpisode(source,reason,at);
        this.safetyActive = false;
    }

    /** Requests are pure reads; no scorer, planner, or world query runs here. */
    request({ windowMs = 120000, goal_key, limit = 64 } = {}, at = this.now()) {
        const continuity = this.gaps.filter(g=>!g.context || contextKey(g.context)===contextKey(this.context)).at(-1)?.observed_at_ms ?? -Infinity;
        const cutoff = Math.max(continuity,at-Math.max(0,Math.min(600000,windowMs)));
        const same = record => contextKey(record.context) === contextKey(this.context);
        const events = this.events.filter(e => same(e) && e.observed_at_ms >= cutoff).slice(-Math.min(512,Math.max(1,limit)));
        const episodes = this.episodes.filter(e => same(e) && e.ended_at_ms >= cutoff && e.ended_at_ms > continuity
            && (!goal_key || e.goal_key === goal_key)).slice(-Math.min(128,Math.max(1,limit)));
        const age = this.current ? at-this.current.observed_at_ms : Infinity;
        const available = Boolean(this.context?.connected_to_world && this.current && this.current.health > 0 && age >= -1000 && age <= 1500
            && at-this.lastReceived <= 1500);
        return copy({ schema:'andy_experience_window_v1',revision:this.revision,available,stale:!available,
            observation_at_ms:this.current?.observed_at_ms ?? null,context:this.context,current:this.current,
            events,episodes,ongoing:[...this.ongoing.values()],activity:this.motion,safety_active:this.safetyActive===true,
            spans:this.spans.filter(e => same(e) && e.ended_at_ms >= cutoff).slice(-Math.min(256,Math.max(1,limit))),
            coverage:{ gaps:this.gaps.filter(g => g.observed_at_ms >= cutoff),journal_error:this.journalError,
                oldest_retained_at_ms:this.events.find(same)?.observed_at_ms ?? null } });
    }
    history(options) { return this.request(options); }
    latest() { return this.request(); }
    recall({ world_id, player_uuid, dimension, goal_key, source, limit = 8 } = {}) {
        return copy(this.episodes.filter(e => e.context?.world_id === world_id && e.context?.player_uuid === player_uuid
            && e.context?.dimension === dimension && (!goal_key || e.goal_key === goal_key) && (!source || e.source === source)).slice(-Math.min(32,Math.max(1,limit))));
    }
}
