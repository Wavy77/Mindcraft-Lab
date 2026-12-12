import { observationalConcepts, conceptCatalog,watchObservationalConcepts } from './observational_concepts.js';
import { conceptNameKey } from '../../tools/graphml-visualizer/public/concept-name.js';
import { embodiedConcept } from './embodied_concept.js';
import { PerceptionStream } from './perception_stream.js';
import { evaluateLavaScenarios } from './lava_pool_scenarios.js';
import { experienceFromTelemetry } from './perception_features.js';
import { evaluateSurface } from './surface_concept.js';
import { evaluateCave } from './cave_concept.js';
import { evaluateLavaPool, lavaPoolEvidence } from './lava_pool_concept.js';
export { experienceFromTelemetry } from './perception_features.js';

// Perceptual observer: no planner, command, or world-query API.
// The portal replay alone consumes FLOWDANGER for its explicitly gated containment group.
export const CONCEPTS = observationalConcepts.map(d => d.id);
const clamp = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const round = value => Math.round(clamp(value) * 1000) / 1000;
// Descriptors share one recursively read-only copy, preserving isolation without cloning
// the entire 20-frame sensory history separately for every concept.
function readonlyCopy(value) {
    if(value==null)return value;
    const copy=structuredClone(value);
    const freeze=item=>{if(item&&typeof item==='object'&&!Object.isFrozen(item)){
        for(const child of Object.values(item))freeze(child);Object.freeze(item);
    }return item;};
    return freeze(copy);
}
export class ConceptActivationObserver {
    constructor({ threshold = 0.05, decayMs = 1500, definitions = observationalConcepts } = {}) {
        this.definitions = definitions;
        this.threshold = threshold;
        this.decayMs = decayMs;
        this.values = Object.fromEntries(definitions.map(({id}) => [id, 0]));
        this.edges = {};
        this.reported = null;
        this.lastMs = null;
        this.assessments = {};
    }

    update(features = {}, now = Date.now(), perception = null, experience = null, history = [], graphletFrame = null) {
        const learned = graphletFrame?.learned ?? {};
        const names = new Set(this.definitions.flatMap(definition => [conceptNameKey(definition.label), conceptNameKey(definition.id)]));
        const added = [];
        for (const [id, metadata] of Object.entries({ ...learned, ...graphletFrame?.structured })) {
            const name = conceptNameKey(metadata?.label);
            if (!name || !/^[A-Z][A-Z0-9_]{0,47}$/.test(id) || names.has(name) || names.has(id)) continue;
            added.push([id, metadata]);
            names.add(name);
            names.add(id);
        }
        if (added.length && this.definitions.length < 128) {
            this.setDefinitions([...this.definitions, ...added.slice(0, 128 - this.definitions.length).map(([id, metadata], index) => ({
                ...embodiedConcept(id, 190 + index, '#7fd5e8'), label: metadata.label, group: 'observed', learned: true,
                source: Object.hasOwn(learned, id) ? 'Concept teaching' : 'Structure Dotting',
                description: Object.hasOwn(learned, id)
                    ? 'Activation learned from labeled examples.' : 'Activation from the saved structure.'
            }))]);
        }
        const native=perception?.embodied_concepts;
        if(perception?.connected_to_world&&native?.owner==='andy'&&native.valid) {
            const nativeMetadata=new Map((native.catalog??[]).map(d=>[d.id,d]));
            const retained=this.definitions.filter(d=>!(d.source==='BODY dynamic catalog'&&d.primitive&&!Object.hasOwn(native.values??{},d.id)));
            if(retained.length!==this.definitions.length)this.setDefinitions(retained);
            const missing=Object.keys(native.values??{}).filter(id=>/^[A-Z][A-Z0-9_]{0,47}$/.test(id)
                &&Number.isFinite(native.values[id])&&native.values[id]>=0&&native.values[id]<=1
                &&!this.definitions.some(d=>d.id===id));
            if(missing.length&&this.definitions.length+missing.length<=128)this.setDefinitions([...this.definitions,
                ...missing.map((id,i)=>{const d=nativeMetadata.get(id);return {...embodiedConcept(id,150+i),source:'BODY dynamic catalog',
                    ...(d?.primitive?{primitive:true,group:'observed',label:typeof d.label==='string'&&d.label.length<=48?d.label:id,
                        block_id:d.block_id??'',fluid_id:d.fluid_id??'',description:'Attention-gated block/fluid primitive; registry identity, without an inferred semantic label.'}:{})};})]);
        }
        const elapsed = this.lastMs === null ? 0 : Math.max(0, now - this.lastMs);
        this.lastMs = now;
        const decay = Math.exp(-elapsed / this.decayMs);
        const edges = {};
        const contribute = (source, target, value) => { edges[`${source}->${target}`] = round(value); };
        const primitiveOwner=Boolean(native?.owner==='andy'&&native.primitive_attention);
        const primitiveValue=id=>native.valid&&now-native.observation_at_ms<=1500&&now-native.observation_at_ms>=-1000
            &&native.concept_observations?.[id]?.valid?clamp(native.values?.[id]):0;
        if(primitiveOwner)features={...features,log:primitiveValue('LOG'),leaves:primitiveValue('LEAVES'),water:primitiveValue('WATER')};
        contribute('perception.log', 'LOG', primitiveOwner?primitiveValue('LOG'):clamp(features.log));
        contribute('perception.leaves', 'LEAVES', primitiveOwner?primitiveValue('LEAVES'):clamp(features.leaves));
        contribute('perception.water', 'WATER', primitiveOwner?primitiveValue('WATER'):clamp(features.water));
        const updateValue = (concept, raw) => {
            const value = Math.max(clamp(raw), this.values[concept] * decay);
            this.values[concept] = value < 0.005 ? 0 : value;
        };
        for (const concept of ['LOG', 'LEAVES', 'WATER']) {
            if(primitiveOwner)this.values[concept]=primitiveValue(concept);
            else updateValue(concept, edges[`perception.${concept.toLowerCase()}->${concept}`]);
        }
        // Water alone is not evidence distinguishing a river from a bucket,
        // pool, or ocean. Reserved richer perception input defaults to zero.
        contribute('perception.river_context', 'RIVER', clamp(features.river_context));
        updateValue('RIVER', edges['perception.river_context->RIVER']);
        const graphletTargets = new Set(['TREE', ...(graphletFrame?.targets ?? [])]);
        const graphletAge = now - graphletFrame?.observation_at_ms;
        const freshGraph = perception?.connected_to_world && graphletFrame?.available && graphletFrame.live
            && graphletFrame.player_uuid === perception.player_uuid && graphletFrame.dimension === perception.dimension
            && graphletFrame.context_id === perception.environment_perception?.context_id
            && graphletAge >= -1000 && graphletAge <= 1500;
        const graphletScore = id => freshGraph ? graphletFrame.scores?.[id] : undefined;
        for (const [id, assessment] of Object.entries(this.assessments)) {
            if (assessment.source === 'graphlet' && !graphletTargets.has(id)) {
                delete this.assessments[id];
                this.values[id] = 0;
                if (id === 'RIVER') updateValue(id, edges['perception.river_context->RIVER']);
            }
        }
        for (const [concept, evaluate] of [['SURFACE', evaluateSurface], ['CAVE', evaluateCave], ['LAVA_POOL', evaluateLavaPool]]) {
            if (graphletTargets.has(concept)) {
                this.values[concept] = clamp(graphletScore(concept)?.activation);
                continue;
            }
            const assessment = evaluate(features);
            for (const [key, value] of Object.entries(assessment.contributions)) {
                contribute(`perception.${concept.toLowerCase()}_${key}`, concept, value);
            }
            for (const [key, value] of Object.entries(assessment.inhibition)) {
                contribute(`perception.${concept.toLowerCase()}_${key}`, `${concept}_INHIBITION`, value);
            }
            const tau = assessment.raw > this.values[concept] ? 500 : 1500;
            this.values[concept] += (assessment.raw - this.values[concept]) * (1 - Math.exp(-elapsed / tau));
            if (this.values[concept] < 0.005) this.values[concept] = 0;
            this.assessments[concept] = { ...assessment, activation: round(this.values[concept]) };
        }
        const scenarios = evaluateLavaScenarios(features, this.values);
        for (const [concept, assessment] of Object.entries(scenarios)) {
            if (graphletTargets.has(concept)) continue;
            for (const [key, value] of Object.entries(assessment.contributions))
                contribute(key === key.toUpperCase() ? key : `perception.lava_scene_${key}`, concept, value);
            for (const [key, value] of Object.entries(assessment.inhibition))
                contribute(key, `${concept}_INHIBITION`, value);
            const tau = assessment.raw > this.values[concept] ? 500 : 1500;
            this.values[concept] += (assessment.raw - this.values[concept]) * (1 - Math.exp(-elapsed / tau));
            if (this.values[concept] < .005) this.values[concept] = 0;
            this.assessments[concept] = { ...assessment, activation: round(this.values[concept]) };
        }
        const prior = Object.freeze({ ...this.values, ...Object.fromEntries([...graphletTargets].map(id => [id, clamp(graphletScore(id)?.activation)])) });
        const inputs={features:Object.freeze({...features}),perception:readonlyCopy(perception),experience:readonlyCopy(experience),history:readonlyCopy(history)};
        for (const definition of this.definitions.filter(d => !d.builtin && !(primitiveOwner&&d.primitive) && !graphletTargets.has(d.id))) {
            try {
                const assessment = definition.evaluate(inputs.features, prior,inputs.perception,inputs.experience,inputs.history,now);
                if (!assessment || !Number.isFinite(assessment.raw)) throw new Error('finite raw score required');
                const old = this.assessments[definition.id];
                if (assessment.target_scope !== undefined && assessment.target_scope !== old?.target_scope
                    || definition.evidence === 'perception' && assessment.unavailable)
                    this.values[definition.id] = 0;
                const tau = assessment.raw > this.values[definition.id] ? 500 : 1500;
                if (definition.immediate) this.values[definition.id] = clamp(assessment.raw);
                else this.values[definition.id] += (clamp(assessment.raw)-this.values[definition.id])*(1-Math.exp(-elapsed/tau));
                for (const [key,value] of Object.entries(assessment.contributions ?? {})) contribute(`${definition.group === 'internal' ? 'experience' : 'perception'}.${key}`,definition.id,value);
                this.assessments[definition.id] = { ...assessment, activation: round(this.values[definition.id]) };
            } catch (error) {
                this.assessments[definition.id] = { unavailable: true, error: String(error.message), activation: round(this.values[definition.id]) };
            }
        }
        // Shared BODY evaluators also supply the existing visual concepts. No second smoothing
        // stage may delay a signal which Andy already used to choose his next motor action.
        const embodied = perception?.embodied_concepts;
        const embodiedAge = now-embodied?.observation_at_ms;
        if (perception?.connected_to_world && embodied?.valid && embodied.owner==='andy'
            && embodiedAge>=-1000 && embodiedAge<=1500) {
            for (const [id,value] of Object.entries(embodied.values??{})) {
                if (!graphletTargets.has(id) && Object.hasOwn(this.values,id) && Number.isFinite(value) && value>=0 && value<=1) {
                    const evidence=embodied.concept_observations?.[id];
                    if (evidence?.source === 'graphlet') continue;
                    this.values[id]=evidence?.valid===false?0:value;
                    if(evidence)this.assessments[id]={...this.assessments[id],unavailable:!evidence.valid,
                        ...(evidence.reason && { reason: evidence.reason }),
                        observation:structuredClone(evidence),activation:round(this.values[id]),
                        ...(evidence.state?{state:evidence.state,weights:evidence.weights,request_owner:evidence.request_owner,
                            reason:evidence.state==='muted'?'Muted: no admitted primitive request':`Primitive ${evidence.state} · ${evidence.request_owner||'request'}`,
                            distance_m:evidence.nearest_distance,matching_blocks:evidence.matching_blocks,
                            evidence_ids:evidence.supporting_cells??[]}: {})};
                }
            }
        }
        for (const id of graphletTargets) {
            if (!Object.hasOwn(this.values, id)) continue;
            const score = graphletScore(id);
            const activation = round(score?.activation);
            this.values[id] = activation;
            for (const key of Object.keys(edges)) if (key.endsWith(`->${id}`)) delete edges[key];
            contribute(Object.hasOwn(learned, id) ? 'perception.teaching' : 'perception.graphlet', id, activation);
            const state = score ? 'active' : 'muted';
            const taught = Object.hasOwn(learned, id);
            this.assessments[id] = { activation, state, unavailable: !score, source: 'graphlet',
                reason: taught ? score ? `Learned from examples · uncertainty ${round(score.uncertainty).toFixed(2)}`
                    : 'Waiting for fresh evidence or selected participants'
                    : score ? (activation === 1 ? 'Full graph match' : activation
                    ? `Partial graph match · ${score.matchedNodes} nodes · ${score.matchedEdges} edges` : 'No graph match in the current view')
                    : id === 'TREE' && !graphletFrame?.targets?.includes(id) ? 'Muted · assign a graph in Structure Dotting'
                        : 'Muted · waiting for fresh Live graph analysis',
                evidence_ids: score?.examples ?? score?.evidenceIds ?? [], target: score?.target ?? null,
                ...(taught && { uncertainty: score?.uncertainty ?? null, subject: score?.subject ?? null,
                    target_scope: JSON.stringify([score?.subject, score?.target]) }),
                observation: { state, source: 'graphlet', valid: Boolean(score), coverage: score ? graphletFrame.coverage ?? 0 : 0,
                    observation_at_ms: score ? graphletFrame.observation_at_ms : null, sample_id: score ? graphletFrame.sample_id : null } };
        }
        this.edges = edges;
        const snapshot = this.snapshot();
        const changes = (current, previous) => Object.entries(current).flatMap(([key, value]) => {
            const before = previous?.[key] ?? 0;
            return !previous || Math.abs(value - before) >= this.threshold || (value === 0 && before !== 0)
                ? [{ id: key, previous: before, value }] : [];
        });
        const activation_changes = changes(snapshot.values, this.reported?.values);
        const edge_changes = changes(snapshot.edges, this.reported?.edges);
        const observation_states = Object.fromEntries(this.definitions.filter(d=>d.evidence==='perception'||graphletTargets.has(d.id)).map(d=>[d.id,
            JSON.stringify([this.assessments[d.id]?.unavailable,this.assessments[d.id]?.target_scope])]));
        const availability_changes = Object.entries(observation_states).filter(([id,state])=>state!==this.reported?.observations?.[id]).map(([id])=>id);
        if (!activation_changes.length && !edge_changes.length && !availability_changes.length) return null;
        // Compare against the last reported value, so small changes accumulate.
        this.reported ??= { values: {}, edges: {} };
        for (const change of activation_changes) this.reported.values[change.id] = change.value;
        for (const change of edge_changes) this.reported.edges[change.id] = change.value;
        this.reported.observations = observation_states;
        return { ...snapshot, at: new Date(now).toISOString(), activation_changes, edge_changes, availability_changes,
            features: Object.fromEntries(Object.entries(features).map(([key, value]) => [key, round(value)])),
            action_edges_changed: false };
    }

    snapshot() {
        return { catalog: conceptCatalog(this.definitions), schema: 'andy_concept_activation_v2', observational_only: false,
            action_consumers: { FLOWDANGER: 'portal_flow_containment_only', OFF:'geto_or_worksite_actual_heading', CLOSE:'geto_goal_completion', GOAL:'worksite_completion_at_actual_feet' },
            values: Object.fromEntries(Object.entries(this.values).map(([key, value]) => [key, round(value)])),
            edges: { ...this.edges }, assessments: structuredClone(this.assessments) };
    }
    setDefinitions(definitions) {
        const previous=this.values;this.definitions=definitions;
        this.values=Object.fromEntries(definitions.map(d=>[d.id,previous[d.id]??0]));
        this.reported=null;
    }
}

export function attachConceptObserver(body, { onChange = () => {}, onSnapshot = () => {}, now = Date.now, definitions = observationalConcepts,
    watchCatalog=definitions===observationalConcepts,catalogDirectory, readGraphlets, scoreArrival } = {}) {
    const stream = body.perception ?? new PerceptionStream({ now });
    let observer = new ConceptActivationObserver({ definitions });
    let context;
    let lavaContext;
    let lastUpdate = -Infinity;
    let lastSample;
    let lastEmbodiedRevision;
    let latestState;
    let lastReceived = -Infinity;
    let experienceContext;
    let graphletFrame, readingGraphlets = false, detached = false;
    const publish = (state, timestamp, force = false) => {
        const nextContext = state.connected_to_world
            ? `${state.player_uuid}:${state.dimension}:${state.environment_perception?.context_id ?? ''}` : 'disconnected';
        if (context !== nextContext) {
            observer = new ConceptActivationObserver({ definitions });
            context = nextContext;
            lastUpdate = -Infinity;
            lastSample = undefined;
            lastEmbodiedRevision = undefined;
        }
        const environment = state.environment_perception;
        // Consume each bounded BODY sample once; ordinary state telemetry remains at 10 Hz.
        if (!force && environment && environment.sample_id === lastSample
            && state.embodied_concepts?.revision === lastEmbodiedRevision) return;
        if (!force && !environment && timestamp - lastUpdate < 500) return;
        lastUpdate = timestamp;
        lastSample = environment?.sample_id;
        lastEmbodiedRevision = state.embodied_concepts?.revision;
        const age = environment ? timestamp - environment.observed_at_ms : 0;
        const valid = Boolean(state.connected_to_world && environment?.valid
            && age >= -1000 && age <= 1500 && environment.coverage > 0);
        const features = experienceFromTelemetry(environment && !valid
            ? { ...state, environment_perception: { valid: false }, surface_perception: undefined } : state, timestamp);
        const lavaEvidence = lavaPoolEvidence(state, timestamp);
        const poolKey = JSON.stringify(lavaEvidence.observation.seed);
        if (poolKey !== lavaContext) {
            for (const name of ['SURFACEPOOL', 'BURIEDPOOL', 'OPEN', 'WALL', 'FLOWDANGER', 'ISOLATED'])
                observer.values[name] = 0;
            lavaContext = poolKey;
        }
        const experience = body.experience?.request({},timestamp) ?? null;
        const experienceValid = Boolean(experience?.available && state.connected_to_world
            && experience.context?.player_uuid === state.player_uuid && experience.context?.dimension === state.dimension
            && timestamp-lastReceived <= 1500);
        const experienceInput = experience == null ? null : { ...experience, available:experienceValid };
        if (experienceContext !== experience?.context?.context_id) {
            for (const definition of definitions.filter(d=>d.group==='internal')) observer.values[definition.id]=0;
            experienceContext = experience?.context?.context_id;
        }
        const change = observer.update(features, timestamp, state, experienceInput, stream.history(timestamp), graphletFrame);
        const snapshot = { ...observer.snapshot(), valid,
            coverage: valid ? clamp(environment.coverage) : 0,
            observation_at_ms: valid ? environment.observed_at_ms : null,
            sample_id: environment?.sample_id ?? null,
            concept_observations: { experience: { valid:experienceValid,coverage:experienceValid?1:0,
                    observation_at_ms:experience?.observation_at_ms ?? null, revision:experience?.revision ?? null }, LAVA_POOL: lavaEvidence.observation,
                LAVA_SCENARIOS: { ...lavaEvidence.observation,
                    valid: lavaEvidence.observation.valid && features.lava_scene_known > 0,
                    observation_at_ms: valid ? Math.min(environment.observed_at_ms,
                        lavaEvidence.observation.observation_at_ms ?? 0) : null,
                    scope: 'lava_patch_and_existing_view_samples' } },
            player_uuid: state.player_uuid ?? null, dimension: state.dimension ?? null, context_id: environment?.context_id ?? null };
        const bodyEvidence=state.embodied_concepts;
        const learnedArrival = scoreArrival?.(state, timestamp);
        if (learnedArrival) snapshot.learned_arrival = learnedArrival;
        if (state.connected_to_world && bodyEvidence?.owner==='andy') {
            snapshot.embodied_concepts=structuredClone(bodyEvidence);
            if(bodyEvidence.primitive_attention)snapshot.primitive_attention=structuredClone(bodyEvidence.primitive_attention);
        }
        for (const definition of observer.definitions) {
            let evidence = snapshot.concept_observations[definition.evidence];
            if (definition.evidence === 'perception') evidence = observer.assessments[definition.id]?.observation
                ?? {valid:false,coverage:0,observation_at_ms:null};
            if (!evidence && definition.evidence === 'view') {
                const view = environment?.view;
                const age = timestamp-view?.observed_at_ms;
                evidence = { valid: Boolean(valid && view?.valid && view.coverage>0 && age>=-1000 && age<=1500),
                    coverage: view?.coverage ?? 0, observation_at_ms: view?.observed_at_ms ?? null };
                // Old saved recordings predate the eye stream. Preserve their original
                // evidence contract; present-but-invalid views never get this fallback.
                if (!view && definition.builtin && ['SURFACE','CAVE','LOG','LEAVES','WATER','TREE'].includes(definition.id))
                    evidence = ['SURFACE','CAVE'].includes(definition.id)
                        ? {valid,coverage:snapshot.coverage,observation_at_ms:snapshot.observation_at_ms}
                        : {valid:Boolean(state.connected_to_world),coverage:1,observation_at_ms:timestamp};
            }
            if (!evidence) evidence = definition.evidence === 'body'
                ? { valid: Boolean(state.connected_to_world), coverage: 1, observation_at_ms: state.observed_at_ms ?? timestamp }
                : { valid, coverage: snapshot.coverage, observation_at_ms: snapshot.observation_at_ms };
            const bodySample=state.embodied_concepts, bodyAge=timestamp-bodySample?.observation_at_ms;
            if (bodySample?.valid && bodySample.owner==='andy' && Object.hasOwn(bodySample.values??{},definition.id)
                && bodySample.concept_observations?.[definition.id]?.source !== 'graphlet'
                && bodyAge>=-1000 && bodyAge<=1500) evidence=bodySample.concept_observations?.[definition.id]
                    ?? {valid:true,coverage:bodySample.coverage,observation_at_ms:bodySample.observation_at_ms,owner:'andy'};
            const inputsPresent = definition.inputs.every(input => input === 'sensory' || input === 'experience' && experienceValid
                || (() => {const data=input.split('.').reduce((value,key) => value?.[key],state);return data!=null && data.valid!==false;})());
            const assessment = observer.assessments[definition.id];
            snapshot.concept_observations[definition.id] = assessment?.source === 'graphlet' ? assessment.observation : { ...evidence,
                valid: Boolean(evidence.valid && inputsPresent && !observer.assessments[definition.id]?.unavailable),
                sample_id: snapshot.sample_id };
        }
        body.conceptActivationSnapshot = snapshot;
        onSnapshot(structuredClone(snapshot),timestamp);
        // Publish every new sample, even when change-only logging suppresses an entry.
        const {embodied_concepts:spatialEvidence,...hudSnapshot}=snapshot;
        body.notify?.('concept.activation.publish', hudSnapshot);
        if (change) {
            const logged = { ...change, valid:snapshot.valid,coverage:snapshot.coverage,
                player_uuid:state.player_uuid ?? null,dimension:state.dimension ?? null,
                context_id:experience?.context?.context_id ?? environment?.context_id ?? null,
                concept_observations:snapshot.concept_observations };
            onChange(logged);
            body.emit('concept.activation', logged);
        }
    };
    const listener = state => {
        lastReceived = now();
        latestState = stream.capture(state, lastReceived);
        // Concept state stays out of the sensory history; only this observer consumes it.
        if (state.embodied_concepts) latestState.embodied_concepts = structuredClone(state.embodied_concepts);
        publish(latestState, lastReceived);
    };
    const disconnect = () => {
        latestState = undefined;
        stream.clear();
        publish({ connected_to_world: false }, now(), true);
    };
    const staleTimer = setInterval(() => {
        const timestamp = now();
        if (latestState && timestamp - lastReceived > 1500) disconnect();
    }, 500);
    staleTimer.unref?.();
    async function refreshGraphlets() {
        if (readingGraphlets) return;
        readingGraphlets = true;
        let next;
        try { next = await readGraphlets(now()); }
        catch { next = { ...graphletFrame, available: false }; }
        finally { readingGraphlets = false; }
        if (detached || (next?.published_at_ms === graphletFrame?.published_at_ms && next?.available === graphletFrame?.available)) return;
        graphletFrame = next;
        if (latestState) publish(latestState, now(), true);
    }
    const graphletTimer = readGraphlets ? setInterval(refreshGraphlets, 100) : null;
    graphletTimer?.unref();
    if (readGraphlets) void refreshGraphlets();
    const experienceChanged = () => {
        if (latestState) publish(latestState,now(),true);
    };
    body.experience?.on('change',experienceChanged);
    body.on('state.telemetry', listener);
    body.on('disconnected', disconnect);
    const stopCatalog=watchCatalog?watchObservationalConcepts({directory:catalogDirectory,onReload:next=>{
        definitions=next;
        const dynamic=observer.definitions.filter(d=>d.source==='BODY dynamic catalog'&&!next.some(n=>n.id===d.id));
        observer.setDefinitions([...next,...dynamic]);
        if(latestState)publish(latestState,now(),true);
    },onError:error=>body.emit('concept.catalog.error',error.message)}):()=>{};
    return () => {
        detached = true;
        clearInterval(graphletTimer);
        stopCatalog();
        clearInterval(staleTimer);
        body.experience?.off('change',experienceChanged);
        body.off('state.telemetry', listener);
        body.off('disconnected', disconnect);
    };
}
