package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.control.AdaptiveTowerLearner.Feedback;
import java.util.SplittableRandom;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;

final class AdaptiveTowerUpFunctionTest {
    private static AdaptiveTowerUpFunction.Observation observation(boolean aligned, double feet, double support) {
        return new AdaptiveTowerUpFunction.Observation(true, aligned, !aligned, 1, 2, new Feedback(feet, .2, false, support));
    }
    @Test void centersFirstThenPulsesAndCompletesOnlyOnSupportNotJumpApex() {
        var execution = AdaptiveTowerUpFunction.adaptiveTowerUp(10, 11).begin(new SplittableRandom(3));
        var aligning = execution.tick(observation(false, 10, 10));
        assertTrue(aligning.forward()); assertFalse(aligning.jump()); assertFalse(aligning.use());
        var jumping = execution.tick(observation(true, 10, 10)); assertTrue(jumping.jump());
        for (int tick = 0; tick < 150; tick++) {
            var d = execution.tick(observation(true, 11.2, 10));
            assertFalse(d.completed()); assertFalse(d.jump() && d.use());
        }
        var done = execution.tick(observation(true, 11, 11));
        assertTrue(done.completed()); assertFalse(done.jump()); assertFalse(done.use()); assertEquals(1, execution.result());
    }
    @Test void interruptedObservationOrAlignmentDiscardsTrialsAndRestartsAtJump() {
        var execution = AdaptiveTowerUpFunction.adaptiveTowerUp(10, 20).begin(new SplittableRandom(5));
        execution.tick(observation(true, 10, 10));
        var missing = execution.tick(new AdaptiveTowerUpFunction.Observation(false, true, false, 1, 2, null));
        assertFalse(missing.jump()); assertFalse(missing.use()); assertEquals(0, missing.mouseDy());
        assertTrue(execution.tick(observation(true, 10, 10)).jump());
        assertFalse(execution.tick(observation(false, 10, 10)).jump());
        assertTrue(execution.tick(observation(true, 10, 10)).jump());
        assertEquals(0, execution.learningStatus().trials());
    }
    @Test void heldSignalSamplesOnceAndStopsWhilePerceptionIsUnavailable() {
        AtomicBoolean held = new AtomicBoolean(true); AtomicInteger calls = new AtomicInteger();
        var execution = AdaptiveTowerUpFunction.adaptiveTowerUpWhile(() -> { calls.incrementAndGet(); return held.get(); })
            .begin(new SplittableRandom(9));
        execution.tick(observation(true, 10, 10)); execution.tick(observation(true, 12, 12));
        held.set(false);
        var stopped = execution.tick(new AdaptiveTowerUpFunction.Observation(false, false, false, 0, 0, null));
        assertTrue(stopped.completed()); assertFalse(stopped.jump()); assertFalse(stopped.use());
        assertEquals(3, calls.get()); assertEquals(2, execution.result());
        execution.tick(observation(true, 13, 13)); assertEquals(3, calls.get());
    }
    @Test void stopDuringUseAndCancellationReleaseBothKeysPermanently() {
        AtomicBoolean held = new AtomicBoolean(true);
        var execution = AdaptiveTowerUpFunction.adaptiveTowerUpWhile(held::get).begin(new SplittableRandom(6));
        boolean sawUse = false;
        for (int tick = 0; tick < 60 && !sawUse; tick++) sawUse = execution.tick(observation(true, 10, 10)).use();
        assertTrue(sawUse); held.set(false);
        var stopped = execution.tick(observation(true, 10, 10)); assertTrue(stopped.completed()); assertFalse(stopped.use());
        var cancelled = AdaptiveTowerUpFunction.adaptiveTowerUp(10, 20).begin();
        cancelled.tick(observation(true, 10, 10)); assertFalse(cancelled.cancel().jump());
        assertFalse(cancelled.tick(observation(true, 10, 10)).use());
    }
    @Test void deferredBoundsCacheMismatchNoOpAndValidationMatchVerticalFunctions() {
        AtomicInteger calls = new AtomicInteger();
        Supplier<?> start = () -> { calls.incrementAndGet(); return (Supplier<Integer>) () -> 10; };
        var definition = AdaptiveTowerUpFunction.adaptiveTowerUp(start, 15);
        assertEquals(5, definition.cost()); assertEquals(5, definition.cost()); assertEquals(1, calls.get());
        assertTrue(definition.begin().tick(observation(true, 9, 9)).jump());
        var noop = definition.begin().tick(observation(true, 15, 15));
        assertTrue(noop.completed()); assertFalse(noop.jump()); assertFalse(noop.use());
        assertTrue(AdaptiveTowerUpFunction.adaptiveTowerUp(10, 10).begin().tick(observation(true, 10, 10)).completed());
        assertThrows(IllegalArgumentException.class, () -> AdaptiveTowerUpFunction.adaptiveTowerUp(15, 10).bind());
        assertThrows(ArithmeticException.class, () -> AdaptiveTowerUpFunction.adaptiveTowerUp(Integer.MIN_VALUE, Integer.MAX_VALUE).bind());
    }
}
