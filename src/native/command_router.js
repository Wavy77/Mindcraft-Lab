import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { compileActionLines } from './action_compiler.js';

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

export class NativeCommandRouter {
    constructor(bodyClient) {
        this.body = bodyClient;
    }

    async execute(input) {
        const line = String(input).trim().replace(/^\/andy\s+/, '');
        if (!line) return { status: 'ignored' };
        const collectWood = line.match(/^(?:!collectWood(?:\(\s*(\d+)\s*\)|\s+(\d+))?|collect\s+wood(?:\s+(\d+))?)$/i);
        if (collectWood) {
            const count = Number(collectWood[1] ?? collectWood[2] ?? collectWood[3] ?? 1);
            if (!Number.isInteger(count) || count < 1 || count > 64) {
                throw new Error('collect wood count must be between 1 and 64');
            }
            return this.body.request('task.collect_wood', { count, source: 'AUTONOMOUS' });
        }
        const tokens = line.split(/\s+/);
        const commandName = line.match(/^(![A-Za-z]+)(?:\(|\s|$)/)?.[1] ?? tokens[0];
        switch (commandName) {
            case '!goToCoordinates':
                return this.body.request('planner.goto', { goal: commandCoordinates(line, '!goToCoordinates'), source: 'AUTONOMOUS' });
            case '!breakBlockAt': {
                const target = commandCoordinates(line, '!breakBlockAt');
                return this.#runProgram({
                    schema: 'motor_program_v1',
                    fail_stop: true,
                    actions: [{ index: 0, source_line: 1, source_text: line, type: 'break_block', fields: { result_coord: target } }],
                    semantic_markers: [],
                });
            }
            case '!collectBlocks': {
                const { name, count } = quotedNameAndCount(line, '!collectBlocks');
                return this.body.request('task.collect_blocks', {
                    block: name,
                    count,
                    source: 'AUTONOMOUS',
                });
            }
            case '!craftRecipe': {
                const { name, count } = quotedNameAndCount(line, '!craftRecipe');
                return this.body.request('task.craft_recipe', {
                    item: name,
                    applications: count,
                    source: 'AUTONOMOUS',
                });
            }
            case '!placeHere': {
                const item = quotedName(line, '!placeHere');
                return this.body.request('task.place_here', { item, source: 'AUTONOMOUS' });
            }
            case '!replayActionLog': {
                if (!tokens[1]) throw new Error('usage: !replayActionLog <path>');
                const logPath = resolve(tokens.slice(1).join(' '));
                const program = compileActionLines(await readFile(logPath, 'utf8'), { failStop: true });
                if (program.actions.length === 0) throw new Error('ACTION log contains no supported actions');
                return this.#runProgram(program);
            }
            case '!cancel':
                await Promise.allSettled([
                    this.body.request('planner.cancel', {}),
                    this.body.request('replay.cancel', {}),
                    this.body.request('task.cancel', {}),
                ]);
                return { status: 'cancelled' };
            case '!state':
                return this.body.request('state.request', {});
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

    async #runProgram(program) {
        await this.body.request('replay.load', { program });
        return this.body.request('replay.start', {});
    }
}
