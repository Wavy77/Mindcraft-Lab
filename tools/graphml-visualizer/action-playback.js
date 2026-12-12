import { randomUUID } from 'node:crypto';
import { BodyClient } from '../../src/native/body_client.js';
import { analyzeTimeline } from '../../src/native/action_concepts/temporal.js';

const fault = (status, message) => Object.assign(new Error(message), { status });
const bodyErrors = {
    UNKNOWN_COMMAND: 'Reload Andy BODY with the Action Concepts build to replay a demonstration.',
    ACTION_MOTION_TELEOP: 'Release Minecraft teleop before replaying a demonstration.',
    ACTION_MOTION_START_CONTEXT: 'Andy’s ground contact differs from the selected demonstration.',
    ACTION_MOTION_WORLD_REQUIRED: 'Andy needs an open game view in a loaded world.',
    ACTION_MOTION_WATER_SAFETY: 'Andy’s water safety controller has motor control.',
    ACTION_MOTION_BUSY: 'Another Action playback is running.',
};

export function createActionPlayback({
    makeBody = () => new BodyClient({ peerRole: 'ACTION_CONCEPTS', requestTimeoutMs: 2000 }),
} = {}) {
    let latest, active;

    function finish(run, message) {
        if (active !== run) return;
        clearTimeout(run.timeout);
        active = null;
        run.body.close();
        if (message) latest = { ...latest, state: 'interrupted', reason: message };
    }

    async function start({ name, program, onGround, expected }) {
        if (active) throw fault(409, 'Stop the current action playback first.');
        const run = { id: randomUUID(), body: makeBody() };
        active = run;
        latest = { id: run.id, name, expected, state: 'starting' };
        run.body.on('action_motion.status', response => {
            if (active !== run || response.id !== run.id) return;
            const { poses, ...status } = response;
            const observed = poses?.length > 1 ? analyzeTimeline(poses, [], 0, poses.at(-1).tick) : null;
            latest = { ...latest, ...status, ...(observed?.coverage >= .9 ? { actual: observed.effect } : {}) };
            if (status.state !== 'running') {
                // Deliver the stop acknowledgment before releasing the connection.
                if (run.stopping) void run.stopping.finally(() => finish(run));
                else if (run.started) finish(run);
            }
        });
        run.body.once('disconnected', () => finish(run, 'Andy BODY disconnected.'));
        try {
            await run.body.connect();
            if (active !== run) throw fault(409, 'Action playback was stopped.');
            await run.body.request('action_motion.start', { id: run.id, frames: program, on_ground: onGround });
            run.started = true;
            if (active === run && !['starting', 'running'].includes(latest.state)) finish(run);
            if (active === run) run.timeout = setTimeout(() => finish(run, 'Andy BODY did not finish within the playback window.'), 37_000);
            return latest;
        } catch (error) {
            const message = error.status ? error.message : bodyErrors[error.code] ?? 'Andy BODY did not acknowledge the action playback.';
            finish(run, message);
            throw fault(error.status ?? (bodyErrors[error.code] ? 409 : 503), message);
        }
    }

    async function stop() {
        const run = active;
        if (!run) return latest ?? null;
        if (!run.started) {
            finish(run, 'Action playback was stopped.');
            return latest;
        }
        run.stopping ??= run.body.request('action_motion.stop', { id: run.id }).catch(() => {
            finish(run, 'Andy BODY did not acknowledge the stop. The playback connection closed.');
        });
        await run.stopping;
        return latest;
    }

    return { start, stop, status: () => latest ?? null };
}
