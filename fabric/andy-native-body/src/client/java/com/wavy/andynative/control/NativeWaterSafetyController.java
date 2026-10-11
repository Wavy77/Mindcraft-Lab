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
    static final int MANAGED_DIVE_EMERGENCY_AIR = 30; // One of ten bubbles at the normal 300-air capacity.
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
    // Permissive by default: a new task does not have to register in a whitelist.
    private boolean conservativeBreathing;
    private BreathingGoalSearch.Search airSearch;
    private List<BreathingGoalSearch.Candidate> airCandidates;
    private BlockPos rememberedAir;
    private boolean airScanComplete;

    public boolean active() { return active; }

    public NativeWaterSafetyController(
        PlannerPort escapePlanner,
        RankingDecisionLogger rankingLogger
    ) {
        this.escapePlanner = escapePlanner;
        this.rankingLogger = rankingLogger;
    }

    public void tick(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        if (client.player == null || client.world == null) {
            rememberedAir = null;
            release(client, bus, "body_not_in_world");
            return;
        }
        active = shouldTakeOver(
            client.player.isSubmergedInWater(),
            client.player.getAir(),
            active,
            !conservativeBreathing
        );
        if (!active) {
            BlockPos feet = com.wavy.andynative.planner.NativeMotorPlanner.playerFeet(client);
            MinecraftAirView view = new MinecraftAirView(client);
            if (!client.player.isSubmergedInWater() && view.air(feet) && view.air(feet.up())
                && view.solidSupport(feet.down())) rememberedAir = feet;
            release(client, bus, "breathing_recovered");
            return;
        }

        if (escapeGoal == null && client.world.getTime() >= nextSearchTick) {
            selectEscapeGoal(client);
        }
        if (escapeGoal == null) {
            detail = escapePlanner.planningPending() ? "air_route_planning_pending" : "air_scan_pending";
            // With one bubble left, don't spend the remaining air standing still during a scan.
            bus.submit(MotorSource.SAFETY, emergencyBuoyancy(), nowNanos);
            return;
        }

        escapePlanner.tick(client, bus, nowNanos);
        String plannerState = string(escapePlanner.status(), "state", "unknown");
        if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            detail = "escape_route_" + plannerState;
            escapeGoal = null;
            airSearch = null;
            airCandidates = null;
            searchAttempt++;
            nextSearchTick = client.world.getTime() + RETRY_TICKS;
            bus.submit(MotorSource.SAFETY, emergencyBuoyancy(), nowNanos);
        } else if ("succeeded".equals(plannerState)) {
            detail = "at_quality_air_waiting_for_breath";
            boolean surface = client.player.isSubmergedInWater()
                && client.world.getBlockState(escapeGoal.up()).isAir();
            bus.submit(MotorSource.SAFETY, surface ? new MotorSnapshot(
                false, false, false, false, true, false, false, false, false, -1, 0, 0)
                : MotorSnapshot.NEUTRAL, nowNanos);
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
        if (airSearch == null) {
            airSearch = new BreathingGoalSearch.Search(new MinecraftAirView(client), origin,
                horizontalRadius, verticalRadius, MAX_ROUTE_GOALS, true);
            airCandidates = null;
            airScanComplete = false;
            MinecraftAirView view = new MinecraftAirView(client);
            if (rememberedAir != null && view.loaded(rememberedAir) && view.air(rememberedAir)
                && view.air(rememberedAir.up()) && view.solidSupport(rememberedAir.down())) {
                airCandidates = List.of(new BreathingGoalSearch.Candidate(rememberedAir, 2, 2,
                    Math.sqrt(origin.getSquaredDistance(rememberedAir)), 0));
            }
        }
        if (airCandidates == null) {
            airScanComplete = airSearch.advance(4096, com.wavy.andynative.planner.PlanningBudget.deadline());
            if (!airScanComplete && airSearch.candidates().isEmpty()) return;
            airCandidates = airSearch.candidates();
        }
        List<BreathingGoalSearch.Candidate> candidates = airCandidates;
        lastCandidateCount = candidates.size();
        Optional<BlockPos> selected = escapePlanner.findReachableGoalWithoutDigging(
            client,
            candidates.stream().map(BreathingGoalSearch.Candidate::feet).toList()
        );
        if (escapePlanner.planningPending()) return;
        rankingLogger.recordAirEscapeDecision(
            client.world.getTime(),
            origin,
            horizontalRadius,
            verticalRadius,
            candidates,
            selected.orElse(null)
        );
        if (selected.isEmpty()) {
            if (rememberedAir != null && candidates.size() == 1 && candidates.getFirst().feet().equals(rememberedAir)) {
                rememberedAir = null;
                airCandidates = null;
                return;
            }
            if (!airScanComplete) {
                airCandidates = null;
                return;
            }
            detail = candidates.isEmpty()
                ? "no_quality_air_candidates"
                : "no_reachable_quality_air";
            searchAttempt++;
            airSearch = null;
            airCandidates = null;
            nextSearchTick = client.world.getTime() + RETRY_TICKS;
            return;
        }
        escapeGoal = selected.get().toImmutable();
        escapePlanner.goToWithoutDigging(Vec3d.ofBottomCenter(escapeGoal), MotorSource.SAFETY, 0.45);
        detail = "escape_route_requested";
    }

    private void release(MinecraftClient client, MotorIntentBus bus, String reason) {
        if (active || escapeGoal != null) escapePlanner.cancel(client, reason);
        active = false;
        airSearch = null;
        airCandidates = null;
        escapeGoal = null;
        nextSearchTick = 0L;
        searchAttempt = 0;
        lastCandidateCount = 0;
        detail = reason;
        bus.release(MotorSource.SAFETY);
    }

    static boolean shouldTakeOver(boolean submerged, int air, boolean alreadyActive) {
        return shouldTakeOver(submerged, air, alreadyActive, true);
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

    /** Explicit opt-out for a context that needs an early emergency retreat. */
    public void setConservativeBreathing(boolean conservativeBreathing) {
        this.conservativeBreathing = conservativeBreathing;
    }

    static MotorSnapshot emergencyBuoyancy() {
        return new MotorSnapshot(false, false, false, false, true, false, false, false, false, -1, 0, 0);
    }

    public JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "andy_water_safety_v2");
        result.addProperty("active", active);
        result.addProperty("detail", detail);
        result.addProperty("search_attempt", searchAttempt);
        result.addProperty("candidate_count", lastCandidateCount);
        result.addProperty("task_managed_dive", !conservativeBreathing);
        result.addProperty("conservative_breathing", conservativeBreathing);
        result.addProperty("takeover_air", conservativeBreathing ? TAKEOVER_AIR : MANAGED_DIVE_EMERGENCY_AIR);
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

        @Override
        public boolean openWater(BlockPos pos) {
            if (client.world == null) return false;
            BlockState state = client.world.getBlockState(pos);
            return state.getFluidState().isIn(net.minecraft.registry.tag.FluidTags.WATER)
                && state.getCollisionShape(client.world, pos).isEmpty();
        }
    }
}
