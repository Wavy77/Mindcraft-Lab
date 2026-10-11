import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { compileActionLines } from './action_compiler.js';
import { generatePortalActionLog } from './portal_action_log.js';
import { generatePortalSymbolicPlan } from './portal_symbolic_plan.js';
import { conceptApproachPayload } from './concept_approach_trial.js';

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

function gettoCoordinates(line, commandName = 'getto') {
    const usage = `usage: ${commandName}(x, y, z) or ${commandName}([x, y, z])`;
    const call = line.match(new RegExp(`^!?${commandName}\\s*\\((.*)\\)$`, 'i'));
    if (!call) throw new Error(usage);
    let argumentsText = call[1].trim();
    if (argumentsText.startsWith('[') && argumentsText.endsWith(']')) {
        argumentsText = argumentsText.slice(1, -1);
    }
    const parts = argumentsText.split(',').map((part) => part.trim());
    const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
    if (parts.length !== 3 || parts.some((part) => !decimal.test(part))) throw new Error(usage);
    const values = parts.map(Number);
    if (values.some((value) => !Number.isFinite(value)
        || Math.floor(value) < -2_147_483_648 || Math.floor(value) > 2_147_483_647)) {
        throw new Error(`${commandName} coordinates must be finite numbers within the 32-bit block coordinate range`);
    }
    return { x: values[0], y: values[1], z: values[2] };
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

function numericCount(line, commandName) {
    const escaped = commandName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = line.match(new RegExp(`^${escaped}\\(\\s*(\\d+)\\s*\\)$`, 'i'));
    if (!match) throw new Error(`usage: ${commandName}(count)`);
    const count = Number(match[1]);
    if (!Number.isInteger(count) || count < 1 || count > 64) {
        throw new Error(`${commandName} count must be between 1 and 64`);
    }
    return count;
}

export class NativeCommandRouter {
    constructor(bodyClient, options = {}) {
        this.body = bodyClient;
        this.rootDir = resolve(options.rootDir ?? process.cwd());
        this.agentName = options.agentName ?? 'andy';
    }

    async execute(input, options = {}) {
        options.signal?.throwIfAborted();
        const line = String(input).trim().replace(/^\/(?:andy|nd)\s+/i, '');
        if (!line) return { status: 'ignored' };
        if (options.waitForCompletion && options.recordMotionTrajectory !== false
            && !/^!?(?:macroplan|conceptplan|conceptgrow|conceptgrowstop|conceptgrowclear)(?=\s|\(|$)/i.test(line)) {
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
            options.signal?.throwIfAborted();
            const result = await this.#executeLine(line, options);
            options.signal?.throwIfAborted();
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
        if (/^!?(?:conceptgrow|conceptgrowstop|conceptgrowclear)(?=\s|\(|$)/i.test(line)) {
            const command = line.match(/^!?([a-z]+)/i)[1].toLowerCase();
            const requestId = randomUUID();
            const payload = { request_id: requestId };
            let endpoint = 'planner.conceptgrow';
            if (command === 'conceptgrow') {
                const call = line.match(/^!?conceptgrow\s*\((.*)\)$/i);
                if (!call) throw new Error('usage: conceptgrow(x,y,z) or conceptgrow(x,y,z,seed)');
                const parts = call[1].split(',');
                if (parts.length === 4) {
                    const seed = parts.pop().trim();
                    if (!/^[+-]?\d+$/.test(seed) || !Number.isSafeInteger(Number(seed))
                        || Number(seed) < -2147483648 || Number(seed) > 2147483647) {
                        throw new Error('conceptgrow seed must be a 32-bit integer');
                    }
                    payload.seed = Number(seed);
                }
                payload.goal = gettoCoordinates(`conceptgrow(${parts.join(',')})`, 'conceptgrow');
            } else {
                if (!new RegExp(`^!?${command}\\s*\\(\\s*\\)$`, 'i').test(line)) {
                    throw new Error(`usage: ${command}()`);
                }
                endpoint += command === 'conceptgrowstop' ? '.stop' : '.clear';
            }
            const waiter = this.#eventWaiter('planner.conceptgrow',
                plan => plan.request_id === requestId, options.timeoutMs ?? 5000);
            try {
                await this.body.request(endpoint, payload);
                const preview = await waiter.promise;
                options.onStatus?.('planner.conceptgrow', preview);
                return preview; // Start acknowledgement; BODY continues the animated preview asynchronously.
            } catch (error) {
                waiter.cancel();
                throw error;
            }
        }
        if (/^!?(?:macroplan|conceptplan)(?=\s|\(|$)/i.test(line)) {
            const command = /^!?conceptplan/i.test(line) ? 'conceptplan' : 'macroplan';
            const event = `planner.${command}`;
            const goal = gettoCoordinates(line, command);
            const requestId = randomUUID();
            const waiter = this.#eventWaiter(event,
                (plan) => plan.request_id === requestId, options.timeoutMs ?? 5000);
            try {
                await this.body.request(event, { goal, request_id: requestId });
                const plan = await waiter.promise;
                options.onStatus?.(event, plan);
                return plan;
            } catch (error) {
                waiter.cancel();
                throw error;
            }
        }
        if (/^!?gettownodeslegacy(?=\s|\(|$)/i.test(line)) {
            return this.#requestPlanner(
                { goal: gettoCoordinates(line, 'gettownodeslegacy'), source: 'AUTONOMOUS' },
                options, 'planner.gettownodeslegacy',
            );
        }
        if (/^!?gettownodes(?=\s|\(|$)/i.test(line)) {
            return this.#requestTask(
                'planner.gettownodes',
                { goal: gettoCoordinates(line, 'gettownodes'), source: 'AUTONOMOUS' },
                'gettownodes', options,
            );
        }
        if (/^!?getto(?=\s|\(|$)/i.test(line)) {
            return this.#requestTask(
                'planner.getto',
                { goal: gettoCoordinates(line), source: 'AUTONOMOUS' },
                'getto', options,
            );
        }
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
                const repeat = options.repeatUntil;
                const payload = { block: name, count, source: 'AUTONOMOUS', ...conceptApproachPayload(name, options) };
                if (repeat?.key) {
                    const untilCount = Number(repeat.count ?? 1);
                    const maxAttempts = Number(repeat.maxAttempts ?? 1);
                    if (!Number.isInteger(untilCount) || untilCount < 1 || untilCount > 64) {
                        throw new Error('repeat-until count must be between 1 and 64');
                    }
                    if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 64) {
                        throw new Error('repeat-until max attempts must be between 1 and 64');
                    }
                    payload.until_item = String(repeat.key);
                    payload.until_count = untilCount;
                    payload.max_attempts = maxAttempts;
                }
                return this.#requestTask(
                    'task.collect_blocks',
                    payload,
                    'collect_blocks',
                    options,
                );
            }
            case '!collectPortalDirt': {
                const planPath = quotedName(line, '!collectPortalDirt');
                const plan = JSON.parse(await readFile(resolve(this.rootDir, planPath), 'utf8'));
                const anchor = plan.portal_anchor;
                if (!anchor || !['x', 'y', 'z'].every(key => Number.isInteger(anchor[key]))) throw new Error('portal plan has no valid bound anchor');
                const protectedBlocks = new Map();
                const protect = p => {
                    if (!p || !['x', 'y', 'z'].every(key => Number.isFinite(p[key]))) return;
                    const block = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
                    protectedBlocks.set(`${block.x},${block.y},${block.z}`, block);
                };
                const visit = (value, key = '') => {
                    if (!value || typeof value !== 'object') return;
                    if (/(coord|block|support|feet|position|anchor|viewpoint|player_pos|standing_on)/i.test(key)) {
                        protect(value);
                        if (/(feet|position|viewpoint|player_pos)/i.test(key) && Number.isFinite(value.y)) protect({ ...value, y: value.y - 1 });
                    }
                    for (const [childKey, child] of Object.entries(value)) visit(child, childKey);
                };
                visit(plan);
                return this.#requestTask('task.collect_portal_dirt',
                    { anchor, protected_blocks: [...protectedBlocks.values()], source: 'AUTONOMOUS' }, 'collect_blocks', options);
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
                    { tool, target, source: 'AUTONOMOUS',
                        ...(tool.replace(/^minecraft:/, '') === 'bucket'
                            ? conceptApproachPayload(target, options) : {}) },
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
            case '!preparePortalAnchorSupport': {
                const match = line.match(/^!preparePortalAnchorSupport\(\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(true|false)(?:\s*,\s*(true|false))?\s*\)$/i);
                if (!match) {
                    throw new Error('usage: !preparePortalAnchorSupport(x, y, z, supportRequired, clearanceRequired)');
                }
                return this.#requestTask(
                    'task.prepare_portal_support',
                    {
                        support_x: Number(match[1]),
                        support_y: Number(match[2]),
                        support_z: Number(match[3]),
                        required: match[4].toLowerCase() === 'true',
                        clearance_required: match[5]?.toLowerCase() === 'true',
                        source: 'AUTONOMOUS',
                    },
                    'prepare_portal_support',
                    options,
                );
            }
            case '!reachStarterStoneWorksite':
            case '!digDownUntilStoneish': {
                const match = line.match(/^!(digDownUntilStoneish|reachStarterStoneWorksite)\(\s*(\d+)?\s*\)$/);
                if (!match) {
                    throw new Error('usage: !digDownUntilStoneish() or !digDownUntilStoneish(maxDepth)');
                }
                const maxDepth = match[2] === undefined ? 16 : numericCount(line, `!${match[1]}`);
                return this.#requestTask(
                    'task.dig_down_until_stoneish',
                    { max_depth: maxDepth, source: 'AUTONOMOUS' },
                    'starter_pack',
                    options,
                );
            }
            case '!digdown': {
                const match = line.match(/^!digdown\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)$/);
                if (!match) throw new Error('usage: !digdown(start, end)');
                const start = Number(match[1]);
                const end = Number(match[2]);
                if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)
                    || start < -2147483648 || start > 2147483647
                    || end < -2147483648 || end > 2147483647) {
                    throw new Error('!digdown start and end must be 32-bit integers');
                }
                if (start < end) throw new Error('!digdown requires start >= end');
                return this.#requestTask(
                    'task.digdown',
                    { start, end, source: 'AUTONOMOUS' },
                    'digdown',
                    options,
                );
            }
            case '!digSide':
            case '!digside': {
                const match = line.match(/^!dig[Ss]ide\(\s*(\d+)\s*\)$/);
                if (!match) throw new Error('usage: !digside(distance)');
                const distance = Number(match[1]);
                if (!Number.isSafeInteger(distance) || distance > 1073741823) {
                    throw new Error('!digside distance must be a nonnegative integer <= 1073741823');
                }
                return this.#requestTask('task.digside', { distance, source: 'AUTONOMOUS' }, 'digside', options);
            }
            case '!digup':
            case '!towerup':
            case '!mineUp':
            case '!mineup':
            case '!adaptiveTowerUp':
            case '!adaptivetowerup': {
                const name = commandName.slice(1).toLowerCase();
                const match = line.match(new RegExp(`^!${commandName.slice(1)}\\(\\s*(-?\\d+)\\s*,\\s*(-?\\d+)\\s*\\)$`));
                if (!match) throw new Error(`usage: !${name}(start, end)`);
                const start = Number(match[1]);
                const end = Number(match[2]);
                if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)
                    || start < -2147483648 || start > 2147483647
                    || end < -2147483648 || end > 2147483647) {
                    throw new Error(`!${name} start and end must be 32-bit integers`);
                }
                if (start > end) throw new Error(`!${name} requires start <= end`);
                if (['mineup', 'adaptivetowerup'].includes(name) && end - start > 2147483647) {
                    throw new Error(`!${name} vertical distance exceeds 32-bit integer range`);
                }
                const taskName = name === 'adaptivetowerup' ? 'adaptive_towerup' : name;
                return this.#requestTask(
                    `task.${taskName}`,
                    { start, end, source: 'AUTONOMOUS' },
                    taskName,
                    options,
                );
            }
            case '!ensureStarterCraftingWorkspace':
                return this.#requestTask(
                    'task.starter_crafting_workspace',
                    { source: 'AUTONOMOUS' },
                    'starter_pack',
                    options,
                );
            case '!placeStarterCraftingTable':
                return this.#requestTask(
                    'task.starter_place_table',
                    { source: 'AUTONOMOUS' },
                    'starter_pack',
                    options,
                );
            case '!openStarterCraftingTable':
                return this.#requestTask(
                    'task.starter_open_table',
                    { source: 'AUTONOMOUS' },
                    'starter_pack',
                    options,
                );
            case '!collectStarterStone': {
                const count = numericCount(line, '!collectStarterStone');
                return this.#requestTask(
                    'task.collect_worksite_stone',
                    { count, source: 'AUTONOMOUS' },
                    'collect_blocks',
                    options,
                );
            }
            case '!recoverStarterCraftingTable':
                return this.#requestTask(
                    'task.starter_recover_table',
                    { source: 'AUTONOMOUS' },
                    'starter_pack',
                    options,
                );
            case '!reachStarterSurface':
            case '!returnToDigStart':
                return this.#requestTask(
                    'task.starter_reach_surface',
                    { source: 'AUTONOMOUS' },
                    'starter_pack',
                    options,
                );
            case '!verifyStarterPack':
            case '!verifyStarterPackWithFurnace':
                return this.#requestTask(
                    'task.starter_verify',
                    { source: 'AUTONOMOUS', require_furnace: line.startsWith('!verifyStarterPackWithFurnace') },
                    'starter_pack',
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

    async #requestPlanner(payload, options, type = 'planner.goto') {
        const ack = await this.body.request(type, payload);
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
