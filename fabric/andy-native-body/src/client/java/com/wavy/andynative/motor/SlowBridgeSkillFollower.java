package com.wavy.andynative.motor;

import com.google.gson.JsonObject;
import net.minecraft.util.math.BlockPos;

/**
 * Closed-loop keyboard follower for one cardinal slow-bridge placement. The
 * planner supplies exact camera/raycast feedback and the current world state;
 * this class only decides which ordinary movement/use inputs should be held.
 */
public final class SlowBridgeSkillFollower {
    // Sneaking allows the player's center to overhang the support while the
    // bounding box still intersects it. Crossing the block boundary lets the
    // eye turn back and see the support's outward vertical face.
    private static final double EDGE_PROGRESS = 0.55;
    private static final double DESTINATION_PROGRESS = 0.78;
    private static final int RESULT_OBSERVATION_TICKS = 3;
    private static final int RETRY_RELEASE_TICKS = 2;
    private static final int MAX_USE_ATTEMPTS = 8;
    private static final int MAX_TOTAL_TICKS = 140;

    private BlockPos takeoffFeet;
    private BlockPos destinationFeet;
    private int dx;
    private int dz;
    private int totalTicks;
    private int resultTicks;
    private int releaseTicks;
    private int useAttempts;
    private Phase phase = Phase.IDLE;
    private String feedback = "";

    public void begin(BlockPos takeoff, BlockPos destination) {
        int nextDx = destination.getX() - takeoff.getX();
        int nextDz = destination.getZ() - takeoff.getZ();
        if (destination.getY() != takeoff.getY() || Math.abs(nextDx) + Math.abs(nextDz) != 1) {
            cancel();
            phase = Phase.FAILED;
            feedback = "slow_bridge_requires_cardinal_neighbor";
            return;
        }
        takeoffFeet = takeoff.toImmutable();
        destinationFeet = destination.toImmutable();
        dx = nextDx;
        dz = nextDz;
        totalTicks = 0;
        resultTicks = 0;
        releaseTicks = 0;
        useAttempts = 0;
        phase = Phase.APPROACHING_EDGE;
        feedback = "sneaking_to_takeoff_edge";
    }

    public void cancel() {
        takeoffFeet = null;
        destinationFeet = null;
        dx = 0;
        dz = 0;
        totalTicks = 0;
        resultTicks = 0;
        releaseTicks = 0;
        useAttempts = 0;
        phase = Phase.IDLE;
        feedback = "";
    }

    public boolean isActive() {
        return phase != Phase.IDLE && phase != Phase.SUCCEEDED && phase != Phase.FAILED;
    }

    public AimMode aimMode() {
        return phase == Phase.ALIGNING_SUPPORT_FACE || phase == Phase.WAITING_RESULT
            ? AimMode.SUPPORT_FACE
            : AimMode.FORWARD;
    }

    public Decision tick(Observation observation) {
        if (takeoffFeet == null || destinationFeet == null) {
            return Decision.failed(feedback.isBlank() ? "slow_bridge_not_started" : feedback);
        }
        if (phase == Phase.SUCCEEDED) return Decision.succeeded(feedback);
        if (phase == Phase.FAILED) return Decision.failed(feedback);
        totalTicks++;
        if (totalTicks > MAX_TOTAL_TICKS) {
            phase = Phase.FAILED;
            feedback = "slow_bridge_feedback_timeout";
            return Decision.failed(feedback);
        }

        if (observation.placed()
            && phase != Phase.ADVANCING_ONTO_BLOCK) {
            phase = Phase.ADVANCING_ONTO_BLOCK;
            feedback = "placement_verified_advancing";
        }

        double progress = progress(observation.x(), observation.z());
        if (phase == Phase.APPROACHING_EDGE) {
            if (progress < EDGE_PROGRESS) {
                feedback = "sneaking_to_takeoff_edge";
                return Decision.keys(true, false, true, false, feedback);
            }
            phase = Phase.ALIGNING_SUPPORT_FACE;
            feedback = "aligning_outward_support_face";
            return Decision.keys(false, false, true, false, feedback);
        }

        if (phase == Phase.ALIGNING_SUPPORT_FACE) {
            if (releaseTicks > 0) {
                releaseTicks--;
                feedback = "releasing_use_before_retry";
                return Decision.keys(false, false, true, false, feedback);
            }
            if (!observation.aimReady()) {
                feedback = "aligning_outward_support_face";
                return Decision.keys(false, false, true, false, feedback);
            }
            if (useAttempts >= MAX_USE_ATTEMPTS) {
                phase = Phase.FAILED;
                feedback = "slow_bridge_placement_attempts_exhausted";
                return Decision.failed(feedback);
            }
            useAttempts++;
            resultTicks = 0;
            phase = Phase.WAITING_RESULT;
            feedback = "right_click_outward_support_face";
            return Decision.keys(false, false, true, true, feedback);
        }

        if (phase == Phase.WAITING_RESULT) {
            resultTicks++;
            if (resultTicks >= RESULT_OBSERVATION_TICKS) {
                releaseTicks = RETRY_RELEASE_TICKS;
                phase = Phase.ALIGNING_SUPPORT_FACE;
                feedback = "placement_not_observed_retrying";
            } else {
                feedback = "observing_bridge_placement";
            }
            return Decision.keys(false, false, true, false, feedback);
        }

        if (phase == Phase.ADVANCING_ONTO_BLOCK) {
            if (observation.currentFeet().equals(destinationFeet)
                && progress >= DESTINATION_PROGRESS) {
                phase = Phase.SUCCEEDED;
                feedback = "bridge_step_completed";
                return Decision.succeeded(feedback);
            }
            feedback = "sneaking_onto_placed_block";
            return Decision.keys(observation.aimReady(), false, true, false, feedback);
        }

        return Decision.failed("slow_bridge_invalid_phase");
    }

    public JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "andy_native_motor_skill_status_v1");
        result.addProperty("skill", "slow_bridge_one_block");
        result.addProperty("phase", phase.name().toLowerCase());
        result.addProperty("ticks", totalTicks);
        result.addProperty("use_attempts", useAttempts);
        result.addProperty("feedback", feedback);
        if (takeoffFeet != null) result.addProperty("takeoff", takeoffFeet.toShortString());
        if (destinationFeet != null) result.addProperty("destination", destinationFeet.toShortString());
        return result;
    }

    private double progress(double x, double z) {
        return (x - (takeoffFeet.getX() + 0.5)) * dx
            + (z - (takeoffFeet.getZ() + 0.5)) * dz;
    }

    public enum AimMode {
        FORWARD,
        SUPPORT_FACE
    }

    public record Observation(
        boolean placed,
        BlockPos currentFeet,
        double x,
        double z,
        boolean aimReady
    ) {
    }

    public record Decision(
        boolean forward,
        boolean backward,
        boolean sneak,
        boolean use,
        boolean succeeded,
        boolean failed,
        String detail
    ) {
        static Decision keys(
            boolean forward,
            boolean backward,
            boolean sneak,
            boolean use,
            String detail
        ) {
            return new Decision(forward, backward, sneak, use, false, false, detail);
        }

        static Decision succeeded(String detail) {
            return new Decision(false, false, false, false, true, false, detail);
        }

        static Decision failed(String detail) {
            return new Decision(false, false, false, false, false, true, detail);
        }
    }

    private enum Phase {
        IDLE,
        APPROACHING_EDGE,
        ALIGNING_SUPPORT_FACE,
        WAITING_RESULT,
        ADVANCING_ONTO_BLOCK,
        SUCCEEDED,
        FAILED
    }
}
