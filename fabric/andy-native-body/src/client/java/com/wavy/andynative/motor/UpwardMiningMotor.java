package com.wavy.andynative.motor;

/** World-blind muscle: align, then keep attack held while accepting tool changes. */
public final class UpwardMiningMotor {
    private boolean latched;
    private boolean released;

    public Decision tick(Observation observation) {
        if (released) return Decision.released();
        if (!latched && !observation.aligned()) {
            return new Decision(observation.moveTowardCenter(), false,
                observation.hotbarSlot(), observation.mouseDx(), observation.mouseDy(), "aligning_upward");
        }
        latched = true;
        return new Decision(false, true, observation.hotbarSlot(), observation.mouseDx(), observation.mouseDy(),
            observation.aligned() ? "digging_up" : "realigning_while_attack_held");
    }

    public Decision release() { released = true; return Decision.released(); }
    public boolean latched() { return latched; }

    public record Observation(boolean aligned, boolean moveTowardCenter, int hotbarSlot,
                              double mouseDx, double mouseDy) {
        public Observation {
            if (hotbarSlot < -1 || hotbarSlot > 8) throw new IllegalArgumentException("invalid hotbar slot");
            if (!Double.isFinite(mouseDx) || !Double.isFinite(mouseDy)) throw new IllegalArgumentException("invalid mouse delta");
        }
    }

    public record Decision(boolean forward, boolean attack, int hotbarSlot,
                           double mouseDx, double mouseDy, String detail) {
        static Decision released() { return new Decision(false, false, -1, 0, 0, "released"); }
    }
}
