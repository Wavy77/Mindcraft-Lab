import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { compileActionLines } from './action_compiler.js';
import { verifyEpisode } from './episode_importer.js';
import { FLOWDANGER_THRESHOLD } from './lava_pool_scenarios.js';
import { buildPortalActionLog, portalPinCoordinate } from './portal_action_log.js';

const RECORDINGS = Object.freeze([
    {
        file: 'motor_episode_2026-09-06T02-14-45.059991Z.jsonl',
        sha256: '2cebc637947896f5d2f5ef04fb354a6a9bc37a6bae937352d45115300f082ef3',
        anchor: { x: -405, y: 63, z: 225 },
        rotation: 180,
        // One-based motor-interaction samples for legacy symbolic actions 1..33.
        // Incidental attacks are deliberately excluded; the one bottom-mining
        // interval is shared by the two independently verified bottom cells.
        interactionMap: [1, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 29, 30, 31, 32, 33, 34, 35],
    },
    {
        file: 'motor_episode_2026-09-06T02-07-47.438019Z.jsonl',
        sha256: '6d87493981012e04bdbb51f7b81c5579cde0ecb6475c4b3cf9650ed539b261e0',
        anchor: { x: -413, y: 63, z: 223 },
        rotation: 0,
        interactionMap: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 24, 25, 26, 27, 27, 28, 29, 30, 31, 32, 33],
    },
]);

const SYMBOLIC_ACTIONS = Object.freeze([
    'place_temporary_dirt', 'place_initial_water', 'remove_temporary_dirt',
    'place_scaffold_left_low', 'place_scaffold_left_mid', 'tower_jump_place_scaffold_left_high',
    'place_scaffold_top_support', 'place_scaffold_right_low', 'place_scaffold_right_inner',
    'recover_initial_water', 'place_top_casting_water',
    'acquire_lava_upper_left_low', 'cast_upper_left_low',
    'acquire_lava_upper_left_high', 'cast_upper_left_high',
    'acquire_lava_upper_right_low', 'cast_upper_right_low',
    'acquire_lava_upper_right_high', 'cast_upper_right_high',
    'acquire_lava_top_left', 'cast_top_left',
    'acquire_lava_top_right', 'cast_top_right',
    'recover_top_casting_water', 'place_bottom_casting_water',
    'clear_bottom_left', 'clear_bottom_right',
    'acquire_lava_bottom_left', 'cast_bottom_left',
    'acquire_lava_bottom_right', 'cast_bottom_right',
    'recover_bottom_casting_water', 'ignite_portal',
]);

const UPPER_CASTS = new Set([13, 15, 17, 19, 21, 23]);
const ALL_CASTS = new Set([...UPPER_CASTS, 29, 31]);
const WATER_PICKUPS = new Set([10, 24, 32]);
const STRUCTURAL_SCAFFOLD_ACTIONS = new Set([
    'place_scaffold_left_low',
    'place_scaffold_left_mid',
    'tower_jump_place_scaffold_left_high',
    'place_scaffold_top_support',
    'place_scaffold_right_low',
    'place_scaffold_right_inner',
]);
const PORTAL_SCAFFOLD_REQUIREMENT = Object.freeze({
    solid_support: true,
    allow_gravity: false,
    allow_flammable: false,
});
export const FLOW_CONTAINMENT_OFFSETS = Object.freeze([[1, 1, 2], [0, 1, 3], [-1, 1, 2]]);
const SERVER_BLOCK_SETTLE_TIMEOUT_MS = 8_000;
const PORTAL_INTERIOR_DRAIN_TIMEOUT_MS = 16_000;

function rotate({ x, y, z }, degrees) {
    switch (((degrees % 360) + 360) % 360) {
        case 0: return { x, y, z };
        case 90: return { x: -z, y, z: x };
        case 180: return { x: -x, y, z: -z };
        case 270: return { x: z, y, z: -x };
        default: throw new Error(`unsupported portal rotation ${degrees}`);
    }
}

function transformPosition(position, recording, targetAnchor, targetRotation) {
    // Block offsets rotate between integer block indices, but continuous poses
    // must rotate around the anchor block's horizontal center. Rotating a pose
    // around its corner shifts it into a neighboring block at quarter turns.
    const relativeWorld = {
        x: position.x - (recording.anchor.x + 0.5),
        y: position.y - recording.anchor.y,
        z: position.z - (recording.anchor.z + 0.5),
    };
    const local = rotate(relativeWorld, 360 - recording.rotation);
    const transformed = rotate(local, targetRotation);
    return {
        x: targetAnchor.x + 0.5 + transformed.x,
        y: targetAnchor.y + transformed.y,
        z: targetAnchor.z + 0.5 + transformed.z,
    };
}

function recordedSupportPrior(pose, recording, targetAnchor, targetRotation) {
    const support = pose.supporting_block;
    if (!pose.on_ground || !support || !['x', 'y', 'z'].every(key => Number.isInteger(support[key])))
        return { standing_on_source: 'resolve_body_footprint' };
    const local = rotate({ x: support.x - recording.anchor.x, y: support.y - recording.anchor.y,
        z: support.z - recording.anchor.z }, 360 - recording.rotation);
    const offset = rotate(local, targetRotation);
    return { standing_on: { x: targetAnchor.x + offset.x, y: targetAnchor.y + offset.y,
        z: targetAnchor.z + offset.z }, standing_on_source: 'recorded_support' };
}

function motorInteractions(events) {
    const result = [];
    let previous = {};
    let pose = null;
    for (const event of events) {
        if (event.type === 'body.pose') pose = event;
        if (event.type !== 'motor.applied') continue;
        const rising = ['attack', 'use'].find((key) => event.motor?.[key] && !previous[key]);
        if (rising && pose) result.push({ event, pose, control: rising });
        previous = event.motor ?? {};
    }
    return result;
}

async function recordingPriors(rootDir, anchor, rotation) {
    const episodeDir = path.join(rootDir, 'bots', 'andy', 'motor-episodes', 'raw');
    const all = [];
    for (const recording of RECORDINGS) {
        const episodePath = path.join(episodeDir, recording.file);
        const verified = await verifyEpisode(episodePath);
        if (verified.sha256 !== recording.sha256) {
            throw new Error(`portal motor episode checksum mismatch: ${recording.file}`);
        }
        const events = (await readFile(episodePath, 'utf8')).trim().split('\n').map(JSON.parse);
        const header = events.find((event) => event.type === 'episode.header');
        const interactions = motorInteractions(events);
        if (interactions.length < Math.max(...recording.interactionMap)) {
            throw new Error(`portal motor episode is missing mapped interactions: ${recording.file}`);
        }
        all.push(recording.interactionMap.map((oneBasedIndex) => {
            const sample = interactions[oneBasedIndex - 1];
            const playerPosition = transformPosition(sample.pose, recording, anchor, rotation);
            return {
                episode: recording.file,
                sha256: recording.sha256,
                source_rotation: recording.rotation,
                control: sample.control,
                source_time_nanos: sample.event.monotonic_nanos - header.monotonic_nanos,
                player_pos: playerPosition,
                // Old episodes have no support measurement. Resolve their full footprint in the live world.
                ...recordedSupportPrior(sample.pose, recording, anchor, rotation),
                yaw: sample.pose.yaw + (rotation - recording.rotation),
                pitch: sample.pose.pitch,
                sneaking: Boolean(sample.event.motor?.sneak),
                sprinting: Boolean(sample.event.motor?.sprint),
            };
        }));
    }
    return all;
}

function coordinate(value) {
    return value ? { x: value.x, y: value.y, z: value.z } : null;
}

function worldCoordinate(anchor, rotation, local) {
    const offset = rotate({ x: local[0], y: local[1], z: local[2] }, rotation);
    return { x: anchor.x + offset.x, y: anchor.y + offset.y, z: anchor.z + offset.z };
}

function blockAssertion(id, block, target, goal) {
    return {
        id,
        index: -1,
        source_line: 0,
        source_text: `SYMBOLIC assert ${block} at [${target.x},${target.y},${target.z}]`,
        type: 'assert_block',
        fields: {
            block,
            result_coord: target,
            timeout_ms: 1200,
            symbolic_node: id,
            symbolic_goal: goal,
        },
        condition: null,
        success_edge: null,
        failure_edge: 'failure',
    };
}

function recoveryAction(cast, acquire) {
    const target = coordinate(cast.fields.result_coord);
    return {
        id: `${cast.id}_repair_wrong_cooling_result`,
        index: -1,
        source_line: cast.source_line,
        source_text: `${cast.source_text} [symbolic repair stone/cobblestone]`,
        type: 'break_block',
        fields: {
            result_coord: target,
            clicked_block: target,
            clicked_face: 'up',
            accepted_result_blocks: ['air', 'water'],
            symbolic_node: `${cast.fields.symbolic_node}_repair`,
            symbolic_goal: 'remove wrong stone or cobblestone result and retry the cast',
        },
        condition: null,
        success_edge: acquire.id,
        failure_edge: 'failure',
    };
}

function enrichProgram(program, priors = [], episodePaths = []) {
    const preflight = {
        id: 'portal_preflight',
        index: 0,
        source_line: 0,
        source_text: 'SYMBOLIC portal preflight',
        type: 'assert_inventory',
        fields: {
            symbolic_node: 'portal_preflight',
            symbolic_goal: 'water bucket, flint and steel, one temporary-plug dirt, six safe scaffold blocks, a usable pickaxe, and eight source-lava blocks are available',
            requirements: { water_bucket: 1, flint_and_steel: 1, dirt: 1 },
            required_scaffold_blocks: STRUCTURAL_SCAFFOLD_ACTIONS.size,
            require_pickaxe: true,
            portal_anchor: program.portal_anchor,
            source_search_radius: 8,
            min_source_lava: 8,
        },
        condition: null,
        success_edge: null,
        failure_edge: 'failure',
    };
    const clearance = program.actions.slice(0, 11);
    const sourceActions = [
        ...program.actions.slice(11, 14),
        ...program.actions.slice(17),
    ];
    if (sourceActions.length !== 33) {
        throw new Error(`portal symbolic source expected 33 actions, found ${sourceActions.length}`);
    }

    clearance.forEach((action, index) => {
        action.id = `clearance_${String(index + 1).padStart(2, '0')}`;
        action.success_edge = null;
        action.failure_edge = 'failure';
        action.fields.symbolic_node = action.id;
        action.fields.symbolic_goal = 'required portal work-zone cell is air';
        action.fields.accepted_result_blocks = ['air'];
    });
    sourceActions.forEach((action, index) => {
        const number = index + 1;
        action.id = SYMBOLIC_ACTIONS[index];
        action.success_edge = null;
        action.failure_edge = 'failure';
        action.fields.symbolic_node = action.id;
        if (priors.length) {
            action.fields.motor_priors = priors.map((recording) => recording[index]);
            action.fields.player_pos = priors[0][index].player_pos;
            if (priors[0][index].standing_on) action.fields.standing_on = priors[0][index].standing_on;
            else delete action.fields.standing_on;
            action.fields.standing_on_source = priors[0][index].standing_on_source;
            action.fields.preferred_yaw = priors[0][index].yaw;
            action.fields.preferred_pitch = priors[0][index].pitch;
            action.fields.require_sneak = priors[0][index].sneaking;
        }
        action.fields.sprint_forbidden = true;
        if (STRUCTURAL_SCAFFOLD_ACTIONS.has(action.id)) {
            delete action.fields.item;
            delete action.fields.result_block;
            action.fields.result_predicate = 'scaffold_requirement';
            action.fields.scaffold_requirement = { ...PORTAL_SCAFFOLD_REQUIREMENT };
            action.fields.completion_mode = 'ensure_state';
            action.fields.symbolic_goal = 'a safe nonflammable non-gravity scaffold block exists at the target';
            action.source_text = action.source_text
                .replace(/item=dirt/g, 'item=scaffold')
                .replace(/result_block=dirt/g, 'result_block=scaffold_requirement');
        }
        if (action.type === 'use_bucket') {
            action.fields.raycast_mode = 'source_fluid';
            action.fields.require_source_fluid = true;
            action.fields.target_fluid = WATER_PICKUPS.has(number) ? 'water' : 'lava';
        }
        if (action.type === 'place_fluid' && action.fields.item === 'water_bucket') {
            // A portal water-placement node is an imperative symbolic action.
            // Residual flowing water from an earlier node must not satisfy it.
            action.fields.require_source_fluid_result = true;
        }
        if (ALL_CASTS.has(number)) {
            action.fields.result_block = 'obsidian';
            action.fields.intermediate_block = 'lava';
            action.fields.postcondition_timeout_ms = 3000;
            action.fields.terminal_wrong_blocks = ['stone', 'cobblestone'];
            action.fields.symbolic_goal = 'target frame cell becomes obsidian';
        }
        if ([26, 27].includes(number)) {
            action.fields.accepted_result_blocks = ['air', 'water'];
            action.fields.symbolic_goal = 'bottom casting cell contains no solid obstruction';
        }
        if ([12, 14, 16, 18, 20, 22, 28, 30].includes(number)) {
            action.fields.allow_nearby_source_fallback = true;
            action.fields.portal_anchor = coordinate(program.portal_anchor);
            action.fields.source_search_radius = 8;
            action.fields.source_resolution_timeout_ms = SERVER_BLOCK_SETTLE_TIMEOUT_MS;
            action.fields.recorded_target_role = 'preferred_candidate';
            action.fields.source_candidate_scope = 'portal_anchor_layer';
            action.fields.symbolic_goal = 'lava bucket acquired from selected pool';
        }
    });

    const initialCobble = program.actions[14];
    const initialStone = program.actions[15];
    const initialWater = program.actions[16];
    initialCobble.id = 'repair_initial_cobblestone';
    initialStone.id = 'repair_initial_stone';
    initialWater.id = 'confirm_initial_water_at_anchor';
    initialCobble.success_edge = null;
    initialStone.success_edge = null;
    initialWater.success_edge = null;
    initialCobble.failure_edge = 'failure';
    initialStone.failure_edge = 'failure';
    initialWater.failure_edge = 'failure';
    for (const action of [initialCobble, initialStone]) {
        action.fields.symbolic_node = action.id;
        action.fields.symbolic_goal = 'remove wrong solid and allow initial water to occupy the anchor';
        action.fields.accepted_result_blocks = ['air', 'water'];
    }
    initialWater.fields.symbolic_node = initialWater.id;
    initialWater.fields.symbolic_goal = 'water occupies the temporary dirt coordinate';
    initialWater.fields.timeout_ms = SERVER_BLOCK_SETTLE_TIMEOUT_MS;
    initialWater.failure_edge = {
        cases: [
            { block: 'cobblestone', target: initialCobble.id },
            { block: 'stone', target: initialStone.id },
        ],
        otherwise: 'failure',
    };

    const frameOffsets = [
        [0, 0, -1], [0, 0, 2], [0, 1, -1], [0, 2, -1], [0, 1, 2],
        [0, 2, 2], [0, 3, 0], [0, 3, 1], [0, -1, 0], [0, -1, 1],
    ];
    const interiorOffsets = [
        [0, 0, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1], [0, 2, 0], [0, 2, 1],
    ];
    const frameAssertions = frameOffsets.map((offset, index) => blockAssertion(
        `validate_frame_${String(index + 1).padStart(2, '0')}`,
        'obsidian',
        worldCoordinate(program.portal_anchor, program.portal_rotation, offset),
        'required portal-frame cell is obsidian',
    ));
    const interiorAirAssertions = interiorOffsets.map((offset, index) => blockAssertion(
        `validate_interior_air_${String(index + 1).padStart(2, '0')}`,
        'air',
        worldCoordinate(program.portal_anchor, program.portal_rotation, offset),
        'portal interior cell is air before ignition',
    ));
    for (const assertion of interiorAirAssertions) assertion.fields.timeout_ms = PORTAL_INTERIOR_DRAIN_TIMEOUT_MS;
    const portalAssertions = interiorOffsets.map((offset, index) => blockAssertion(
        `validate_portal_${String(index + 1).padStart(2, '0')}`,
        'nether_portal',
        worldCoordinate(program.portal_anchor, program.portal_rotation, offset),
        'portal interior cell contains a Nether portal block',
    ));

    // Finish each bottom cell independently so an existing obsidian block skips
    // its clearing, lava acquisition, and casting without skipping the other cell.
    const executionActions = [
        ...sourceActions.slice(0, 25),
        sourceActions[25], sourceActions[27], sourceActions[28],
        sourceActions[26], sourceActions[29], sourceActions[30],
        ...sourceActions.slice(31),
    ];
    const bottomGuards = new Map(['left', 'right'].map((side) => {
        const clear = sourceActions.find((action) => action.id === `clear_bottom_${side}`);
        const guard = blockAssertion(`check_bottom_${side}_obsidian`, 'obsidian',
            coordinate(clear.fields.result_coord),
            'preserve existing bottom-frame obsidian; otherwise clear and cast this cell');
        guard.fields.timeout_ms = 0;
        guard.failure_edge = clear.id;
        return [clear.id, guard];
    }));
    const flowGate = { concept: 'FLOWDANGER', threshold: FLOWDANGER_THRESHOLD,
        group: 'portal_flow_containment', portal_anchor: program.portal_anchor };
    const containment = FLOW_CONTAINMENT_OFFSETS.map((offset, index) => ({
        id: `ensure_flow_containment_${index+1}`, index: -1, source_line: 0,
        source_text: `SYMBOLIC ensure solid containment at pin (right,up,away) ${JSON.stringify(offset)}`,
        type: 'place_block', condition: null, success_edge: null, failure_edge: 'failure',
        fields: { activation_gate: { ...flowGate }, pin_offset_right_up_away: offset,
            symbolic_goal: 'FLOWDANGER >= 0.60: ensure a solid containment block; otherwise skip',
            result_coord: portalPinCoordinate(program.portal_anchor, program.portal_rotation, offset),
            result_predicate: 'scaffold_requirement',
            // Existing solid blocks satisfy containment. Newly placed material is still chosen
            // by the program-scoped nonflammable, non-gravity scaffolding service.
            scaffold_requirement: { solid_support: true, allow_gravity: true, allow_flammable: true },
            completion_mode: 'ensure_state', require_sneak: true, sprint_forbidden: true },
    }));
    const flowSupplies = { id: 'check_flow_containment_supplies', index: -1, source_line: 0,
        source_text: 'SYMBOLIC gated containment supply check', type: 'assert_inventory',
        condition: null, success_edge: null, failure_edge: 'failure',
        fields: { activation_gate: { ...flowGate }, required_scaffold_blocks: 0,
            additional_scaffold_cells: containment.map(a => a.fields.result_coord),
            symbolic_goal: 'When FLOWDANGER >= 0.60, reserve blocks for missing containment cells' } };
    const ordered = [preflight, ...clearance];
    for (const action of executionActions) {
        const index = sourceActions.indexOf(action);
        if (index === 10) ordered.push(flowSupplies, ...containment);
        if (index === 32) ordered.push(...frameAssertions, ...interiorAirAssertions);
        if (bottomGuards.has(action.id)) ordered.push(bottomGuards.get(action.id));
        ordered.push(action);
        if (index === 2) ordered.push(initialCobble, initialStone, initialWater);
        const number = index + 1;
        if (ALL_CASTS.has(number)) {
            const acquire = sourceActions[index - 1];
            const repair = recoveryAction(action, acquire);
            action.failure_edge = {
                cases: [
                    { block: 'stone', target: repair.id },
                    { block: 'cobblestone', target: repair.id },
                ],
                otherwise: 'failure',
            };
            ordered.push(repair);
        }
        if (index === 32) ordered.push(...portalAssertions);
    }
    for (let index = 0; index < ordered.length; index++) {
        ordered[index].index = index;
        if (!ordered[index].id.endsWith('_repair_wrong_cooling_result')) {
            ordered[index].success_edge = ordered[index + 1]?.id ?? 'complete';
        }
    }
    // Successful casts skip their adjacent recovery node.
    for (const action of sourceActions.filter((_, index) => ALL_CASTS.has(index + 1))) {
        const position = ordered.indexOf(action);
        action.success_edge = ordered[position + 2]?.id ?? 'complete';
    }
    bottomGuards.get('clear_bottom_left').success_edge = 'check_bottom_right_obsidian';
    bottomGuards.get('clear_bottom_right').success_edge = 'recover_bottom_casting_water';
    program.actions = ordered;
    program.schema = 'motor_program_v1';
    program.symbolic_schema = 'portal_symbolic_plan_v1';
    program.symbolic_authority = 'central_planner';
    program.motor_prior_policy = 'ordered_modes_no_averaging';
    program.scaffold_scope = 'portal_build';
    program.scaffold_requirement = { ...PORTAL_SCAFFOLD_REQUIREMENT };
    program.preferred_motor_episode = episodePaths[0];
    program.fallback_motor_episodes = episodePaths.slice(1);
    return program;
}

function compilePortalTemplate(templateText, options) {
    const anchor = coordinate(options.anchor);
    const rotation = Number(options.rotation ?? 0);
    const built = buildPortalActionLog(templateText, { anchor, rotation });
    const program = compileActionLines(built.log, { failStop: true });
    program.portal_anchor = anchor;
    program.portal_rotation = rotation;
    return program;
}

// Read-only visualizations quote the runtime topology without loading motor episodes.
export function buildPortalSymbolicTopology(templateText, options = {}) {
    return enrichProgram(compilePortalTemplate(templateText, options));
}

export async function buildPortalSymbolicPlan(templateText, options = {}) {
    const rootDir = path.resolve(options.rootDir ?? process.cwd());
    const program = compilePortalTemplate(templateText, options);
    const anchor = program.portal_anchor;
    const rotation = program.portal_rotation;
    const priors = await recordingPriors(rootDir, anchor, rotation);
    const episodePaths = RECORDINGS.map(({ file }) => path.join(
        rootDir, 'bots', 'andy', 'motor-episodes', 'raw', file,
    ));
    return enrichProgram(program, priors, episodePaths);
}

export async function generatePortalSymbolicPlan(options = {}) {
    const rootDir = path.resolve(options.rootDir ?? process.cwd());
    const agentName = String(options.agentName ?? 'andy');
    const functionalDir = path.join(rootDir, 'bots', agentName, 'functional logs');
    const templatePrefix = String(options.templatePrefix ?? 'portal_rot');
    if (path.basename(templatePrefix) !== templatePrefix) throw new Error('portal template prefix must be a safe basename');
    const rotation = Number(options.rotation ?? 0);
    const templatePath = path.join(functionalDir, `${templatePrefix}${rotation}.txt`);
    const program = await buildPortalSymbolicPlan(await readFile(templatePath, 'utf8'), {
        rootDir,
        anchor: options.anchor,
        rotation,
    });
    await mkdir(functionalDir, { recursive: true });
    const outputPath = path.join(functionalDir, 'portal_symbolic_plan.json');
    await writeFile(outputPath, `${JSON.stringify(program, null, 2)}\n`, 'utf8');
    return { program, outputPath, actionCount: program.actions.length };
}

export const portalSymbolicInternals = { rotate, transformPosition, recordedSupportPrior, motorInteractions, RECORDINGS };
