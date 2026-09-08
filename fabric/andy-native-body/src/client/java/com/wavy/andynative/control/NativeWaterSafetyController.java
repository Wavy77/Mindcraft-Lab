package com.wavy.andynative.control;

import com.google.gson.JsonObject;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.record.RankingDecisionLogger;
import java.util.List;
import java.util.Optional;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/**
 * Emergency pathfinding that outranks autonomous/replay work while Andy is in
 * danger of drowning. The escape planner is intentionally separate from the
 * task planner so reaching air cannot be mistaken for reaching a task target.
 */
public final class NativeWaterSafetyController {
    static final int TAKEOVER_AIR = 280;
    static final int MANAGED_DIVE_EMERGENCY_AIR = 60;
    static final int RELEASE_AIR = 299;
    private static final int BASE_HORIZONTAL_RADIUS = 16;
    private static final int BASE_VERTICAL_RADIUS = 24;
    private static final int MAX_SEARCH_RADIUS = 32;
    private static final int MAX_VERTICAL_RADIUS = 40;
    private static final int MAX_ROUTE_GOALS = 64;
    private static final long RETRY_TICKS = 40L;

    private final PlannerPort escapePlanner;
    private final RankingDecisionLogger rankingLogger;
    private boolean active;
    private BlockPos escapeGoal;
    private long nextSearchTick;
    private int searchAttempt;
    private int lastCandidateCount;
    private String detail = "idle";
    private boolean taskManagedDive;

    public NativeWaterSafetyController(
        PlannerPort escapePlanner,
        RankingDecisionLogger rankingLogger
    ) {
        this.escapePlanner = escapePlanner;
        this.rankingLogger = rankingLogger;
    }

    public void tick(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        if (client.player == null || client.world == null) {
            release(client, bus, "body_not_in_world");
            return;
        }
        active = shouldTakeOver(
            client.player.isSubmergedInWater(),
            client.player.getAir(),
            active,
            taskManagedDive
        );
        if (!active) {
            release(client, bus, "breathing_recovered");
            return;
        }

        if (escapeGoal == null && client.world.getTime() >= nextSearchTick) {
            selectEscapeGoal(client);
        }
        if (escapeGoal == null) {
            detail = "waiting_for_quality_air_route";
            bus.submit(MotorSource.SAFETY, MotorSnapshot.NEUTRAL, nowNanos);
            return;
        }

        escapePlanner.tick(client, bus, nowNanos);
        String plannerState = string(escapePlanner.status(), "state", "unknown");
        if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            detail = "escape_route_" + plannerState;
            escapeGoal = null;
            searchAttempt++;
            nextSearchTick = client.world.getTime() + RETRY_TICKS;
            bus.submit(MotorSource.SAFETY, MotorSnapshot.NEUTRAL, nowNanos);
        } else if ("succeeded".equals(plannerState)) {
            detail = "at_quality_air_waiting_for_breath";
            bus.submit(MotorSource.SAFETY, MotorSnapshot.NEUTRAL, nowNanos);
        } else {
            detail = "routing_to_quality_air";
        }
    }

    private void selectEscapeGoal(MinecraftClient client) {
        int horizontalRadius = Math.min(
            MAX_SEARCH_RADIUS,
            BASE_HORIZONTAL_RADIUS + searchAttempt * 8
        );
        int verticalRadius = Math.min(
            MAX_VERTICAL_RADIUS,
            BASE_VERTICAL_RADIUS + searchAttempt * 8
        );
        BlockPos origin = BlockPos.ofFloored(
            client.player.getX(),
            client.player.getY(),
            client.player.getZ()
        );
        List<BreathingGoalSearch.Candidate> candidates = BreathingGoalSearch.find(
            new MinecraftAirView(client),
            origin,
            horizontalRadius,
            verticalRadius,
            MAX_ROUTE_GOALS
        );
        lastCandidateCount = candidates.size();
        Optional<BlockPos> selected = escapePlanner.findReachableGoal(
            client,
            candidates.stream().map(BreathingGoalSearch.Candidate::feet).toList()
        );
        rankingLogger.recordAirEscapeDecision(
            client.world.getTime(),
            origin,
            horizontalRadius,
            verticalRadius,
            candidates,
            selected.orElse(null)
        );
        if (selected.isEmpty()) {
            detail = candidates.isEmpty()
                ? "no_quality_air_candidates"
                : "no_reachable_quality_air";
            searchAttempt++;
            nextSearchTick = client.world.getTime() + RETRY_TICKS;
            return;
        }
        escapeGoal = selected.get().toImmutable();
        escapePlanner.goTo(Vec3d.ofBottomCenter(escapeGoal), MotorSource.SAFETY, 0.45);
        detail = "escape_route_requested";
    }

    private void release(MinecraftClient client, MotorIntentBus bus, String reason) {
        if (active || escapeGoal != null) escapePlanner.cancel(client, reason);
        active = false;
        escapeGoal = null;
        nextSearchTick = 0L;
        searchAttempt = 0;
        lastCandidateCount = 0;
        detail = reason;
        bus.release(MotorSource.SAFETY);
    }

    static boolean shouldTakeOver(boolean submerged, int air, boolean alreadyActive) {
        return shouldTakeOver(submerged, air, alreadyActive, false);
    }

    static boolean shouldTakeOver(
        boolean submerged,
        int air,
        boolean alreadyActive,
        boolean taskManagedDive
    ) {
        if (alreadyActive) return submerged || air < RELEASE_AIR;
        return submerged && air <= (taskManagedDive ? MANAGED_DIVE_EMERGENCY_AIR : TAKEOVER_AIR);
    }

    public void setTaskManagedDive(boolean taskManagedDive) {
        this.taskManagedDive = taskManagedDive;
    }

    public JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "andy_water_safety_v2");
        result.addProperty("active", active);
        result.addProperty("detail", detail);
        result.addProperty("search_attempt", searchAttempt);
        result.addProperty("candidate_count", lastCandidateCount);
        result.addProperty("task_managed_dive", taskManagedDive);
        if (escapeGoal != null) {
            JsonObject goal = new JsonObject();
            goal.addProperty("x", escapeGoal.getX());
            goal.addProperty("y", escapeGoal.getY());
            goal.addProperty("z", escapeGoal.getZ());
            result.add("escape_goal", goal);
        }
        result.add("planner", escapePlanner.status());
        return result;
    }

    private static String string(JsonObject object, String key, String fallback) {
        return object.has(key) ? object.get(key).getAsString() : fallback;
    }

    private record MinecraftAirView(MinecraftClient client) implements BreathingGoalSearch.WorldView {
        @Override
        public boolean loaded(BlockPos pos) {
            return client.world != null
                && client.world.isChunkLoaded(pos.getX() >> 4, pos.getZ() >> 4);
        }

        @Override
        public boolean air(BlockPos pos) {
            return client.world != null && client.world.getBlockState(pos).isAir();
        }

        @Override
        public boolean solidSupport(BlockPos pos) {
            if (client.world == null) return false;
            BlockState state = client.world.getBlockState(pos);
            return state.getFluidState().isEmpty()
                && !state.getCollisionShape(client.world, pos).isEmpty();
        }
    }
}
