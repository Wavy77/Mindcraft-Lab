package com.wavy.andynative.planner;

import com.wavy.andynative.conceptpath.ConceptWorld;
import java.util.List;
import net.minecraft.util.math.BlockPos;

/** A bounded, terrain read-only planner from a feet cell to any supplied destination. */
public final class LocalTraversalPlanner {
    public static final String ID = "classical_local_astar";
    private static final int MAX_EXPANDED = 512;
    private static final int HORIZONTAL_RADIUS = 40;
    private static final int VERTICAL_MARGIN = 8;
    private static final int EXPANSIONS_PER_TICK = 64;
    private static final long SLICE_NANOS = 2_000_000L;

    private LocalTraversalPlanner() {}

    public static VoxelRoutePlanner.SearchSession start(ConceptWorld world, BlockPos start, List<BlockPos> goals) {
        return start(world, start, goals, null, DestinationFilter.Mode.APPLY);
    }

    static VoxelRoutePlanner.SearchSession start(ConceptWorld world, BlockPos start, List<BlockPos> goals,
        VoxelRoutePlanner.InteractionGoal interaction, DestinationFilter.Mode filter) {
        return VoxelRoutePlanner.startSearch(new DryTerrain(world), start, goals,
            MAX_EXPANDED, HORIZONTAL_RADIUS, VERTICAL_MARGIN, interaction, filter);
    }

    public static VoxelRoutePlanner.Result advance(VoxelRoutePlanner.SearchSession search) {
        return search.advance(EXPANSIONS_PER_TICK, Math.min(PlanningBudget.deadline(), System.nanoTime() + SLICE_NANOS));
    }

    public static boolean standable(ConceptWorld world, BlockPos feet) {
        return VoxelRoutePlanner.isStandable(new DryTerrain(world), feet);
    }

    public static boolean canTraverse(ConceptWorld world, BlockPos from, VoxelRoutePlanner.RouteStep step) {
        return VoxelRoutePlanner.canTraverseUnedited(new DryTerrain(world), from, step);
    }

    private record DryTerrain(ConceptWorld world) implements VoxelRoutePlanner.Terrain {
        @Override public boolean isPassable(BlockPos p) {
            return world.known(p) && world.passable(p) && world.dry(p);
        }

        @Override public boolean hasSupport(BlockPos p) {
            return world.known(p) && world.support(p) && world.dry(p);
        }

        @Override public double breakCost(BlockPos p) { return Double.POSITIVE_INFINITY; }
        @Override public int maxDropDistance() { return 1; }
        @Override public boolean allowSprintJump() { return false; }

        @Override public boolean allowsTransition(BlockPos from, BlockPos to, VoxelRoutePlanner.Move move) {
            int dx = to.getX() - from.getX(), dz = to.getZ() - from.getZ();
            // Keep the body supported as it crosses the two corner columns.
            return dx == 0 || dz == 0
                || hasSupport(from.add(dx, -1, 0)) && hasSupport(from.add(0, -1, dz));
        }
    }
}
