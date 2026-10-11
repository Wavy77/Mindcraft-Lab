package com.wavy.andynative.motor;

import java.util.Objects;
import java.util.OptionalInt;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;

/** A straight horizontal distance or live signal composed with a side-mining muscle. */
public final class DigSideFunction {
    private DigSideFunction() {}
    public static Definition digSide(Number distance) { return new Definition(distance); }
    public static Definition digSide(Supplier<?> distance) { return new Definition(distance); }
    public static SignalDefinition digSideWhile(BooleanSupplier signal) { return new SignalDefinition(signal); }

    public static final class Definition {
        private final Object distance;
        private Integer bound;
        private Definition(Object distance) { this.distance = Objects.requireNonNull(distance); }
        public synchronized int bind() {
            if (bound == null) {
                int value = VerticalFunctionArguments.integer(distance, "distance");
                if (value < 0) throw new IllegalArgumentException("digSide distance must be nonnegative");
                Math.multiplyExact(value, 2);
                bound = value;
            }
            return bound;
        }
        /** Declared two-cell work per forward block; actual mined count is reported by the adapter. */
        public int cost() { return Math.multiplyExact(bind(), 2); }
        public Execution begin() { return new Execution(bind(), null); }
    }
    public static final class SignalDefinition {
        private final BooleanSupplier signal;
        private SignalDefinition(BooleanSupplier signal) { this.signal = Objects.requireNonNull(signal); }
        public OptionalInt declaredCost() { return OptionalInt.empty(); }
        public Execution begin() { return new Execution(null, signal); }
    }
    public record Observation(double forwardProgress, SideMiningMotor.Observation motor, int clearedBlocks) {
        public Observation(double forwardProgress, SideMiningMotor.Observation motor) {
            this(forwardProgress, motor, 0);
        }
        public Observation {
            if (!Double.isFinite(forwardProgress)) throw new IllegalArgumentException("progress must be finite");
            if (clearedBlocks < 0) throw new IllegalArgumentException("clearedBlocks must be nonnegative");
            Objects.requireNonNull(motor);
        }
    }
    public record Decision(SideMiningMotor.Decision motor, boolean completed, String detail) {}

    public static final class Execution {
        private final Integer distance;
        private final BooleanSupplier signal;
        private final SideMiningMotor motor = new SideMiningMotor();
        private boolean complete, cancelled;
        private double maximumProgress;
        private int clearedBlocks;
        private Execution(Integer distance, BooleanSupplier signal) { this.distance = distance; this.signal = signal; }
        public Decision tick(Observation observation) {
            if (complete || cancelled) return stopped();
            maximumProgress = Math.max(maximumProgress, observation.forwardProgress());
            clearedBlocks = Math.max(clearedBlocks, observation.clearedBlocks());
            boolean keepGoing = distance == null ? signal.getAsBoolean() : observation.forwardProgress() < distance;
            if (!keepGoing) { complete = true; motor.release(); return stopped(); }
            return new Decision(motor.tick(observation.motor()), false, motor.latched() ? "digging_side" : "aligning_side");
        }
        public Decision cancel() { if (!complete) cancelled = true; motor.release(); return stopped(); }
        public boolean latched() { return motor.latched(); }
        public double progress() { return maximumProgress; }
        public int result() {
            if (!complete) throw new IllegalStateException("digSide has not completed");
            return distance == null ? clearedBlocks : Math.multiplyExact(distance, 2);
        }
        private Decision stopped() {
            return new Decision(new SideMiningMotor.Decision(false, false, -1, 0, 0), complete,
                cancelled ? "cancelled" : distance == null ? "signal_cleared" : "distance_reached");
        }
    }
}
