package com.wavy.andynative.control;

/** Perception-driven, phase-latched ascent policy. No timing or block-count batches. */
public final class TowerToDig {
    public enum Phase { DIG, TOWER, WAIT }
    public record Perception(boolean available, boolean centered,
                             boolean reachableOverheadTarget, boolean nextTowerJumpBlocked) {}
    public record Decision(Phase phase, boolean switched, String reason) {}

    private Phase intended = Phase.DIG;
    private Phase emitted = Phase.WAIT;
    private int clearObservations;

    public Decision tick(Perception p) {
        if (!p.available() || !p.centered()) {
            clearObservations = 0;
            return emit(Phase.WAIT, p.available() ? "aligning_column" : "perception_unavailable");
        }
        if (intended == Phase.TOWER) {
            if (!p.nextTowerJumpBlocked()) return emit(Phase.TOWER, "towering_until_headroom_exhausted");
            intended = Phase.DIG;
            clearObservations = 0;
        }
        if (p.reachableOverheadTarget()) {
            clearObservations = 0;
            return emit(Phase.DIG, "mining_until_reach_exhausted");
        }
        if (p.nextTowerJumpBlocked()) {
            clearObservations = 0;
            return emit(Phase.WAIT, "obstruction_out_of_reach");
        }
        if (++clearObservations < 2) return emit(Phase.DIG, "confirming_reach_exhausted");
        intended = Phase.TOWER;
        clearObservations = 0;
        return emit(Phase.TOWER, "mining_reach_exhausted");
    }

    private Decision emit(Phase phase, String reason) {
        boolean switched = emitted != phase;
        emitted = phase;
        return new Decision(phase, switched, reason);
    }
}
