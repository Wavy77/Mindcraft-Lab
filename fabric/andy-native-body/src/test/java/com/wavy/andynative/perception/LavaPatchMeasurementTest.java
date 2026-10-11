package com.wavy.andynative.perception;

import static org.junit.jupiter.api.Assertions.*;
import java.util.HashSet;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

class LavaPatchMeasurementTest {
    static class World implements LavaPatchMeasurement.Field {
        Set<BlockPos> lava = new HashSet<>(), unknown = new HashSet<>();
        int queries;
        public boolean known(BlockPos p) { return !unknown.contains(p); }
        public boolean sourceLava(BlockPos p) { assertTrue(known(p)); queries++; return lava.contains(p); }
    }
    @Test void connectedPatchDoesNotMixSeparatePoolsOrLayers() {
        World world = new World();
        for (int x = 0; x < 4; x++) for (int z = 0; z < 4; z++) world.lava.add(new BlockPos(x, 64, z));
        world.lava.add(new BlockPos(0, 65, 0)); world.lava.add(new BlockPos(20, 64, 20));
        var result = LavaPatchMeasurement.measure(world, new BlockPos(0, 64, 0), 512);
        assertEquals(16, result.blocks().size()); assertEquals(4, result.spanX()); assertEquals(4, result.spanZ());
        assertTrue(result.complete()); assertFalse(result.unknown());
    }
    @Test void perTickWorkIsBoundedAndResumesWithoutRepeatingReads() {
        World world = new World();
        for (int x = 0; x < 16; x++) for (int z = 0; z < 16; z++) world.lava.add(new BlockPos(x, 64, z));
        var probe = new LavaPatchMeasurement.Probe(new BlockPos(0, 64, 0), 512);
        int ticks = 0;
        while (!probe.done()) {
            int before = world.queries; probe.step(world, 8); assertTrue(world.queries - before <= 8);
            assertTrue(++ticks < 1000);
        }
        assertEquals(256, probe.result().blocks().size()); assertTrue(probe.result().complete());
    }
    @Test void unloadedBoundaryAndBudgetExhaustionAreNotCompleteNegativeEvidence() {
        World world = new World(); world.lava.add(new BlockPos(0, 64, 0)); world.unknown.add(new BlockPos(1, 64, 0));
        var unknown = LavaPatchMeasurement.measure(world, new BlockPos(0, 64, 0), 512);
        assertTrue(unknown.unknown()); assertFalse(unknown.complete());
        world.unknown.clear(); world.lava.add(new BlockPos(1, 64, 0));
        var limited = LavaPatchMeasurement.measure(world, new BlockPos(0, 64, 0), 1);
        assertTrue(limited.limited()); assertFalse(limited.complete());
        world.lava.clear();
        var removed = LavaPatchMeasurement.measure(world, new BlockPos(0, 64, 0), 512);
        assertEquals(0, removed.blocks().size()); assertTrue(removed.complete());
    }
}
