package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.control.AdaptiveTowerLearner.Feedback;
import com.wavy.andynative.control.AdaptiveTowerLearner.Mode;
import java.util.SplittableRandom;
import org.junit.jupiter.api.Test;

/** Approximate normal-jump/input feedback harness, not a substitute for a live game test. */
final class AdaptiveTowerSimulationTest {
    private static final class Column {
        double feet, support, velocity;
        boolean grounded = true;
        int cooldown;
        AdaptiveTowerUpFunction.Observation observation() {
            return new AdaptiveTowerUpFunction.Observation(true, true, false, 0, 0,
                new Feedback(feet, velocity, grounded, support));
        }
        void step(AdaptiveTowerUpFunction.Decision d, boolean hasPlacementItem) {
            assertFalse(d.jump() && d.use());
            if (cooldown > 0) cooldown--;
            if (d.jump() && grounded) { velocity = .42; grounded = false; }
            if (d.use() && cooldown == 0) {
                cooldown = 4;
                if (hasPlacementItem && feet - support > 1.00001) support++;
            }
            if (!grounded) {
                feet += velocity; velocity = (velocity - .08) * .98;
                if (feet <= support) { feet = support; velocity = 0; grounded = true; }
            }
        }
    }
    @Test void discoversAndKeepsAProductiveRhythmFromApproximateJumpAndClickFeedback() {
        for (long seed = 1; seed <= 64; seed++) {
            var execution = AdaptiveTowerUpFunction.adaptiveTowerUpWhile(() -> true).begin(new SplittableRandom(seed));
            var column = new Column();
            for (int tick = 0; tick < 50000 && execution.learningStatus().mode() != Mode.LOCKED; tick++) {
                column.step(execution.tick(column.observation()), true);
            }
            assertEquals(Mode.LOCKED, execution.learningStatus().mode(), "seed " + seed);
            var rhythm = execution.learningStatus().rhythm(); double before = column.support;
            for (int tick = 0; tick < rhythm.periodTicks() * 16; tick++) {
                column.step(execution.tick(column.observation()), true);
            }
            assertEquals(Mode.LOCKED, execution.learningStatus().mode());
            assertEquals(rhythm, execution.learningStatus().rhythm()); assertTrue(column.support > before + 8);
        }
    }
    @Test void ordinaryJumpingWithoutAPlacementItemNeverCountsAsTowering() {
        var execution = AdaptiveTowerUpFunction.adaptiveTowerUpWhile(() -> true).begin(new SplittableRandom(1));
        var column = new Column(); double highest = 0;
        for (int tick = 0; tick < 3000; tick++) {
            column.step(execution.tick(column.observation()), false); highest = Math.max(highest, column.feet);
        }
        assertTrue(highest > 1); assertEquals(0, column.support);
        assertEquals(Mode.EXPLORING, execution.learningStatus().mode());
        assertEquals(0, execution.learningStatus().stableCycles());
    }
}
