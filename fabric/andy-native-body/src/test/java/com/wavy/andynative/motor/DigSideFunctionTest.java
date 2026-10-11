package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;

final class DigSideFunctionTest {
    private DigSideFunction.Observation observation(double progress, boolean ready, boolean forward, int slot) {
        return new DigSideFunction.Observation(progress, new SideMiningMotor.Observation(ready, forward, slot, 1, 2));
    }
    @Test void boundCompletesByForwardProjectionAndReleasesAllInputs() {
        var execution = DigSideFunction.digSide(3).begin();
        assertFalse(execution.tick(observation(0, false, true, -1)).motor().attack());
        var mining = execution.tick(observation(0.1, true, true, 1));
        assertTrue(mining.motor().attack()); assertTrue(mining.motor().forward());
        var switchingAim = execution.tick(observation(1, false, true, 4));
        assertTrue(switchingAim.motor().attack()); assertEquals(4, switchingAim.motor().hotbarSlot());
        var complete = execution.tick(observation(3.05, true, true, 4));
        assertTrue(complete.completed()); assertFalse(complete.motor().attack()); assertFalse(complete.motor().forward());
        assertEquals(6, execution.result());
    }
    @Test void liveSignalStopsDuringAlignmentAndIsSampledOnlyOncePerTick() {
        AtomicBoolean held = new AtomicBoolean(true);
        AtomicInteger calls = new AtomicInteger();
        var definition = DigSideFunction.digSideWhile(() -> { calls.incrementAndGet(); return held.get(); });
        assertTrue(definition.declaredCost().isEmpty());
        var execution = definition.begin();
        execution.tick(observation(0, false, true, -1));
        held.set(false);
        var complete = execution.tick(observation(0, false, true, -1));
        assertTrue(complete.completed()); assertFalse(complete.motor().forward()); assertEquals(2, calls.get());
        execution.tick(observation(0, true, true, -1)); assertEquals(2, calls.get());
    }
    @Test void zeroIsNoOpAndDeferredDistanceIsBoundOnce() {
        assertTrue(DigSideFunction.digSide(0).begin().tick(observation(0, true, true, 1)).completed());
        AtomicInteger calls = new AtomicInteger();
        Supplier<?> supplier = () -> { calls.incrementAndGet(); return (Supplier<?>) () -> 4; };
        var definition = DigSideFunction.digSide(supplier);
        assertEquals(8, definition.cost()); assertEquals(8, definition.cost()); assertEquals(1, calls.get());
        assertThrows(IllegalArgumentException.class, () -> DigSideFunction.digSide(-1).begin());
    }
    @Test void cancellationReleasesLatchedAttackAndForward() {
        var execution = DigSideFunction.digSide(10).begin();
        execution.tick(observation(0, true, true, 1));
        var stopped = execution.cancel();
        assertFalse(stopped.motor().forward()); assertFalse(stopped.motor().attack()); assertFalse(stopped.completed());
        assertFalse(execution.tick(observation(0, true, true, 1)).motor().attack());
    }
    @Test void signalResultReportsObservedClearanceRatherThanDistance() {
        AtomicBoolean held = new AtomicBoolean(true);
        var execution = DigSideFunction.digSideWhile(held::get).begin();
        execution.tick(observation(0, true, true, 1));
        held.set(false);
        execution.tick(new DigSideFunction.Observation(0.8,
            new SideMiningMotor.Observation(false, true, 1, 0, 0), 2));
        assertEquals(2, execution.result());
    }
}
