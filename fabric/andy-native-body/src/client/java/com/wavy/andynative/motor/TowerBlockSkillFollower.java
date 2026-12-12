package com.wavy.andynative.motor;

import com.google.gson.JsonObject;
import net.minecraft.util.math.BlockPos;

/**
 * Closed-loop follower for one vertical scaffold placement. It emits only the
 * jump/sneak/use decisions; the planner remains responsible for selecting the
 * item and aligning the raycast, and MotorExecutor remains the only world-input
 * channel.
 */
public final class TowerBlockSkillFollower {
    private static final int MAX_ATTEMPTS = 8;
    private static final int RESULT_OBSERVATION_TICKS = 2;
    private static final double TAKEOFF_VELOCITY = 0.02;
    private static final double FALLING_VELOCITY = -0.01;

    private final TowerTimingMemory memory;
    private BlockPos target;
    private Phase phase = Phase.IDLE;
    private double startY;
    private int airborneTicks;
    private int resultTicks;
    private int attempt;
    private int attemptDelayTicks;
    private int lastUseDelayTicks = -1;
    private String feedback = "";

    public TowerBlockSkillFollower(TowerTimingMemory memory) {
        this.memory = memory;
    }

    public void begin(BlockPos nextTarget, double playerY) {
        target = nextTarget.toImmutable();
        phase = Phase.WAITING_TAKEOFF;
        startY = playerY;
        airborneTicks = 0;
        resultTicks = 0;
        attempt = 1;
        attemptDelayTicks = memory.preferredUseDelayTicks();
        lastUseDelayTicks = -1;
        feedback = "starting";
    }

    public void cancel() {
        target = null;
        phase = Phase.IDLE;
        airborneTicks = 0;
        resultTicks = 0;
        attempt = 0;
        lastUseDelayTicks = -1;
        feedback = "";
    }

    public Decision tick(Observation observation) {
        if (target == null) return Decision.failed("tower_skill_not_started");
        if (observation.placed()) {
            if (lastUseDelayTicks >= 0) memory.recordSuccess(lastUseDelayTicks);
            phase = Phase.SUCCEEDED;
            feedback = "placement_verified";
            return Decision.succeeded(feedback);
        }
        if (phase == Phase.SUCCEEDED) return Decision.succeeded(feedback);
        if (phase == Phase.FAILED) return Decision.failed(feedback);

        if ((phase == Phase.WAITING_TAKEOFF || phase == Phase.WAITING_LANDING)
            && observation.velocityY() > TAKEOFF_VELOCITY) {
            phase = Phase.RISING;
            airborneTicks = 0;
            resultTicks = 0;
            feedback = "takeoff_observed";
        }

        if (phase == Phase.WAITING_TAKEOFF) {
            if (!observation.aimReady()) return Decision.keys(false, true, false, "acquiring_placement_ray_before_jump");
            feedback = "pressing_jump";
            return Decision.keys(true, true, false, feedback);
        }

        if (phase == Phase.WAITING_LANDING) {
            if (observation.onGround()) {
                if (attempt >= MAX_ATTEMPTS) {
                    phase = Phase.FAILED;
                    feedback = "tower_timing_exhausted";
                    return Decision.failed(feedback);
                }
                attempt++;
                startY = observation.y();
                airborneTicks = 0;
                resultTicks = 0;
                lastUseDelayTicks = -1;
                attemptDelayTicks = memory.preferredUseDelayTicks();
                phase = Phase.WAITING_TAKEOFF;
                feedback = "retrying_with_learned_timing";
            }
            return Decision.keys(false, true, false, feedback);
        }

        airborneTicks++;
        if (phase == Phase.WAITING_RESULT) {
            resultTicks++;
            if (resultTicks <= RESULT_OBSERVATION_TICKS) {
                feedback = "observing_placement_feedback";
                return Decision.keys(true, true, false, feedback);
            }
            if (observation.velocityY() > TAKEOFF_VELOCITY
                && observation.playerClear()
                && observation.aimReady()) {
                lastUseDelayTicks = airborneTicks;
                resultTicks = 0;
                feedback = "retrying_use_while_rising";
                return Decision.keys(true, true, true, feedback);
            }
            memory.recordTooLate();
            attemptDelayTicks = memory.preferredUseDelayTicks();
            phase = Phase.WAITING_LANDING;
            feedback = "late_feedback_decreased_delay";
            return Decision.keys(false, true, false, feedback);
        }

        if (observation.velocityY() < FALLING_VELOCITY) {
            if (observation.aimReady()) memory.recordTooLate();
            attemptDelayTicks = memory.preferredUseDelayTicks();
            phase = Phase.WAITING_LANDING;
            feedback = observation.aimReady() ? "apex_passed_decreased_delay" : "placement_ray_unavailable_at_apex";
            return Decision.keys(false, true, false, feedback);
        }

        if (airborneTicks < attemptDelayTicks) {
            feedback = "waiting_learned_jump_delay";
            return Decision.keys(true, true, false, feedback);
        }

        if (!observation.playerClear()) {
            memory.recordTooEarly();
            attemptDelayTicks = memory.preferredUseDelayTicks();
            feedback = "early_feedback_increased_delay";
            return Decision.keys(true, true, false, feedback);
        }

        if (!observation.aimReady()) {
            feedback = "waiting_for_verified_placement_raycast";
            return Decision.keys(true, true, false, feedback);
        }

        lastUseDelayTicks = airborneTicks;
        resultTicks = 0;
        phase = Phase.WAITING_RESULT;
        feedback = "right_click_at_learned_delay";
        return Decision.keys(true, true, true, feedback);
    }

    public JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "andy_native_motor_skill_status_v1");
        result.addProperty("skill", "tower_one_block");
        result.addProperty("phase", phase.name().toLowerCase());
        result.addProperty("attempt", attempt);
        result.addProperty("airborne_ticks", airborneTicks);
        result.addProperty("attempt_delay_ticks", attemptDelayTicks);
        result.addProperty("feedback", feedback);
        if (target != null) result.addProperty("target", target.toShortString());
        result.add("memory", memory.status());
        return result;
    }

    public record Observation(
        boolean placed,
        boolean onGround,
        double y,
        double velocityY,
        boolean playerClear,
        boolean aimReady
    ) {
    }

    public record Decision(
        boolean jump,
        boolean sneak,
        boolean use,
        boolean succeeded,
        boolean failed,
        String detail
    ) {
        static Decision keys(boolean jump, boolean sneak, boolean use, String detail) {
            return new Decision(jump, sneak, use, false, false, detail);
        }

        static Decision succeeded(String detail) {
            return new Decision(false, false, false, true, false, detail);
        }

        static Decision failed(String detail) {
            return new Decision(false, false, false, false, true, detail);
        }
    }

    private enum Phase {
        IDLE,
        WAITING_TAKEOFF,
        RISING,
        WAITING_RESULT,
        WAITING_LANDING,
        SUCCEEDED,
        FAILED
    }
}
