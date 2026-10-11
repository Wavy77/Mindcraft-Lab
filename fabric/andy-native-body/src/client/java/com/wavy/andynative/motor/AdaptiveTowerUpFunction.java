package com.wavy.andynative.motor;

import com.wavy.andynative.control.AdaptiveTowerLearner;
import com.wavy.andynative.record.LearningTrace;
import java.util.Objects;
import java.util.OptionalInt;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import java.util.random.RandomGenerator;

/** A separate adaptive composition; the original TowerUpFunction is not modified. */
public final class AdaptiveTowerUpFunction {
    public static Definition adaptiveTowerUp(Number start, Number end) { return new Definition(start, end); }
    public static Definition adaptiveTowerUp(Supplier<?> start, Number end) { return new Definition(start, end); }
    public static Definition adaptiveTowerUp(Number start, Supplier<?> end) { return new Definition(start, end); }
    public static Definition adaptiveTowerUp(Supplier<?> start, Supplier<?> end) { return new Definition(start, end); }
    public static SignalDefinition adaptiveTowerUpWhile(BooleanSupplier signal) { return new SignalDefinition(signal); }
    public static final class Definition {
        private final Object start, end;
        private Bound bound;
        private Definition(Object start, Object end) { this.start = Objects.requireNonNull(start); this.end = Objects.requireNonNull(end); }
        public synchronized Bound bind() {
            if (bound != null) return bound;
            int s = VerticalFunctionArguments.integer(start, "start"), e = VerticalFunctionArguments.integer(end, "end");
            if (s > e) throw new IllegalArgumentException("adaptiveTowerUp requires start <= end");
            return bound = new Bound(s, e, Math.subtractExact(e, s));
        }
        public int cost() { return bind().cost(); }
        public Execution begin() { return new Execution(bind(), () -> true, new AdaptiveTowerLearner()); }
        public Execution begin(RandomGenerator random) { return new Execution(bind(), () -> true, new AdaptiveTowerLearner(random)); }
        public Execution begin(RandomGenerator random, LearningTrace trace) { return new Execution(bind(), () -> true, new AdaptiveTowerLearner(random, trace)); }
    }
    public static final class SignalDefinition {
        private final BooleanSupplier signal;
        private SignalDefinition(BooleanSupplier signal) { this.signal = Objects.requireNonNull(signal); }
        public OptionalInt declaredCost() { return OptionalInt.empty(); }
        public Execution begin() { return new Execution(null, signal, new AdaptiveTowerLearner()); }
        public Execution begin(RandomGenerator random) { return new Execution(null, signal, new AdaptiveTowerLearner(random)); }
        public Execution begin(RandomGenerator random, LearningTrace trace) { return new Execution(null, signal, new AdaptiveTowerLearner(random, trace)); }
    }
    public record Bound(int startY, int endY, int cost) {}
    public record Observation(boolean available, boolean aligned, boolean moveTowardCenter,
                              double mouseDx, double mouseDy, AdaptiveTowerLearner.Feedback feedback) {}
    public record Decision(boolean forward, boolean jump, boolean use, double mouseDx, double mouseDy,
                           boolean completed, String detail) {}
    public static final class Execution {
        private final Bound bound;
        private final BooleanSupplier signal;
        private final AdaptiveTowerLearner learner;
        private final TowerRhythmMotor motor;
        private Double observedStart;
        private double maximumSupport;
        private boolean completed, cancelled, pendingCycleEnd;
        private Execution(Bound bound, BooleanSupplier signal, AdaptiveTowerLearner learner) {
            this.bound = bound; this.signal = signal; this.learner = learner; motor = new TowerRhythmMotor(learner.rhythm());
        }
        public Decision tick(Observation o) {
            if (completed || cancelled) return stopped(cancelled ? "cancelled" : completionDetail());
            // A held signal is sampled once even while observations/alignment are unavailable.
            boolean active = bound != null || signal.getAsBoolean();
            if (o.available() && o.feedback() != null) {
                double support = o.feedback().supportY();
                if (observedStart == null) { observedStart = support; maximumSupport = support; }
                maximumSupport = Math.max(maximumSupport, support);
                if (bound != null && support >= bound.endY()) active = false;
            }
            if (!active) { completed = true; learner.pause(); motor.release(); return stopped(completionDetail()); }
            if (!o.available() || o.feedback() == null || !o.aligned()) {
                pause();
                return new Decision(o.available() && o.moveTowardCenter(), false, false,
                    o.available() ? o.mouseDx() : 0, o.available() ? o.mouseDy() : 0, false,
                    o.available() ? "aligning_adaptive_tower" : "perception_unavailable");
            }
            // Evaluate only after the last command had a physics tick to take effect.
            if (pendingCycleEnd) {
                learner.endCycle(o.feedback()); motor.setRhythm(learner.rhythm()); pendingCycleEnd = false;
            }
            learner.observe(o.feedback());
            var d = motor.tick();
            learner.actionIssued(d);
            pendingCycleEnd = d.cycleCompleted();
            return new Decision(false, d.jump(), d.use(), o.mouseDx(), o.mouseDy(), false,
                learner.status().mode().name().toLowerCase(java.util.Locale.ROOT) + ":" + d.phase().name().toLowerCase(java.util.Locale.ROOT));
        }
        public Decision cancel() { cancelled = !completed; learner.pause(); motor.release(); return stopped(cancelled ? "cancelled" : completionDetail()); }
        public void pause() { motor.resetCycle(); learner.pause(); pendingCycleEnd = false; }
        public int result() {
            if (!completed) throw new IllegalStateException("adaptiveTowerUp has not completed");
            return bound == null ? (int) Math.max(0, Math.floor(maximumSupport - (observedStart == null ? 0 : observedStart) + 1.e-5)) : bound.cost();
        }
        public AdaptiveTowerLearner.Status learningStatus() { return learner.status(); }
        private String completionDetail() { return bound == null ? "signal_cleared" : "end_y_reached"; }
        private Decision stopped(String detail) { return new Decision(false, false, false, 0, 0, completed, detail); }
    }
}
