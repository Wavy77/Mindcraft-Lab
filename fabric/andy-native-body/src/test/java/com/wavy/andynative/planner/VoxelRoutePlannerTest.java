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

    private static GridTerrain flatGround(int minX, int maxX, int minZ, int maxZ, int y) {
        GridTerrain terrain = new GridTerrain();
        for (int x = minX; x <= maxX; x++) {
            for (int z = minZ; z <= maxZ; z++) terrain.solid.add(new BlockPos(x, y, z));
        }
        return terrain;
    }

    private static final class GridTerrain implements VoxelRoutePlanner.Terrain {
        private final Set<BlockPos> solid = new HashSet<>();
        private final Map<BlockPos, Double> breakable = new HashMap<>();

        @Override
        public boolean isPassable(BlockPos pos) {
            return !solid.contains(pos);
        }

        @Override
        public boolean hasSupport(BlockPos pos) {
            return solid.contains(pos);
        }

        @Override
        public double breakCost(BlockPos pos) {
            return breakable.getOrDefault(pos, Double.POSITIVE_INFINITY);
        }
    }
}
