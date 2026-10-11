package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class PrimitivePathPlannerTest {
    @Test
    void exposesAllRequestedSkillsWithExactIntegerTenthCostsAndDescriptions() {
        assertEquals(List.of(
            PrimitivePathPlanner.Skill.DIG_UP,
            PrimitivePathPlanner.Skill.DIG_DOWN,
            PrimitivePathPlanner.Skill.DIG_DOWN_2X1,
            PrimitivePathPlanner.Skill.DIG_SIDE,
            PrimitivePathPlanner.Skill.DIG_STAIR_UP,
            PrimitivePathPlanner.Skill.DIG_STAIR_DOWN,
            PrimitivePathPlanner.Skill.DIG_45_SIDE,
            PrimitivePathPlanner.Skill.PLACE,
            PrimitivePathPlanner.Skill.RUN
        ), List.of(PrimitivePathPlanner.Skill.values()));
        assertEquals(List.of(20, 10, 20, 20, 40, 40, 40, 5, 1),
            List.of(PrimitivePathPlanner.Skill.values()).stream()
                .map(PrimitivePathPlanner.Skill::unitCostTenths).toList());
        assertTrue(List.of(PrimitivePathPlanner.Skill.values()).stream()
            .allMatch(skill -> !skill.description().isBlank()));
    }

    @Test
    void scoresEachSkillByItsOwnWorkUnitsIncludingZeroDisplacementPlacement() {
        BlockPos start = new BlockPos(0, 64, 0);
        var actions = List.of(
            action(PrimitivePathPlanner.Skill.RUN, start, start.east(7), 7),
            action(PrimitivePathPlanner.Skill.DIG_SIDE, start.east(7), start.east(9), 2),
            action(PrimitivePathPlanner.Skill.PLACE, start.east(9), start.east(9), 1)
        );

        assertEquals(52L, PrimitivePathPlanner.score(actions));
        assertEquals(5L, actions.getLast().costTenths());
    }

    @Test
    void simplifiedEstimatorIsTopKStableAndPreservesGenericPayload() {
        BlockPos start = new BlockPos(0, 64, 0);
        Object westPayload = new Object();
        PrimitivePathPlanner.Endpoint<Object> west = PrimitivePathPlanner.Endpoint.place(
            "west", new BlockPos(-1, 64, 0), 1, westPayload);
        PrimitivePathPlanner.Endpoint<Object> eastB = PrimitivePathPlanner.Endpoint.place(
            "east-b", new BlockPos(1, 64, 0), 1, "b");
        PrimitivePathPlanner.Endpoint<Object> eastA = PrimitivePathPlanner.Endpoint.place(
            "east-a", new BlockPos(1, 64, 0), 1, "a");

        var ranked = PrimitivePathPlanner.rankCandidates(
            PrimitivePathPlanner.TaskType.PLACE,
            start,
            List.of(eastB, west, eastA),
            2
        );

        assertEquals(List.of("west", "east-a"), ranked.stream()
            .map(candidate -> candidate.endpoint().key()).toList());
        assertEquals(List.of(6L, 6L), ranked.stream()
            .map(PrimitivePathPlanner.RankedEndpoint::estimatedCostTenths).toList());
        assertSame(westPayload, ranked.getFirst().endpoint().payload());
    }

    @Test
    void choosesCheapestSupportedRouteAndFallsThroughUnreachableCandidate() {
        BlockPos start = new BlockPos(0, 64, 0);
        var nearest = PrimitivePathPlanner.Endpoint.travel("nearest", start.east(), "unreachable");
        var longerActual = PrimitivePathPlanner.Endpoint.travel("longer-actual", start.east(2), "four steps");
        var fartherEstimate = PrimitivePathPlanner.Endpoint.travel("farther-estimate", start.east(3), "three steps");

        var selected = PrimitivePathPlanner.chooseBest(
            PrimitivePathPlanner.TaskType.TRAVEL,
            start,
            List.of(
                new PrimitivePathPlanner.RouteOption<>(fartherEstimate,
                    found(start,
                        walk(start, start.east()),
                        walk(start.east(), start.east(2)),
                        walk(start.east(2), fartherEstimate.feet()))),
                new PrimitivePathPlanner.RouteOption<>(nearest, failed()),
                new PrimitivePathPlanner.RouteOption<>(longerActual,
                    found(start,
                        walk(start, start.north()),
                        walk(start.north(), start.north().east()),
                        walk(start.north().east(), start.north().east(2)),
                        walk(start.north().east(2), longerActual.feet())))
            ),
            3
        ).orElseThrow();

        assertEquals("farther-estimate", selected.endpoint().key());
        assertEquals(3L, selected.scoreTenths());
        assertEquals("three steps", selected.endpoint().payload());
    }

    @Test
    void endpointTerminalActionIsIncludedAndPayloadIsCarriedWithoutRegeneration() {
        BlockPos feet = new BlockPos(4, 64, 9);
        InteractionContract payload = new InteractionContract(
            new BlockPos(5, 64, 9), new BlockPos(5, 63, 9), "UP", "center-top"
        );
        var endpoint = PrimitivePathPlanner.Endpoint.place("place-table", feet, 1, payload);

        var plan = PrimitivePathPlanner.chooseBest(
            PrimitivePathPlanner.TaskType.PLACE,
            feet,
            List.of(new PrimitivePathPlanner.RouteOption<>(endpoint, found(feet))),
            1
        ).orElseThrow();

        assertSame(payload, plan.endpoint().payload());
        assertEquals(1, plan.actions().size());
        assertEquals(PrimitivePathPlanner.Skill.PLACE, plan.actions().getFirst().skill());
        assertTrue(plan.actions().getFirst().terminal());
        assertEquals(5L, plan.scoreTenths());
    }

    @Test
    void compilesExistingMovesWithoutChangingTheVoxelMoveVocabulary() {
        BlockPos p0 = new BlockPos(0, 64, 0);
        BlockPos p1 = p0.east();
        BlockPos p2 = p1.east().up();
        BlockPos p3 = p2.east().down();
        BlockPos p4 = p3.east();
        BlockPos p5 = p4.east().south();
        BlockPos p6 = p5.east().up();
        BlockPos p7 = p6.east().down();
        var route = List.of(
            step(p0, VoxelRoutePlanner.Move.START, List.of(), List.of()),
            step(p1, VoxelRoutePlanner.Move.WALK, List.of(), List.of()),
            step(p2, VoxelRoutePlanner.Move.STEP_UP, List.of(), List.of()),
            step(p3, VoxelRoutePlanner.Move.DROP, List.of(), List.of()),
            step(p4, VoxelRoutePlanner.Move.DIG_HORIZONTAL, List.of(p4, p4.up()), List.of()),
            step(p5, VoxelRoutePlanner.Move.DIG_HORIZONTAL, List.of(p5, p5.up()), List.of()),
            step(p6, VoxelRoutePlanner.Move.DIG_UP, List.of(p6, p6.up()), List.of()),
            step(p7, VoxelRoutePlanner.Move.DIG_DOWN, List.of(p7, p7.up()), List.of())
        );

        var compiled = PrimitivePathPlanner.compile(route);

        assertTrue(compiled.supported(), compiled.reason());
        assertEquals(List.of(
            PrimitivePathPlanner.Skill.RUN,
            PrimitivePathPlanner.Skill.DIG_SIDE,
            PrimitivePathPlanner.Skill.DIG_45_SIDE,
            PrimitivePathPlanner.Skill.DIG_STAIR_UP,
            PrimitivePathPlanner.Skill.DIG_STAIR_DOWN
        ), compiled.actions().stream().map(PrimitivePathPlanner.Action::skill).toList());
        assertEquals(List.of(3, 1, 1, 1, 1), compiled.actions().stream()
            .map(PrimitivePathPlanner.Action::units).toList());
        assertEquals(3 + 20 + 40 + 40 + 40, compiled.scoreTenths());
    }

    @Test
    void recognizesTwoColumnDescentAsItsOwnSkill() {
        BlockPos start = new BlockPos(0, 64, 0);
        BlockPos destination = start.down();
        var compiled = PrimitivePathPlanner.compile(List.of(
            step(start, VoxelRoutePlanner.Move.START, List.of(), List.of()),
            step(destination, VoxelRoutePlanner.Move.DIG_DOWN,
                List.of(destination, destination.east()), List.of())
        ));

        assertTrue(compiled.supported());
        assertEquals(PrimitivePathPlanner.Skill.DIG_DOWN_2X1,
            compiled.actions().getFirst().skill());
        assertEquals(20L, compiled.scoreTenths());
    }

    @Test
    void flagsMovementWithoutAV1MuscleMemoryInsteadOfRelabelingIt() {
        BlockPos start = new BlockPos(0, 64, 0);
        var swim = PrimitivePathPlanner.compile(List.of(
            step(start, VoxelRoutePlanner.Move.START, List.of(), List.of()),
            step(start.east(), VoxelRoutePlanner.Move.SWIM, List.of(), List.of())
        ));
        var sprintJump = PrimitivePathPlanner.compile(List.of(
            step(start, VoxelRoutePlanner.Move.START, List.of(), List.of()),
            step(start.east(3), VoxelRoutePlanner.Move.SPRINT_JUMP, List.of(), List.of())
        ));
        var longDrop = PrimitivePathPlanner.compile(List.of(
            step(start, VoxelRoutePlanner.Move.START, List.of(), List.of()),
            step(start.east().down(3), VoxelRoutePlanner.Move.DROP, List.of(), List.of())
        ));
        var bridge = PrimitivePathPlanner.compile(List.of(
            step(start, VoxelRoutePlanner.Move.START, List.of(), List.of()),
            step(start.east(), VoxelRoutePlanner.Move.SLOW_BRIDGE,
                List.of(), List.of(start.east().down()))
        ));

        assertFalse(swim.supported());
        assertTrue(swim.reason().contains("SWIM"));
        assertFalse(sprintJump.supported());
        assertTrue(sprintJump.reason().contains("SPRINT_JUMP"));
        assertFalse(longDrop.supported());
        assertTrue(longDrop.reason().contains("DROP"));
        assertFalse(bridge.supported());
        assertTrue(bridge.reason().contains("SLOW_BRIDGE"));
    }

    @Test
    void pricesAStarEdgesWithTheSameDeterministicMacroCosts() {
        BlockPos start = new BlockPos(0, 64, 0);
        assertEquals(1L, PrimitivePathPlanner.transitionCostTenths(
            start, start.east(), VoxelRoutePlanner.Move.WALK, List.of(), List.of()));
        assertEquals(20L, PrimitivePathPlanner.transitionCostTenths(
            start, start.east(), VoxelRoutePlanner.Move.DIG_HORIZONTAL,
            List.of(start.east(), start.east().up()), List.of()));
        assertEquals(-1L, PrimitivePathPlanner.transitionCostTenths(
            start, start.east().up(), VoxelRoutePlanner.Move.DIG_UP,
            List.of(start.east().up()), List.of(start.east())));
        assertEquals(-1L, PrimitivePathPlanner.transitionCostTenths(
            start, start.east(), VoxelRoutePlanner.Move.SWIM, List.of(), List.of()));
        assertEquals(1L, PrimitivePathPlanner.transitionCostTenths(
            start, start.east().down(), VoxelRoutePlanner.Move.DROP, List.of(), List.of()));
        assertEquals(-1L, PrimitivePathPlanner.transitionCostTenths(
            start, start.east().down(3), VoxelRoutePlanner.Move.DROP, List.of(), List.of()));
    }

    @Test
    void optInTerrainUsesExactPrimitiveCostsAndZeroHeuristic() {
        CostTerrain base = flatGround(0, 1, 0, 0);
        VoxelRoutePlanner.Terrain terrain = PrimitivePathPlanner.primitiveCostTerrain(base);
        BlockPos start = new BlockPos(0, 64, 0);
        BlockPos cardinal = start.east();

        assertEquals(0.1, edgeCost(terrain, start, cardinal,
            VoxelRoutePlanner.Move.WALK, List.of(), List.of()), 0.00001);
        assertEquals(2.0, edgeCost(terrain, start, cardinal,
            VoxelRoutePlanner.Move.DIG_HORIZONTAL, List.of(cardinal, cardinal.up()), List.of()), 0.00001);
        assertEquals(4.0, edgeCost(terrain, start, cardinal.south(),
            VoxelRoutePlanner.Move.DIG_HORIZONTAL,
            List.of(cardinal.south(), cardinal.south().up()), List.of()), 0.00001);
        assertEquals(2.0, edgeCost(terrain, start, start.up(),
            VoxelRoutePlanner.Move.DIG_UP, List.of(start.up(2)), List.of()), 0.00001);
        assertEquals(4.0, edgeCost(terrain, start, cardinal.up(),
            VoxelRoutePlanner.Move.DIG_UP, List.of(cardinal.up(), cardinal.up(2)), List.of()), 0.00001);
        assertEquals(1.0, edgeCost(terrain, start, start.down(),
            VoxelRoutePlanner.Move.DIG_DOWN, List.of(start.down()), List.of()), 0.00001);
        assertEquals(2.0, edgeCost(terrain, start, start.down(),
            VoxelRoutePlanner.Move.DIG_DOWN, List.of(start.down(), start.east().down()), List.of()), 0.00001);
        assertEquals(4.0, edgeCost(terrain, start, cardinal.down(),
            VoxelRoutePlanner.Move.DIG_DOWN, List.of(cardinal.down()), List.of()), 0.00001);
        assertTrue(Double.isInfinite(edgeCost(terrain, start, cardinal,
            VoxelRoutePlanner.Move.SLOW_BRIDGE, List.of(), List.of(cardinal.down()))));
        assertTrue(Double.isInfinite(edgeCost(terrain, start, cardinal,
            VoxelRoutePlanner.Move.DIG_HORIZONTAL,
            List.of(cardinal, cardinal.up()), List.of(cardinal.down()))));

        assertTrue(Double.isInfinite(edgeCost(terrain, start, cardinal,
            VoxelRoutePlanner.Move.SWIM, List.of(), List.of())));
        assertTrue(Double.isInfinite(edgeCost(terrain, start, start.east(3),
            VoxelRoutePlanner.Move.SPRINT_JUMP, List.of(), List.of())));
        assertFalse(terrain.isSwimmable(cardinal));
        assertFalse(terrain.allowSprintJump());
        assertEquals(0.1, terrain.routeHeuristic(start, List.of(cardinal)));
        assertEquals("primitive-muscle-v1:test", terrain.routeCostProfile());
    }

    @Test
    void optInAStarChoosesLongDryRouteWhenItCostsLessThanOneDig() {
        CostTerrain base = flatGround(0, 2, 0, 1);
        BlockPos start = new BlockPos(0, 64, 0);
        BlockPos obstruction = new BlockPos(1, 64, 0);
        BlockPos goal = new BlockPos(2, 64, 0);
        base.solid.add(obstruction);
        base.solid.add(obstruction.up());
        base.breakable.put(obstruction, 0.01);
        base.breakable.put(obstruction.up(), 0.01);

        VoxelRoutePlanner.Result legacy = VoxelRoutePlanner.findRoute(
            base, start, goal, 100, 5, 3
        );
        VoxelRoutePlanner.Result primitive = VoxelRoutePlanner.findRoute(
            PrimitivePathPlanner.primitiveCostTerrain(base), start, goal, 100, 5, 3
        );

        assertTrue(legacy.found(), legacy.reason());
        assertEquals(VoxelRoutePlanner.Move.DIG_HORIZONTAL, legacy.steps().get(1).move());
        assertTrue(primitive.found(), primitive.reason());
        assertTrue(primitive.steps().stream().skip(1)
            .allMatch(step -> step.move() == VoxelRoutePlanner.Move.WALK));
        assertEquals(0.4, primitive.cost(), 0.00001);
    }

    @Test
    void estimatorDoesNotPriceDeepVerticalTravelAsRunning() {
        BlockPos start = new BlockPos(966, 71, 1220);
        BlockPos deepWaterStance = new BlockPos(976, 50, 1224);
        BlockPos surfaceWaterStance = new BlockPos(1026, 71, 1220);

        assertTrue(PrimitivePathPlanner.estimateTravelCostTenths(start, surfaceWaterStance)
            < PrimitivePathPlanner.estimateTravelCostTenths(start, deepWaterStance));
        assertEquals(60, PrimitivePathPlanner.estimateTravelCostTenths(start, surfaceWaterStance));
        assertEquals(206, PrimitivePathPlanner.estimateTravelCostTenths(start, deepWaterStance));
    }

    @Test
    void surfaceRunHeuristicAvoidsExpandingTheWholeCheapRunDisk() {
        CostTerrain base = flatGround(-2, 30, -15, 15);
        BlockPos start = new BlockPos(0, 64, 0);
        BlockPos goal = new BlockPos(30, 64, 0);

        VoxelRoutePlanner.Result result = VoxelRoutePlanner.findRoute(
            PrimitivePathPlanner.primitiveCostTerrain(base), start, goal, 2_048, 48, 8);

        assertTrue(result.found(), result.reason());
        assertTrue(result.expanded() < 100,
            "surface RUN should stay directed, expanded=" + result.expanded());
        assertEquals(3.0, result.cost(), 0.00001);
    }

    @Test
    void chooserFallsThroughUnsupportedCandidateRoute() {
        BlockPos start = new BlockPos(0, 64, 0);
        var water = PrimitivePathPlanner.Endpoint.travel("water", start.east(), "water");
        var dry = PrimitivePathPlanner.Endpoint.travel("dry", start.east(2), "dry");
        var selected = PrimitivePathPlanner.chooseBest(
            PrimitivePathPlanner.TaskType.TRAVEL,
            start,
            List.of(
                new PrimitivePathPlanner.RouteOption<>(water, found(start,
                    step(water.feet(), VoxelRoutePlanner.Move.SWIM, List.of(), List.of()))),
                new PrimitivePathPlanner.RouteOption<>(dry, found(start, walk(start, dry.feet())))
            ),
            2
        ).orElseThrow();

        assertEquals("dry", selected.endpoint().key());
    }

    @Test
    void taskTypeRejectsIncompleteEndpointContracts() {
        BlockPos feet = new BlockPos(0, 64, 0);
        var travel = PrimitivePathPlanner.Endpoint.travel("travel", feet, "payload");
        var place = PrimitivePathPlanner.Endpoint.place("place", feet, 1, "payload");

        assertThrows(IllegalArgumentException.class, () -> PrimitivePathPlanner.rankCandidates(
            PrimitivePathPlanner.TaskType.PLACE, feet, List.of(travel), 1));
        assertThrows(IllegalArgumentException.class, () -> PrimitivePathPlanner.rankCandidates(
            PrimitivePathPlanner.TaskType.BREAK, feet, List.of(place), 1));
    }

    private static PrimitivePathPlanner.Action action(
        PrimitivePathPlanner.Skill skill,
        BlockPos start,
        BlockPos end,
        int units
    ) {
        return new PrimitivePathPlanner.Action(skill, start, end, units, false, List.of());
    }

    private static VoxelRoutePlanner.RouteStep walk(BlockPos ignoredStart, BlockPos end) {
        return step(end, VoxelRoutePlanner.Move.WALK, List.of(), List.of());
    }

    private static VoxelRoutePlanner.RouteStep step(
        BlockPos feet,
        VoxelRoutePlanner.Move move,
        List<BlockPos> breaks,
        List<BlockPos> placements
    ) {
        return new VoxelRoutePlanner.RouteStep(feet, move, breaks, placements);
    }

    private static double edgeCost(
        VoxelRoutePlanner.Terrain terrain,
        BlockPos from,
        BlockPos to,
        VoxelRoutePlanner.Move move,
        List<BlockPos> breaks,
        List<BlockPos> placements
    ) {
        return terrain.transitionCost(from, to, move, breaks, placements, 99.0);
    }

    private static CostTerrain flatGround(int minX, int maxX, int minZ, int maxZ) {
        CostTerrain terrain = new CostTerrain();
        for (int x = minX; x <= maxX; x++) {
            for (int z = minZ; z <= maxZ; z++) {
                terrain.solid.add(new BlockPos(x, 63, z));
            }
        }
        return terrain;
    }

    private static VoxelRoutePlanner.Result found(
        BlockPos start,
        VoxelRoutePlanner.RouteStep... remainder
    ) {
        List<VoxelRoutePlanner.RouteStep> steps = new ArrayList<>();
        steps.add(step(start, VoxelRoutePlanner.Move.START, List.of(), List.of()));
        steps.addAll(List.of(remainder));
        return new VoxelRoutePlanner.Result(
            VoxelRoutePlanner.Status.FOUND, steps, 1, 0.0, "test route"
        );
    }

    private static VoxelRoutePlanner.Result failed() {
        return new VoxelRoutePlanner.Result(
            VoxelRoutePlanner.Status.NO_ROUTE,
            List.of(),
            1,
            Double.POSITIVE_INFINITY,
            "test no route"
        );
    }

    private record InteractionContract(
        BlockPos target,
        BlockPos clickedSupport,
        String face,
        String aim
    ) {
    }

    private static final class CostTerrain implements VoxelRoutePlanner.Terrain {
        private final Set<BlockPos> solid = new HashSet<>();
        private final Map<BlockPos, Double> breakable = new HashMap<>();

        @Override public boolean isPassable(BlockPos pos) { return !solid.contains(pos); }
        @Override public boolean hasSupport(BlockPos pos) { return solid.contains(pos); }
        @Override public double breakCost(BlockPos pos) {
            return breakable.getOrDefault(pos, Double.POSITIVE_INFINITY);
        }
        @Override public String routeCostProfile() { return "test"; }
    }
}
