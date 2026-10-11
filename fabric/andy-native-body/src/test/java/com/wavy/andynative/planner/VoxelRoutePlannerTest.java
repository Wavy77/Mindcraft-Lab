package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class VoxelRoutePlannerTest {
    @Test void skippedFilterSearchesDestinationThatDefaultFilterRejects() {
        GridTerrain terrain = flatGround(0, 3, 0, 0, 63);
        BlockPos start = new BlockPos(0, 64, 0), goal = new BlockPos(5, 64, 0);
        var filtered = VoxelRoutePlanner.startSearch(terrain, start, java.util.List.of(goal), 100, 7, 4, null);
        assertEquals(VoxelRoutePlanner.Status.INVALID_GOAL, filtered.advance(100, Long.MAX_VALUE).status());
        assertEquals(0, filtered.expanded());

        var unfiltered = VoxelRoutePlanner.startSearch(terrain, start, java.util.List.of(goal), 100, 7, 4,
            null, DestinationFilter.Mode.SKIP);
        assertEquals(VoxelRoutePlanner.Status.SEARCHING, unfiltered.advance(0, Long.MAX_VALUE).status());
        VoxelRoutePlanner.Result result;
        do { result = unfiltered.advance(1, Long.MAX_VALUE); }
        while (result.status() == VoxelRoutePlanner.Status.SEARCHING);
        assertEquals(VoxelRoutePlanner.Status.NO_ROUTE, result.status());
        assertTrue(result.expanded() > 0);
        assertTrue(result.steps().isEmpty());
    }

    @Test void skippedFilterDoesNotAllowMiningUnbreakableDestination() {
        GridTerrain terrain = flatGround(0, 2, 0, 0, 63);
        BlockPos start = new BlockPos(0, 64, 0), goal = new BlockPos(1, 64, 0);
        terrain.solid.add(goal);
        terrain.solid.add(goal.up());
        var search = VoxelRoutePlanner.startSearch(terrain, start, java.util.List.of(goal), 100, 4, 4,
            null, DestinationFilter.Mode.SKIP);
        var result = search.advance(100, Long.MAX_VALUE);
        assertEquals(VoxelRoutePlanner.Status.NO_ROUTE, result.status());
        assertTrue(result.expanded() > 0);
        assertTrue(result.steps().isEmpty());
    }

    @Test void skippedFilterPreservesValidRoutesAndStartValidation() {
        GridTerrain terrain = flatGround(0, 5, 0, 0, 63);
        BlockPos start = new BlockPos(0, 64, 0), goal = new BlockPos(5, 64, 0);
        var expected = VoxelRoutePlanner.findRoute(terrain, start, goal, 100, 7, 4);
        var unfiltered = VoxelRoutePlanner.startSearch(terrain, start, java.util.List.of(goal), 100, 7, 4,
            null, DestinationFilter.Mode.SKIP).advance(100, Long.MAX_VALUE);
        assertTrue(unfiltered.found(), unfiltered.reason());
        assertEquals(expected.steps(), unfiltered.steps());
        assertEquals(expected.cost(), unfiltered.cost());
        var invalidStart = VoxelRoutePlanner.startSearch(terrain, start.up(10), java.util.List.of(goal), 100, 7, 4,
            null, DestinationFilter.Mode.SKIP).advance(100, Long.MAX_VALUE);
        assertEquals(VoxelRoutePlanner.Status.INVALID_START, invalidStart.status());
    }

    @Test void plansSameColumnDigDownAndCommitsOnlyOneLayer() {
        GridTerrain terrain = new GridTerrain();
        BlockPos start = new BlockPos(0, 64, 0);
        for (int depth = 1; depth <= 4; depth++) {
            terrain.solid.add(start.down(depth));
            if (depth <= 3) terrain.breakable.put(start.down(depth), 2.0);
        }
        var route = VoxelRoutePlanner.findRoute(terrain, start, start.down(3), 100, 0, 4);
        assertTrue(route.found(), route.reason());
        assertEquals(9.0, route.cost(), 0.00001);
        assertEquals(4, route.steps().size());
        for (int i = 1; i <= 3; i++) {
            var step = route.steps().get(i);
            assertEquals(start.down(i), step.feet());
            assertEquals(VoxelRoutePlanner.Move.DIG_DOWN, step.move());
            assertEquals(java.util.List.of(start.down(i)), step.blocksToBreak());
            assertTrue(NativeMotorPlanner.isStraightDownStep(route.steps().get(i - 1).feet(), step));
        }
        assertEquals(route.steps().subList(0, 2), VoxelRoutePlanner.executablePrefix(route.steps()));
        var compiled = PrimitivePathPlanner.compile(route.steps());
        assertTrue(compiled.supported());
        assertEquals(30, compiled.scoreTenths());
    }

    @Test void straightDigDownRequiresBreakPermissionAndKnownLanding() {
        GridTerrain terrain = new GridTerrain();
        BlockPos start = new BlockPos(0, 64, 0);
        terrain.solid.add(start.down());
        terrain.solid.add(start.down(2));
        assertTrue(!VoxelRoutePlanner.findRoute(terrain, start, start.down(), 100, 0, 4).found());
        terrain.breakable.put(start.down(), 1.0);
        assertTrue(VoxelRoutePlanner.findRoute(terrain, start, start.down(), 100, 0, 4).found());
        terrain.solid.remove(start.down(2));
        assertTrue(!VoxelRoutePlanner.findRoute(terrain, start, start.down(), 100, 0, 4).found());
        terrain.swimmable.add(start.down(2));
        assertTrue(!VoxelRoutePlanner.findRoute(terrain, start, start.down(), 100, 0, 4).found());
    }

    @Test void slicedSearchMatchesUninterruptedSearchAndRespectsAllowance() {
        GridTerrain terrain = flatGround(-2, 20, -2, 20, 63);
        BlockPos start = new BlockPos(0, 64, 0), goal = new BlockPos(15, 64, 15);
        var expected = VoxelRoutePlanner.findRoute(terrain, start, goal, 1000, 24, 4);
        var search = VoxelRoutePlanner.startSearch(terrain, start, java.util.List.of(goal), 1000, 24, 4, null);
        assertEquals(VoxelRoutePlanner.Status.SEARCHING, search.advance(10, 0).status());
        assertEquals(0, search.expanded());
        VoxelRoutePlanner.Result result;
        int calls = 0;
        do {
            int before = search.expanded();
            result = search.advance(2, Long.MAX_VALUE);
            assertTrue(search.expanded() - before <= 2);
            assertTrue(++calls < 1000);
        } while (result.status() == VoxelRoutePlanner.Status.SEARCHING);
        assertEquals(expected.cost(), result.cost(), 0.00001);
        assertEquals(expected.steps(), result.steps());
    }

    @Test void expiredBudgetIsTerminalAndDistinctFromNoRoute() {
        var search = VoxelRoutePlanner.startSearch(flatGround(0, 10, 0, 10, 63),
            new BlockPos(0, 64, 0), java.util.List.of(new BlockPos(10, 64, 10)), 1000, 15, 4, null);
        assertEquals(VoxelRoutePlanner.Status.SEARCH_LIMIT, search.stopAtBudget().status());
        assertEquals(VoxelRoutePlanner.Status.SEARCH_LIMIT, search.advance(100, Long.MAX_VALUE).status());
    }

    @Test void executionStopsAtFirstTerrainEditRatherThanCommittingPredictedWorld() {
        var start = new VoxelRoutePlanner.RouteStep(BlockPos.ORIGIN, VoxelRoutePlanner.Move.START, java.util.List.of(), java.util.List.of());
        var dig = new VoxelRoutePlanner.RouteStep(BlockPos.ORIGIN.east(), VoxelRoutePlanner.Move.DIG_HORIZONTAL,
            java.util.List.of(BlockPos.ORIGIN.east()), java.util.List.of());
        var later = new VoxelRoutePlanner.RouteStep(BlockPos.ORIGIN.east(2), VoxelRoutePlanner.Move.WALK, java.util.List.of(), java.util.List.of());
        assertEquals(java.util.List.of(start, dig), VoxelRoutePlanner.executablePrefix(java.util.List.of(start, dig, later)));
        assertEquals(java.util.List.of(start, later), VoxelRoutePlanner.executablePrefix(java.util.List.of(start, later)));
    }

    @Test void waterReplacingBrokenCellIsASwimRouteNotAnotherMiningJob() {
        GridTerrain terrain = flatGround(0, 2, 0, 0, 63);
        BlockPos water = new BlockPos(1, 64, 0);
        terrain.swimmable.add(water);
        terrain.solid.add(water.up());
        var result = VoxelRoutePlanner.findRoute(terrain, new BlockPos(0, 64, 0), water);
        assertTrue(result.found(), result.reason());
        assertEquals(VoxelRoutePlanner.Move.SWIM, result.steps().getLast().move());
        assertTrue(result.steps().stream().allMatch(step -> step.blocksToBreak().isEmpty()));
    }

    @Test
    void fallingTowerUsesSupportPlacedEarlierInTheSameRoute() {
        VoxelRoutePlanner.Terrain terrain = new VoxelRoutePlanner.Terrain() {
            public boolean isPassable(BlockPos p) { return p.getY() >= 64; }
            public boolean hasSupport(BlockPos p) { return p.equals(new BlockPos(0, 63, 0)); }
            public double breakCost(BlockPos p) { return Double.POSITIVE_INFINITY; }
            public int availablePlacementBlocks() { return 3; }
            public double placementCost(BlockPos p) { return placementCost(p, hasSupport(p.down())); }
            public double placementCost(BlockPos p, boolean supported) {
                return supported && p.getX() == 0 && p.getZ() == 0 ? 1 : Double.POSITIVE_INFINITY;
            }
        };
        var result = VoxelRoutePlanner.findRoute(terrain, new BlockPos(0, 64, 0), new BlockPos(0, 67, 0), 100, 2, 6);
        assertTrue(result.found(), result.reason());
        assertEquals(3, result.steps().stream().filter(s -> s.move() == VoxelRoutePlanner.Move.PLACE_UP).count());
    }
    @Test
    void interactionSearchTradesTravelAgainstUnderwaterWorkRatherThanRejectingIt() {
        GridTerrain terrain = flatGround(0, 5, 0, 0, 63);
        BlockPos start = new BlockPos(0, 64, 0);
        BlockPos dry = new BlockPos(4, 64, 0);
        VoxelRoutePlanner.InteractionGoal goal = new VoxelRoutePlanner.InteractionGoal() {
            public double lowerBound(BlockPos feet) { return 0; }
            public double cost(BlockPos feet, VoxelRoutePlanner.Terrain projected, VoxelRoutePlanner.Edits edits) {
                return feet.equals(start) ? 40 : feet.equals(dry) ? 1 : Double.POSITIVE_INFINITY;
            }
        };
        var result = VoxelRoutePlanner.findInteractionRoute(terrain, start, java.util.List.of(dry), goal);
        assertTrue(result.found(), result.reason());
        assertEquals(dry, result.steps().getLast().feet());
        assertEquals(5, result.cost(), 0.0001);

        terrain.solid.remove(dry.down());
        var fallback = VoxelRoutePlanner.findInteractionRoute(terrain, start, java.util.List.of(dry), goal);
        assertTrue(fallback.found(), fallback.reason());
        assertEquals(start, fallback.steps().getLast().feet());
        assertEquals(40, fallback.cost(), 0.0001);
    }

    @Test
    void interactionGoalSeesExcavatedTerrain() {
        GridTerrain terrain = flatGround(0, 1, 0, 0, 63);
        BlockPos goal = new BlockPos(1, 64, 0);
        terrain.solid.add(goal);
        terrain.solid.add(goal.up());
        terrain.breakable.put(goal, 1.0);
        terrain.breakable.put(goal.up(), 1.0);
        var result = VoxelRoutePlanner.findInteractionRoute(terrain, new BlockPos(0, 64, 0),
            java.util.List.of(goal), new VoxelRoutePlanner.InteractionGoal() {
                public double lowerBound(BlockPos feet) { return 0; }
                public double cost(BlockPos feet, VoxelRoutePlanner.Terrain projected, VoxelRoutePlanner.Edits edits) {
                    return feet.equals(goal) && projected.isPassable(goal) && projected.isPassable(goal.up())
                        && edits.removed().contains(goal) ? 0 : Double.POSITIVE_INFINITY;
                }
            });
        assertTrue(result.found(), result.reason());
        assertTrue(result.steps().stream().anyMatch(step -> step.blocksToBreak().contains(goal)));
    }

    @Test
    void projectedTerrainTracksRemovedSupportAndPlacedObstacles() {
        GridTerrain terrain = flatGround(0, 1, 0, 0, 63);
        BlockPos removed = new BlockPos(0, 63, 0);
        BlockPos placed = new BlockPos(1, 64, 0);
        var projected = VoxelRoutePlanner.projected(terrain,
            new VoxelRoutePlanner.Edits(Set.of(removed), Set.of(placed)));
        assertTrue(projected.isPassable(removed));
        assertTrue(!projected.hasSupport(removed));
        assertTrue(!projected.isPassable(placed));
        assertTrue(projected.hasSupport(placed));
        assertTrue(terrain.hasSupport(removed));
        assertTrue(terrain.isPassable(placed));
    }

    @Test
    void interactionGoalCanBeCreatedByScaffoldPlacement() {
        GridTerrain terrain = flatGround(0, 0, 0, 0, 63);
        BlockPos goal = new BlockPos(1, 64, 0);
        terrain.placeable.add(goal.down());
        terrain.placementBlocks = 1;
        var result = VoxelRoutePlanner.findInteractionRoute(terrain, new BlockPos(0, 64, 0),
            java.util.List.of(goal), new VoxelRoutePlanner.InteractionGoal() {
                public double lowerBound(BlockPos feet) { return 0; }
                public double cost(BlockPos feet, VoxelRoutePlanner.Terrain projected, VoxelRoutePlanner.Edits edits) {
                    return feet.equals(goal) && projected.hasSupport(goal.down())
                        && edits.placed().contains(goal.down()) ? 0 : Double.POSITIVE_INFINITY;
                }
            });
        assertTrue(result.found(), result.reason());
        assertTrue(result.steps().stream().anyMatch(step -> step.blocksToPlace().contains(goal.down())));
    }

    @Test
    void constructsFinalStanceByClearingBodyThenPlacingSupport() {
        GridTerrain terrain = new GridTerrain();
        BlockPos start = new BlockPos(0, 64, 0);
        BlockPos goal = new BlockPos(1, 64, 0);
        terrain.solid.add(start.down());
        terrain.solid.add(goal);
        terrain.solid.add(goal.up());
        terrain.breakable.put(goal, 1.0);
        terrain.breakable.put(goal.up(), 1.0);
        terrain.placeable.add(goal.down());
        terrain.placementBlocks = 1;

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            start,
            goal,
            100,
            4,
            3
        );

        assertTrue(route.found(), route.reason());
        VoxelRoutePlanner.RouteStep finalStep = route.steps().getLast();
        assertEquals(VoxelRoutePlanner.Move.DIG_HORIZONTAL, finalStep.move());
        assertEquals(Set.of(goal, goal.up()), Set.copyOf(finalStep.blocksToBreak()));
        assertEquals(java.util.List.of(goal.down()), finalStep.blocksToPlace());
        assertEquals(route.steps(), VoxelRoutePlanner.executablePrefix(route.steps()));
    }

    @Test
    void findsCardinalFlatGroundRoute() {
        GridTerrain terrain = flatGround(-2, 6, -2, 2, 63);
        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(4, 64, 0)
        );

        assertTrue(route.found(), route.reason());
        assertEquals(new BlockPos(4, 64, 0), route.steps().getLast().feet());
        assertTrue(route.steps().stream().skip(1).allMatch(step -> step.move() == VoxelRoutePlanner.Move.WALK));
    }

    @Test
    void findsCheapestReachableMemberOfPickupGoalRegionWithOneSearch() {
        GridTerrain terrain = flatGround(-1, 8, -1, 1, 63);

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRouteToAny(
            terrain,
            new BlockPos(0, 64, 0),
            java.util.List.of(new BlockPos(7, 64, 0), new BlockPos(2, 64, 0)),
            500,
            10,
            4
        );

        assertTrue(route.found(), route.reason());
        assertEquals(new BlockPos(2, 64, 0), route.steps().getLast().feet());
        assertEquals(2.0, route.cost(), 0.0001);
    }

    @Test
    void pickupCanClearAdjacentHeadBlockWithoutBreakingTheProtectedItemVoxel() {
        GridTerrain terrain = flatGround(0, 2, 0, 0, 63);
        BlockPos itemVoxel = new BlockPos(2, 64, 0);
        BlockPos adjacentFeet = new BlockPos(1, 64, 0);
        BlockPos headObstruction = adjacentFeet.up();
        terrain.solid.add(itemVoxel);
        terrain.solid.add(headObstruction);
        terrain.breakable.put(headObstruction, 1.0);

        var route = VoxelRoutePlanner.findRouteToAny(terrain, new BlockPos(0, 64, 0),
            java.util.List.of(adjacentFeet));
        assertTrue(route.found(), route.reason());
        assertEquals(adjacentFeet, route.steps().getLast().feet());
        assertTrue(route.steps().stream().anyMatch(step -> step.blocksToBreak().contains(headObstruction)));
        assertTrue(route.steps().stream().noneMatch(step -> step.blocksToBreak().contains(itemVoxel)));
    }

    @Test
    void plansOneBlockStepAndSafeDrop() {
        GridTerrain terrain = flatGround(-1, 4, -1, 1, 63);
        terrain.solid.add(new BlockPos(1, 64, 0));
        terrain.solid.add(new BlockPos(2, 64, 0));

        VoxelRoutePlanner.Result up = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(2, 65, 0)
        );
        VoxelRoutePlanner.Result down = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(2, 65, 0),
            new BlockPos(3, 64, 0)
        );

        assertTrue(up.found(), up.reason());
        assertTrue(up.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.STEP_UP));
        assertTrue(down.found(), down.reason());
        assertTrue(down.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.DROP));
    }

    @Test
    void choosesConservativeDigTransitionsForTunnelAndDescent() {
        GridTerrain terrain = flatGround(-1, 4, -1, 1, 61);
        for (int x = -1; x <= 4; x++) {
            terrain.solid.add(new BlockPos(x, 62, 0));
            terrain.solid.add(new BlockPos(x, 63, 0));
        }
        terrain.breakable.put(new BlockPos(1, 63, 0), 0.1);
        terrain.breakable.put(new BlockPos(1, 64, 0), 0.1);
        terrain.solid.addAll(terrain.breakable.keySet());
        terrain.solid.remove(new BlockPos(2, 63, 0));
        terrain.solid.add(new BlockPos(2, 64, 0));
        terrain.breakable.put(new BlockPos(2, 64, 0), 0.1);
        terrain.solid.add(new BlockPos(2, 65, 0));
        terrain.solid.remove(new BlockPos(3, 63, 0));
        for (int x = -4; x <= 6; x++) {
            for (int z : new int[] { -1, 1 }) {
                terrain.solid.add(new BlockPos(x, 64, z));
                terrain.solid.add(new BlockPos(x, 65, z));
            }
        }

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(3, 63, 0)
        );

        assertTrue(route.found(), route.reason());
        assertTrue(route.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.DIG_DOWN));
        assertTrue(route.steps().stream().mapToInt(step -> step.blocksToBreak().size()).sum() >= 2);
    }

    @Test
    void clearsTheCompleteSweptVolumeBeforeDescendingIntoATunnel() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(0, 3, 0));
        terrain.solid.add(new BlockPos(1, 2, 0));
        for (BlockPos block : Set.of(
            new BlockPos(1, 5, 0),
            new BlockPos(1, 4, 0),
            new BlockPos(1, 3, 0)
        )) {
            terrain.solid.add(block);
            terrain.breakable.put(block, 1.0);
        }

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 4, 0),
            new BlockPos(1, 3, 0),
            100,
            2,
            3
        );

        assertTrue(route.found(), route.reason());
        VoxelRoutePlanner.RouteStep descent = route.steps().stream()
            .filter(step -> step.move() == VoxelRoutePlanner.Move.DIG_DOWN)
            .findFirst()
            .orElseThrow();
        assertEquals(
            java.util.List.of(
                new BlockPos(1, 5, 0),
                new BlockPos(1, 4, 0),
                new BlockPos(1, 3, 0)
            ),
            descent.blocksToBreak()
        );
    }

    @Test
    void plansHorizontalTunnelThroughSafeBreakableBlocks() {
        GridTerrain terrain = flatGround(-2, 4, -2, 2, 63);
        for (BlockPos block : Set.of(new BlockPos(1, 65, 0))) {
            terrain.solid.add(block);
            terrain.breakable.put(block, 5.0);
        }
        for (int x = -2; x <= 4; x++) {
            for (int z : new int[] { -1, 1 }) {
                terrain.solid.add(new BlockPos(x, 64, z));
                terrain.solid.add(new BlockPos(x, 65, z));
            }
        }

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(2, 64, 0)
        );

        assertTrue(route.found(), route.reason());
        assertTrue(route.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.DIG_HORIZONTAL));
    }

    @Test
    void excavatesAnAscendingStairWithoutBreakingItsSupport() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(0, 63, 0));
        terrain.solid.add(new BlockPos(1, 64, 0));
        terrain.solid.add(new BlockPos(2, 64, 0));
        for (BlockPos block : Set.of(new BlockPos(1, 65, 0), new BlockPos(1, 66, 0))) {
            terrain.solid.add(block);
            terrain.breakable.put(block, 2.0);
        }

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(2, 65, 0),
            2_000,
            4,
            4
        );

        assertTrue(route.found(), route.reason());
        VoxelRoutePlanner.RouteStep stair = route.steps().stream()
            .filter(step -> step.move() == VoxelRoutePlanner.Move.DIG_UP)
            .findFirst()
            .orElseThrow();
        assertEquals(new BlockPos(1, 65, 0), stair.feet());
        assertTrue(!stair.blocksToBreak().contains(new BlockPos(1, 64, 0)));
    }

    @Test
    void refusesUnbreakableSealedGoal() {
        GridTerrain terrain = flatGround(-1, 3, -1, 1, 63);
        terrain.solid.add(new BlockPos(1, 64, 0));
        terrain.solid.add(new BlockPos(1, 65, 0));

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(2, 64, 0),
            2_000,
            3,
            3
        );

        assertTrue(route.found(), "A* should route around a bounded wall: " + route.reason());
        assertTrue(route.steps().stream().noneMatch(step -> step.feet().equals(new BlockPos(1, 64, 0))));
    }

    @Test
    void permitsHealthBoundedDropBeyondConservativeDefault() {
        GridTerrain conservative = new GridTerrain();
        conservative.solid.add(new BlockPos(0, 69, 0));
        conservative.solid.add(new BlockPos(1, 64, 0));
        VoxelRoutePlanner.Result refused = VoxelRoutePlanner.findRoute(
            conservative,
            new BlockPos(0, 70, 0),
            new BlockPos(1, 65, 0),
            100,
            2,
            8
        );

        GridTerrain tolerant = new GridTerrain();
        tolerant.maximumDrop = 5;
        tolerant.solid.addAll(conservative.solid);
        VoxelRoutePlanner.Result accepted = VoxelRoutePlanner.findRoute(
            tolerant,
            new BlockPos(0, 70, 0),
            new BlockPos(1, 65, 0),
            100,
            2,
            8
        );

        assertTrue(!refused.found());
        assertTrue(accepted.found(), accepted.reason());
        assertTrue(accepted.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.DROP));
    }

    @Test
    void excavatesABlockedButSafelyBreakableFinalPickupStance() {
        GridTerrain terrain = flatGround(-1, 3, -1, 1, 63);
        for (BlockPos block : Set.of(new BlockPos(2, 64, 0), new BlockPos(2, 65, 0))) {
            terrain.solid.add(block);
            terrain.breakable.put(block, 1.0);
        }

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(2, 64, 0),
            500,
            4,
            4
        );

        assertTrue(route.found(), route.reason());
        VoxelRoutePlanner.RouteStep last = route.steps().getLast();
        assertEquals(new BlockPos(2, 64, 0), last.feet());
        assertEquals(VoxelRoutePlanner.Move.DIG_HORIZONTAL, last.move());
        assertEquals(2, last.blocksToBreak().size());
    }

    @Test
    void routesThroughFlowingAndTwoBlockDeepSourceWaterWithoutDigging() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(0, 63, 0));
        terrain.solid.add(new BlockPos(3, 63, 0));
        terrain.swimmable.add(new BlockPos(1, 64, 0));
        terrain.swimmable.add(new BlockPos(2, 64, 0));

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(3, 64, 0),
            500,
            6,
            4
        );

        assertTrue(route.found(), route.reason());
        assertTrue(route.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.SWIM));
        assertTrue(route.steps().stream().allMatch(step -> step.blocksToBreak().isEmpty()));

        terrain.swimmable.add(new BlockPos(2, 65, 0));
        VoxelRoutePlanner.Result submerged = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(3, 64, 0),
            500,
            6,
            4
        );
        assertTrue(submerged.found(), submerged.reason());
    }

    @Test
    void permitsSwimmingPoseThroughOneBlockHighWaterPassage() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(0, 63, 0));
        terrain.solid.add(new BlockPos(2, 63, 0));
        terrain.swimmable.add(new BlockPos(1, 64, 0));
        terrain.solid.add(new BlockPos(1, 65, 0));

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(2, 64, 0),
            500,
            4,
            4
        );

        assertTrue(route.found(), route.reason());
        assertTrue(route.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.SWIM));
        assertTrue(route.steps().stream().allMatch(step -> step.blocksToBreak().isEmpty()));
    }

    @Test
    void oneRouteCanSwimAndExcavateInsteadOfTreatingThoseModesAsExclusive() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(0, 63, 0));
        terrain.swimmable.add(new BlockPos(1, 64, 0));
        terrain.solid.add(new BlockPos(2, 63, 0));
        terrain.solid.add(new BlockPos(2, 64, 0));
        terrain.solid.add(new BlockPos(2, 65, 0));
        terrain.breakable.put(new BlockPos(2, 64, 0), 1.0);
        terrain.breakable.put(new BlockPos(2, 65, 0), 1.0);

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(2, 64, 0),
            500,
            5,
            4
        );

        assertTrue(route.found(), route.reason());
        assertTrue(route.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.SWIM));
        assertTrue(route.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.DIG_HORIZONTAL));
    }

    @Test
    void descendsFromDryLedgeIntoLowerWaterThenExcavatesStoneTowardPickup() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(0, 63, 0));
        terrain.swimmable.add(new BlockPos(1, 63, 0));
        terrain.swimmable.add(new BlockPos(2, 63, 0));
        terrain.solid.add(new BlockPos(3, 62, 0));
        for (BlockPos block : Set.of(new BlockPos(3, 63, 0), new BlockPos(3, 64, 0))) {
            terrain.solid.add(block);
            terrain.breakable.put(block, 1.0);
        }

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(3, 63, 0),
            500,
            5,
            4
        );

        assertTrue(route.found(), route.reason());
        assertTrue(route.steps().stream().anyMatch(step -> (
            step.move() == VoxelRoutePlanner.Move.SWIM
                && step.feet().equals(new BlockPos(1, 63, 0))
        )));
        assertTrue(route.steps().stream().anyMatch(step -> (
            step.move() == VoxelRoutePlanner.Move.DIG_HORIZONTAL
                && step.blocksToBreak().contains(new BlockPos(3, 63, 0))
        )));
    }

    @Test
    void keepsWaterTraversableButPrefersAnAvailableDryDetour() {
        GridTerrain waterOnly = new GridTerrain();
        waterOnly.solid.add(new BlockPos(0, 63, 0));
        waterOnly.solid.add(new BlockPos(3, 63, 0));
        waterOnly.swimmable.add(new BlockPos(1, 64, 0));
        waterOnly.swimmable.add(new BlockPos(2, 64, 0));
        VoxelRoutePlanner.Result requiredSwim = VoxelRoutePlanner.findRoute(
            waterOnly,
            new BlockPos(0, 64, 0),
            new BlockPos(3, 64, 0),
            500,
            6,
            4
        );
        assertTrue(requiredSwim.found(), requiredSwim.reason());
        assertTrue(requiredSwim.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.SWIM));

        GridTerrain dryDetour = flatGround(-1, 4, -1, 2, 63);
        dryDetour.swimmable.add(new BlockPos(1, 64, 0));
        dryDetour.swimmable.add(new BlockPos(2, 64, 0));
        VoxelRoutePlanner.Result preferredDry = VoxelRoutePlanner.findRoute(
            dryDetour,
            new BlockPos(0, 64, 0),
            new BlockPos(3, 64, 0),
            500,
            6,
            4
        );
        assertTrue(preferredDry.found(), preferredDry.reason());
        assertTrue(preferredDry.steps().stream().noneMatch(step -> step.move() == VoxelRoutePlanner.Move.SWIM));
    }

    @Test
    void usesInventoryBoundedSlowBridgingAcrossAGap() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(0, 63, 0));
        terrain.solid.add(new BlockPos(3, 63, 0));
        terrain.placeable.add(new BlockPos(1, 63, 0));
        terrain.placeable.add(new BlockPos(2, 63, 0));
        terrain.placementBlocks = 2;

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(3, 64, 0),
            500,
            6,
            4
        );

        assertTrue(route.found(), route.reason());
        // One bridge step creates a takeoff block, after which the new
        // two-block sprint jump is cheaper than spending the second block.
        assertEquals(1, route.steps().stream().mapToInt(step -> step.blocksToPlace().size()).sum());
        assertTrue(route.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.SLOW_BRIDGE));
        assertTrue(route.steps().stream().anyMatch(step -> step.move() == VoxelRoutePlanner.Move.SPRINT_JUMP));
    }

    @Test
    void usesAClearFourBlockSprintJumpWhenTheGapHasNoOtherRoute() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(-2, 63, 0));
        terrain.solid.add(new BlockPos(-1, 63, 0));
        terrain.solid.add(new BlockPos(0, 63, 0));
        terrain.solid.add(new BlockPos(4, 63, 0));

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(4, 64, 0),
            500,
            8,
            4
        );

        assertTrue(route.found(), route.reason());
        assertEquals(2, route.steps().size());
        assertEquals(VoxelRoutePlanner.Move.SPRINT_JUMP, route.steps().getLast().move());
        assertEquals(5.0, route.cost(), 0.0001);
    }

    @Test
    void prefersOrdinaryWalkingOverSprintJumpOnFlatGround() {
        GridTerrain terrain = flatGround(-2, 5, -1, 1, 63);

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(4, 64, 0),
            500,
            8,
            4
        );

        assertTrue(route.found(), route.reason());
        assertEquals(4.0, route.cost(), 0.0001);
        assertTrue(route.steps().stream().skip(1)
            .allMatch(step -> step.move() == VoxelRoutePlanner.Move.WALK));
    }

    @Test
    void rejectsFourBlockSprintJumpWithoutRequiredRunway() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(0, 63, 0));
        terrain.solid.add(new BlockPos(4, 63, 0));

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(4, 64, 0),
            500,
            8,
            4
        );

        assertTrue(!route.found());
    }

    @Test
    void cautiousTerrainDoesNotCreateSprintJumpEdges() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(0, 63, 0));
        terrain.solid.add(new BlockPos(2, 63, 0));
        terrain.allowSprintJump = false;

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(2, 64, 0),
            500,
            4,
            4
        );

        assertTrue(!route.found());
    }

    @Test
    void pillarsUpByPlacingOneSupportBlockPerLevel() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(0, 63, 0));
        terrain.placeable.add(new BlockPos(0, 64, 0));
        terrain.placeable.add(new BlockPos(0, 65, 0));
        terrain.placeable.add(new BlockPos(0, 66, 0));
        terrain.placementBlocks = 3;

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(0, 67, 0),
            500,
            3,
            5
        );

        assertTrue(route.found(), route.reason());
        assertEquals(3, route.steps().stream().filter(
            step -> step.move() == VoxelRoutePlanner.Move.PLACE_UP
        ).count());
        assertEquals(
            java.util.List.of(
                new BlockPos(0, 64, 0),
                new BlockPos(0, 65, 0),
                new BlockPos(0, 66, 0)
            ),
            route.steps().stream().flatMap(step -> step.blocksToPlace().stream()).toList()
        );
    }

    @Test
    void rejectsAScaffoldRouteThatExceedsAvailableBlocks() {
        GridTerrain terrain = new GridTerrain();
        terrain.solid.add(new BlockPos(0, 63, 0));
        terrain.placeable.add(new BlockPos(0, 64, 0));
        terrain.placeable.add(new BlockPos(0, 65, 0));
        terrain.placementBlocks = 1;

        VoxelRoutePlanner.Result route = VoxelRoutePlanner.findRoute(
            terrain,
            new BlockPos(0, 64, 0),
            new BlockPos(0, 66, 0),
            500,
            3,
            4
        );

        assertTrue(!route.found());
    }

    @Test
    void usesOpenLevelDiagonalsButNeverCutsThroughABlockedCorner() {
        GridTerrain open = flatGround(-1, 4, -1, 4, 63);
        VoxelRoutePlanner.Result diagonal = VoxelRoutePlanner.findRoute(
            open,
            new BlockPos(0, 64, 0),
            new BlockPos(3, 64, 3),
            500,
            6,
            4
        );

        assertTrue(diagonal.found(), diagonal.reason());
        assertEquals(4, diagonal.steps().size());
        assertTrue(diagonal.steps().stream().skip(1)
            .allMatch(step -> step.move() == VoxelRoutePlanner.Move.WALK));

        GridTerrain corner = flatGround(-1, 3, -1, 3, 63);
        corner.solid.add(new BlockPos(1, 64, 0));
        VoxelRoutePlanner.Result around = VoxelRoutePlanner.findRoute(
            corner,
            new BlockPos(0, 64, 0),
            new BlockPos(1, 64, 1),
            500,
            5,
            4
        );

        assertTrue(around.found(), around.reason());
        assertTrue(!around.steps().get(1).feet().equals(new BlockPos(1, 64, 1)));
    }

    private static GridTerrain flatGround(int minX, int maxX, int minZ, int maxZ, int y) {
        GridTerrain terrain = new GridTerrain();
        for (int x = minX; x <= maxX; x++) {
            for (int z = minZ; z <= maxZ; z++) terrain.solid.add(new BlockPos(x, y, z));
        }
        return terrain;
    }

    private static final class GridTerrain implements VoxelRoutePlanner.Terrain {
        private final Set<BlockPos> solid = new HashSet<>();
        private final Set<BlockPos> swimmable = new HashSet<>();
        private final Set<BlockPos> placeable = new HashSet<>();
        private final Map<BlockPos, Double> breakable = new HashMap<>();
        private int maximumDrop = VoxelRoutePlanner.MAX_SAFE_DROP;
        private int placementBlocks;
        private boolean allowSprintJump = true;

        @Override
        public boolean isPassable(BlockPos pos) {
            return !solid.contains(pos) && !swimmable.contains(pos);
        }

        @Override
        public boolean hasSupport(BlockPos pos) {
            return solid.contains(pos);
        }

        @Override
        public double breakCost(BlockPos pos) {
            return breakable.getOrDefault(pos, Double.POSITIVE_INFINITY);
        }

        @Override
        public int maxDropDistance() {
            return maximumDrop;
        }

        @Override
        public boolean isSwimmable(BlockPos pos) {
            return swimmable.contains(pos);
        }

        @Override
        public int availablePlacementBlocks() {
            return placementBlocks;
        }

        @Override
        public double placementCost(BlockPos pos) {
            return placeable.contains(pos) ? 0.65 : Double.POSITIVE_INFINITY;
        }

        @Override
        public boolean allowSprintJump() {
            return allowSprintJump;
        }

    }
}
