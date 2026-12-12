import { NativeChainRunner } from './chain_runner.js';
import { NativeRunLogger, formatNativeCommandResult } from './run_logger.js';
import { FailureCounter, nativeFailureReason } from './failure_counter.js';
import { conceptApproachOptions } from './concept_approach_trial.js';
import { AUTOPORTING_ID } from './autoporting.js';

const PUBLIC_CHAIN_COMMANDS = new Map([
    ['autoporting', AUTOPORTING_ID],
    ['construct nether', 'construct nether'],
    ['construct nether concept', 'construct nether'],
    ['make portal', 'native-build-nether-portal-action-line-v1'],
    ['startup pack', 'native-startup-pack-v1'],
    ['starter pack', 'native-startup-pack-v1'],
    ['starter kit', 'native-startup-pack-v1'],
    ['starter pack with furnace', 'native-starter-kit-furnace-v1'],
    ['starter kit with furnace', 'native-starter-kit-furnace-v1'],
    ['startup pack with furnace', 'native-starter-kit-furnace-v1'],
]);

export function normalizeNativeInstruction(input) {
    const command = String(input).trim().replace(/^\/(?:andy|nd)\s+/i, '');
    const publicCommand = command.toLowerCase().replace(/\s+/g, ' ').trim();
    if (['stop', '!stop', '!stop()', 'cancel', '!cancel', '!cancel()'].includes(publicCommand)) return '!cancel';
    const chainId = PUBLIC_CHAIN_COMMANDS.get(publicCommand);
    return chainId ? `!runChain(${JSON.stringify(chainId)})` : command;
}

export class NativeInstructionRuntime {
    constructor(router, options = {}) {
        this.router = router;
        this.rootDir = options.rootDir ?? process.cwd();
        this.agentName = options.agentName ?? 'andy';
        this.onConcise = options.onConcise;
        this.failureCounter = options.failureCounter ?? new FailureCounter({
            rootDir: this.rootDir, agentName: this.agentName,
        });
        this.onFailureCounterError = options.onFailureCounterError
            ?? ((error) => console.warn(`[failure-counter] ${error.message}`));
        try { this.failureCounter.ensureFile(); }
        catch (error) { this.onFailureCounterError(error); }
        this.chainRunner = new NativeChainRunner(router, {
            rootDir: this.rootDir,
            agentName: this.agentName,
            onConcise: this.onConcise,
            chainFiles: options.chainFiles,
        });
        this.queue = Promise.resolve();
        this.generation = 0;
        this.activeController = null;
        this.stopping = null;
    }

    execute(input, options = {}) {
        if (normalizeNativeInstruction(input) === '!cancel') return this.cancel();
        const generation = this.generation;
        const work = async () => {
            if (this.stopping) await this.stopping;
            if (generation !== this.generation) return '[RUN_CHAIN] state=cancelled\n[RUN_CHAIN] reason=Stopped by operator';
            const controller = new AbortController();
            this.activeController = controller;
            try {
                const result = await this.#executeNow(input, { ...options, signal: controller.signal });
                const reason = nativeFailureReason(result);
                if (reason !== null && !controller.signal.aborted) this.#recordFailure(reason);
                return result;
            } catch (error) {
                if (!controller.signal.aborted) this.#recordFailure(error);
                throw error;
            } finally {
                if (this.activeController === controller) this.activeController = null;
            }
        };
        const result = this.queue.then(work, work);
        this.queue = result.catch(() => {});
        return result;
    }

    #recordFailure(reason) {
        try { this.failureCounter.record(reason); }
        catch (error) { this.onFailureCounterError(error); }
    }

    cancel() {
        if (this.stopping) return this.stopping;
        this.generation++;
        this.activeController?.abort(new Error('Stopped by operator'));
        this.onConcise?.('[STOP] Exiting current chain and clearing queued instructions; cognition remains running.');
        this.stopping = this.router.execute('!cancel', { waitForCompletion: false, recordMotionTrajectory: false })
            .then(() => '[STOP] Current activity cancelled; cognition remains running.')
            .finally(() => { this.stopping = null; });
        return this.stopping;
    }

    async #executeNow(input, options) {
        const command = normalizeNativeInstruction(input);
        if (this.chainRunner.isRunChain(command)) {
            return this.chainRunner.run(command, { ...options, ...conceptApproachOptions(input) });
        }

        const logger = new NativeRunLogger({
            rootDir: this.rootDir,
            agentName: this.agentName,
            label: command || 'empty /andy instruction',
            prefix: 'chain',
            origin: options.origin,
            onConcise: this.onConcise,
        });
        logger.attachBodyTelemetry(this.router.body);
        logger.beginNode(command || 'empty instruction', command);
        try {
            const result = await this.router.execute(command, {
                signal: options.signal,
                waitForCompletion: true,
                timeoutMs: options.timeoutMs,
                onStatus: (event, payload) => logger.status(event, payload),
            });
            if (['andy_macro_plan_v1', 'andy_concept_plan_v1', 'andy_concept_grow_v1'].includes(result?.schema)) {
                for (const line of result.chat_lines ?? []) logger.append(line, { concise: true });
            }
            logger.output(result);
            logger.succeedNode('complete');
            logger.finish('success', { command });
            return formatNativeCommandResult({ state: 'success', logger, command });
        } catch (error) {
            const reason = error?.message || String(error);
            if (error?.status) logger.output(error.status);
            else logger.output(reason);
            logger.failNode(reason);
            logger.finish('failure', { command, reason });
            return formatNativeCommandResult({ state: 'failure', logger, command, reason });
        }
    }
}
