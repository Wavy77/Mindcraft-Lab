package com.wavy.andynative.motor;

import java.util.Objects;
import java.util.OptionalInt;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;

/** Upward mining function composed with the independent upward-mining muscle. */
public final class DigUpFunction {
    public static Definition digUp(Number start, Number end) { return new Definition(start, end); }
    public static Definition digUp(Supplier<?> start, Number end) { return new Definition(start, end); }
    public static Definition digUp(Number start, Supplier<?> end) { return new Definition(start, end); }
    public static Definition digUp(Supplier<?> start, Supplier<?> end) { return new Definition(start, end); }
    public static SignalDefinition digUpWhile(BooleanSupplier signal) { return new SignalDefinition(signal); }

    public static final class Definition {
        private final Object start, end;
        private Bound bound;
        private Definition(Object start, Object end) { this.start = Objects.requireNonNull(start); this.end = Objects.requireNonNull(end); }
        public synchronized Bound bind() {
            if (bound != null) return bound;
            int s = VerticalFunctionArguments.integer(start, "start");
            int e = VerticalFunctionArguments.integer(end, "end");
            if (s > e) throw new IllegalArgumentException("digUp requires start <= end");
            return bound = new Bound(s, e, Math.subtractExact(e, s));
        }
        public int cost() { return bind().cost(); }
        public Execution begin() { Bound b = bind(); return new Execution(b, () -> true); }
    }
    public static final class SignalDefinition {
        private final BooleanSupplier signal;
        private SignalDefinition(BooleanSupplier signal) { this.signal = Objects.requireNonNull(signal); }
        public OptionalInt declaredCost() { return OptionalInt.empty(); }
        public Execution begin() { return new Execution(null, signal); }
    }
    public record Bound(int startY, int endY, int cost) {}
    public record Observation(int feetY, boolean aligned, boolean moveTowardCenter, int hotbarSlot,
                              double mouseDx, double mouseDy) {}
    public record Decision(boolean forward, boolean attack, int hotbarSlot, double mouseDx, double mouseDy,
                           boolean completed, String detail) {}

    public static final class Execution {
        private final Bound bound;
        private final BooleanSupplier signal;
        private final UpwardMiningMotor motor = new UpwardMiningMotor();
        private Integer observedStart;
        private int maximumY;
        private boolean complete;
        private boolean cancelled;
        private Execution(Bound bound, BooleanSupplier signal) { this.bound = bound; this.signal = signal; }
        public Decision tick(Observation o) {
            if (complete || cancelled) return stopped(complete, cancelled ? "cancelled" : completionDetail());
            if (observedStart == null) { observedStart = o.feetY(); maximumY = o.feetY(); }
            maximumY = Math.max(maximumY, o.feetY());
            boolean keepGoing = bound == null ? signal.getAsBoolean() : o.feetY() < bound.endY();
            if (!keepGoing) { complete = true; motor.release(); return stopped(true, completionDetail()); }
            var d = motor.tick(new UpwardMiningMotor.Observation(o.aligned(), o.moveTowardCenter(),
                o.hotbarSlot(), o.mouseDx(), o.mouseDy()));
            return new Decision(d.forward(), d.attack(), d.hotbarSlot(), d.mouseDx(), d.mouseDy(), false, d.detail());
        }
        public Decision cancel() { cancelled = !complete; motor.release(); return stopped(complete, cancelled ? "cancelled" : completionDetail()); }
        public int result() {
            if (!complete) throw new IllegalStateException("digUp has not completed");
            return bound == null ? Math.max(0, maximumY - observedStart) : bound.cost();
        }
        public boolean latched() { return motor.latched(); }
        private String completionDetail() { return bound == null ? "signal_cleared" : "end_y_reached"; }
        private static Decision stopped(boolean complete, String detail) { return new Decision(false, false, -1, 0, 0, complete, detail); }
    }
}
