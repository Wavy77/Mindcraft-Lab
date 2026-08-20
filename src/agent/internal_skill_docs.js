import path from 'path';
import { readFile } from 'fs/promises';

const taskMemorySymbol = (symbol, label = symbol) => ({
    label,
    file: 'src/agent/task_memory.js',
    symbol,
});
const taskMemoryMarker = (marker, label = marker) => ({
    label,
    file: 'src/agent/task_memory.js',
    marker,
});
const portalSymbol = (symbol, label = symbol) => ({
    label,
    file: 'src/utils/portal_lava_anchor.js',
    symbol,
});
const chainConditionSymbol = (symbol, label = symbol) => ({
    label,
    file: 'src/utils/chain_conditions.js',
    symbol,
});

export const INTERNAL_SKILL_DOCS = [
    {
        skill: 'lava_anchor.search_lava',
        title: 'Search Lava',
        steps: [
            {
                id: 'search-command',
                text: 'Run or reuse a lava search command, then parse the returned coordinate.',
                codeRefs: [
                    taskMemoryMarker('lava_anchor.search_lava:search_command', 'search lava command branch'),
                    taskMemorySymbol('parseFirstCoordinateTriple'),
                ],
            },
            {
                id: 'reject-ignored',
                text: 'Reject coordinates already marked ignored by this chain run.',
                codeRefs: [taskMemoryMarker('lava_anchor.search_lava:reject_ignored', 'ignored lava rejection branch')],
            },
            {
                id: 'redirect-surface',
                text: 'Redirect non-surface results to the nearest source lava with air above.',
                codeRefs: [
                    taskMemoryMarker('lava_anchor.search_lava:redirect_surface', 'surface redirect branch'),
                    portalSymbol('findLavaSurfaceBlock'),
                ],
            },
            {
                id: 'store-candidate',
                text: 'Store the usable coordinate as lava_pool_candidate.',
                codeRefs: [taskMemoryMarker('lava_anchor.search_lava:store_candidate', 'store lava candidate branch')],
            },
        ],
    },
    {
        skill: 'lava_anchor.move_search_again',
        title: 'Move Search Again',
        steps: [
            {
                id: 'move-away',
                text: 'Move away from the rejected lava area.',
                codeRefs: [taskMemoryMarker('lava_anchor.move_search_again:move_away', 'move away branch')],
            },
            {
                id: 'clear-candidate',
                text: 'Clear the current lava_pool_candidate so the next search starts fresh.',
                codeRefs: [taskMemoryMarker('lava_anchor.move_search_again:clear_candidate', 'clear candidate branch')],
            },
            {
                id: 'return-search',
                text: 'Return to the lava search node on success.',
                codeRefs: [taskMemoryMarker('lava_anchor.move_search_again:clear_candidate', 'successful retry branch')],
            },
        ],
    },
    {
        skill: 'lava_anchor.verify_lava_pool',
        title: 'Verify Lava Pool',
        steps: [
            {
                id: 'verify-candidate-source-lava',
                text: 'Verify the candidate is source lava and count neighboring source lava blocks.',
                codeRefs: [
                    {
                        label: 'verifyLavaPoolCandidate',
                        file: 'src/utils/portal_lava_anchor.js',
                        symbol: 'verifyLavaPoolCandidate',
                    },
                    {
                        label: 'verify lava pool branch',
                        file: 'src/agent/task_memory.js',
                        marker: 'lava_anchor.verify_lava_pool:verify_candidate',
                    },
                ],
            },
            {
                id: 'flood-fill-source-lava',
                text: 'Flood-fill connected same-Y source lava blocks.',
                codeRefs: [
                    {
                        label: 'floodFillLavaPool',
                        file: 'src/utils/portal_lava_anchor.js',
                        symbol: 'floodFillLavaPool',
                    },
                    {
                        label: 'verify lava pool flood fill branch',
                        file: 'src/agent/task_memory.js',
                        marker: 'lava_anchor.verify_lava_pool:flood_fill',
                    },
                ],
            },
            {
                id: 'reject-small-pool',
                text: 'Reject pools with fewer than four lava blocks.',
                codeRefs: [
                    {
                        label: 'small-pool rejection branch',
                        file: 'src/agent/task_memory.js',
                        marker: 'lava_anchor.verify_lava_pool:reject_small_pool',
                    },
                ],
            },
            {
                id: 'edge-anchor-line',
                text: 'Find a valid four-block edge line, or fall back to a constructable source-lava strip with support-fill coordinates; if no four-strip exists, complete the best partial lava run with donor lava, then precompute pin, rotation, and safe stand.',
                codeRefs: [
                    {
                        label: 'identifyEdgeLava',
                        file: 'src/utils/portal_lava_anchor.js',
                        symbol: 'identifyEdgeLava',
                    },
                    {
                        label: 'findFourEdgeLavaLineCandidates',
                        file: 'src/utils/portal_lava_anchor.js',
                        symbol: 'findFourEdgeLavaLineCandidates',
                    },
                    {
                        label: 'findFourSourceLavaLineCandidates',
                        file: 'src/utils/portal_lava_anchor.js',
                        symbol: 'findFourSourceLavaLineCandidates',
                    },
                    {
                        label: 'findConstructableSourceLavaLineCandidates',
                        file: 'src/utils/portal_lava_anchor.js',
                        symbol: 'findConstructableSourceLavaLineCandidates',
                    },
                    {
                        label: 'verify lava pool anchor branch',
                        file: 'src/agent/task_memory.js',
                        marker: 'lava_anchor.verify_lava_pool:edge_anchor_line',
                    },
                ],
            },
        ],
    },
    {
        skill: 'lava_anchor.go_to_nearest_safe_block',
        title: 'Go To Nearest Safe Block',
        steps: [
            {
                id: 'use-or-scan-safe-stand',
                text: 'Use the precomputed safe stand or scan nearby support blocks.',
                codeRefs: [
                    taskMemoryMarker('lava_anchor.go_to_nearest_safe_block:select_safe_stand', 'safe stand selection branch'),
                    portalSymbol('findNearestSafeStandPosition'),
                ],
            },
            {
                id: 'require-standable-space',
                text: 'Require air for feet and head, with solid non-hazard support below.',
                codeRefs: [
                    portalSymbol('isStandable'),
                    portalSymbol('findNearestSafeStandPosition'),
                ],
            },
            {
                id: 'move-to-stand',
                text: 'Run goToCoordinates for the selected safe standing position.',
                codeRefs: [taskMemoryMarker('lava_anchor.go_to_nearest_safe_block:move_to_safe_stand', 'safe stand movement branch')],
            },
        ],
    },
    {
        skill: 'lava_anchor.find_lava_surface_block',
        title: 'Find Lava Surface Block',
        steps: [
            { id: 'use-candidate', text: 'Start from lava_pool_candidate when available.', codeRefs: [portalSymbol('findLavaSurfaceBlock')] },
            { id: 'search-source-lava', text: 'Search nearby source lava blocks within 48 blocks.', codeRefs: [portalSymbol('findLavaSurfaceBlock'), portalSymbol('getSourceLavaBlocks')] },
            { id: 'ignore-rejected', text: 'Ignore previously rejected lava coordinates.', codeRefs: [portalSymbol('findLavaSurfaceBlock')] },
            { id: 'require-air-above', text: 'Keep only source lava with air-like space above it.', codeRefs: [portalSymbol('findLavaSurfaceBlock'), portalSymbol('isAirLike')] },
            { id: 'store-surface', text: 'Choose the nearest valid surface lava and store it as lava_surface_block.', codeRefs: [taskMemoryMarker('lava_anchor.find_lava_surface_block:store_surface', 'store lava surface branch')] },
        ],
    },
    {
        skill: 'lava_anchor.flood_fill_lava_pool_map',
        title: 'Flood Fill Lava Pool Map',
        steps: [
            { id: 'flood-fill', text: 'Flood-fill horizontally connected same-Y source lava from lava_surface_block.', codeRefs: [portalSymbol('floodFillLavaPool'), taskMemoryMarker('lava_anchor.flood_fill_lava_pool_map:flood_fill', 'flood fill map branch')] },
            { id: 'store-pool', text: 'Store all discovered lava coordinates as lava_pool_blocks.', codeRefs: [taskMemoryMarker('lava_anchor.flood_fill_lava_pool_map:store_pool', 'store lava pool branch')] },
            { id: 'reject-small', text: 'Reject the pool if fewer than four source lava blocks are connected.', codeRefs: [taskMemoryMarker('lava_anchor.flood_fill_lava_pool_map:reject_small', 'reject small flood-fill map branch')] },
        ],
    },
    {
        skill: 'lava_anchor.identify_edge_lava',
        title: 'Identify Edge Lava',
        steps: [
            { id: 'inspect-neighbors', text: 'For each lava_pool_blocks coordinate, inspect horizontal neighbors.', codeRefs: [portalSymbol('identifyEdgeLava')] },
            { id: 'mark-edge', text: 'Mark lava blocks with at least one non-lava horizontal neighbor as edge lava.', codeRefs: [portalSymbol('identifyEdgeLava')] },
            { id: 'require-edge-count', text: 'Require at least four edge lava blocks for portal anchoring.', codeRefs: [taskMemoryMarker('lava_anchor.identify_edge_lava:require_edge_count', 'edge lava count branch')] },
        ],
    },
    {
        skill: 'lava_anchor.find_4_consecutive_edge_lava_blocks',
        title: 'Find Four Consecutive Edge Lava Blocks',
        steps: [
            { id: 'scan-lines', text: 'Scan edge lava for straight four-block lines along X or Z.', codeRefs: [portalSymbol('findFourEdgeLavaLineCandidates')] },
            { id: 'outside-side', text: 'Keep lines whose outside side is consistently non-lava.', codeRefs: [portalSymbol('findFourEdgeLavaLineCandidates')] },
            { id: 'score-candidates', text: 'Score candidates by safe stand availability and absence of adjacent hazards.', codeRefs: [portalSymbol('scoreEdgeLineSide'), portalSymbol('findFourEdgeLavaLineCandidates')] },
            { id: 'fallback-source-strip', text: 'If no valid edge strip exists, scan all source lava for a four-block strip, choose the long side with the most existing solid support, and fill missing support coordinates with inventory blocks.', codeRefs: [portalSymbol('findFourSourceLavaLineCandidates'), taskMemorySymbol('materializeLavaAnchorSupport')] },
            { id: 'fallback-partial-strip', text: 'If no four-block lava strip exists, choose the best 3/2/1 source-lava run, clear missing extension coordinates, collect donor lava outside the projected line, place lava into the gaps, and rerun anchor selection.', codeRefs: [portalSymbol('findConstructableSourceLavaLineCandidates'), taskMemorySymbol('materializeLavaAnchorSourceStrip'), taskMemorySymbol('materializeLavaAnchorFallbacks')] },
            { id: 'store-best', text: 'Store the best valid candidate line.', codeRefs: [taskMemoryMarker('lava_anchor.find_4_consecutive_edge_lava_blocks:store_best', 'store best lava line branch')] },
        ],
    },
    {
        skill: 'lava_anchor.compute_anchor_direction',
        title: 'Compute Anchor Direction',
        steps: [
            {
                id: 'read-line',
                text: 'Read the chosen candidate line.',
                codeRefs: [
                    taskMemoryMarker('lava_anchor.compute_anchor_direction:read_line', 'read candidate direction branch'),
                    portalSymbol('findFourEdgeLavaLineCandidates'),
                ],
            },
            {
                id: 'store-direction',
                text: 'Store the outside non-lava side as anchor_direction.',
                codeRefs: [taskMemoryMarker('lava_anchor.compute_anchor_direction:store_direction', 'store anchor direction branch')],
            },
        ],
    },
    {
        skill: 'lava_anchor.compute_helper_direction',
        title: 'Compute Helper Direction',
        steps: [
            {
                id: 'rotate-direction',
                text: 'Rotate anchor_direction horizontally by +90 degrees.',
                codeRefs: [
                    portalSymbol('rotate90Direction'),
                    portalSymbol('findFourEdgeLavaLineCandidates'),
                ],
            },
            {
                id: 'store-helper',
                text: 'Store that direction as helper_direction for pin ordering.',
                codeRefs: [taskMemoryMarker('lava_anchor.compute_helper_direction:store_helper', 'store helper direction branch')],
            },
        ],
    },
    {
        skill: 'lava_anchor.choose_pin_lava',
        title: 'Choose Pin Lava',
        steps: [
            {
                id: 'sort-line',
                text: 'Sort the four-lava candidate line along helper_direction.',
                codeRefs: [portalSymbol('findFourEdgeLavaLineCandidates')],
            },
            {
                id: 'choose-third',
                text: 'Choose the third lava block in that sorted line.',
                codeRefs: [portalSymbol('findFourEdgeLavaLineCandidates')],
            },
            {
                id: 'store-pin',
                text: 'Store it as portal_anchor_pin.',
                codeRefs: [taskMemoryMarker('lava_anchor.choose_pin_lava:store_pin', 'store portal anchor pin branch')],
            },
        ],
    },
    {
        skill: 'lava_anchor.map_anchor_direction_to_rot',
        title: 'Map Anchor Direction To Rotation',
        steps: [
            {
                id: 'map-direction',
                text: 'Map anchor_direction to the replay rotation value 0, 90, 180, or 270.',
                codeRefs: [portalSymbol('findFourEdgeLavaLineCandidates')],
            },
            {
                id: 'store-rotation',
                text: 'Store the result as portal_anchor_rot.',
                codeRefs: [taskMemoryMarker('lava_anchor.map_anchor_direction_to_rot:store_rot', 'store portal anchor rotation branch')],
            },
        ],
    },
    {
        skill: 'lava_anchor.store_portal_anchor_output',
        title: 'Store Portal Anchor Output',
        steps: [
            {
                id: 'require-outputs',
                text: 'Require portal_anchor_pin and portal_anchor_rot to exist.',
                codeRefs: [taskMemoryMarker('lava_anchor.store_portal_anchor_output:require_outputs', 'require portal anchor output branch')],
            },
            {
                id: 'publish-anchor',
                text: 'Publish pin, rotation, directions, safe stand, and line onto agent.portal_lava_anchor.',
                codeRefs: [taskMemoryMarker('lava_anchor.store_portal_anchor_output:publish', 'publish portal anchor output branch')],
            },
        ],
    },
    {
        skill: 'portal_replay.verify_air',
        title: 'Verify Portal Replay Air',
        steps: [
            {
                id: 'resolve-clearance-coordinate',
                text: 'Resolve the verifier relative coordinate through the stored portal anchor pin and rotation.',
                codeRefs: [
                    taskMemorySymbol('executePortalReplayVerifyAirNode'),
                    taskMemorySymbol('resolvePortalRelativeCoord'),
                ],
            },
            {
                id: 'store-clearance-coordinate',
                text: 'Store the absolute clearance coordinate as scalar upstream bindings for the matching break-obstruction node.',
                codeRefs: [taskMemorySymbol('executePortalReplayVerifyAirNode')],
            },
            {
                id: 'check-air-or-route-repair',
                text: 'Accept only air-like clearance blocks; otherwise follow the verifier red edge to break the obstruction and retry.',
                codeRefs: [
                    taskMemorySymbol('executePortalReplayVerifyAirNode'),
                    taskMemorySymbol('isPortalAnchorAirClear'),
                ],
            },
        ],
    },
    {
        skill: 'portal_replay.verify_not_cobblestone',
        title: 'Verify Portal Replay Action 03 Not Cobblestone',
        steps: [
            {
                id: 'resolve-action-03-coordinate',
                text: 'Resolve the action-03 result coordinate through the stored portal anchor pin and rotation.',
                codeRefs: [
                    taskMemorySymbol('executePortalReplayVerifyNotCobblestoneNode'),
                    taskMemorySymbol('resolvePortalRelativeCoord'),
                ],
            },
            {
                id: 'store-cobblestone-coordinate',
                text: 'Store the absolute coordinate as upstream bindings for the matching break-cobblestone node.',
                codeRefs: [taskMemorySymbol('executePortalReplayVerifyNotCobblestoneNode')],
            },
            {
                id: 'route-only-cobblestone',
                text: 'Follow the verifier red edge only when the block is cobblestone; otherwise continue the replay chain.',
                codeRefs: [taskMemorySymbol('executePortalReplayVerifyNotCobblestoneNode')],
            },
        ],
    },
    {
        skill: 'portal_replay.verify_water_flow',
        title: 'Verify Portal Replay Action 03 Water Flow',
        steps: [
            {
                id: 'resolve-action-03-coordinate',
                text: 'Resolve the Action 3 result coordinate through the stored portal anchor pin and rotation.',
                codeRefs: [
                    taskMemorySymbol('executePortalReplayVerifyWaterFlowNode'),
                    taskMemorySymbol('resolvePortalRelativeCoord'),
                ],
            },
            {
                id: 'wait-for-water-or-cobblestone',
                text: 'Read immediately, subscribe to block updates at only that coordinate, and use a short timeout before the final read.',
                codeRefs: [taskMemorySymbol('waitForPortalBlockState')],
            },
            {
                id: 'route-semantic-result',
                text: 'Continue on water, route cobblestone to the repair node, and fail other final states without advancing to Action 4.',
                codeRefs: [taskMemorySymbol('executePortalReplayVerifyWaterFlowNode')],
            },
        ],
    },
    {
        skill: 'portal_replay.break_action_003_cobblestone',
        title: 'Repair Portal Replay Action 03 Cobblestone',
        steps: [
            {
                id: 'resolve-action-03-coordinate',
                text: 'Resolve the same Action 3 coordinate through the stored portal anchor pin and rotation.',
                codeRefs: [
                    taskMemorySymbol('executePortalReplayBreakAction003CobblestoneNode'),
                    taskMemorySymbol('resolvePortalRelativeCoord'),
                ],
            },
            {
                id: 'break-cobblestone',
                text: 'Break only when the observed block is cobblestone; treat water as already repaired and reject unrelated states.',
                codeRefs: [taskMemorySymbol('executePortalReplayBreakAction003CobblestoneNode')],
            },
            {
                id: 'recheck-water',
                text: 'Return through the blue edge to the water verifier after cobblestone removal so Action 4 cannot start prematurely.',
                codeRefs: [taskMemorySymbol('executePortalReplayBreakAction003CobblestoneNode')],
            },
        ],
    },
    {
        skill: 'construct_portal.acquire_water_bucket',
        title: 'Acquire Water Bucket',
        steps: [
            {
                id: 'check-prerequisite',
                text: 'Check whether a water_bucket prerequisite is already satisfied.',
                codeRefs: [
                    taskMemorySymbol('executeInventoryPrerequisiteNode'),
                    taskMemorySymbol('verifyChainSatisfiedByPSignal'),
                ],
            },
            {
                id: 'run-chain',
                text: 'Run the water-bucket acquisition chain if it is missing.',
                codeRefs: [taskMemorySymbol('executeInventoryPrerequisiteNode')],
            },
        ],
    },
    {
        skill: 'construct_portal.acquire_flint_and_steel',
        title: 'Acquire Flint And Steel',
        steps: [
            {
                id: 'check-prerequisite',
                text: 'Check whether flint_and_steel is already satisfied.',
                codeRefs: [
                    taskMemorySymbol('executeInventoryPrerequisiteNode'),
                    taskMemorySymbol('verifyChainSatisfiedByPSignal'),
                ],
            },
            {
                id: 'run-chain',
                text: 'Run the flint-and-steel acquisition chain if it is missing.',
                codeRefs: [taskMemorySymbol('executeInventoryPrerequisiteNode')],
            },
        ],
    },
    {
        skill: 'construct_portal.collect_dirt_scaffold',
        title: 'Collect Dirt Scaffold',
        steps: [
            {
                id: 'check-dirt',
                text: 'Ensure enough dirt scaffold exists before portal construction.',
                codeRefs: [taskMemorySymbol('executeDirtScaffoldNode')],
            },
            {
                id: 'collect-missing',
                text: 'Collect missing dirt through the chain executor when needed.',
                codeRefs: [
                    taskMemorySymbol('executeDirtScaffoldNode'),
                    chainConditionSymbol('chainThresholdsForTarget'),
                ],
            },
        ],
    },
    {
        skill: 'flint_loop.craft_stone_shovel',
        title: 'Craft Stone Shovel',
        steps: [
            {
                id: 'check-shovel',
                text: 'Ensure a stone shovel is available for gravel collection.',
                codeRefs: [
                    taskMemorySymbol('executeInventoryPrerequisiteNode'),
                    taskMemorySymbol('verifyChainSatisfiedByPSignal'),
                ],
            },
            {
                id: 'run-chain',
                text: 'Run the stone-shovel crafting chain if it is missing.',
                codeRefs: [taskMemorySymbol('executeInventoryPrerequisiteNode')],
            },
        ],
    },
    {
        skill: 'flint_loop.search_gravel',
        title: 'Search Gravel Locally',
        steps: [
            {
                id: 'bounded-search',
                text: 'Search for dry mineable gravel with the bounded local radius and track gravelSearchAttempts.',
                codeRefs: [taskMemorySymbol('executeGravelSearchNode')],
            },
            {
                id: 'retry-or-fail',
                text: 'Route failed local searches to surface relocation until the gravel-search cap routes to final failure.',
                codeRefs: [
                    taskMemorySymbol('executeGravelSearchNode'),
                    taskMemorySymbol('resetFlintLoopContext'),
                ],
            },
        ],
    },
    {
        skill: 'flint_loop.collect_gravel_once',
        title: 'Collect Gravel Once',
        steps: [
            {
                id: 'collect-gravel',
                text: 'Collect one gravel attempt and update the flint-loop attempt counter.',
                codeRefs: [taskMemorySymbol('executeFlintCollectNode')],
            },
            {
                id: 'loop-until-flint',
                text: 'Continue looping until flint appears or the attempt limit is reached.',
                codeRefs: [
                    taskMemorySymbol('executeFlintCollectNode'),
                    taskMemorySymbol('evaluateFlintVerifierPSignal'),
                ],
            },
        ],
    },
    {
        skill: 'flint_loop.verify_flint',
        title: 'Verify Flint',
        steps: [
            {
                id: 'check-inventory',
                text: 'Check inventory for flint.',
                codeRefs: [taskMemorySymbol('evaluateFlintVerifierPSignal')],
            },
            {
                id: 'signal-or-loop',
                text: 'Fire success if flint exists; otherwise loop back to gravel collection.',
                codeRefs: [taskMemorySymbol('evaluateFlintVerifierPSignal')],
            },
        ],
    },
    {
        skill: 'failure.output_failed',
        title: 'Output Failed',
        steps: [
            {
                id: 'emit-failure',
                text: 'Emit the chain failure output and stop the current path.',
                codeRefs: [taskMemorySymbol('executeFailureNode')],
            },
        ],
    },
    {
        skill: 'failure.crafting_table_context',
        title: 'Crafting Table Failure Context',
        steps: [
            {
                id: 'decode-context',
                text: 'Decode the failed crafting-table context.',
                codeRefs: [taskMemorySymbol('decodeFailureContext')],
            },
            {
                id: 'report-state',
                text: 'Report the missing or stale crafting table state to the chain failure handler.',
                codeRefs: [
                    taskMemorySymbol('executeFailureNode'),
                    taskMemorySymbol('recordFailureContextForVisualizer'),
                ],
            },
            {
                id: 'repair-path',
                text: 'Allow the short-term-memory repair path to recover a usable crafting table location.',
                codeRefs: [
                    taskMemorySymbol('runMissingCraftingTableRepair'),
                    taskMemorySymbol('returnSSignalAfterFailureRepair'),
                ],
            },
        ],
    },
    {
        skill: 'short_term_memory_usage.find_placed_block_location("crafting_table")',
        title: 'Find Placed Crafting Table Location',
        steps: [
            {
                id: 'read-short-term-memory',
                text: 'Read the latest short-term-memory action log.',
                codeRefs: [taskMemorySymbol('latestShortTermMemoryFile')],
            },
            {
                id: 'track-placed-blocks',
                text: 'Track placed crafting_table coordinates and remove coordinates later broken.',
                codeRefs: [taskMemorySymbol('findShortTermPlacedBlockLocation')],
            },
            {
                id: 'store-coordinate',
                text: 'Store the newest surviving crafting_table coordinate in chainContext.stm.',
                codeRefs: [taskMemorySymbol('executeShortTermMemoryUsageInternalNode')],
            },
        ],
    },
    {
        skill: 'pin_finder.tree.vertical_log_stack_second_from_bottom',
        title: 'Vertical Log Stack Pin Finder',
        steps: [
            {
                id: 'kind',
                text: 'pin_finder kind: tree.vertical_log_stack_second_from_bottom',
                codeRefs: [taskMemorySymbol('executePinFinderNode')],
            },
            {
                id: 'search',
                text: 'Search for target logs within the configured range.',
                codeRefs: [taskMemorySymbol('analyzeVerticalLogStackPin')],
            },
            {
                id: 'group-stack',
                text: 'Group matching logs by x/z and measure consecutive vertical y+1 stacks.',
                codeRefs: [taskMemorySymbol('analyzeVerticalLogStackPin')],
            },
            {
                id: 'prefer-stack',
                text: 'Prefer ideal-height stacks while requiring the minimum stack height.',
                codeRefs: [taskMemorySymbol('analyzeVerticalLogStackPin')],
            },
            {
                id: 'choose-pin',
                text: 'Choose the best stack by ideal height, taller height, then nearest pin.',
                codeRefs: [taskMemorySymbol('analyzeVerticalLogStackPin')],
            },
            {
                id: 'store-pin',
                text: 'Store the coordinate bottom+pin_y_offset as the chain pin.',
                codeRefs: [
                    taskMemorySymbol('executePinFinderNode'),
                    taskMemorySymbol('storeChainPin'),
                ],
            },
        ],
    },
];

const DOCS_BY_SKILL = new Map(INTERNAL_SKILL_DOCS.map(doc => [doc.skill, doc]));

export function getInternalSkillDoc(skill) {
    return DOCS_BY_SKILL.get(skill) || null;
}

export function getInternalSkillDocs() {
    return INTERNAL_SKILL_DOCS.map(sanitizeDoc);
}

export async function resolveInternalSkillSourceSnippet({ skill, step, ref = 0, repoRoot = process.cwd() } = {}) {
    const doc = getInternalSkillDoc(skill);
    if (!doc) {
        throw new Error(`Unknown internal skill: ${skill || 'missing'}`);
    }

    const stepDoc = doc.steps.find(candidate => candidate.id === step);
    if (!stepDoc) {
        throw new Error(`Unknown internal skill step: ${step || 'missing'}`);
    }

    const refIndex = Number.parseInt(ref, 10) || 0;
    const codeRef = stepDoc.codeRefs?.[refIndex];
    if (!codeRef) {
        throw new Error(`Unknown code reference ${refIndex} for ${skill}:${step}`);
    }

    const relativeFile = normalizeRelativeFile(codeRef.file);
    const filePath = path.resolve(repoRoot, relativeFile);
    const rootPath = path.resolve(repoRoot);
    if (!filePath.startsWith(`${rootPath}${path.sep}`)) {
        throw new Error(`Code reference escapes repository root: ${relativeFile}`);
    }

    const source = await readFile(filePath, 'utf8');
    const range = codeRef.symbol
        ? findSymbolRange(source, codeRef.symbol)
        : findMarkerRange(source, codeRef.marker);
    if (!range) {
        const refLabel = codeRef.symbol || codeRef.marker || codeRef.label || refIndex;
        throw new Error(`Could not resolve code reference ${refLabel}`);
    }

    const lines = source.split(/\r?\n/);
    const startLine = Math.max(1, range.startLine);
    const endLine = Math.min(lines.length, range.endLine);
    const maxLines = 220;
    const clippedEndLine = Math.min(endLine, startLine + maxLines - 1);
    const selectedLines = lines
        .slice(startLine - 1, clippedEndLine)
        .map((text, index) => ({
            number: startLine + index,
            text,
        }));

    return {
        skill: doc.skill,
        step: stepDoc.id,
        ref: refIndex,
        label: codeRef.label || codeRef.symbol || codeRef.marker,
        file: relativeFile,
        startLine,
        endLine: clippedEndLine,
        truncated: clippedEndLine < endLine,
        lines: selectedLines,
        text: selectedLines.map(line => line.text).join('\n'),
    };
}

function sanitizeDoc(doc) {
    return {
        skill: doc.skill,
        title: doc.title,
        steps: doc.steps.map(step => ({
            id: step.id,
            text: step.text,
            codeRefs: (step.codeRefs || []).map(ref => ({
                label: ref.label || ref.symbol || ref.marker,
                file: ref.file,
                symbol: ref.symbol || undefined,
                marker: ref.marker || undefined,
            })),
        })),
    };
}

function normalizeRelativeFile(file = '') {
    const normalized = String(file || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized || normalized.includes('\0') || normalized.split('/').includes('..')) {
        throw new Error(`Invalid code reference file: ${file}`);
    }
    return normalized;
}

function findSymbolRange(source, symbol) {
    if (!symbol) {
        return null;
    }
    const escaped = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matchers = [
        new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${escaped}\\s*\\(`, 'm'),
        new RegExp(`(?:^|\\n)\\s*(?:async\\s+)?${escaped}\\s*\\(`, 'm'),
    ];
    const match = matchers
        .map(matcher => matcher.exec(source))
        .filter(Boolean)
        .sort((left, right) => left.index - right.index)[0];
    if (!match) {
        return null;
    }
    const symbolStartIndex = source.indexOf(symbol, match.index);
    const openBrace = findFunctionBodyBrace(source, symbolStartIndex);
    if (openBrace < 0) {
        return null;
    }
    const closeBrace = findMatchingBrace(source, openBrace);
    if (closeBrace < 0) {
        return null;
    }
    return {
        startLine: lineNumberAt(source, symbolStartIndex),
        endLine: lineNumberAt(source, closeBrace),
    };
}

function findMarkerRange(source, marker) {
    if (!marker) {
        return null;
    }
    const lines = source.split(/\r?\n/);
    const startMarker = `algorithm-ref:start ${marker}`;
    const endMarker = `algorithm-ref:end ${marker}`;
    const startIndex = lines.findIndex(line => line.includes(startMarker));
    if (startIndex < 0) {
        return null;
    }
    const endIndex = lines.findIndex((line, index) => index > startIndex && line.includes(endMarker));
    if (endIndex < 0 || endIndex <= startIndex + 1) {
        return null;
    }
    return {
        startLine: startIndex + 2,
        endLine: endIndex,
    };
}

function findFunctionBodyBrace(source, functionStartIndex) {
    const openParen = source.indexOf('(', functionStartIndex);
    if (openParen < 0) {
        return -1;
    }
    let depth = 0;
    let mode = 'code';
    let inRegexCharacterClass = false;
    for (let index = openParen; index < source.length; index += 1) {
        const char = source[index];
        const next = source[index + 1];

        if (mode === 'line-comment') {
            if (char === '\n') {
                mode = 'code';
            }
            continue;
        }
        if (mode === 'block-comment') {
            if (char === '*' && next === '/') {
                mode = 'code';
                index += 1;
            }
            continue;
        }
        if (mode === 'single' || mode === 'double' || mode === 'template') {
            if (char === '\\') {
                index += 1;
                continue;
            }
            if ((mode === 'single' && char === "'") || (mode === 'double' && char === '"') || (mode === 'template' && char === '`')) {
                mode = 'code';
            }
            continue;
        }
        if (mode === 'regex') {
            if (char === '\\') {
                index += 1;
                continue;
            }
            if (char === '[') {
                inRegexCharacterClass = true;
                continue;
            }
            if (char === ']') {
                inRegexCharacterClass = false;
                continue;
            }
            if (char === '/' && !inRegexCharacterClass) {
                mode = 'code';
                inRegexCharacterClass = false;
            }
            continue;
        }

        if (char === '/' && next === '/') {
            mode = 'line-comment';
            index += 1;
            continue;
        }
        if (char === '/' && next === '*') {
            mode = 'block-comment';
            index += 1;
            continue;
        }
        if (char === '/' && isLikelyRegexLiteralStart(source, index)) {
            mode = 'regex';
            inRegexCharacterClass = false;
            continue;
        }
        if (char === "'") {
            mode = 'single';
            continue;
        }
        if (char === '"') {
            mode = 'double';
            continue;
        }
        if (char === '`') {
            mode = 'template';
            continue;
        }
        if (char === '(') {
            depth += 1;
        } else if (char === ')') {
            depth -= 1;
            if (depth === 0) {
                return source.indexOf('{', index);
            }
        }
    }
    return -1;
}

function findMatchingBrace(source, openBraceIndex) {
    let depth = 0;
    let mode = 'code';
    let inRegexCharacterClass = false;
    for (let index = openBraceIndex; index < source.length; index += 1) {
        const char = source[index];
        const next = source[index + 1];

        if (mode === 'line-comment') {
            if (char === '\n') {
                mode = 'code';
            }
            continue;
        }
        if (mode === 'block-comment') {
            if (char === '*' && next === '/') {
                mode = 'code';
                index += 1;
            }
            continue;
        }
        if (mode === 'single' || mode === 'double' || mode === 'template') {
            if (char === '\\') {
                index += 1;
                continue;
            }
            if ((mode === 'single' && char === "'") || (mode === 'double' && char === '"') || (mode === 'template' && char === '`')) {
                mode = 'code';
            }
            continue;
        }
        if (mode === 'regex') {
            if (char === '\\') {
                index += 1;
                continue;
            }
            if (char === '[') {
                inRegexCharacterClass = true;
                continue;
            }
            if (char === ']') {
                inRegexCharacterClass = false;
                continue;
            }
            if (char === '/' && !inRegexCharacterClass) {
                mode = 'code';
                inRegexCharacterClass = false;
            }
            continue;
        }

        if (char === '/' && next === '/') {
            mode = 'line-comment';
            index += 1;
            continue;
        }
        if (char === '/' && next === '*') {
            mode = 'block-comment';
            index += 1;
            continue;
        }
        if (char === '/' && isLikelyRegexLiteralStart(source, index)) {
            mode = 'regex';
            inRegexCharacterClass = false;
            continue;
        }
        if (char === "'") {
            mode = 'single';
            continue;
        }
        if (char === '"') {
            mode = 'double';
            continue;
        }
        if (char === '`') {
            mode = 'template';
            continue;
        }
        if (char === '{') {
            depth += 1;
        } else if (char === '}') {
            depth -= 1;
            if (depth === 0) {
                return index;
            }
        }
    }
    return -1;
}

function isLikelyRegexLiteralStart(source, slashIndex) {
    let index = slashIndex - 1;
    while (index >= 0 && /\s/.test(source[index])) {
        index -= 1;
    }
    if (index < 0) {
        return true;
    }
    const previous = source[index];
    if ('([{=,:;!&|?+-*~^<>'.includes(previous)) {
        return true;
    }
    const prefix = source.slice(Math.max(0, index - 8), index + 1).trim();
    return /\b(return|case|throw|yield|await)$/.test(prefix);
}

function lineNumberAt(source, index) {
    return source.slice(0, index).split(/\r?\n/).length;
}
