package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import java.util.HashSet;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class SurfaceDigDownApproachTest {
    private final BlockPos gravel = new BlockPos(1007, 57, 1300);
    private final BlockPos marker = new BlockPos(1007, 63, 1300);

    private static final class World implements SurfaceDigDownApproach.World {
        final Set<BlockPos> solids = new HashSet<>();
        final Set<BlockPos> hazards = new HashSet<>();
        final Set<BlockPos> unknown = new HashSet<>();
        final Set<BlockPos> unbreakable = new HashSet<>();
        public boolean loaded(BlockPos p) { return !unknown.contains(p); }
        public boolean hazardous(BlockPos p) { return hazards.contains(p); }
        public boolean clear(BlockPos p) { return !solids.contains(p); }
        public boolean support(BlockPos p) { return solids.contains(p); }
        public boolean breakable(BlockPos p) { return !unbreakable.contains(p); }
    }

    private World ground() {
        World world = new World();
        for (int y = gravel.getY(); y < marker.getY(); y++) world.solids.add(new BlockPos(1007, y, 1300));
        return world;
    }

    @Test void descendsAboveGravelWithoutMiningTheResourceOrItsSupport() {
        var plan = SurfaceDigDownApproach.inspect(gravel, marker, Set.of(gravel), ground()).orElseThrow();
        assertEquals(marker, plan.surface());
        assertEquals(gravel.up(), plan.landing());
        assertEquals(5, plan.breaks().size());
        assertFalse(plan.breaks().contains(gravel));
        assertFalse(plan.breaks().contains(gravel.down()));
    }

    @Test void allowsLargeAirGapsWithoutGeneratingVoxelRoutes() {
        World world = new World();
        BlockPos high = marker.up(80);
        world.solids.add(high.down());
        world.solids.add(gravel);
        var plan = SurfaceDigDownApproach.inspect(gravel, high, Set.of(gravel), world).orElseThrow();
        assertEquals(Set.of(high.down()), plan.breaks());
        assertEquals(gravel.up(), plan.landing());
    }

    @Test void rejectsHazardsInShaftWallsAndUnderResource() {
        for (BlockPos danger : java.util.List.of(gravel.down(), gravel.up(2), gravel.up(3).east(), marker.north())) {
            World world = ground();
            world.hazards.add(danger);
            assertTrue(SurfaceDigDownApproach.inspect(gravel, marker, Set.of(gravel), world).isEmpty());
        }
    }

    @Test void rejectsUnknownUnbreakableAndProtectedIntermediateBlocks() {
        World world = ground();
        world.unknown.add(gravel.up(2).west());
        assertTrue(SurfaceDigDownApproach.inspect(gravel, marker, Set.of(gravel), world).isEmpty());
        world = ground();
        world.unbreakable.add(gravel.up(2));
        assertTrue(SurfaceDigDownApproach.inspect(gravel, marker, Set.of(gravel), world).isEmpty());
        assertTrue(SurfaceDigDownApproach.inspect(gravel, marker, Set.of(gravel, gravel.up()), ground()).isEmpty());
    }

    @Test void rejectsBlockedSurfaceAndDifferentColumn() {
        World world = ground();
        world.solids.add(marker.up());
        assertTrue(SurfaceDigDownApproach.inspect(gravel, marker, Set.of(gravel), world).isEmpty());
        assertTrue(SurfaceDigDownApproach.inspect(gravel, marker.east(), Set.of(gravel), ground()).isEmpty());
        assertTrue(SurfaceDigDownApproach.inspect(gravel, gravel.up(), Set.of(gravel), ground()).isEmpty());
    }
}
