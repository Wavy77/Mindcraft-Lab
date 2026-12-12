import { connectedBlobMembers, describeBlob } from './blob_detector.js';
import { boundaryTracks, observedBoundarySegments } from './blob_world_edges.js';

const key = ({ x, y, z }) => `${x},${y},${z}`;
const DEFAULT_CELL_BUDGET = 1024;

/** World-scoped evidence accumulated from successive outputs of the frame detector. */
export class BlobMemory {
    #cells = new Map();
    #owners = new Map();
    #contexts = new Set();
    #segments = new Map();
    #nextId = 0;
    #nextSegment = 0;
    #lastAt = -Infinity;
    #lastSample;
    #blobs = [];
    #mergedCount = 0;
    #evictedCells = 0;
    #maxCells;

    constructor({ maxCells = DEFAULT_CELL_BUDGET } = {}) {
        if (!Number.isSafeInteger(maxCells) || maxCells < 1) throw new RangeError('Invalid blob memory budget');
        this.#maxCells = maxCells;
    }

    observe({ view, blobs, sampleId, contextId, observedAtMs }) {
        if (!view?.valid || !Number.isFinite(observedAtMs) || sampleId == null || sampleId === this.#lastSample
            || observedAtMs < this.#lastAt) return this.#blobs;
        this.#lastAt = observedAtMs;
        this.#lastSample = sampleId;
        const visible = new Set();
        for (const blob of blobs) for (const cell of blob.worldCells) {
            const id = key(cell);
            const old = this.#cells.get(id);
            const same = old?.block === blob.blockId;
            if (!same) this.#owners.delete(id);
            this.#cells.delete(id);
            this.#cells.set(id, { ...cell, block: blob.blockId, firstSeenAtMs: same ? old.firstSeenAtMs : observedAtMs,
                lastSeenAtMs: observedAtMs });
            visible.add(id);
        }
        while (this.#cells.size > this.#maxCells) {
            const id = this.#cells.keys().next().value;
            this.#cells.delete(id);
            this.#owners.delete(id);
            this.#evictedCells++;
        }
        this.#recordBoundaries(view, blobs, observedAtMs);
        return this.#rebuild({ sampleId, contextId, observedAtMs, pose: { eye: view.eye, yaw: view.yaw, pitch: view.pitch } }, visible);
    }

    #recordBoundaries(view, blobs, observedAtMs) {
        // A segment can have multiple observations. Keep only support whose block still exists in memory.
        const supported = hit => hit.supports.every(s => this.#cells.get(s.key)?.block === s.block)
            && (!hit.outside || this.#cells.get(hit.outside)?.block !== hit.supports[0].block);
        for (const [id, segment] of this.#segments) {
            for (const [witness, hit] of segment.witnesses) {
                if (!supported(hit)) segment.witnesses.delete(witness);
            }
            if (!segment.witnesses.size) this.#segments.delete(id);
        }
        for (const [witness, edge] of observedBoundarySegments(view, blobs)) {
            if (!supported(edge)) continue;
            let segment = this.#segments.get(edge.key);
            if (!segment) {
                segment = { ...edge, sequence: ++this.#nextSegment, firstSeenAtMs: observedAtMs, lastSeenAtMs: observedAtMs,
                    witnesses: new Map() };
                this.#segments.set(edge.key, segment);
            }
            segment.witnesses.set(witness, edge);
            segment.lastSeenAtMs = observedAtMs;
        }
    }

    #rebuild(metadata, visible) {
        const groups = connectedBlobMembers(this.#cells).map(members => {
            const overlaps = new Map();
            for (const cell of members) {
                const id = this.#owners.get(key(cell));
                if (id !== undefined) overlaps.set(id, (overlaps.get(id) ?? 0) + 1);
            }
            return { members, overlaps, node: describeBlob(members, metadata) };
        }).sort((a, b) => a.node.id.localeCompare(b.node.id));

        // On a split, the fragment with the most shared blocks retains the old identity.
        const successor = new Map();
        groups.forEach((group, index) => {
            for (const [id, count] of group.overlaps) {
                if (count > (successor.get(id)?.count ?? 0)) successor.set(id, { index, count });
            }
        });
        const owners = new Map();
        const contexts = new Set();
        this.#blobs = groups.map(({ members, overlaps, node }, index) => {
            const inherited = [...overlaps.keys()].filter(id => successor.get(id).index === index).sort((a, b) => a - b);
            const serial = inherited[0] ?? ++this.#nextId;
            this.#mergedCount += Math.max(0, inherited.length - 1);
            if ([...overlaps.keys()].some(id => this.#contexts.has(id))) contexts.add(serial);
            for (const cell of members) owners.set(key(cell), serial);
            return { ...node, id: `blob:${serial}`, firstSeenAtMs: Math.min(...members.map(cell => cell.firstSeenAtMs)),
                lastSeenAtMs: Math.max(...members.map(cell => cell.lastSeenAtMs)),
                observedThisFrame: members.some(cell => visible.has(key(cell))) };
        });
        this.#owners = owners;
        this.#contexts = contexts;
        return this.#blobs;
    }

    rememberContext(ids) {
        for (const id of ids) this.#contexts.add(Number(id.slice('blob:'.length)));
        return [...this.#contexts].map(serial => `blob:${serial}`);
    }

    evidenceTime(from, to) {
        return Math.min(this.#cells.get(key(from)).lastSeenAtMs, this.#cells.get(key(to)).lastSeenAtMs);
    }

    snapshot() {
        return { observedBlocks: this.#cells.size, mergedCount: this.#mergedCount, evictedCells: this.#evictedCells,
            worldEdges: boundaryTracks(this.#segments.values()) };
    }
}
