package com.wavy.andynative.motor;

/** World-blind muscle: align, look down, then hold jump and use continuously. */
public final class TowerUpMotor {
    private boolean latched;
    private boolean released;

    public Decision tick(Observation observation) {
        if (released) return Decision.released();
        if (!latched && !observation.aligned()) {
            return new Decision(observation.moveTowardCenter(), false, false,
                observation.mouseDx(), observation.mouseDy(), "aligning_tower");
        }
        latched = true;
        return new Decision(false, true, true, observation.mouseDx(), observation.mouseDy(),
            observation.aligned() ? "towering_up" : "realigning_while_jump_use_held");
    }

    public Decision release() { released = true; return Decision.released(); }
    public boolean latched() { return latched; }

    public record Observation(boolean aligned, boolean moveTowardCenter,
                              double mouseDx, double mouseDy) {
        public Observation {
            if (!Double.isFinite(mouseDx) || !Double.isFinite(mouseDy)) throw new IllegalArgumentException("invalid mouse delta");
        }
    }

    public record Decision(boolean forward, boolean jump, boolean use,
                           double mouseDx, double mouseDy, String detail) {
        static Decision released() { return new Decision(false, false, false, 0, 0, "released"); }
    }
}
