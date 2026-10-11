package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;

final class DigDownFunctionTest {
    @Test
    void exposesCostWithoutStartingExecution() {
        var definition = DigDownFunction.digdown(64, 57);

        assertEquals(7, definition.cost());
        assertEquals(new DigDownFunction.Bound(64, 57, 7), definition.bind());
        assertEquals(new DigDownFunction.Aim(0.0, 90.0), definition.bind().aim());
    }

    @Test
    void recursivelyResolvesDeferredArgumentsOnceAndFreezesThem() {
        AtomicInteger startCalls = new AtomicInteger();
        AtomicInteger endCalls = new AtomicInteger();
        Supplier<?> start = () -> {
            startCalls.incrementAndGet();
            return (Supplier<?>) () -> 70L;
        };
        Supplier<?> end = () -> {
            endCalls.incrementAndGet();
            return (Supplier<?>) () -> (Supplier<?>) () -> 63.0;
        };
        var definition = DigDownFunction.digdown(start, end);

        assertEquals(7, definition.cost());
        assertEquals(7, definition.cost());
        assertEquals(1, startCalls.get());
        assertEquals(1, endCalls.get());
    }

    @Test
    void rejectsInvalidIntervalsAndNonIntegralValues() {
        assertThrows(IllegalArgumentException.class,
            () -> DigDownFunction.digdown(10, 11).cost());
        assertThrows(IllegalArgumentException.class,
            () -> DigDownFunction.digdown(10.5, 5).cost());
        assertThrows(IllegalArgumentException.class,
            () -> DigDownFunction.digdown(() -> "64", 5).cost());
    }

    @Test
    void delegatesCenteringAndAlignmentBeforeLatchingAttack() {
        var execution = DigDownFunction.digdown(64, 60).begin();

        var aligning = execution.tick(observation(64, false, 2));
        assertFalse(aligning.attack());
        assertTrue(aligning.forward());
        assertEquals(DigDownFunction.Phase.ALIGNING, execution.phase());
        assertEquals(2, aligning.hotbarSlot());

        var digging = execution.tick(observation(64, true, 2));
        assertTrue(digging.attack());
        assertTrue(execution.attackLatched());
        assertEquals(DigDownFunction.Phase.DIGGING, execution.phase());
    }

    @Test
    void keepsAttackHeldWhileAirborneRealigningAndSwitchingTools() {
        var execution = DigDownFunction.digdown(64, 55).begin();
        assertTrue(execution.tick(observation(64, true, 1)).attack());

        var falling = execution.tick(observation(61, false, 4));

        assertTrue(falling.attack());
        assertEquals(4, falling.hotbarSlot());
        assertEquals("realigning_while_attack_held", falling.detail());
        assertEquals(DigDownFunction.Phase.DIGGING, execution.phase());
    }

    @Test
    void completesAtOrBelowEndAndReturnsInspectableCost() {
        var execution = DigDownFunction.digdown(64, 60).begin();
        assertTrue(execution.tick(observation(64, true, 1)).attack());

        var complete = execution.tick(observation(59, false, 3));

        assertFalse(complete.attack());
        assertTrue(complete.completed());
        assertEquals(DigDownFunction.Phase.COMPLETE, execution.phase());
        assertEquals(4, execution.result());
    }

    @Test
    void startMismatchIsNotFailureAndStillDigsUntilEnd() {
        var execution = DigDownFunction.digdown(64, 60).begin();

        var digging = execution.tick(observation(63, true, 1));
        var complete = execution.tick(observation(60, false, 1));

        assertTrue(digging.attack());
        assertFalse(digging.failed());
        assertTrue(complete.completed());
        assertFalse(complete.failed());
        assertEquals(4, execution.result());
    }

    @Test
    void alreadyAtOrBelowEndCompletesWithoutMotorInput() {
        var execution = DigDownFunction.digdown(64, 60).begin();

        var complete = execution.tick(observation(59, true, 1));

        assertTrue(complete.completed());
        assertFalse(complete.failed());
        assertFalse(complete.forward());
        assertFalse(complete.attack());
        assertEquals("end_y_reached", complete.detail());
    }

    @Test
    void liveSignalUsesSameMotorUntilSignalClears() {
        AtomicBoolean held = new AtomicBoolean(true);
        var definition = DigDownFunction.digdownWhile(held::get);
        var execution = definition.begin();

        assertTrue(definition.declaredCost().isEmpty());
        assertTrue(execution.tick(observation(72, true, 1)).attack());
        assertTrue(execution.tick(observation(70, false, 4)).attack());

        held.set(false);
        var complete = execution.tick(observation(69, false, 4));

        assertTrue(complete.completed());
        assertFalse(complete.attack());
        assertEquals("signal_cleared", complete.detail());
        assertEquals(3, execution.result());
    }

    @Test
    void initiallyFalseSignalIsSuccessfulNoOp() {
        var execution = DigDownFunction.digdownWhile(() -> false).begin();

        var complete = execution.tick(observation(72, true, 1));

        assertTrue(complete.completed());
        assertFalse(complete.failed());
        assertFalse(complete.attack());
        assertEquals(0, execution.result());
    }

    @Test
    void cancellationReleasesLatchedAttack() {
        var execution = DigDownFunction.digdown(64, 60).begin();
        assertTrue(execution.tick(observation(64, true, 1)).attack());

        var cancelled = execution.cancel();

        assertFalse(cancelled.attack());
        assertEquals(DigDownFunction.Phase.CANCELLED, execution.phase());
    }

    private static DigDownFunction.Observation observation(int y, boolean aligned, int slot) {
        return new DigDownFunction.Observation(y, aligned, true, slot, 1.25, -2.5);
    }
}
