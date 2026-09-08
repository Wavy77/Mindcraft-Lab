import { NativeChainRunner } from './chain_runner.js';
import { NativeRunLogger, formatNativeCommandResult } from './run_logger.js';

const PUBLIC_CHAIN_COMMANDS = new Map([
    ['construct nether', 'construct nether'],
    ['make portal', 'native-build-nether-portal-action-line-v1'],
]);

export function normalizeNativeInstruction(input) {
    const command = String(input).trim().replace(/^\/andy\s+/i, '');
    const publicCommand = command.toLowerCase().replace(/\s+/g, ' ').trim();
    const chainId = PUBLIC_CHAIN_COMMANDS.get(publicCommand);
    return chainId ? `!runChain(${JSON.stringify(chainId)})` : command;
}

export class NativeInstructionRuntime {
    constructor(router, options = {}) {
        this.router = router;
        this.rootDir = options.rootDir ?? process.cwd();
        this.agentName = options.agentName ?? 'andy';
        this.onConcise = options.onConcise;
        this.chainRunner = new NativeChainRunner(router, {
            rootDir: this.rootDir,
            agentName: this.agentName,
            onConcise: this.onConcise,
            chainFiles: options.chainFiles,
        });
        this.queue = Promise.resolve();
    }

    execute(input, options = {}) {
        const work = () => this.#executeNow(input, options);
        const result = this.queue.then(work, work);
        this.queue = result.catch(() => {});
        return result;
    }

    async #executeNow(input, options) {
        const command = normalizeNativeInstruction(input);
        if (this.chainRunner.isRunChain(command)) {
            return this.chainRunner.run(command, options);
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
                waitForCompletion: true,
                timeoutMs: options.timeoutMs,
                onStatus: (event, payload) => logger.status(event, payload),
            });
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
