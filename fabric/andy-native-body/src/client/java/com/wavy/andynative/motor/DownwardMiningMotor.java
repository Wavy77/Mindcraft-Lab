package com.wavy.andynative.motor;

/**
 * Reusable downward-mining muscle. It owns alignment-to-attack sequencing and
 * the held attack latch, but deliberately knows nothing about why digging
 * started or when it should terminate.
 */
public final class DownwardMiningMotor {
    private Phase phase = Phase.ALIGNING;
    private boolean attackLatched;

    public Decision tick(Observation observation) {
        if (phase == Phase.RELEASED) return Decision.released();

        if (!attackLatched) {
            if (!observation.alignedWithBlockBelow()) {
                phase = Phase.ALIGNING;
                return new Decision(
                    observation.moveTowardCenter(), false,
                    observation.appropriateHotbarSlot(),
                    observation.mouseDx(), observation.mouseDy(),
                    "aligning_with_block_below"
                );
            }
            attackLatched = true;
        }

        phase = Phase.DIGGING;
        return new Decision(
            false, true, observation.appropriateHotbarSlot(),
            observation.mouseDx(), observation.mouseDy(),
            observation.alignedWithBlockBelow()
                ? "digging_down"
                : "realigning_while_attack_held"
        );
    }

    /** Termination and cancellation both converge on neutral motor output. */
    public Decision release() {
        phase = Phase.RELEASED;
        return Decision.released();
    }

    public Phase phase() {
        return phase;
    }

    public boolean attackLatched() {
        return attackLatched;
    }

    public enum Phase {
        ALIGNING,
        DIGGING,
        RELEASED
    }

    public record Observation(
        boolean alignedWithBlockBelow,
        boolean moveTowardCenter,
        int appropriateHotbarSlot,
        double mouseDx,
        double mouseDy
    ) {
        public Observation {
            if (appropriateHotbarSlot < -1 || appropriateHotbarSlot > 8) {
                throw new IllegalArgumentException("appropriateHotbarSlot must be -1 or between 0 and 8");
            }
            if (!Double.isFinite(mouseDx) || !Double.isFinite(mouseDy)) {
                throw new IllegalArgumentException("mouse deltas must be finite");
            }
        }
    }

    public record Decision(
        boolean forward,
        boolean attack,
        int hotbarSlot,
        double mouseDx,
        double mouseDy,
        String detail
    ) {
        private static Decision released() {
            return new Decision(false, false, -1, 0.0, 0.0, "released");
        }
    }
}
