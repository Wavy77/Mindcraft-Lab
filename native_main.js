import readline from 'node:readline';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { ConceptPublication, readConceptPublication } from './src/native/concept_publication.js';
import { attachConceptObserver } from './src/native/concept_activation.js';
import { createLearnedArrivalEvaluator } from './src/native/learned_arrival.js';
import { BodyClient } from './src/native/body_client.js';
import { NativeCommandRouter } from './src/native/command_router.js';
import { NativeInstructionRuntime } from './src/native/instruction_runtime.js';
import { importEpisode } from './src/native/episode_importer.js';
import path from 'node:path';
import { cleanupGeneratedLogs, formatLogCleanupSummary } from './src/utils/log_cleanup.js';
import { NativeControlGateway } from './src/native/control_gateway.js';
import { refreshStaticMemoryGraphAsset } from './src/mindcraft/memory_visualizer.js';

let graphRefreshTimer;
function refreshGraphSoon() {
    clearTimeout(graphRefreshTimer);
    graphRefreshTimer = setTimeout(() => {
        try { refreshStaticMemoryGraphAsset(process.cwd()); }
        catch (error) { console.warn(`[native-graph] refresh failed: ${error.message}`); }
    }, 250);
    graphRefreshTimer.unref();
}
refreshGraphSoon();

const cleanupReport = cleanupGeneratedLogs(path.resolve('bots', 'andy'), {
    preserve: process.env.ANDY_PRESERVE_LOGS === '1',
});
console.log(formatLogCleanupSummary(cleanupReport));
for (const error of cleanupReport.errors) {
    console.warn(`[LOG_CLEANUP] path=${error.path} error=${error.message}`);
}

const body = new BodyClient({ peerRole: 'COGNITION' });
await body.experience.openJournal(path.resolve('bots', 'andy', 'experience log'));
body.experience.on('journal.error', error => console.warn(`[experience] journal write failed: ${error}`));
const conceptDebugDir = path.resolve('bots', 'andy', 'debug logs');
mkdirSync(conceptDebugDir, { recursive: true });
const conceptDebugPath = path.join(conceptDebugDir, `concept_v2_${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);
const conceptPublication = new ConceptPublication(path.resolve('bots', 'andy', 'concept state', 'latest.json'));
const detachConceptObserver = attachConceptObserver(body, {
    readGraphlets: now => readConceptPublication(path.resolve('bots', 'andy', 'concept state', 'graphlet-activation.json'), now),
    scoreArrival: createLearnedArrivalEvaluator(path.resolve('bots', 'andy', 'long-term-memory', 'concept-teaching.json')),
    onSnapshot: (snapshot, at) => conceptPublication.publish(snapshot, at),
    onChange: change => {
        try { appendFileSync(conceptDebugPath, `${JSON.stringify(change)}\n`); }
        catch (error) { console.warn(`[concept-v2] debug write failed: ${error.message}`); }
    },
});
const router = new NativeCommandRouter(body);
const instructions = new NativeInstructionRuntime(router, {
    onConcise: (line) => {
        process.stdout.write(`[native-trace] ${line}\n`);
        body.notify('local.trace', { line });
        if (line.startsWith('[SIGNAL]')) {
            body.experience.recordLocal('procedure.signal',{line});
            refreshGraphSoon();
        }
    },
});
const executeInstruction = instructions.execute.bind(instructions);
instructions.execute = async (instruction, options) => {
    const requestId = randomUUID();
    body.experience.recordLocal('goal.requested',{request_id:requestId,instruction});
    try {
        const result = await executeInstruction(instruction,options);
        body.experience.recordLocal('goal.returned',{request_id:requestId,result:String(result).slice(0,1024)});
        return result;
    } catch(error) {
        body.experience.recordLocal('goal.failed',{request_id:requestId,reason:error.message});
        throw error;
    }
};
const controlGateway = new NativeControlGateway({ instructions, router, body });
let reconnectTimer = null;
let lastTelemetryLogMs = 0;

body.on('state.telemetry', (state) => {
    const now = Date.now();
    if (now - lastTelemetryLogMs < 1000) return;
    lastTelemetryLogMs = now;
    const position = state.connected_to_world
        ? { x: state.x, y: state.y, z: state.z, yaw: state.yaw, pitch: state.pitch }
        : null;
    process.stdout.write(
        `[native-body] tick=${state.client_tick} in_world=${state.connected_to_world} `
        + `motor=${state.motor_source} forward=${Boolean(state.motor?.forward)} `
        + `slot=${state.motor?.hotbar_slot ?? -1}/${state.hotbar_slot ?? -1} `
        + `screen=${state.current_screen ?? 'unknown'} focused=${state.window_focused ?? 'unknown'} `
        + `pos=${JSON.stringify(position)}\n`,
    );
});
body.on('local.instruction', async ({ instruction }) => {
    try {
        const result = await instructions.execute(instruction, { origin: 'OPERATOR' });
        process.stdout.write(`${result}\n`);
    } catch (error) {
        console.error(`[native-body] local instruction failed: ${error.message}`);
    }
});
body.on('episode.completed', async (episode) => {
    try {
        const imported = await importEpisode(
            episode.path,
            path.resolve('bots', 'andy', 'motor-episodes', 'raw'),
        );
        process.stdout.write(`[native-body] episode imported: ${imported.destination} sha256=${imported.sha256}\n`);
    } catch (error) {
        console.error(`[native-body] episode import refused: ${error.message}`);
    }
});
body.on('task.status', (task) => {
    if (task.schema === 'native_task_set_status_v1') {
        process.stdout.write(`[native-task] status-set=${JSON.stringify(task)}\n`);
        return;
    }
    const progress = task.task === 'craft_recipe'
        ? `${task.crafted ?? 0}/${task.requested ?? 0}`
        : task.task === 'smelt_item'
            ? `${task.smelted ?? 0}/${task.requested ?? 0}`
            : task.task === 'use_on'
                ? `${task.result_inventory_observed ?? 0} ${task.result_item ?? ''}`.trim()
                : `${task.collected ?? 0}/${task.requested ?? 0}`;
    process.stdout.write(
        `[native-task] ${task.task} state=${task.state} phase=${task.phase} `
        + `progress=${progress} target=${JSON.stringify(task.target ?? null)} `
        + `reason=${task.reason || 'none'}\n`,
    );
});
body.on('replay.status', (replay) => {
    process.stdout.write(
        `[native-replay] state=${replay.state} phase=${replay.phase} index=${replay.action_index} `
        + `reason=${replay.reason || 'none'} observed=${replay.observed_state || 'none'}\n`,
    );
});
body.on('ipc-error', (error) => console.error(`[native-body] IPC error: ${error.message}`));
body.on('protocol-error', (error) => console.error(`[native-body] protocol error: ${error.message}`));
body.on('disconnected', () => scheduleReconnect());

async function connect() {
    try {
        await body.connect();
        await body.requestExperience().catch(error => console.warn(`[experience] replay unavailable: ${error.message}`));
        console.log(`[native-body] cognition connected over local IPC at ${body.socketPath}`);
    } catch (error) {
        console.error(`[native-body] waiting for BODY client: ${error.message}`);
        scheduleReconnect();
    }
}

function scheduleReconnect() {
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
    }, 2000);
    reconnectTimer.unref?.();
}

const input = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
input.on('line', async (line) => {
    try {
        const result = await instructions.execute(line, { origin: 'STDIN' });
        console.log(result);
    } catch (error) {
        console.error(`[native-body] command failed: ${error.code ?? error.message}`);
    }
});

async function shutdown() {
    detachConceptObserver();
    clearTimeout(reconnectTimer);
    input.close();
    await controlGateway.stop().catch((error) => {
        console.error(`[native-control] shutdown failed: ${error.message}`);
    });
    body.close();
    await body.experience.close();
    await conceptPublication.flush();
}
process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });

await controlGateway.start();
console.log(`[native-control] cognition control listening at ${controlGateway.socketPath}`);
await connect();
