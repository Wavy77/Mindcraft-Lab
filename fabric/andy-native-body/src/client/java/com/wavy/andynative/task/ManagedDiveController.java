package com.wavy.andynative.task;

import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.planner.PlannerPort;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/**
 * Resource-neutral breathing ownership for a task that intentionally works
 * underwater. A managed task gets time to execute its own distance-budgeted
 * retreat; the independent water-safety controller remains the emergency
 * fallback if this controller cannot keep that guarantee.
 */
public final class ManagedDiveController {
    public enum RetreatProgress {
        RETREATING,
        BREATHING,
        RELINQUISHED
    }

    private static final int FULL_AIR = 299;
    private static final int BREATHING_ANCHOR_RADIUS = 16;

    private BlockPos breathingAnchor;
    private int retreatAirThreshold;
    private boolean managing;
    private boolean retreating;
    private boolean recovering;
    private long nextAnchorSearchTick;

    /** Begins management only when a known nearby breathing position exists. */
    public boolean begin(MinecraftClient client) {
        if (client.player == null || client.world == null) {
            reset();
            return false;
        }
        if (!managing) {
            if (client.world.getTime() < nextAnchorSearchTick) return false;
            nextAnchorSearchTick = client.world.getTime() + 40L;
            breathingAnchor = NativeTargeting.findBreathingAnchor(
                client,
                BREATHING_ANCHOR_RADIUS
            ).orElse(null);
            managing = breathingAnchor != null;
            if (managing) nextAnchorSearchTick = 0L;
            retreating = false;
            recovering = false;
        }
        refreshRetreatThreshold(client);
        return managing;
    }

    /** A task-created air station, such as a door, can become the return anchor. */
    public void useBreathingAnchor(MinecraftClient client, BlockPos anchor) {
        breathingAnchor = anchor == null ? null : anchor.toImmutable();
        managing = breathingAnchor != null;
        retreating = false;
        recovering = false;
        nextAnchorSearchTick = 0L;
        refreshRetreatThreshold(client);
    }

    public boolean shouldBeginRetreat(MinecraftClient client) {
        if (!managing || breathingAnchor == null || retreating || recovering
            || client.player == null) return false;
        refreshRetreatThreshold(client);
        return client.player.isSubmergedInWater()
            && client.player.getAir() <= retreatAirThreshold;
    }

    /** Starts the task-owned route back to air after the caller suspends its work. */
    public boolean beginRetreat(PlannerPort planner, MotorSource source) {
        if (!managing || breathingAnchor == null) return false;
        planner.goTo(Vec3d.ofBottomCenter(breathingAnchor), source, 0.45);
        retreating = true;
        recovering = false;
        nextAnchorSearchTick = 0L;
        return true;
    }

    /** Monitors the shared retreat route without knowing what resource task owns it. */
    public RetreatProgress monitorRetreat(MinecraftClient client, PlannerPort planner) {
        if (!managing || !retreating || client.player == null) {
            reset();
            return RetreatProgress.RELINQUISHED;
        }
        if (!client.player.isSubmergedInWater()) {
            retreating = false;
            recovering = true;
            return RetreatProgress.BREATHING;
        }
        String plannerState = planner.status().has("state")
            ? planner.status().get("state").getAsString()
            : "unknown";
        if ("succeeded".equals(plannerState)
            || "failed".equals(plannerState)
            || "cancelled".equals(plannerState)) {
            // A completed route that remains submerged no longer guarantees air.
            reset();
            return RetreatProgress.RELINQUISHED;
        }
        return RetreatProgress.RETREATING;
    }

    /** Returns true once the task can safely resume after refilling its air bar. */
    public boolean finishRecovery(MinecraftClient client) {
        if (!managing || !recovering || client.player == null) return false;
        if (client.player.isSubmergedInWater() || client.player.getAir() < FULL_AIR) return false;
        reset();
        return true;
    }

    public boolean isManaging() {
        return managing;
    }

    public BlockPos breathingAnchor() {
        return breathingAnchor;
    }

    public int retreatAirThreshold() {
        return retreatAirThreshold;
    }

    public void reset() {
        breathingAnchor = null;
        retreatAirThreshold = 0;
        managing = false;
        retreating = false;
        recovering = false;
        nextAnchorSearchTick = 0L;
    }

    private void refreshRetreatThreshold(MinecraftClient client) {
        if (!managing || breathingAnchor == null || client.player == null) {
            retreatAirThreshold = 0;
            return;
        }
        retreatAirThreshold = retreatAirThreshold(
            client.player.getEyePos().distanceTo(Vec3d.ofCenter(breathingAnchor))
        );
    }

    /** Leaves enough air for route travel plus acquisition and collision margin. */
    public static int retreatAirThreshold(double returnDistance) {
        int travelTicks = (int) Math.ceil(Math.max(0.0, returnDistance) * 14.0);
        return Math.clamp(travelTicks + 60, 80, 260);
    }
}
