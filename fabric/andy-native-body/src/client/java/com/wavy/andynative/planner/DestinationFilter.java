package com.wavy.andynative.planner;

import java.util.List;
import net.minecraft.util.math.BlockPos;

/** Preliminary endpoint eligibility only; A* movement legality is separate. */
public final class DestinationFilter {
    public enum Mode {
        APPLY("applied"),
        SKIP("skipped");

        private final String logValue;
        Mode(String logValue) { this.logValue = logValue; }
        public String logValue() { return logValue; }
    }

    private DestinationFilter() {}

    public static boolean accepts(VoxelRoutePlanner.Terrain terrain, BlockPos feet) {
        return VoxelRoutePlanner.isStandable(terrain, feet)
            || VoxelRoutePlanner.isSwimPosition(terrain, feet)
            || isExcavatableGoal(terrain, feet)
            || isPlaceableGoal(terrain, feet)
            || isConstructibleGoal(terrain, feet);
    }

    private static boolean isExcavatableGoal(VoxelRoutePlanner.Terrain terrain, BlockPos feet) {
        if (!terrain.hasSupport(feet.down())) return false;
        for (BlockPos occupied : List.of(feet, feet.up())) {
            if (!terrain.isPassable(occupied) && !Double.isFinite(terrain.breakCost(occupied))) {
                return false;
            }
        }
        return true;
    }

    private static boolean isPlaceableGoal(VoxelRoutePlanner.Terrain terrain, BlockPos feet) {
        return terrain.availablePlacementBlocks() > 0
            && terrain.isPassable(feet)
            && terrain.isPassable(feet.up())
            // Support may be established by earlier route placements.
            && Double.isFinite(terrain.placementCost(feet.down(), true));
    }

    /** The terminal body column may need both excavation and a new support. */
    private static boolean isConstructibleGoal(VoxelRoutePlanner.Terrain terrain, BlockPos feet) {
        if (terrain.availablePlacementBlocks() <= 0 || terrain.hasSupport(feet.down())
            || !Double.isFinite(terrain.placementCost(feet.down(), true))) {
            return false;
        }
        for (BlockPos occupied : List.of(feet, feet.up())) {
            if (!terrain.isPassable(occupied) && !Double.isFinite(terrain.breakCost(occupied))) {
                return false;
            }
        }
        return true;
    }
}
