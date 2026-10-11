package com.wavy.andynative.motor;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.Objects;
import java.util.OptionalInt;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.DoubleSupplier;
import java.util.function.IntSupplier;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

/**
 * Declarative downward-dig function. Termination policy and cost live here;
 * physical centering, looking, tool changes, and held attack live in the
 * independent {@link DownwardMiningMotor} muscle.
 */
public final class DigDownFunction {
    public static final double TARGET_YAW_DEGREES = 0.0;
    public static final double TARGET_PITCH_DEGREES = 90.0;
    private static final int MAX_DEFERRED_DEPTH = 32;

    private DigDownFunction() {
    }

    public static Definition digdown(Number start, Number end) {
        return new Definition(start, end);
    }

    public static Definition digdown(Supplier<?> start, Number end) {
        return new Definition(start, end);
    }

    public static Definition digdown(Number start, Supplier<?> end) {
        return new Definition(start, end);
    }

    public static Definition digdown(Supplier<?> start, Supplier<?> end) {
        return new Definition(start, end);
    }

    /** Open-ended form whose live continuation signal is sampled once per tick. */
    public static SignalDefinition digdownWhile(BooleanSupplier signal) {
        return new SignalDefinition(signal);
    }

    /** An unresolved bounded function call. Binding is lazy, cached, and motor-free. */
    public static final class Definition {
        private final Object start;
        private final Object end;
        private Bound bound;

        private Definition(Object start, Object end) {
            this.start = Objects.requireNonNull(start, "start");
            this.end = Objects.requireNonNull(end, "end");
        }

        /** Resolves and freezes numeric arguments without producing motor input. */
        public synchronized Bound bind() {
            if (bound != null) return bound;
            int startY = resolveInteger(start, "start");
            int endY = resolveInteger(end, "end");
            if (startY < endY) {
                throw new IllegalArgumentException("digdown requires start >= end");
            }
            bound = new Bound(startY, endY, Math.subtractExact(startY, endY));
            return bound;
        }

        /** Returns the declared number of downward work units without executing the action. */
        public int cost() {
            return bind().cost();
        }

        public Execution begin() {
            Bound action = bind();
            return new Execution(
                action,
                observation -> observation.feetY() > action.endY(),
                "end_y_reached"
            );
        }
    }

    /** A live-signal call has no honest pre-execution cost. */
    public static final class SignalDefinition {
        private final BooleanSupplier signal;

        private SignalDefinition(BooleanSupplier signal) {
            this.signal = Objects.requireNonNull(signal, "signal");
        }

        public Execution begin() {
            return new Execution(null, ignored -> signal.getAsBoolean(), "signal_cleared");
        }

        public OptionalInt declaredCost() {
            return OptionalInt.empty();
        }
    }

    public record Bound(int startY, int endY, int cost) {
        public Aim aim() {
            return new Aim(TARGET_YAW_DEGREES, TARGET_PITCH_DEGREES);
        }
    }

    /** Absolute Minecraft look target used by the runtime alignment adapter. */
    public record Aim(double yawDegrees, double pitchDegrees) {
    }

    /** One observation supplied by the runtime on each client tick. */
    public record Observation(
        int feetY,
        boolean alignedWithBlockBelow,
        boolean moveTowardCenter,
        int appropriateHotbarSlot,
        double mouseDx,
        double mouseDy
    ) {
        DownwardMiningMotor.Observation motorObservation() {
            return new DownwardMiningMotor.Observation(
                alignedWithBlockBelow,
                moveTowardCenter,
                appropriateHotbarSlot,
                mouseDx,
                mouseDy
            );
        }
    }

    /** Motor output plus lifecycle state for one tick of the composed action. */
    public record Decision(
        boolean forward,
        boolean attack,
        int hotbarSlot,
        double mouseDx,
        double mouseDy,
        boolean completed,
        boolean failed,
        String detail
    ) {
        private static Decision active(DownwardMiningMotor.Decision motor) {
            return new Decision(
                motor.forward(), motor.attack(), motor.hotbarSlot(),
                motor.mouseDx(), motor.mouseDy(), false, false, motor.detail()
            );
        }

        private static Decision stopped(boolean completed, String detail) {
            return new Decision(false, false, -1, 0.0, 0.0, completed, false, detail);
        }
    }

    public enum Phase {
        ALIGNING,
        DIGGING,
        COMPLETE,
        CANCELLED
    }

    @FunctionalInterface
    private interface Continuation {
        boolean shouldContinue(Observation observation);
    }

    /** Composition of one termination policy and one independent motor muscle. */
    public static final class Execution {
        private final Bound action;
        private final Continuation continuation;
        private final String completionDetail;
        private final DownwardMiningMotor motor = new DownwardMiningMotor();
        private Phase phase = Phase.ALIGNING;
        private String detail = "waiting_for_downward_alignment";
        private Integer observedStartY;
        private int minimumObservedY;

        private Execution(Bound action, Continuation continuation, String completionDetail) {
            this.action = action;
            this.continuation = continuation;
            this.completionDetail = completionDetail;
        }

        public Decision tick(Observation observation) {
            Objects.requireNonNull(observation, "observation");
            if (phase == Phase.COMPLETE) return Decision.stopped(true, detail);
            if (phase == Phase.CANCELLED) return Decision.stopped(false, detail);

            observeProgress(observation.feetY());
            if (!continuation.shouldContinue(observation)) {
                motor.release();
                phase = Phase.COMPLETE;
                detail = completionDetail;
                return Decision.stopped(true, detail);
            }

            DownwardMiningMotor.Decision motorDecision = motor.tick(observation.motorObservation());
            phase = motor.phase() == DownwardMiningMotor.Phase.DIGGING
                ? Phase.DIGGING
                : Phase.ALIGNING;
            detail = motorDecision.detail();
            return Decision.active(motorDecision);
        }

        /** External cancellation is distinct from normal continuation ending. */
        public Decision cancel() {
            if (phase != Phase.COMPLETE) {
                motor.release();
                phase = Phase.CANCELLED;
                detail = "cancelled";
            }
            return Decision.stopped(phase == Phase.COMPLETE, detail);
        }

        /**
         * Bounded calls return declared cost. Signal calls return observed
         * downward progress because no cost can be known before execution.
         */
        public int result() {
            if (phase != Phase.COMPLETE) {
                throw new IllegalStateException("digdown has not completed");
            }
            return action == null ? observedProgress() : action.cost();
        }

        public OptionalInt declaredCost() {
            return action == null ? OptionalInt.empty() : OptionalInt.of(action.cost());
        }

        public Bound action() {
            if (action == null) {
                throw new IllegalStateException("signal-driven digdown has no bounded action");
            }
            return action;
        }

        public Phase phase() {
            return phase;
        }

        public boolean attackLatched() {
            return motor.attackLatched();
        }

        public String detail() {
            return detail;
        }

        private void observeProgress(int feetY) {
            if (observedStartY == null) {
                observedStartY = feetY;
                minimumObservedY = feetY;
            } else {
                minimumObservedY = Math.min(minimumObservedY, feetY);
            }
        }

        private int observedProgress() {
            return observedStartY == null ? 0 : Math.max(0, observedStartY - minimumObservedY);
        }
    }

    private static int resolveInteger(Object initial, String name) {
        Object value = initial;
        Set<Object> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        for (int depth = 0; depth <= MAX_DEFERRED_DEPTH; depth++) {
            if (value == null) {
                throw new IllegalArgumentException(name + " resolved to null");
            }
            if (value instanceof Number number) return exactInteger(number, name);
            if (!seen.add(value)) {
                throw new IllegalArgumentException(name + " contains a deferred-value cycle");
            }
            if (value instanceof Supplier<?> supplier) {
                value = supplier.get();
            } else if (value instanceof IntSupplier supplier) {
                value = supplier.getAsInt();
            } else if (value instanceof LongSupplier supplier) {
                value = supplier.getAsLong();
            } else if (value instanceof DoubleSupplier supplier) {
                value = supplier.getAsDouble();
            } else {
                throw new IllegalArgumentException(
                    name + " must be a number or a deferred function resolving to a number");
            }
        }
        throw new IllegalArgumentException(name + " exceeded maximum deferred depth");
    }

    private static int exactInteger(Number number, String name) {
        try {
            if (number instanceof BigInteger integer) return integer.intValueExact();
            if (number instanceof BigDecimal decimal) return decimal.intValueExact();
            if (number instanceof Byte || number instanceof Short || number instanceof Integer) {
                return number.intValue();
            }
            if (number instanceof Long value) return Math.toIntExact(value);
            double value = number.doubleValue();
            if (!Double.isFinite(value) || value != Math.rint(value)
                || value < Integer.MIN_VALUE || value > Integer.MAX_VALUE) {
                throw new ArithmeticException("not an exact integer");
            }
            return (int) value;
        } catch (ArithmeticException error) {
            throw new IllegalArgumentException(name + " must resolve to an exact 32-bit integer", error);
        }
    }
}
