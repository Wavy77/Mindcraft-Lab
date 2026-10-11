package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class DestinationFilterTest {
    private static final BlockPos FEET = new BlockPos(0, 64, 0);

    @Test void retainsStandingSwimmingAndExcavationEligibility() {
        Terrain terrain = new Terrain();
        assertFalse(DestinationFilter.accepts(terrain, FEET));
        terrain.supports.add(FEET.down());
        assertTrue(DestinationFilter.accepts(terrain, FEET));
        terrain.supports.clear();
        terrain.water.add(FEET);
        assertTrue(DestinationFilter.accepts(terrain, FEET));
        terrain.forbidSubmerged = true;
        assertFalse(DestinationFilter.accepts(terrain, FEET));
        terrain.water.clear();
        terrain.supports.add(FEET.down());
        terrain.blocked.add(FEET);
        terrain.blocked.add(FEET.up());
        terrain.breakable.add(FEET);
        terrain.breakable.add(FEET.up());
        assertTrue(DestinationFilter.accepts(terrain, FEET));
        terrain.breakable.remove(FEET.up());
        assertFalse(DestinationFilter.accepts(terrain, FEET));
    }

    @Test void retainsOptimisticScaffoldAndCombinedConstructionEligibility() {
        Terrain terrain = new Terrain();
        terrain.placeable.add(FEET.down());
        assertFalse(DestinationFilter.accepts(terrain, FEET));
        terrain.placementBlocks = 1;
        assertTrue(DestinationFilter.accepts(terrain, FEET));
        terrain.blocked.add(FEET);
        terrain.blocked.add(FEET.up());
        assertFalse(DestinationFilter.accepts(terrain, FEET));
        terrain.breakable.add(FEET);
        terrain.breakable.add(FEET.up());
        assertTrue(DestinationFilter.accepts(terrain, FEET));
        terrain.breakable.remove(FEET.up());
        assertFalse(DestinationFilter.accepts(terrain, FEET));
    }

    private static final class Terrain implements VoxelRoutePlanner.Terrain {
        private final Set<BlockPos> blocked = new HashSet<>();
        private final Set<BlockPos> supports = new HashSet<>();
        private final Set<BlockPos> breakable = new HashSet<>();
        private final Set<BlockPos> water = new HashSet<>();
        private final Set<BlockPos> placeable = new HashSet<>();
        private int placementBlocks;
        private boolean forbidSubmerged;

        public boolean isPassable(BlockPos p) { return !blocked.contains(p) && !water.contains(p); }
        public boolean hasSupport(BlockPos p) { return supports.contains(p); }
        public double breakCost(BlockPos p) { return breakable.contains(p) ? 1 : Double.POSITIVE_INFINITY; }
        public boolean isSwimmable(BlockPos p) { return water.contains(p); }
        public boolean isForbiddenSubmerged(BlockPos p) { return forbidSubmerged; }
        public int availablePlacementBlocks() { return placementBlocks; }
        public double placementCost(BlockPos p, boolean supported) {
            return supported && placeable.contains(p) ? 1 : Double.POSITIVE_INFINITY;
        }
    }
}
