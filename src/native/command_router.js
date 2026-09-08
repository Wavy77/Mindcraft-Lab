import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { compileActionLines } from './action_compiler.js';
import { generatePortalActionLog } from './portal_action_log.js';
import { generatePortalSymbolicPlan } from './portal_symbolic_plan.js';

function coordinates(tokens, offset = 1) {
    const values = tokens.slice(offset, offset + 3).map(Number);
    if (values.length !== 3 || values.some((value) => !Number.isFinite(value))) {
        throw new Error('expected numeric x y z coordinates');
    }
    return { x: values[0], y: values[1], z: values[2] };
}

function commandCoordinates(line, commandName) {
    const escaped = commandName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const call = line.match(new RegExp(`^${escaped}\\(\\s*(-?\\d+(?:\\.\\d+)?)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)`));
    if (call) return { x: Number(call[1]), y: Number(call[2]), z: Number(call[3]) };
    return coordinates(line.split(/\s+/));
}

function quotedNameAndCount(line, commandName) {
    const escaped = commandName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = line.match(new RegExp(
        `^${escaped}\\(\\s*(["'])([^"']+)\\1\\s*,\\s*(\\d+)\\s*\\)$`,
        'i',
    ));
    if (!match) throw new Error(`usage: ${commandName}("name", count)`);
    const count = Number(match[3]);
    if (!Number.isInteger(count) || count < 1 || count > 64) {
        throw new Error(`${commandName} count must be between 1 and 64`);
    }
    return { name: match[2], count };
}

function quotedName(line, commandName) {
    const escaped = commandName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = line.match(new RegExp(`^${escaped}\\(\\s*(["'])([^"']+)\\1\\s*\\)$`, 'i'));
    if (!match) throw new Error(`usage: ${commandName}("name")`);
    return match[2];
}

function twoQuotedNames(line, commandName) {
    const escaped = commandName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = line.match(new RegExp(
        `^${escaped}\\(\\s*(["'])([^"']+)\\1\\s*,\\s*(["'])([^"']+)\\3\\s*\\)$`,
        'i',
    ));
    if (!match) throw new Error(`usage: ${commandName}("name", "target")`);
    return { first: match[2], second: match[4] };
}

export class NativeCommandRouter {
    constructor(bodyClient, options = {}) {
        this.body = bodyClient;
        this.rootDir = resolve(options.rootDir ?? process.cwd());
        this.agentName = options.agentName ?? 'andy';
    }

    async execute(input, options = {}) {
        const line = String(input).trim().replace(/^\/andy\s+/, '');
        if (!line) return { status: 'ignored' };
        if (options.waitForCompletion && options.recordMotionTrajectory !== false) {
            return this.#executeWithTrajectory(line, options);
        }
        return this.#executeLine(line, options);
    }

    async #executeWithTrajectory(line, options) {
        const executionId = randomUUID();
        await this.body.request('trajectory.start', {
            execution_id: executionId,
            command: line,
        });
        try {
            const result = await this.#executeLine(line, options);
            await this.body.request('trajectory.stop', {
                execution_id: executionId,
                outcome: 'success',
            });
            return result;
        } catch (error) {
            await this.body.request('trajectory.stop', {
                execution_id: executionId,
                outcome: 'failure',
            }).catch(() => {});
            throw error;
        }
    }

    async #executeLine(line, options) {
        const collectWood = line.match(/^(?:!collectWood(?:\(\s*(\d+)\s*\)|\s+(\d+))?|collect\s+wood(?:\s+(\d+))?)$/i);
        if (collectWood) {
            const count = Number(collectWood[1] ?? collectWood[2] ?? collectWood[3] ?? 1);
            if (!Number.isInteger(count) || count < 1 || count > 64) {
                throw new Error('collect wood count must be between 1 and 64');
            }
            return this.#requestTask(
                'task.collect_wood',
                { count, source: 'AUTONOMOUS' },
                'collect_wood',
                options,
            );
        }
        const tokens = line.split(/\s+/);
        const commandName = line.match(/^(![A-Za-z]+)(?:\(|\s|$)/)?.[1] ?? tokens[0];
        switch (commandName) {
            case '!goToCoordinates':
                return this.#requestPlanner(
                    { goal: commandCoordinates(line, '!goToCoordinates'), source: 'AUTONOMOUS' },
                    options,
                );
            case '!breakBlockAt': {
                const target = commandCoordinates(line, '!breakBlockAt');
                return this.#runProgram({
                    schema: 'motor_program_v1',
                    fail_stop: true,
                    actions: [{ index: 0, source_line: 1, source_text: line, type: 'break_block', fields: { result_coord: target } }],
                    semantic_markers: [],
                }, options);
            }
            case '!collectBlocks': {
                const { name, count } = quotedNameAndCount(line, '!collectBlocks');
                return this.#requestTask(
                    'task.collect_blocks',
                    { block: name, count, source: 'AUTONOMOUS' },
                    'collect_blocks',
                    options,
                );
            }
            case '!craftRecipe': {
                const { name, count } = quotedNameAndCount(line, '!craftRecipe');
                return this.#requestTask(
                    'task.craft_recipe',
                    { item: name, applications: count, source: 'AUTONOMOUS' },
                    'craft_recipe',
                    options,
                );
            }
            case '!smeltItem': {
                const { name, count } = quotedNameAndCount(line, '!smeltItem');
                return this.#requestTask(
                    'task.smelt_item',
                    { item: name, count, source: 'AUTONOMOUS' },
                    'smelt_item',
                    options,
                );
            }
            case '!useOn': {
                const { first: tool, second: target } = twoQuotedNames(line, '!useOn');
                return this.#requestTask(
                    'task.use_on',
                    { tool, target, source: 'AUTONOMOUS' },
                    'use_on',
                    options,
                );
            }
            case '!placeHere': {
                const item = quotedName(line, '!placeHere');
                return this.#requestReplay(
                    'task.place_here',
                    { item, source: 'AUTONOMOUS' },
                    options,
                );
            }
            case '!findPortalLavaAnchor':
                return this.#requestTask(
                    'task.find_portal_anchor',
                    { radius: 48, source: 'AUTONOMOUS' },
                    'find_portal_anchor',
                    options,
                );
            case '!generatePortalActionLog': {
                const match = line.match(/^!generatePortalActionLog\(\s*(["'])([^"']+)\1\s*,\s*(["'])([^"']+)\3\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*\)$/i);
                if (!match) {
                    throw new Error('usage: !generatePortalActionLog("template_prefix", "output_file", x, y, z, rotation)');
                }
                const generated = await generatePortalActionLog({
                    rootDir: this.rootDir,
                    agentName: this.agentName,
                    templatePrefix: match[2],
                    outputFile: match[4],
                    anchor: { x: Number(match[5]), y: Number(match[6]), z: Number(match[7]) },
                    rotation: Number(match[8]),
                });
                return {
                    status: 'generated',
                    portal_replay_path: generated.outputPath,
                    portal_replay_action_count: generated.actionCount,
                    portal_action_three_line: generated.actionThreeLine,
                    portal_action_three_repair_line: generated.actionThreeRepairLine,
                };
            }
            case '!generatePortalSymbolicPlan': {
                const match = line.match(/^!generatePortalSymbolicPlan\(\s*(["'])([^"']+)\1\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*\)$/i);
                if (!match) {
                    throw new Error('usage: !generatePortalSymbolicPlan("template_prefix", x, y, z, rotation)');
                }
                const generated = await generatePortalSymbolicPlan({
                    rootDir: this.rootDir,
                    agentName: this.agentName,
                    templatePrefix: match[2],
                    anchor: { x: Number(match[3]), y: Number(match[4]), z: Number(match[5]) },
                    rotation: Number(match[6]),
                });
                return {
                    status: 'generated',
                    portal_symbolic_plan_path: generated.outputPath,
                    portal_symbolic_action_count: generated.actionCount,
                    portal_preferred_motor_episode: generated.program.preferred_motor_episode,
                };
            }
            case '!replayMotorProgram': {
                if (!tokens[1]) throw new Error('usage: !replayMotorProgram <path>');
                const programPath = resolve(tokens.slice(1).join(' '));
                const program = JSON.parse(await readFile(programPath, 'utf8'));
                if (program.symbolic_schema !== 'portal_symbolic_plan_v1') {
                    throw new Error('motor program is not a portal symbolic plan');
                }
                return this.#runProgram(program, options);
            }
            case '!replayActionLog': {
                if (!tokens[1]) throw new Error('usage: !replayActionLog <path>');
                const logPath = resolve(tokens.slice(1).join(' '));
                const program = compileActionLines(await readFile(logPath, 'utf8'), { failStop: true });
                if (program.actions.length === 0) throw new Error('ACTION log contains no supported actions');
                return this.#runProgram(program, options);
            }
            case '!cancel':
                await Promise.allSettled([
                    this.body.request('planner.cancel', {}),
                    this.body.request('replay.cancel', {}),
                    this.body.request('task.cancel', {}),
                ]);
                return { status: 'cancelled' };
            case '!state':
                return this.#requestState(options);
            default: {
                // The BODY broadcasts operator instructions to cognition peers. Sending an
                // unknown instruction back to the BODY here would rebroadcast it to this
                // gateway indefinitely. Fail closed until the full Mindcraft cognition
                // adapter owns free-form instructions.
                const error = new Error(`unsupported native command: ${commandName}`);
                error.code = 'UNSUPPORTED_NATIVE_COMMAND';
                throw error;
            }
        }
    }

    async #runProgram(program, options = {}) {
        await this.body.request('replay.load', { program });
        return this.#requestReplay('replay.start', {}, options);
    }

    async #requestTask(type, payload, taskName, options) {
        if (!options.waitForCompletion) return this.body.request(type, payload);
        const waiter = this.#terminalWaiter(
            'task.status',
            (status) => status?.task === taskName,
            options,
        );
        try {
            await this.body.request(type, payload);
            return await waiter.promise;
        } catch (error) {
            waiter.cancel();
            if (error?.code === 'NATIVE_COMMAND_TIMEOUT') {
                await this.body.request('task.cancel', {}).catch(() => {});
            }
            throw error;
        }
    }

    async #requestReplay(type, payload, options) {
        if (!options.waitForCompletion) return this.body.request(type, payload);
        const waiter = this.#terminalWaiter('replay.status', () => true, options);
        try {
            await this.body.request(type, payload);
            return await waiter.promise;
        } catch (error) {
            waiter.cancel();
            throw error;
        }
    }

    async #requestPlanner(payload, options) {
        const ack = await this.body.request('planner.goto', payload);
        if (!options.waitForCompletion) return ack;
        const timeoutMs = options.timeoutMs ?? 10 * 60_000;
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            const waiter = this.#eventWaiter('planner.status', () => true, Math.min(1500, deadline - Date.now()));
            await this.body.request('planner.status', {});
            const status = await waiter.promise;
            options.onStatus?.('planner.status', status);
            if (['succeeded', 'failed', 'cancelled'].includes(status?.state)) {
                return this.#requireSuccess(status, 'planner');
            }
            await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
        }
        throw this.#timeoutError('planner.status');
    }

    async #requestState(options) {
        if (!options.waitForCompletion) return this.body.request('state.request', {});
        const waiter = this.#eventWaiter('state.telemetry', () => true, options.timeoutMs ?? 5000);
        try {
            await this.body.request('state.request', {});
            const state = await waiter.promise;
            options.onStatus?.('state.telemetry', state);
            return state;
        } catch (error) {
            waiter.cancel();
            throw error;
        }
    }

    #terminalWaiter(eventName, predicate, options) {
        return this.#eventWaiter(eventName, (status) => {
            if (!predicate(status)) return false;
            options.onStatus?.(eventName, status);
            return ['succeeded', 'failed', 'interrupted', 'cancelled'].includes(status?.state);
        }, options.timeoutMs ?? 10 * 60_000, (status) => this.#requireSuccess(status, eventName));
    }

    #eventWaiter(eventName, predicate, timeoutMs, transform = (value) => value) {
        let listener;
        let timer;
        let settled = false;
        const cleanup = () => {
            if (listener) this.body.off(eventName, listener);
            clearTimeout(timer);
        };
        const promise = new Promise((resolvePromise, rejectPromise) => {
            listener = (payload) => {
                try {
                    if (!predicate(payload)) return;
                    settled = true;
                    cleanup();
                    resolvePromise(transform(payload));
                } catch (error) {
                    settled = true;
                    cleanup();
                    rejectPromise(error);
                }
            };
            this.body.on(eventName, listener);
            timer = setTimeout(() => {
                settled = true;
                cleanup();
                rejectPromise(this.#timeoutError(eventName));
            }, Math.max(1, timeoutMs));
            timer.unref?.();
        });
        return {
            promise,
            cancel: () => {
                if (settled) return;
                settled = true;
                cleanup();
            },
        };
    }

    #requireSuccess(status, operation) {
        if (status?.state === 'succeeded') return status;
        const reason = status?.reason || status?.detail || `${operation} ended in ${status?.state || 'unknown'} state`;
        const error = new Error(reason);
        error.code = reason;
        error.status = status;
        throw error;
    }

    #timeoutError(operation) {
        const error = new Error(`native command timed out waiting for ${operation}`);
        error.code = 'NATIVE_COMMAND_TIMEOUT';
        return error;
    }
}
