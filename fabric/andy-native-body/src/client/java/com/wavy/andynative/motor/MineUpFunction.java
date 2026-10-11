package com.wavy.andynative.motor;

import com.wavy.andynative.control.TowerToDig;
import com.wavy.andynative.control.TowerToDig.Phase;
import java.util.Objects;
import java.util.OptionalInt;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;

/** Composes existing signal functions; perception policy never enters their muscles. */
public final class MineUpFunction {
    public static Definition mineUp(Number start, Number end) { return new Definition(start, end); }
    public static Definition mineUp(Supplier<?> start, Number end) { return new Definition(start, end); }
    public static Definition mineUp(Number start, Supplier<?> end) { return new Definition(start, end); }
    public static Definition mineUp(Supplier<?> start, Supplier<?> end) { return new Definition(start, end); }
    public static SignalDefinition mineUpWhile(BooleanSupplier signal) { return new SignalDefinition(signal); }

    public static final class Definition {
        private final Object start, end;
        private Bound bound;
        private Definition(Object start, Object end) { this.start = Objects.requireNonNull(start); this.end = Objects.requireNonNull(end); }
        public synchronized Bound bind() {
            if (bound != null) return bound;
            int s = VerticalFunctionArguments.integer(start, "start");
            int e = VerticalFunctionArguments.integer(end, "end");
            if (s > e) throw new IllegalArgumentException("mineUp requires start <= end");
            return bound = new Bound(s, e, Math.subtractExact(e, s));
        }
        /** Planned vertical distance, not a count of blocks mined or placed. */
        public int cost() { return bind().cost(); }
        public Execution begin() { return new Execution(bind(), () -> true); }
    }
    public static final class SignalDefinition {
        private final BooleanSupplier signal;
        private SignalDefinition(BooleanSupplier signal) { this.signal = Objects.requireNonNull(signal); }
        public OptionalInt declaredCost() { return OptionalInt.empty(); }
        public Execution begin() { return new Execution(null, signal); }
    }
    public record Bound(int startY, int endY, int cost) {}
    public record Observation(TowerToDig.Perception perception, DigUpFunction.Observation dig,
                              TowerUpFunction.Observation tower, int supportedY) {}
    public record Decision(boolean forward, boolean attack, boolean jump, boolean use, int hotbarSlot,
                           double mouseDx, double mouseDy, Phase phase, boolean switched,
                           boolean completed, String detail) {}

    public static final class Execution {
        private final Bound bound;
        private final BooleanSupplier signal;
        private final TowerToDig selector = new TowerToDig();
        private DigUpFunction.Execution dig;
        private TowerUpFunction.Execution tower;
        private Phase phase = Phase.WAIT;
        private Integer observedStart;
        private int maximumSupportedY;
        private boolean complete, cancelled;

        private Execution(Bound bound, BooleanSupplier signal) { this.bound = bound; this.signal = signal; }
        public Decision tick(Observation o) {
            if (complete || cancelled) return stopped(complete, cancelled ? "cancelled" : completionDetail());
            if (observedStart == null) { observedStart = o.supportedY(); maximumSupportedY = o.supportedY(); }
            maximumSupportedY = Math.max(maximumSupportedY, o.supportedY());
            // Confirmed support height avoids completing merely at the apex of a jump.
            if (!(bound == null ? signal.getAsBoolean() : o.supportedY() < bound.endY())) {
                complete = true; releaseChildren(); return stopped(true, completionDetail());
            }
            var choice = selector.tick(o.perception());
            if (choice.phase() != phase) {
                // Cancel/recreate terminal child executions; no attack/jump/use overlap.
                releaseChildren(); phase = choice.phase();
                if (phase == Phase.DIG) dig = DigUpFunction.digUpWhile(() -> true).begin();
                if (phase == Phase.TOWER) tower = TowerUpFunction.towerUpWhile(() -> true).begin();
            }
            if (phase == Phase.DIG) {
                var d = dig.tick(o.dig());
                return new Decision(d.forward(), d.attack(), false, false, d.hotbarSlot(), d.mouseDx(), d.mouseDy(),
                    phase, choice.switched(), false, choice.reason());
            }
            if (phase == Phase.TOWER) {
                var d = tower.tick(o.tower());
                return new Decision(d.forward(), false, d.jump(), d.use(), -1, d.mouseDx(), d.mouseDy(),
                    phase, choice.switched(), false, choice.reason());
            }
            boolean aligning = o.perception().available() && !o.perception().centered();
            return new Decision(aligning && o.dig().moveTowardCenter(), false, false, false, -1,
                aligning ? o.dig().mouseDx() : 0, aligning ? o.dig().mouseDy() : 0,
                phase, choice.switched(), false, choice.reason());
        }
        public Decision cancel() { cancelled = !complete; releaseChildren(); return stopped(complete, "cancelled"); }
        public int result() {
            if (!complete) throw new IllegalStateException("mineUp has not completed");
            return bound == null ? Math.max(0, maximumSupportedY - observedStart) : bound.cost();
        }
        private void releaseChildren() {
            if (dig != null) dig.cancel();
            if (tower != null) tower.cancel();
            dig = null; tower = null;
        }
        private String completionDetail() { return bound == null ? "signal_cleared" : "end_y_reached"; }
        private Decision stopped(boolean done, String reason) {
            return new Decision(false, false, false, false, -1, 0, 0, Phase.WAIT, false, done, reason);
        }
    }
}
