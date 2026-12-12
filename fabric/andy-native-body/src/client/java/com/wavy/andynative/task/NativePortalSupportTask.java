package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.planner.NativeMotorPlanner;
import com.wavy.andynative.planner.BlockSupportChecks;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.planner.QuantizedStanceGoal;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/**
 * Hands the selected pin stance to the planner. If a distant exact route is
 * exhausted, stage above the same pin and finish with bounded local steps.
 */
public final class NativePortalSupportTask {
    private static final int MAX_REACTIVE_STEPS_PER_CANDIDATE = 32;
    private static final int LOCAL_STANCE_RADIUS = 3;

    private String state = "idle";
    private String phase = "idle";
    private String reason = "";
    private List<PortalAnchorSelector.Candidate> candidates = List.of();
    private PortalAnchorSelector.Candidate selected;
    private int candidateIndex;
    private int rejectedCandidates;
    private int invalidExactCandidates;
    private BlockPos support;
    private boolean supportRequired;
    private boolean clearanceRequired;
    private Set<BlockPos> protectedLava = Set.of();
    private final Set<BlockPos> rejectedSteps = new HashSet<>();
    private final Set<BlockPos> visitedFeet = new HashSet<>();
    private final Set<BlockPos> exactAttemptedFrom = new HashSet<>();
    private BlockPos activeStep;
    private int candidateReactiveSteps;
    private int totalReactiveSteps;
    private int totalRejectedSteps;
    private int stagingCandidates;
    private boolean stagingRouteFound;
    private boolean statusChanged;

    public synchronized void start(
        MinecraftClient client,
        BlockPos requestedSupport,
        boolean requestedSupportRequired,
        boolean requestedClearanceRequired,
        List<PortalAnchorSelector.Candidate> orderedCandidates,
        PlannerPort planner,
        MotorIntentBus bus
    ) {
        reason = "";
        candidates = orderedCandidates == null ? List.of() : List.copyOf(orderedCandidates);
        candidateIndex = 0;
        rejectedCandidates = 0;
        invalidExactCandidates = 0;
        totalReactiveSteps = 0;
        totalRejectedSteps = 0;
        stagingCandidates = 0;
        stagingRouteFound = false;
        if (client.player == null || client.world == null || requestedSupport == null
            || candidates.isEmpty()) {
            fail(planner, bus, "PORTAL_PIN_SUPPORT_INVALID");
            return;
        }
        PortalAnchorSelector.Candidate first = candidates.getFirst();
        if (!first.support().equals(requestedSupport)
            || first.supportRequired() != requestedSupportRequired
            || first.clearanceRequired() != requestedClearanceRequired) {
            fail(planner, bus, "PORTAL_CANDIDATE_BINDING_STALE");
            return;
        }
        state = "running";
        bindCandidate(client, first);
        if (!client.world.isChunkLoaded(support)) {
            advanceCandidate(client, planner, bus, "PORTAL_PIN_SUPPORT_NOT_LOADED");
            return;
        }
        if (stanceReady(client)) {
            succeed(planner, bus, "selected_pin_stance_already_reached");
            return;
        }
        requestSelectedStance(planner);
    }

    public synchronized void tick(
        MinecraftClient client,
        PlannerPort planner,
        MotorIntentBus bus
    ) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null || support == null) {
            fail(planner, bus, "BODY_NOT_IN_WORLD");
            return;
        }
        if (stanceReady(client)) {
            succeed(planner, bus, "constructible_pin_stance_reached");
            return;
        }
        switch (phase) {
            case "approaching_selected_stance" -> monitorSelectedStance(client, planner, bus);
            case "planning_staging_access" -> planStagingAccess(client, planner, bus);
            case "approaching_staging" -> monitorStagingAccess(client, planner, bus);
            case "excavating_toward_portal_stance" -> monitorReactiveStep(client, planner, bus);
            case "planning_local_exact_stance" -> monitorLocalStance(client, planner, bus);
            default -> fail(planner, bus, "PORTAL_SUPPORT_UNKNOWN_PHASE:" + phase);
        }
    }

    private void requestSelectedStance(PlannerPort planner) {
        routeSelectedStance(planner, support, protectedLava);
        setPhase("approaching_selected_stance");
    }

    static void routeSelectedStance(PlannerPort planner, BlockPos support, Set<BlockPos> protectedLava) {
        planner.goToStancePreserving(QuantizedStanceGoal.aboveSupport(support,
            Vec3d.ofBottomCenter(support.up()), 0.18, true, true),
            MotorSource.AUTONOMOUS, protectedLava);
    }

    private void monitorSelectedStance(MinecraftClient client, PlannerPort planner, MotorIntentBus bus) {
        String result=plannerState(planner);
        if (!terminal(result)) return;
        if (stanceReady(client)) {
            succeed(planner, bus, "constructible_pin_stance_reached");
            return;
        }
        if (exactGoalInvalid(planner)) {
            invalidExactCandidates++;
        } else if ("failed".equals(result) && !locallyNear(NativeMotorPlanner.playerFeet(client), support.up())) {
            planner.cancel("portal_exact_route_exhausted_try_staging");
            setPhase("planning_staging_access");
            return;
        }
        advanceCandidate(client, planner, bus, "SELECTED_STANCE_" + result.toUpperCase(java.util.Locale.ROOT));
    }

    private void planStagingAccess(MinecraftClient client, PlannerPort planner, MotorIntentBus bus) {
        BlockPos current = NativeMotorPlanner.playerFeet(client);
        List<BlockPos> entries = ResourceTravelHierarchy.stagingCandidates(client, support);
        stagingCandidates = entries.size();
        if (!entries.isEmpty() && !entries.contains(current)) {
            var access = planner.planPatchAccess(client, entries, protectedLava);
            if (planner.planningPending()) return;
            if (access.isPresent()) {
                stagingRouteFound = true;
                planner.followPatchAccess(access.get(), protectedLava);
                setPhase("approaching_staging");
                return;
            }
        }
        if (Math.max(Math.abs(current.getX()-support.getX()), Math.abs(current.getZ()-support.getZ())) > 6) {
            advanceCandidate(client, planner, bus, "PORTAL_STAGING_UNREACHABLE");
            return;
        }
        beginLocalOrReactive(client, planner, bus);
    }

    private void monitorStagingAccess(MinecraftClient client, PlannerPort planner, MotorIntentBus bus) {
        String result = plannerState(planner);
        if (!terminal(result)) return;
        if (!"succeeded".equals(result)) {
            advanceCandidate(client, planner, bus, "PORTAL_STAGING_TRAVEL_FAILED");
            return;
        }
        planner.cancel("portal_staging_reached");
        beginLocalOrReactive(client, planner, bus);
    }

    private void monitorReactiveStep(MinecraftClient client, PlannerPort planner, MotorIntentBus bus) {
        String result = plannerState(planner);
        if (!terminal(result)) return;
        candidateReactiveSteps++;
        if ("succeeded".equals(result)) {
            totalReactiveSteps++;
            visitedFeet.add(NativeMotorPlanner.playerFeet(client).toImmutable());
        } else {
            rejectedSteps.add(activeStep);
            totalRejectedSteps++;
        }
        activeStep = null;
        planner.cancel("portal_reactive_step_resolved");
        beginLocalOrReactive(client, planner, bus);
    }

    private void monitorLocalStance(MinecraftClient client, PlannerPort planner, MotorIntentBus bus) {
        String result = plannerState(planner);
        if (!terminal(result)) return;
        if (exactGoalInvalid(planner)) {
            invalidExactCandidates++;
            advanceCandidate(client, planner, bus, "INVALID_EXACT_STANCE");
            return;
        }
        planner.cancel("portal_local_stance_resolved");
        beginLocalOrReactive(client, planner, bus);
    }

    private void beginLocalOrReactive(MinecraftClient client, PlannerPort planner, MotorIntentBus bus) {
        BlockPos feet = NativeMotorPlanner.playerFeet(client);
        BlockPos exact = support.up();
        if (locallyNear(feet, exact) && exactAttemptedFrom.add(feet.toImmutable())) {
            planner.goToLocalStancePreserving(QuantizedStanceGoal.aboveSupport(support,
                Vec3d.ofBottomCenter(exact), 0.18, true, true), MotorSource.AUTONOMOUS, protectedLava);
            setPhase("planning_local_exact_stance");
            return;
        }
        if (candidateReactiveSteps >= MAX_REACTIVE_STEPS_PER_CANDIDATE) {
            advanceCandidate(client, planner, bus, "PORTAL_SUPPORT_REACTIVE_LIMIT");
            return;
        }
        BlockPos next = ReactiveExcavationPlanner.candidates(feet, exact, candidateReactiveSteps).stream()
            .filter(candidate -> !visitedFeet.contains(candidate))
            .filter(candidate -> !rejectedSteps.contains(candidate))
            .filter(candidate -> ResourceTravelHierarchy.safeExcavationStep(client, candidate, protectedLava))
            .findFirst().orElse(null);
        if (next == null) {
            advanceCandidate(client, planner, bus, "PORTAL_SUPPORT_NO_SAFE_UNVISITED_STEP");
            return;
        }
        activeStep = next.toImmutable();
        planner.goToTacticalStepPreservingWithoutPlacement(Vec3d.ofBottomCenter(activeStep),
            MotorSource.AUTONOMOUS, protectedLava);
        setPhase("excavating_toward_portal_stance");
    }

    private void advanceCandidate(
        MinecraftClient client,
        PlannerPort planner,
        MotorIntentBus bus,
        String why
    ) {
        planner.cancel("portal_candidate_rejected:" + why);
        rejectedCandidates++;
        candidateIndex++;
        if (candidateIndex >= candidates.size()) {
            fail(planner, bus, "NO_REACHABLE_PORTAL_STANCE:" + why);
            return;
        }
        bindCandidate(client, candidates.get(candidateIndex));
        if (!client.world.isChunkLoaded(support)) {
            advanceCandidate(client, planner, bus, "PORTAL_PIN_SUPPORT_NOT_LOADED");
            return;
        }
        if (stanceReady(client)) {
            succeed(planner, bus, "alternate_pin_stance_already_reached");
            return;
        }
        requestSelectedStance(planner);
    }

    private void bindCandidate(
        MinecraftClient client,
        PortalAnchorSelector.Candidate candidate
    ) {
        selected = candidate;
        support = candidate.support();
        supportRequired = candidate.supportRequired();
        clearanceRequired = candidate.clearanceRequired();
        protectedLava = Set.copyOf(candidate.lavaStrip());
        rejectedSteps.clear();
        visitedFeet.clear();
        exactAttemptedFrom.clear();
        activeStep = null;
        candidateReactiveSteps = 0;
        stagingCandidates = 0;
        stagingRouteFound = false;
        if (client.player != null) {
            visitedFeet.add(NativeMotorPlanner.playerFeet(client).toImmutable());
        }
        statusChanged = true;
    }

    public synchronized void cancel(PlannerPort planner, MotorIntentBus bus, String why) {
        if (!"running".equals(state)) return;
        planner.cancel(why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "cancelled";
        reason = why;
        setPhase("cancelled");
    }

    public synchronized JsonObject status() {
        JsonObject status = new JsonObject();
        status.addProperty("schema", "native_portal_support_status_v3");
        status.addProperty("task", "prepare_portal_support");
        status.addProperty("state", state);
        status.addProperty("phase", phase);
        status.addProperty("reason", reason);
        status.addProperty("support_required", supportRequired);
        status.addProperty("clearance_required", clearanceRequired);
        status.addProperty("protected_lava_blocks", protectedLava.size());
        status.addProperty("portal_candidate_index", candidateIndex);
        status.addProperty("portal_candidates_available", candidates.size());
        status.addProperty("portal_candidates_rejected", rejectedCandidates);
        status.addProperty("portal_invalid_exact_candidates", invalidExactCandidates);
        status.addProperty("staging_candidates", stagingCandidates);
        status.addProperty("staging_route_found", stagingRouteFound);
        status.addProperty("reactive_excavation_steps", totalReactiveSteps);
        status.addProperty("rejected_reactive_steps", totalRejectedSteps);
        status.addProperty("local_stance_attempts", exactAttemptedFrom.size());
        if (selected != null) {
            status.addProperty("portal_anchor_x", selected.pin().getX());
            status.addProperty("portal_anchor_y", selected.pin().getY());
            status.addProperty("portal_anchor_z", selected.pin().getZ());
            status.addProperty("portal_anchor_rot", selected.rotation());
            status.addProperty("portal_anchor_edge_depth", selected.edgeDepth());
            status.addProperty("portal_anchor_surface", selected.surface());
            status.addProperty("portal_anchor_support_x", selected.support().getX());
            status.addProperty("portal_anchor_support_y", selected.support().getY());
            status.addProperty("portal_anchor_support_z", selected.support().getZ());
            status.addProperty("portal_anchor_support_required", selected.supportRequired());
            status.addProperty("portal_anchor_clearance_required", selected.clearanceRequired());
        }
        if (support != null) {
            status.addProperty("support_x", support.getX());
            status.addProperty("support_y", support.getY());
            status.addProperty("support_z", support.getZ());
        }
        return status;
    }

    public synchronized boolean consumeStatusChanged() {
        boolean changed = statusChanged;
        statusChanged = false;
        return changed;
    }

    private void succeed(PlannerPort planner, MotorIntentBus bus, String why) {
        planner.cancel("portal_pin_support_ready");
        bus.release(MotorSource.AUTONOMOUS);
        state = "succeeded";
        reason = why;
        setPhase("complete");
    }

    private void fail(PlannerPort planner, MotorIntentBus bus, String why) {
        planner.cancel(why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "failed";
        reason = why;
        setPhase("failed");
    }

    private void setPhase(String next) {
        if (!next.equals(phase)) {
            phase = next;
            statusChanged = true;
        }
    }

    private boolean stanceReady(MinecraftClient client) {
        return BlockSupportChecks.isSafeSolidSupport(client, support)
            && standingOn(client, support);
    }

    private static boolean locallyNear(BlockPos from, BlockPos to) {
        return Math.max(Math.abs(from.getX() - to.getX()), Math.abs(from.getZ() - to.getZ()))
                <= LOCAL_STANCE_RADIUS
            && Math.abs(from.getY() - to.getY()) <= LOCAL_STANCE_RADIUS;
    }

    private static String plannerState(PlannerPort planner) {
        JsonObject plannerStatus = planner.status();
        return plannerStatus.has("state") ? plannerStatus.get("state").getAsString() : "unknown";
    }

    private static boolean exactGoalInvalid(PlannerPort planner) {
        JsonObject status = planner.status();
        String planning = status.has("last_planning_reason")
            ? status.get("last_planning_reason").getAsString() : "";
        String detail = status.has("detail") ? status.get("detail").getAsString() : "";
        return planning.toUpperCase(java.util.Locale.ROOT).contains("INVALID_GOAL")
            || detail.toLowerCase(java.util.Locale.ROOT).contains("route_invalid_goal");
    }

    private static boolean terminal(String plannerState) {
        return "succeeded".equals(plannerState)
            || "failed".equals(plannerState)
            || "cancelled".equals(plannerState)
            || "interrupted".equals(plannerState);
    }

    private static boolean standingOn(MinecraftClient client, BlockPos expectedSupport) {
        return client.player.isOnGround()
            && client.player.supportingBlockPos
                .map(expectedSupport::equals)
                .orElseGet(() -> client.player.getBlockPos().down().equals(expectedSupport));
    }
}
