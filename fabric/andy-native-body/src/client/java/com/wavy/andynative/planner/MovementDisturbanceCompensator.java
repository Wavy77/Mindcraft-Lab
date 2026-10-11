package com.wavy.andynative.planner;

/**
 * Small motor-feedback latch for precise goals. It recognizes the repeated
 * pattern where correction is released and passive motion immediately undoes
 * the gained distance. It neither classifies terrain nor chooses a route.
 */
final class MovementDisturbanceCompensator {
    private static final double MIN_REGRESSION = 0.01;
    private static final double MIN_REVERSE_SPEED = 0.002;
    private static final int REVERSALS_TO_ACTIVATE = 2;

    private boolean correctionLastTick;
    private double releasedDistance = Double.NaN;
    private boolean regressionRecordedForRelease;
    private int reversalEvents;
    private boolean active;

    Decision update(
        double distance,
        double velocityTowardGoal,
        boolean baseCorrection,
        boolean positionSatisfied,
        boolean skillSatisfied,
        boolean touchingWater,
        boolean allowWaterThrust
    ) {
        if (skillSatisfied) {
            reset();
            return new Decision(false, false, false, 0);
        }

        if (correctionLastTick && !baseCorrection) {
            releasedDistance = distance;
            regressionRecordedForRelease = false;
        } else if (!correctionLastTick
            && baseCorrection
            && !regressionRecordedForRelease
            && Double.isFinite(releasedDistance)
            && distance >= releasedDistance + MIN_REGRESSION
            && velocityTowardGoal <= -MIN_REVERSE_SPEED) {
            reversalEvents++;
            regressionRecordedForRelease = true;
            active = reversalEvents >= REVERSALS_TO_ACTIVATE;
        }

        boolean counteractInsideGoal = active
            && positionSatisfied
            && velocityTowardGoal <= -MIN_REVERSE_SPEED;
        boolean maintainCorrection = baseCorrection || counteractInsideGoal;
        boolean useWaterThrust = active
            && maintainCorrection
            && touchingWater
            && allowWaterThrust;
        correctionLastTick = maintainCorrection;
        return new Decision(maintainCorrection, useWaterThrust, active, reversalEvents);
    }

    void reset() {
        correctionLastTick = false;
        releasedDistance = Double.NaN;
        regressionRecordedForRelease = false;
        reversalEvents = 0;
        active = false;
    }

    boolean active() {
        return active;
    }

    int reversalEvents() {
        return reversalEvents;
    }

    record Decision(
        boolean maintainCorrection,
        boolean useWaterThrust,
        boolean active,
        int reversalEvents
    ) {}
}
