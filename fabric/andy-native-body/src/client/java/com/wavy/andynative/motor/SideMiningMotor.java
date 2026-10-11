package com.wavy.andynative.motor;

/** Input-only muscle: accept aim/steering feedback, latch attack, and advance. */
public final class SideMiningMotor {
    private boolean latched;
    private boolean released;

    public Decision tick(Observation observation) {
        if (released) return new Decision(false, false, -1, 0, 0);
        if (observation.readyToMine()) latched = true;
        return new Decision(observation.forwardReady(), latched,
            observation.hotbarSlot(), observation.mouseDx(), observation.mouseDy());
    }

    public void release() { released = true; }
    public boolean latched() { return latched; }

    public record Observation(boolean readyToMine, boolean forwardReady, int hotbarSlot,
                              double mouseDx, double mouseDy) {
        public Observation {
            if (hotbarSlot < -1 || hotbarSlot > 8) throw new IllegalArgumentException("invalid hotbar slot");
            if (!Double.isFinite(mouseDx) || !Double.isFinite(mouseDy)) {
                throw new IllegalArgumentException("mouse deltas must be finite");
            }
        }
    }
    public record Decision(boolean forward, boolean attack, int hotbarSlot, double mouseDx, double mouseDy) {}
}
