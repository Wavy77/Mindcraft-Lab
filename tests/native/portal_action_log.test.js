import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { copyFile, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compileActionLines } from '../../src/native/action_compiler.js';
import { NativeCommandRouter } from '../../src/native/command_router.js';
import { NativeInstructionRuntime } from '../../src/native/instruction_runtime.js';
import { buildPortalActionLog, generatePortalActionLog } from '../../src/native/portal_action_log.js';
import { buildPortalSymbolicPlan, buildPortalSymbolicTopology, portalSymbolicInternals } from '../../src/native/portal_symbolic_plan.js';

test('recorded portal poses keep their position inside the anchor block across every rotation', () => {
    const anchor = { x: -405, y: 63, z: 225 };
    const target = { x: 1049, y: 72, z: 959 };
    // One physical point expressed in each rotated anchor block.
    const poses = [
        { x: 0.25, z: 0.75 },
        { x: 0.25, z: 0.25 },
        { x: 0.75, z: 0.25 },
        { x: 0.75, z: 0.75 },
    ];
    for (let source = 0; source < 4; source++) {
        const position = { x: anchor.x + poses[source].x, y: 64.25, z: anchor.z + poses[source].z };
        for (let destination = 0; destination < 4; destination++) {
            assert.deepEqual(portalSymbolicInternals.transformPosition(position,
                { anchor, rotation: source * 90 }, target, destination * 90), {
                x: target.x + poses[destination].x,
                y: 73.25,
                z: target.z + poses[destination].z,
            });
        }
    }
});

test('preferred recording first-placement pose and head direction agree with the transformed attachment', () => {
    const position = portalSymbolicInternals.transformPosition({
        x: -404.2981335523581, y: 64, z: 224.42263005261358,
    }, portalSymbolicInternals.RECORDINGS[0], { x: 1049, y: 72, z: 959 }, 0);
    assert.ok(Math.abs(position.x - 1049.2981335523582) < 1e-9);
    assert.equal(position.y, 73);
    assert.ok(Math.abs(position.z - 960.5773699473864) < 1e-9);
    const yaw = (-16.913643 - 180) * Math.PI / 180;
    const pitch = 60.149982 * Math.PI / 180;
    const direction = {
        x: -Math.sin(yaw) * Math.cos(pitch),
        y: -Math.sin(pitch),
        z: Math.cos(yaw) * Math.cos(pitch),
    };
    // The recorded crouched ray must meet the EAST face of (1048,72,959)
    // in front of the player, inside that face, and within interaction range.
    const distance = (1049 - position.x) / direction.x;
    const hitY = position.y + 1.27 + distance * direction.y;
    const hitZ = position.z + distance * direction.z;
    assert.ok(distance > 0 && distance < 4.5);
    assert.ok(hitY > 72 && hitY < 73);
    assert.ok(hitZ > 959 && hitZ < 960);
});

const MINI_ROTATED_TEMPLATE = [
    'ACTION place_block item=dirt result_block=dirt result_coord=[10,60,20] clicked_block=[10,59,20] clicked_face=up player_pos=[11.5,61,20.5] standing_on=[11,60,20]',
    'ACTION place_fluid item=water_bucket result_block=water result_coord=[10,60,21] clicked_block=[10,60,20] clicked_face=south player_pos=[11.5,61,20.5] standing_on=[11,60,20]',
    'ACTION break_block item=bucket result_block=air result_coord=[10,60,20] clicked_block=[10,60,20] clicked_face=up player_pos=[11.5,61,20.5] standing_on=[11,60,20]',
    'ACTION use_item_on_block item=flint_and_steel result_block=unknown result_coord=[10,61,20] clicked_block=[10,61,19] clicked_face=south player_pos=[11.5,61,20.5] standing_on=[11,60,20]',
].join('\n');

test('bottom casting preserves each existing obsidian cell and casts only missing cells', async () => {
    const template = await readFile('bots/andy/functional logs/portal_rot0.txt', 'utf8');
    const program = buildPortalSymbolicTopology(template, {
        anchor: { x: 1057, y: 72, z: 961 }, rotation: 0,
    });
    const actions = new Map(program.actions.map((action) => [action.id, action]));
    assert.equal(actions.get('place_bottom_casting_water').success_edge, 'check_bottom_left_obsidian');
    for (const left of ['obsidian', 'stone', 'cobblestone', 'air']) {
        for (const right of ['obsidian', 'stone', 'cobblestone', 'water']) {
            const initial = { left, right };
            const world = { ...initial };
            const executed = [];
            let id = 'check_bottom_left_obsidian';
            for (let ticks = 0; id !== 'recover_bottom_casting_water' && ticks < 30; ticks++) {
                const action = actions.get(id);
                assert.ok(action, `missing action ${id}`);
                const side = id.includes('left') ? 'left' : 'right';
                if (action.type === 'assert_block') {
                    assert.deepEqual(action.fields.result_coord,
                        actions.get(`clear_bottom_${side}`).fields.result_coord);
                    id = world[side] === 'obsidian' ? action.success_edge : action.failure_edge;
                    continue;
                }
                executed.push(id);
                if (action.type === 'break_block') {
                    assert.notEqual(world[side], 'obsidian', 'never mine finished frame obsidian');
                    world[side] = 'air';
                }
                if (id.startsWith('cast_bottom_')) world[side] = 'obsidian';
                id = action.success_edge;
            }
            assert.equal(id, 'recover_bottom_casting_water');
            assert.deepEqual(world, { left: 'obsidian', right: 'obsidian' });
            for (const side of ['left', 'right']) {
                assert.equal(executed.includes(`clear_bottom_${side}`), initial[side] !== 'obsidian');
                assert.equal(executed.includes(`acquire_lava_bottom_${side}`), initial[side] !== 'obsidian');
                assert.equal(executed.includes(`cast_bottom_${side}`), initial[side] !== 'obsidian');
                const cast = actions.get(`cast_bottom_${side}`);
                assert.deepEqual(cast.failure_edge.cases.map(({ block }) => block), ['stone', 'cobblestone']);
                const repair = actions.get(cast.failure_edge.cases[0].target);
                assert.equal(repair.success_edge, `acquire_lava_bottom_${side}`);
            }
        }
    }
});

test('portal ACTION migration prepends air guards and preserves the Action-3 cobblestone edge', () => {
    const built = buildPortalActionLog(MINI_ROTATED_TEMPLATE, {
        anchor: { x: 30, y: 70, z: -5 },
        rotation: 0,
    });
    assert.equal(built.sourceActionCount, 4);
    assert.equal(built.actionCount, 18);
    assert.equal(built.actionThreeLine, 14);
    assert.equal(built.actionThreeRepairLine, 15);
    assert.match(built.lines[0], /^IF coord=\[29,71,-5\] isn't block=air ACTION break_block/);
    assert.match(built.lines[11], /result_coord=\[30,70,-5\]/);
    assert.match(built.lines[11], /player_pos=\[31\.500000,71,-4\.500000\]/);
    assert.match(built.lines[11], /standing_on=\[31,70,-5\]/);
    assert.match(built.lines[14], /^IF coord=\[30,70,-5\] is block=cobblestone ACTION break_block/);
    assert.match(built.lines[15], /^IF coord=\[30,70,-5\] is block=stone ACTION break_block/);
    assert.equal(built.lines[16], 'ACTION assert_block block=water timeout_ms=450 result_coord=[30,70,-5]');
    assert.match(built.lines.at(-1), /result_block=nether_portal/);

    const program = compileActionLines(built.log, { failStop: true });
    assert.equal(program.actions.length, 18);
    assert.equal(program.actions.filter((action) => action.condition?.value === 'air').length, 11);
    for (const clearance of program.actions.slice(0, 11)) {
        assert.equal(clearance.fields.clicked_face, undefined);
        assert.equal(clearance.fields.verification, 'exact_air');
    }
    assert.equal(program.actions[11].fields.clicked_face, 'up');
    assert.equal(program.actions[12].fields.clicked_face, 'south');
    assert.deepEqual(program.actions[11].fields.player_pos, { x: 31.5, y: 71, z: -4.5 });
    assert.deepEqual(program.actions[13].failure_edge, {
        when: program.actions[14].condition,
        target: program.actions[14].id,
        otherwise: 'failure',
    });
    assert.equal(program.actions[14].success_edge, program.actions[15].id);
    assert.equal(program.actions[15].condition.value, 'stone');
    assert.equal(program.actions[16].type, 'assert_block');
});

test('portal air-clearance coordinates rotate around the selected native pin', () => {
    const built = buildPortalActionLog(MINI_ROTATED_TEMPLATE, {
        anchor: { x: 5, y: 64, z: 8 },
        rotation: 90,
    });
    assert.match(built.lines[0], /coord=\[5,65,7\]/);
    assert.match(built.lines[1], /coord=\[4,66,7\]/);
});

test('portal log generation is confined to the agent functional-log directory', async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'native-portal-log-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const functional = path.join(root, 'bots', 'andy', 'functional logs');
    await mkdir(functional, { recursive: true });
    await writeFile(path.join(functional, 'portal_rot180.txt'), MINI_ROTATED_TEMPLATE, 'utf8');
    const result = await generatePortalActionLog({
        rootDir: root,
        agentName: 'andy',
        templatePrefix: 'portal_rot',
        outputFile: 'portal_native_replay.txt',
        anchor: { x: -4, y: 63, z: 12 },
        rotation: 180,
    });
    assert.equal(result.outputPath, path.join(functional, 'portal_native_replay.txt'));
    assert.equal(await readFile(result.outputPath, 'utf8'), result.log);
    await assert.rejects(
        generatePortalActionLog({
            rootDir: root,
            templatePrefix: '../portal_rot',
            anchor: { x: 0, y: 0, z: 0 },
            rotation: 0,
        }),
        /without directory traversal/,
    );
});

class PortalBody extends EventEmitter {
    constructor() {
        super();
        this.requests = [];
    }

    async request(type, payload) {
        this.requests.push({ type, payload });
        if (type === 'task.find_portal_anchor') {
            queueMicrotask(() => this.emit('task.status', {
                task: 'find_portal_anchor',
                state: 'succeeded',
                reason: 'edge-source-line',
                portal_anchor_x: 20,
                portal_anchor_y: 64,
                portal_anchor_z: 30,
                portal_anchor_rot: 0,
                portal_anchor_support_x: 20,
                portal_anchor_support_y: 64,
                portal_anchor_support_z: 29,
                portal_anchor_support_required: false,
                portal_anchor_clearance_required: false,
            }));
        } else if (type === 'task.prepare_portal_support') {
            queueMicrotask(() => this.emit('task.status', {
                task: 'prepare_portal_support',
                state: 'succeeded',
                reason: payload.required
                    ? 'constructible_pin_stance_reached'
                    : 'original_pin_stance_already_standable',
            }));
        } else if (type === 'replay.start') {
            queueMicrotask(() => this.emit('replay.status', {
                state: 'succeeded',
                reason: 'program_complete',
            }));
        }
        return { status: 'accepted' };
    }
}

test('/andy make portal executes only the isolated anchor-to-portal native chain', async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'native-portal-chain-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const functional = path.join(root, 'bots', 'andy', 'functional logs');
    await mkdir(functional, { recursive: true });
    await writeFile(path.join(functional, 'portal_rot0.txt'), MINI_ROTATED_TEMPLATE, 'utf8');
    const chainFile = path.join(root, 'bots', 'andy', 'native_chains.json');
    await writeFile(chainFile, JSON.stringify({ entries: [{
        id: 'native-build-nether-portal-action-line-v1',
        instruction: 'build nether portal from lava pool',
        instruction_chain_nodes: [
            { id: 'anchor', label: 'find anchor', command: '!findPortalLavaAnchor()' },
            {
                id: 'support',
                label: 'prepare pin support',
                command: '!preparePortalAnchorSupport({{portal_anchor_support_x}}, {{portal_anchor_support_y}}, {{portal_anchor_support_z}}, {{portal_anchor_support_required}})',
            },
            {
                id: 'generate',
                label: 'generate log',
                command: '!generatePortalActionLog("portal_rot", "portal_native_replay.txt", {{portal_anchor_x}}, {{portal_anchor_y}}, {{portal_anchor_z}}, {{portal_anchor_rot}})',
            },
            { id: 'replay', label: 'replay log', command: '!replayActionLog {{portal_replay_path}}' },
        ],
    }] }), 'utf8');
    const body = new PortalBody();
    const router = new NativeCommandRouter(body, { rootDir: root, agentName: 'andy' });
    const runtime = new NativeInstructionRuntime(router, {
        rootDir: root,
        agentName: 'andy',
        chainFiles: [chainFile],
    });
    const output = await runtime.execute('/andy make portal', { origin: 'OPERATOR', timeoutMs: 1000 });
    assert.match(output, /state=success/);
    const loaded = body.requests.find(({ type }) => type === 'replay.load');
    assert.ok(loaded);
    assert.equal(loaded.payload.program.fail_stop, true);
    assert.equal(loaded.payload.program.actions.length, 18);
    assert.equal(loaded.payload.program.actions[11].fields.result_coord.x, 20);
    assert.deepEqual(
        body.requests.filter(({ type }) => type.startsWith('task.')).map(({ type }) => type),
        ['task.find_portal_anchor', 'task.prepare_portal_support'],
    );
});

test('portal symbolic plan uses strict state nodes with separate ordered motor modes', async () => {
    const root = path.resolve(import.meta.dirname, '..', '..');
    const template = await readFile(path.join(root, 'bots', 'andy', 'functional logs', 'portal_rot180.txt'), 'utf8');
    const program = await buildPortalSymbolicPlan(template, {
        rootDir: root,
        anchor: { x: -405, y: 63, z: 225 },
        rotation: 180,
    });
    assert.equal(program.symbolic_schema, 'portal_symbolic_plan_v1');
    assert.equal(program.symbolic_authority, 'central_planner');
    assert.equal(program.motor_prior_policy, 'ordered_modes_no_averaging');
    assert.equal(program.scaffold_scope, 'portal_build');
    assert.deepEqual(program.scaffold_requirement, {
        solid_support: true,
        allow_gravity: false,
        allow_flammable: false,
    });
    assert.equal(program.actions.length, 84);
    assert.equal(program.actions[0].id, 'portal_preflight');
    assert.deepEqual(program.actions[0].fields.requirements, {
        water_bucket: 1,
        flint_and_steel: 1,
        dirt: 1,
    });
    assert.equal(program.actions[0].fields.required_scaffold_blocks, 6);
    assert.equal(program.actions.at(-1).id, 'validate_portal_06');
    const interiorChecks = program.actions.filter((action) => action.id.startsWith('validate_interior_air_'));
    assert.equal(interiorChecks.length, 6);
    assert.ok(interiorChecks.every((action) => action.fields.block === 'air' && action.fields.timeout_ms >= 8_000));
    assert.equal(program.actions.filter((action) => action.fields?.intermediate_block === 'lava').length, 8);
    assert.equal(program.actions.filter((action) => action.id.includes('repair_wrong_cooling_result')).length, 8);
    const bucketActions = program.actions.filter((action) => action.type === 'use_bucket');
    assert.ok(bucketActions.length > 0);
    assert.ok(bucketActions.every((action) => action.fields.raycast_mode === 'source_fluid'));
    assert.ok(bucketActions.every((action) => action.fields.require_source_fluid === true));
    assert.equal(bucketActions.filter((action) => action.fields.target_fluid === 'water').length, 3);
    assert.equal(bucketActions.filter((action) => action.fields.target_fluid === 'lava').length, 8);
    const waterPlacements = program.actions.filter(
        (action) => action.type === 'place_fluid' && action.fields.item === 'water_bucket',
    );
    assert.equal(waterPlacements.length, 3);
    assert.ok(waterPlacements.every((action) => action.fields.require_source_fluid_result === true));
    const lavaPickups = bucketActions.filter((action) => action.fields.target_fluid === 'lava');
    assert.ok(lavaPickups.every((action) => action.fields.recorded_target_role === 'preferred_candidate'));
    assert.ok(lavaPickups.every((action) => action.fields.source_candidate_scope === 'portal_anchor_layer'));
    assert.ok(lavaPickups.every((action) => action.fields.source_resolution_timeout_ms === 8_000));
    const initialWater = program.actions.find((action) => action.id === 'confirm_initial_water_at_anchor');
    assert.equal(initialWater.fields.timeout_ms, 8_000);
    assert.deepEqual(initialWater.failure_edge, {
        cases: [
            { block: 'cobblestone', target: 'repair_initial_cobblestone' },
            { block: 'stone', target: 'repair_initial_stone' },
        ],
        otherwise: 'failure',
    });
    const firstPlacement = program.actions.find((action) => action.id === 'place_temporary_dirt');
    assert.equal(firstPlacement.fields.motor_priors.length, 2);
    assert.notEqual(firstPlacement.fields.motor_priors[0].episode, firstPlacement.fields.motor_priors[1].episode);
    assert.deepEqual(firstPlacement.fields.player_pos, firstPlacement.fields.motor_priors[0].player_pos);
    for (const action of program.actions.filter((a) => a.fields?.motor_priors)) {
        assert.deepEqual(action.fields.standing_on, action.fields.motor_priors[0].standing_on);
        for (const prior of action.fields.motor_priors) {
            assert.equal(prior.standing_on, undefined, 'legacy recordings do not measure the supporting block');
            assert.equal(prior.standing_on_source, 'resolve_body_footprint');
        }
    }
    const scaffoldActions = program.actions.filter((action) => action.fields?.result_predicate === 'scaffold_requirement' && !action.fields.activation_gate);
    assert.equal(scaffoldActions.length, 6);
    assert.ok(scaffoldActions.every((action) => !('item' in action.fields)));
    assert.ok(scaffoldActions.every((action) => action.fields.completion_mode === 'ensure_state'));
    assert.ok(scaffoldActions.every((action) => action.fields.scaffold_requirement.allow_gravity === false));
    assert.ok(scaffoldActions.every((action) => action.fields.scaffold_requirement.allow_flammable === false));
    const identifiers = new Set(program.actions.map((action) => action.id));
    for (const action of program.actions) {
        assert.ok(action.success_edge === 'complete' || identifiers.has(action.success_edge));
    }
});

test('/andy make portal loads the symbolic plan rather than the legacy linear action log', async (t) => {
    const sourceRoot = path.resolve(import.meta.dirname, '..', '..');
    const root = await mkdtemp(path.join(os.tmpdir(), 'native-symbolic-portal-chain-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const functional = path.join(root, 'bots', 'andy', 'functional logs');
    const episodes = path.join(root, 'bots', 'andy', 'motor-episodes', 'raw');
    await mkdir(functional, { recursive: true });
    await mkdir(episodes, { recursive: true });
    await copyFile(
        path.join(sourceRoot, 'bots', 'andy', 'functional logs', 'portal_rot0.txt'),
        path.join(functional, 'portal_rot0.txt'),
    );
    for (const file of [
        'motor_episode_2026-09-06T02-07-47.438019Z.jsonl',
        'motor_episode_2026-09-06T02-14-45.059991Z.jsonl',
    ]) {
        await copyFile(path.join(sourceRoot, 'bots', 'andy', 'motor-episodes', 'raw', file), path.join(episodes, file));
    }
    const chainFile = path.join(root, 'bots', 'andy', 'native_chains.json');
    await writeFile(chainFile, JSON.stringify({ entries: [{
        id: 'native-build-nether-portal-action-line-v1',
        instruction: 'build nether portal from lava pool',
        instruction_chain_nodes: [
            { id: 'anchor', label: 'find anchor', command: '!findPortalLavaAnchor()' },
            {
                id: 'support',
                label: 'prepare pin support',
                command: '!preparePortalAnchorSupport({{portal_anchor_support_x}}, {{portal_anchor_support_y}}, {{portal_anchor_support_z}}, {{portal_anchor_support_required}})',
            },
            { id: 'plan', label: 'compile plan', command: '!generatePortalSymbolicPlan("portal_rot", {{portal_anchor_x}}, {{portal_anchor_y}}, {{portal_anchor_z}}, {{portal_anchor_rot}})' },
            { id: 'execute', label: 'execute plan', command: '!replayMotorProgram {{portal_symbolic_plan_path}}' },
        ],
    }] }), 'utf8');
    const body = new PortalBody();
    const router = new NativeCommandRouter(body, { rootDir: root, agentName: 'andy' });
    const runtime = new NativeInstructionRuntime(router, { rootDir: root, agentName: 'andy', chainFiles: [chainFile] });
    const output = await runtime.execute('/andy make portal', { origin: 'OPERATOR', timeoutMs: 1000 });
    assert.match(output, /state=success/);
    const loaded = body.requests.find(({ type }) => type === 'replay.load');
    assert.equal(loaded.payload.program.symbolic_schema, 'portal_symbolic_plan_v1');
    assert.equal(loaded.payload.program.symbolic_authority, 'central_planner');
    assert.equal(loaded.payload.program.actions.length, 84);
});

test('recorded support transforms as a block independently of an overhanging player center', () => {
    const recording = portalSymbolicInternals.RECORDINGS[0];
    const anchor = { x: 1049, y: 72, z: 959 };
    const pose = { x: -404.2981335523581, y: 64, z: 224.42263005261358,
        on_ground: true, supporting_block: { x: -404, y: 63, z: 224 } };
    const result = portalSymbolicInternals.recordedSupportPrior(pose, recording, anchor, 0);
    assert.deepEqual(result.standing_on, { x: 1048, y: 72, z: 960 });
    assert.equal(result.standing_on_source, 'recorded_support');
    const point = portalSymbolicInternals.transformPosition(pose, recording, anchor, 0);
    assert.equal(Math.floor(point.x), 1049);
    for (const rotation of [0, 90, 180, 270]) {
        const transformed = portalSymbolicInternals.transformPosition(pose, recording, anchor, rotation);
        const support = portalSymbolicInternals.recordedSupportPrior(pose, recording, anchor, rotation).standing_on;
        assert.ok(transformed.x + .3 > support.x && transformed.x - .3 < support.x + 1);
        assert.ok(transformed.z + .3 > support.z && transformed.z - .3 < support.z + 1);
        assert.equal(transformed.y, support.y + 1);
    }
});

test('missing or airborne support stays unresolved instead of being invented from the center', () => {
    const recording = portalSymbolicInternals.RECORDINGS[0];
    const anchor = { x: 1049, y: 72, z: 959 };
    assert.deepEqual(portalSymbolicInternals.recordedSupportPrior({ x: -404.298, y: 64, z: 224.42,
        on_ground: true }, recording, anchor, 0), { standing_on_source: 'resolve_body_footprint' });
    assert.deepEqual(portalSymbolicInternals.recordedSupportPrior({ on_ground: false,
        supporting_block: { x: -404, y: 63, z: 224 } }, recording, anchor, 0),
        { standing_on_source: 'resolve_body_footprint' });
});
