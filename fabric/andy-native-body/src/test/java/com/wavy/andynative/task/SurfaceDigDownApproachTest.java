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
        final Set<BlockPos> water = new HashSet<>();
        public boolean loaded(BlockPos p) { return !unknown.contains(p); }
        public boolean hazardous(BlockPos p) { return hazards.contains(p); }
        public boolean clear(BlockPos p) { return !solids.contains(p); }
        public boolean support(BlockPos p) { return solids.contains(p); }
        public boolean breakable(BlockPos p) { return !unbreakable.contains(p); }
        public boolean wet(BlockPos p) { return water.contains(p); }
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

    @Test void ironUsesOneShaftWhenDryAndKeepsSupportAfterTheOreIsMined() {
        World world = ground();
        assertTrue(SurfaceDigDownApproach.inspectIron(gravel, marker, Set.of(gravel), world).isEmpty());
        world.solids.add(gravel.down());
        var plan = SurfaceDigDownApproach.inspectIron(gravel, marker, Set.of(gravel), world).orElseThrow();
        assertEquals(gravel.up(), plan.landing());
        assertEquals(5, plan.breaks().size());
        world.water.add(gravel.up(2).east());
        assertTrue(SurfaceDigDownApproach.inspectIron(gravel, marker, Set.of(gravel), world).isEmpty());
    }

    @Test void ironRejectsAContinuousFallThroughAnOpenCavity() {
        World world = ground();
        world.solids.add(gravel.down());
        for (int y = 1; y <= 4; y++) world.solids.remove(gravel.up(y));
        assertTrue(SurfaceDigDownApproach.inspectIron(gravel, marker, Set.of(gravel), world).isEmpty());
        assertTrue(SurfaceDigDownApproach.inspect(gravel, marker, Set.of(gravel), world).isPresent());
    }

    @Test void diamondAllowsABoundedDeepShaftButChecksEveryLayer() {
        World world = new World();
        BlockPos ore = gravel.down(100);
        for (int y = ore.getY() - 1; y < marker.getY(); y++) {
            world.solids.add(new BlockPos(marker.getX(), y, marker.getZ()));
        }
        assertTrue(SurfaceDigDownApproach.inspectIron(ore, marker, Set.of(ore), world).isEmpty());
        assertEquals(105, SurfaceDigDownApproach.inspectDiamond(ore, marker, Set.of(ore), world).orElseThrow().breaks().size());
        for (int y = 50; y < 54; y++) world.solids.remove(ore.up(y));
        assertTrue(SurfaceDigDownApproach.inspectDiamond(ore, marker, Set.of(ore), world).isEmpty());
    }
}
