package com.wavy.andynative.planner;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MouseCountScaler;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;

/**
 * A conservative native-input planner used for flat-ground integration tests and
 * as a fail-visible fallback. Terrain planning remains behind PlannerPort.
 */
public final class NativeMotorPlanner implements PlannerPort {
    private static final double MAX_MOUSE_COUNTS_PER_TICK = 20.0;
    private static final double SETTLED_HORIZONTAL_SPEED = 0.02;
    private static final int SETTLED_TICKS_REQUIRED = 3;

    private Vec3d goal;
    private String state = "idle";
    private String detail = "";
    private double remaining;
    private MotorSource motorSource = MotorSource.AUTONOMOUS;
    private double arrivalRadius = 0.65;
    private int settledTicks;

    @Override
    public synchronized void goTo(Vec3d nextGoal, MotorSource source, double requestedArrivalRadius) {
        goal = nextGoal;
        motorSource = source;
        arrivalRadius = MathHelper.clamp(requestedArrivalRadius, 0.05, 2.0);
        settledTicks = 0;
        state = "running";
        detail = "native_flat_ground";
    }

    @Override
    public synchronized void cancel(String reason) {
        goal = null;
        state = "cancelled";
        detail = reason;
    }

    @Override
    public synchronized void tick(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        if (goal == null || client.player == null || !"running".equals(state)) {
            return;
        }
        double dx = goal.x - client.player.getX();
        double dz = goal.z - client.player.getZ();
        double dy = goal.y - client.player.getY();
        remaining = Math.sqrt(dx * dx + dz * dz);
        if (remaining <= arrivalRadius && Math.abs(dy) <= 1.25) {
            // Releasing forward input does not stop a vanilla player immediately. Hold
            // a neutral intent until friction has removed the remaining drift, otherwise
            // replay can begin aiming after the body has coasted out of a valid stance.
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
            double horizontalSpeed = Math.hypot(
                client.player.getVelocity().x,
                client.player.getVelocity().z
            );
            if (horizontalSpeed <= SETTLED_HORIZONTAL_SPEED) {
                settledTicks++;
            } else {
                settledTicks = 0;
            }
            detail = "settling_at_goal";
            if (settledTicks >= SETTLED_TICKS_REQUIRED) {
                finishMotorIntent(bus, nowNanos);
                goal = null;
                state = "succeeded";
                detail = "arrived_and_settled";
            }
            return;
        }
        settledTicks = 0;
        if (Math.abs(dy) > 2.0 && remaining < 1.0) {
            finishMotorIntent(bus, nowNanos);
            goal = null;
            state = "failed";
            detail = "vertical_goal_requires_terrain_planner";
            return;
        }

        float desiredYaw = (float) Math.toDegrees(Math.atan2(-dx, dz));
        float yawError = MathHelper.wrapDegrees(desiredYaw - client.player.getYaw());
        double rawDx = MouseCountScaler.rawCountsForDegrees(yawError, client.options.getMouseSensitivity().getValue());
        rawDx = MathHelper.clamp(rawDx, -MAX_MOUSE_COUNTS_PER_TICK, MAX_MOUSE_COUNTS_PER_TICK);
        boolean aligned = Math.abs(yawError) < 28.0;
        MotorSnapshot motor = new MotorSnapshot(
            aligned,
            false,
            false,
            false,
            client.player.horizontalCollision && client.player.isOnGround(),
            aligned && remaining > 4.0,
            aligned && remaining < 1.25,
            false,
            false,
            -1,
            rawDx,
            0.0
        );
        bus.submit(motorSource, motor, nowNanos);
    }

    private void finishMotorIntent(MotorIntentBus bus, long nowNanos) {
        if (motorSource == MotorSource.REPLAY) {
            // The planner only owns the navigation phase. Preserve the replay lease so
            // its following aim/attack phase can use the same motor executor.
            bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, nowNanos);
        } else {
            bus.release(motorSource);
        }
    }

    @Override
    public synchronized JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("implementation", "native_flat_ground_v1");
        result.addProperty("state", state);
        result.addProperty("detail", detail);
        result.addProperty("remaining", remaining);
        result.addProperty("arrival_radius", arrivalRadius);
        result.addProperty("motor_source", motorSource.name());
        if (goal != null) {
            JsonObject goalJson = new JsonObject();
            goalJson.addProperty("x", goal.x);
            goalJson.addProperty("y", goal.y);
            goalJson.addProperty("z", goal.z);
            result.add("goal", goalJson);
        }
        return result;
    }
}
