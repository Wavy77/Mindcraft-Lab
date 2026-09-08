package com.wavy.andynative.motor;

import com.google.gson.JsonObject;
import net.minecraft.util.math.BlockPos;

/** Closed-loop follower for one cardinal two-to-four-block sprint jump. */
public final class SprintJumpSkillFollower {
    private static final int MAX_TOTAL_TICKS = 120;
    private static final double TAKEOFF_VELOCITY = 0.02;
    /** At sprint speed the jump key takes effect on the next movement tick, so
     * issue it shortly before the geometric edge rather than after support has
     * already disappeared. */
    private static final double JUMP_TRIGGER_PROGRESS = 0.20;

    private BlockPos takeoffFeet;
    private BlockPos destinationFeet;
    private int dx;
    private int dz;
    private int distance;
    private double startY;
    private double rearProgress;
    private int totalTicks;
    private boolean takeoffObserved;
    private Phase phase = Phase.IDLE;
    private String feedback = "";

    public void begin(BlockPos takeoff, BlockPos destination, double playerY) {
        int deltaX = destination.getX() - takeoff.getX();
        int deltaZ = destination.getZ() - takeoff.getZ();
        int cardinalDistance = Math.abs(deltaX) + Math.abs(deltaZ);
        if (destination.getY() != takeoff.getY()
            || (deltaX != 0 && deltaZ != 0)
            || cardinalDistance < 2
            || cardinalDistance > 4) {
            cancel();
            phase = Phase.FAILED;
            feedback = "sprint_jump_requires_cardinal_distance_2_to_4";
            return;
        }
        takeoffFeet = takeoff.toImmutable();
        destinationFeet = destination.toImmutable();
        distance = cardinalDistance;
        dx = Integer.signum(deltaX);
        dz = Integer.signum(deltaZ);
        startY = playerY;
        rearProgress = -0.18 * Math.max(0, distance - 2);
        totalTicks = 0;
        takeoffObserved = false;
        phase = distance == 2 ? Phase.RUNNING_UP : Phase.BACKING_UP;
        feedback = distance == 2 ? "starting_sprint_jump" : "backing_up_for_runway";
    }

    public void cancel() {
        takeoffFeet = null;
        destinationFeet = null;
        dx = 0;
        dz = 0;
        distance = 0;
        startY = 0.0;
        rearProgress = 0.0;
        totalTicks = 0;
        takeoffObserved = false;
        phase = Phase.IDLE;
        feedback = "";
    }

    public boolean isActive() {
        return phase != Phase.IDLE && phase != Phase.SUCCEEDED && phase != Phase.FAILED;
    }

    public Decision tick(Observation observation) {
        if (takeoffFeet == null || destinationFeet == null) {
            return Decision.failed(feedback.isBlank() ? "sprint_jump_not_started" : feedback);
        }
        if (phase == Phase.SUCCEEDED) return Decision.succeeded(feedback);
        if (phase == Phase.FAILED) return Decision.failed(feedback);
        totalTicks++;
        if (totalTicks > MAX_TOTAL_TICKS) {
            phase = Phase.FAILED;
            feedback = "sprint_jump_feedback_timeout";
            return Decision.failed(feedback);
        }

        double progress = progress(observation.x(), observation.z());
        if (phase == Phase.BACKING_UP) {
            if (!observation.aimReady()) {
                feedback = "aligning_sprint_jump_heading";
                return Decision.keys(false, false, false, false, false, feedback);
            }
            if (progress > rearProgress) {
                feedback = "backing_up_for_runway";
                return Decision.keys(false, true, false, false, true, feedback);
            }
            phase = Phase.RUNNING_UP;
            feedback = "runway_ready";
            return Decision.keys(false, false, false, false, false, feedback);
        }

        if (phase == Phase.RUNNING_UP) {
            if (!observation.aimReady()) {
                feedback = "aligning_sprint_jump_heading";
                return Decision.keys(false, false, false, false, false, feedback);
            }
            boolean jump = observation.onGround() && progress >= JUMP_TRIGGER_PROGRESS;
            if (jump) {
                phase = Phase.AIRBORNE;
                feedback = "jumping_from_takeoff_edge";
            } else {
                feedback = "sprinting_to_takeoff_edge";
            }
            return Decision.keys(true, false, jump, true, false, feedback);
        }

        if (phase == Phase.AIRBORNE) {
            if (!takeoffObserved
                && (!observation.onGround()
                    || observation.y() > startY + 0.05
                    || observation.velocityY() > TAKEOFF_VELOCITY)) {
                takeoffObserved = true;
            }
            if (takeoffObserved
                && observation.onGround()
                && observation.currentFeet().equals(destinationFeet)) {
                phase = Phase.SUCCEEDED;
                feedback = "sprint_jump_landed";
                return Decision.succeeded(feedback);
            }
            if (takeoffObserved && observation.onGround()) {
                phase = Phase.FAILED;
                feedback = "sprint_jump_landed_short";
                return Decision.failed(feedback);
            }
            if (observation.y() < startY - 3.0) {
                phase = Phase.FAILED;
                feedback = "sprint_jump_fell_below_route";
                return Decision.failed(feedback);
            }
            feedback = takeoffObserved ? "holding_sprint_through_jump" : "waiting_for_takeoff_feedback";
            return Decision.keys(true, false, true, true, false, feedback);
        }

        return Decision.failed("sprint_jump_invalid_phase");
    }

    public JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "andy_native_motor_skill_status_v1");
        result.addProperty("skill", "sprint_jump");
        result.addProperty("phase", phase.name().toLowerCase());
        result.addProperty("distance", distance);
        result.addProperty("ticks", totalTicks);
        result.addProperty("takeoff_observed", takeoffObserved);
        result.addProperty("feedback", feedback);
        if (takeoffFeet != null) result.addProperty("takeoff", takeoffFeet.toShortString());
        if (destinationFeet != null) result.addProperty("destination", destinationFeet.toShortString());
        return result;
    }

    private double progress(double x, double z) {
        return (x - (takeoffFeet.getX() + 0.5)) * dx
            + (z - (takeoffFeet.getZ() + 0.5)) * dz;
    }

    public record Observation(
        BlockPos currentFeet,
        double x,
        double y,
        double z,
        double velocityY,
        boolean onGround,
        boolean aimReady
    ) {
    }

    public record Decision(
        boolean forward,
        boolean backward,
        boolean jump,
        boolean sprint,
        boolean sneak,
        boolean succeeded,
        boolean failed,
        String detail
    ) {
        static Decision keys(
            boolean forward,
            boolean backward,
            boolean jump,
            boolean sprint,
            boolean sneak,
            String detail
        ) {
            return new Decision(forward, backward, jump, sprint, sneak, false, false, detail);
        }

        static Decision succeeded(String detail) {
            return new Decision(false, false, false, false, false, true, false, detail);
        }

        static Decision failed(String detail) {
            return new Decision(false, false, false, false, false, false, true, detail);
        }
    }

    private enum Phase {
        IDLE,
        BACKING_UP,
        RUNNING_UP,
        AIRBORNE,
        SUCCEEDED,
        FAILED
    }
}
