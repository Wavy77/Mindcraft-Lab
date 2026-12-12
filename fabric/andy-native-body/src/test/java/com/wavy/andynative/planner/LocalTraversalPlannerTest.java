package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.*;

import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptWorld;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class LocalTraversalPlannerTest {
    private static final BlockPos START = new BlockPos(0, 64, 0);

    @Test void detoursAroundABlockedCorridorAndRechecksTheNextEdge() {
        var world = new Field();
        var goal = START.east(12);
        world.solid.add(START.east());
        world.solid.add(START.east().up());
        var route = LocalTraversalPlanner.start(world, START, List.of(goal)).advance(64, Long.MAX_VALUE);
        assertTrue(route.found(), route.reason());
        assertEquals(goal, route.steps().getLast().feet());
        assertTrue(route.steps().stream().anyMatch(step -> step.feet().getZ() != 0));
        assertTrue(route.steps().stream().allMatch(step -> step.blocksToBreak().isEmpty() && step.blocksToPlace().isEmpty()));

        var next = route.steps().get(1);
        assertTrue(LocalTraversalPlanner.canTraverse(world, START, next));
        world.wet.add(next.feet());
        assertFalse(LocalTraversalPlanner.canTraverse(world, START, next));
    }

    @Test void usesSingleBlockClimbsAndDescents() {
        var world = new Field();
        world.solid.add(START.east());
        var stairs = LocalTraversalPlanner.start(world, START, List.of(START.east().up()))
            .advance(64, Long.MAX_VALUE);
        assertEquals(VoxelRoutePlanner.Move.STEP_UP, stairs.steps().getLast().move());
        var down = LocalTraversalPlanner.start(world, START.east().up(), List.of(START.east(2)))
            .advance(64, Long.MAX_VALUE);
        assertEquals(VoxelRoutePlanner.Move.DROP, down.steps().getLast().move());
    }

    @Test void unknownStripCannotBeCrossedEvenWhenTheDestinationIsLoaded() {
        var world = new Field();
        for (int z = -4; z <= 4; z++) world.unknownColumns.add(new BlockPos(2, 0, z));
        var route = LocalTraversalPlanner.start(world, START, List.of(START.east(4))).advance(128, Long.MAX_VALUE);
        assertEquals(VoxelRoutePlanner.Status.NO_ROUTE, route.status());
    }

    @Test void findsAnInteractionStanceOnTheSameDryGraph() {
        var world = new Field();
        var resource = START.east(4);
        world.solid.add(resource);
        var stance = resource.north();
        var interaction = new VoxelRoutePlanner.InteractionGoal() {
            public double cost(BlockPos feet, VoxelRoutePlanner.Terrain terrain, VoxelRoutePlanner.Edits edits) {
                return stance.equals(feet) ? 0 : Double.POSITIVE_INFINITY;
            }
            public double lowerBound(BlockPos feet) { return 0; }
        };
        var route = LocalTraversalPlanner.start(world, START, List.of(resource), interaction, DestinationFilter.Mode.APPLY)
            .advance(512, Long.MAX_VALUE);
        assertTrue(route.found(), route.reason());
        assertEquals(stance, route.steps().getLast().feet());
        assertTrue(route.steps().stream().allMatch(step -> step.blocksToBreak().isEmpty() && step.blocksToPlace().isEmpty()));
    }

    private static final class Field implements ConceptWorld {
        private final Set<BlockPos> solid = new HashSet<>();
        private final Set<BlockPos> wet = new HashSet<>();
        private final Set<BlockPos> unknownColumns = new HashSet<>();

        public boolean known(BlockPos p) {
            return p.getX() >= -4 && p.getX() <= 16 && Math.abs(p.getZ()) <= 4
                && !unknownColumns.contains(new BlockPos(p.getX(), 0, p.getZ()));
        }
        public boolean support(BlockPos p) { return p.getY() == 63 || solid.contains(p); }
        public boolean passable(BlockPos p) { return !support(p); }
        public boolean dry(BlockPos p) { return !wet.contains(p); }
        public double breakCost(BlockPos p) { return 1; }
        public BlockPos surface(int x, int z) { return new BlockPos(x, 64, z); }
        public JsonObject features(BlockPos p) { return new JsonObject(); }
    }
}
