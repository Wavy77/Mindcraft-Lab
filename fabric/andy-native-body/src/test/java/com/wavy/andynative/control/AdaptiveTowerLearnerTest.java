package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.AdaptiveTowerLearner.Feedback;
import com.wavy.andynative.control.AdaptiveTowerLearner.Mode;
import com.wavy.andynative.motor.TowerRhythmMotor;
import com.wavy.andynative.perception.SelfVelocitySensation.Phase;
import java.util.ArrayList;
import java.util.SplittableRandom;
import org.junit.jupiter.api.Test;

final class AdaptiveTowerLearnerTest {
    private void cycle(AdaptiveTowerLearner l, Phase use, boolean airborneStart, boolean progress) {
        l.observe(new Feedback(0, 0, !airborneStart, 0));
        l.observe(new Feedback(1, .2, false, 0));
        if (use == Phase.FALLING) l.observe(new Feedback(1, -.2, false, 0));
        l.actionIssued(new TowerRhythmMotor.Decision(false, true, TowerRhythmMotor.Phase.USE, false));
        l.observe(new Feedback(1, -.2, false, 0));
        l.endCycle(new Feedback(progress ? 1 : 0, 0, true, progress ? 1 : 0));
    }
    @Test void earlyUseMovesLaterAndLateUseMovesEarlier() {
        var early = new AdaptiveTowerLearner(new SplittableRandom(1)); var before = early.rhythm();
        cycle(early, Phase.RISING, false, false);
        assertEquals(before.delayTicks() + 1, early.rhythm().delayTicks());
        assertEquals(before.jumpTicks(), early.rhythm().jumpTicks());
        var late = new AdaptiveTowerLearner(new SplittableRandom(1)); before = late.rhythm();
        cycle(late, Phase.FALLING, false, false);
        assertEquals(before.delayTicks() - 1, late.rhythm().delayTicks());
    }
    @Test void jumpingBeforeLandingAdjustsRestRatherThanUseDelay() {
        var l = new AdaptiveTowerLearner(new SplittableRandom(1)); var before = l.rhythm();
        cycle(l, Phase.RISING, true, false);
        assertEquals(before.restTicks() + 1, l.rhythm().restTicks());
        assertEquals(before.delayTicks(), l.rhythm().delayTicks());
    }
    @Test void keepsSuccessfulRhythmLocksAndReopensAfterTwoFailures() {
        var l = new AdaptiveTowerLearner(new SplittableRandom(1)); var before = l.rhythm();
        for (int i = 0; i < 3; i++) cycle(l, Phase.RISING, false, true);
        assertEquals(Mode.LOCKED, l.status().mode()); assertEquals(before, l.rhythm());
        cycle(l, Phase.RISING, false, false); assertEquals(Mode.LOCKED, l.status().mode());
        cycle(l, Phase.RISING, false, false); assertEquals(Mode.EXPLORING, l.status().mode());
    }
    @Test void ambiguousFeedbackChangesOnlyOneFieldByOneTickAndLogsOldAppliedRhythm() {
        var events = new ArrayList<JsonObject>();
        var l = new AdaptiveTowerLearner(new SplittableRandom(2), (type, p) -> {
            var e = p.deepCopy(); e.addProperty("type", type); events.add(e);
        });
        var before = l.rhythm(); l.observe(new Feedback(0, 0, true, 0)); l.endCycle(new Feedback(0, 0, true, 0));
        var after = l.rhythm();
        assertEquals(1, Math.abs(before.jumpTicks()-after.jumpTicks()) + Math.abs(before.delayTicks()-after.delayTicks())
            + Math.abs(before.useTicks()-after.useTicks()) + Math.abs(before.restTicks()-after.restTicks()));
        var completed = events.stream().filter(e -> e.get("type").getAsString().equals("cycle_completed")).findFirst().orElseThrow();
        assertEquals(AdaptiveTowerLearner.json(before), completed.get("applied_rhythm"));
        assertTrue(l.status().correction().contains("ambiguous"));
        assertFalse(events.toString().contains("score"));
    }
    @Test void pauseDiscardsPartialEvidenceAndRandomSeedIsRepeatable() {
        var a = new AdaptiveTowerLearner(new SplittableRandom(1));
        var b = new AdaptiveTowerLearner(new SplittableRandom(1)); assertEquals(a.rhythm(), b.rhythm());
        a.observe(new Feedback(0, .3, false, 0)); a.pause(); assertEquals(0, a.status().trials());
        assertEquals(Phase.RISING, new Feedback(0, .1, false, 0).motion());
        assertThrows(IllegalArgumentException.class, () -> new Feedback(Double.NaN, 0, false, 0));
    }
    @Test void aUseWindowSpanningTheApexHasAmbiguousTimingEvidence() {
        var l = new AdaptiveTowerLearner(new SplittableRandom(1));
        l.observe(new Feedback(0, 0, true, 0));
        l.observe(new Feedback(1, .2, false, 0));
        var use = new TowerRhythmMotor.Decision(false, true, TowerRhythmMotor.Phase.USE, false);
        l.actionIssued(use); l.observe(new Feedback(1, -.2, false, 0)); l.actionIssued(use);
        l.endCycle(new Feedback(0, 0, true, 0));
        assertTrue(l.status().correction().contains("ambiguous"));
    }
}
