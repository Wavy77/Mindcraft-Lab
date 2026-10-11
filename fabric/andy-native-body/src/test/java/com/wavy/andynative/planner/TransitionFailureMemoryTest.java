package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.*;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class TransitionFailureMemoryTest {
    private final TransitionFailureMemory.Edge edge = new TransitionFailureMemory.Edge(
        BlockPos.ORIGIN, BlockPos.ORIGIN.east(), VoxelRoutePlanner.Move.WALK);

    @Test void suppressesOnlyTheFailedDirectedTransition() {
        var memory = new TransitionFailureMemory();
        memory.record(edge, 7, 100);
        assertFalse(memory.allows(edge, 7, 101));
        assertTrue(memory.allows(new TransitionFailureMemory.Edge(edge.to(), edge.from(), edge.move()), 7, 101));
        assertTrue(memory.allows(new TransitionFailureMemory.Edge(edge.from(), edge.to(), VoxelRoutePlanner.Move.SWIM), 7, 101));
    }

    @Test void newGeometryOrCapabilitiesPermitRetry() {
        var memory = new TransitionFailureMemory();
        memory.record(edge, 7, 100);
        assertTrue(memory.allows(edge, 8, 101));
        assertEquals(0, memory.size());
    }

    @Test void expirationAndNewAttemptClearFailures() {
        var memory = new TransitionFailureMemory();
        memory.record(edge, 7, 100);
        assertTrue(memory.allows(edge, 7, 10_000_000_100L));
        memory.record(edge, 7, 100);
        memory.clear();
        assertTrue(memory.allows(edge, 7, 101));
    }
}
