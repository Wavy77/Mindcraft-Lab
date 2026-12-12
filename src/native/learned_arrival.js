import { readFileSync, statSync } from 'node:fs';
import { detectBlobs } from './blob_detector.js';
import { describePair, fitExemplars } from '../../tools/graphml-visualizer/concept-exemplars.js';
import { focusGraph, participant, V } from '../../tools/graphml-visualizer/concept-teaching-geometry.js';

export function createLearnedArrivalEvaluator(file, { loadModel } = {}) {
    let fileKey, infer;
    let scope, sampleId, reading;
    function currentModel() {
        if (loadModel) return loadModel();
        try {
            const { mtimeMs, ino, size } = statSync(file);
            const key = `${mtimeMs}:${ino}:${size}`;
            if (fileKey !== key) {
                const record = JSON.parse(readFileSync(file, 'utf8')).records.REL_CLOSE;
                const examples = record?.examples.slice(0, record.trained) ?? [];
                infer = examples.some(example => example.applies) && examples.some(example => !example.applies)
                    ? fitExemplars('to', examples) : undefined;
                fileKey = key;
            }
        } catch {
            fileKey = undefined;
            infer = undefined;
        }
        return infer;
    }

    return (state, now) => {
        const target = state.embodied_concepts?.learned_arrival_target;
        const environment = state.environment_perception;
        const at = environment?.observed_at_ms;
        if (!state.connected_to_world || !target || !V.valid(target.anchor) || !V.valid(state)
            || !Number.isFinite(state.yaw) || !environment?.valid || Math.abs(now - at) > 1500
            || !Number.isFinite(at) || !Number.isSafeInteger(environment.sample_id)) {
            scope = undefined;
            return undefined;
        }
        const key = JSON.stringify([state.player_uuid, state.dimension, environment.context_id, target.binding]);
        if (scope === key && sampleId === environment.sample_id) return reading;
        scope = key;
        sampleId = environment.sample_id;
        reading = { binding: target.binding, anchor: target.anchor, sample_id: sampleId, observation_at_ms: at };
        const model = currentModel();
        if (!model) return reading;
        const cells = target.cells?.map(([x, y, z]) => ({ x, y, z }));
        const graph = cells?.length ? { nodes: [{ worldCells: cells }] } : focusGraph(detectBlobs(state), target.anchor);
        const body = { x: state.x, y: state.y, z: state.z };
        const pair = describePair({ anchor: body, center: body, near: () => body }, participant(target.anchor, graph), state.yaw);
        return Object.assign(reading, model(pair), { geometry: cells?.length ? 'matched_graph' : graph ? 'observed_graph' : 'block' });
    };
}
