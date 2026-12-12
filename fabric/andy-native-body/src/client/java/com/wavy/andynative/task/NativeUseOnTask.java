package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeInventoryAutomation;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.planner.PrimitivePathPlanner;
import com.wavy.andynative.record.RankingDecisionLogger;
import com.wavy.andynative.replay.MotorProgramReplay;
import com.wavy.andynative.search.BlockSearch;
import com.wavy.andynative.search.NativeBlockSearch;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Native right-click compatibility task for !useOn("bucket", "water|lava"). */
public final class NativeUseOnTask {
    /** Safety owns the motor this tick; task deadlines must not consume its time. */
    public synchronized void pauseForSafety(long elapsedNanos) {
        if (startedNanos > 0) startedNanos += Math.max(0L, elapsedNanos);
        if (phaseStartedNanos > 0) phaseStartedNanos += Math.max(0L, elapsedNanos);
        if (nextWaterSearchNanos > 0) nextWaterSearchNanos += Math.max(0L, elapsedNanos);
    }

    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/use_on");
    private static final long TASK_TIMEOUT = Duration.ofMinutes(2).toNanos();
    private static final long WATER_TASK_TIMEOUT = Duration.ofMinutes(3).toNanos();
    private static final long ALIGN_TIMEOUT = Duration.ofSeconds(4).toNanos();
    private static final long VERIFY_TIMEOUT = Duration.ofSeconds(12).toNanos();
    private static final int SEARCH_RADIUS = 48;
    private static final int SEARCH_VERTICAL_RADIUS = 24;
    private static final int FLUID_CANDIDATE_LIMIT = 100;
    private static final double ARRIVAL_RADIUS = 0.18;
    private static final int VISIBLE_WATER_RADIUS = 16;
    private static final int VISIBLE_WATER_VERTICAL_RADIUS = 10;
    private static final long WATER_RESCAN_DELAY = Duration.ofMillis(500).toNanos();
    private static final int MAX_EVIDENCED_SOURCES = 4;
    private static final int LOCAL_APPROACHES_PER_SOURCE = 6;
    private static final int MAX_WATER_OBSERVATION_MOVES = 2;
    private static final int WORLD_WATER_SOURCE_LIMIT = 12;
    private static final int WORLD_APPROACHES_PER_SOURCE = 3;
    private static final int WORLD_MACRO_CANDIDATE_LIMIT = 16;
    private static final int WORLD_MACRO_ROUTE_SHORTLIST = 3;
    private static final int WORLD_UPPER_MARKERS_PER_SOURCE = 3;
    private static final int LOCAL_WATER_ROUTE_DISTANCE = 5;
    private static final int MAX_WATER_EXCAVATION_STEPS = 48;

    private final NativeInventoryAutomation inventoryAutomation = new NativeInventoryAutomation("use_on_task");
    private final ManagedDiveController managedDive = new ManagedDiveController();
    private final RankingDecisionLogger rankingDecisions;
    private final NativeBlockSearch worldWaterSearch = new NativeBlockSearch();
    private CompletableFuture<BlockSearch.Result> pendingWorldWaterSearch;
    private List<BlockPos> worldWaterSources = List.of();
    private List<RankedWaterApproach> worldWaterApproaches = List.of();
    private List<ResourceApproachPlanner.Candidate<NativeTargeting.WaterApproach>>
        worldWaterMacroCandidates = List.of();
    private int worldWaterMacroCandidateIndex;
    private int worldWaterMacroBatchStart;
    private int activeWaterMacroRank = -1;
    private final List<WorldWaterMacroPlan> worldWaterMacroPlans = new ArrayList<>();
    private ResourceApproachPlanner.Candidate<NativeTargeting.WaterApproach> activeWaterMacro;
    private boolean navigatingToFinalWaterStance;
    private int waterExcavationSteps;
    private BlockPos waterExcavationStepFeet;
    private BlockPos queuedWaterExcavationFeet;
    private final Set<BlockPos> rejectedWaterExcavationSteps = new HashSet<>();
    private final Map<BlockPos, Integer> waterExcavationVisits = new HashMap<>();
    private boolean worldWaterSearchActive;
    private boolean worldWaterSearchComplete;
    private String waterSearchStrategy = "";
    private String tool = "";
    private String targetType = "";
    private String expectedItem = "";
    private String state = "idle";
    private String phase = "idle";
    private String reason = "";
    private int toolInventoryBefore;
    private int toolInventoryObserved;
    private int resultInventoryBefore;
    private int resultInventoryObserved;
    private int hotbarSlot = -1;
    private BlockPos target;
    private NativeTargeting.InteractionStance stance;
    private long startedNanos;
    private long phaseStartedNanos;
    private boolean sourceChanged;
    private String heldItemBefore = "";
    private String pickupSuccessEvidence = "";
    private boolean statusChanged;
    private boolean useFromCurrentPosition;
    private boolean surfaceSearchTried;
    private List<BlockPos> pendingRayObstructions = List.of();
    private boolean inventoryBaselineCaptured;
    private int waterFeedbackCycles;
    private int waterObservationMoves;
    private int alignmentRecoveries;
    private int usePulsesIssued;
    private boolean alignmentRaycastMatch;
    private double alignmentYawError;
    private double alignmentPitchError;
    private int visibleSourceFastPathActivations;
    private BlockPos activeWaterLead;
    private BlockPos activeObservationPost;
    private long nextWaterSearchNanos;
    private final Set<BlockPos> rejectedWaterLeads = new HashSet<>();
    private final Set<BlockPos> rejectedWaterSources = new HashSet<>();

    public NativeUseOnTask(RankingDecisionLogger rankingDecisions) {
        this.rankingDecisions = rankingDecisions;
    }

    public synchronized void start(
        String toolIdentifier,
        String targetIdentifier,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus
    ) {
        String normalizedTool = stripNamespace(toolIdentifier);
        String normalizedTarget = stripNamespace(targetIdentifier);
        String resultItem = expectedResultItem(normalizedTool, normalizedTarget);
        planner.cancel("use_on_started");
        replay.cancel(bus, planner, "use_on_started");
        bus.release(MotorSource.AUTONOMOUS);
        inventoryAutomation.reset();
        managedDive.reset();
        tool = normalizedTool;
        targetType = normalizedTarget;
        expectedItem = resultItem;
        toolInventoryBefore = 0;
        toolInventoryObserved = 0;
        resultInventoryBefore = 0;
        resultInventoryObserved = 0;
        hotbarSlot = -1;
        target = null;
        stance = null;
        sourceChanged = false;
        heldItemBefore = "";
        pickupSuccessEvidence = "";
        useFromCurrentPosition = false;
        surfaceSearchTried = false;
        pendingRayObstructions = List.of();
        inventoryBaselineCaptured = false;
        waterFeedbackCycles = 0;
        waterObservationMoves = 0;
        alignmentRecoveries = 0;
        usePulsesIssued = 0;
        alignmentRaycastMatch = false;
        alignmentYawError = 0.0;
        alignmentPitchError = 0.0;
        visibleSourceFastPathActivations = 0;
        activeWaterLead = null;
        activeObservationPost = null;
        nextWaterSearchNanos = 0L;
        rejectedWaterLeads.clear();
        rejectedWaterSources.clear();
        clearWorldWaterSearch();
        waterSearchStrategy = "";
        reason = "";
        state = "running";
        startedNanos = System.nanoTime();
        setPhase("searching", startedNanos);
    }

    public synchronized void tick(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null || client.interactionManager == null) {
            fail(client, planner, replay, bus, "BODY_NOT_IN_WORLD", nowNanos);
            return;
        }
        if (nowNanos - startedNanos > ("water".equals(targetType)
            ? WATER_TASK_TIMEOUT : TASK_TIMEOUT)) {
            fail(client, planner, replay, bus, "USE_ON_TASK_TIMEOUT", nowNanos);
            return;
        }
        if ("water".equals(targetType)) {
            worldWaterSearch.tick();
            if (target != null && client.player.squaredDistanceTo(Vec3d.ofCenter(target)) <= 64.0) {
                managedDive.begin(client);
            }
            if (tryVisibleWaterSource(client, planner, replay, bus, nowNanos)) return;
            if (managedDive.shouldBeginRetreat(client)) {
                beginManagedDiveRetreat(client, planner, replay, bus, nowNanos);
                return;
            }
        }
        switch (phase) {
            case "searching" -> search(client, planner, replay, bus, nowNanos);
            case "surfacing_to_search_water" -> {
                var movement = planner.status().get("state").getAsString();
                if (!"running".equals(movement) && !"planning".equals(movement) && !"settling".equals(movement)) {
                    planner.cancel("water_surface_search_travel_finished");
                    setPhase("searching", nowNanos);
                }
            }
            case "approaching_water" -> approachWater(client, planner, replay, bus, nowNanos);
            case "navigating" -> navigate(client, planner, replay, bus, nowNanos);
            case "planning_water_local" -> planWaterLocalApproach(
                client, planner, replay, bus, nowNanos);
            case "excavating_to_water" -> monitorWaterExcavation(
                client, planner, replay, bus, nowNanos);
            case "clearing_obstruction" -> clearObstruction(client, planner, replay, bus, nowNanos);
            case "selecting_hotbar" -> selectHotbar(client, planner, replay, bus, nowNanos);
            case "aligning" -> alignAndUse(client, planner, replay, bus, nowNanos);
            case "verifying" -> verify(client, planner, replay, bus, nowNanos);
            case "retreating_to_air" -> monitorManagedDiveRetreat(
                client, planner, replay, bus, nowNanos);
            case "recovering_air" -> monitorManagedDiveRecovery(
                client, planner, replay, bus, nowNanos);
            default -> fail(client, planner, replay, bus, "INVALID_USE_ON_PHASE", nowNanos);
        }
    }

    /**
     * Cheap task-local reflex: a visible source already satisfies the water
     * acquisition goal, regardless of which source the route originally chose.
     */
    private boolean tryVisibleWaterSource(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (!"water".equals(targetType)
            || "verifying".equals(phase)
            || "retreating_to_air".equals(phase)
            || "recovering_air".equals(phase)) return false;

        Optional<NativeTargeting.VisibleSourceFluid> visible =
            NativeTargeting.currentPlayerVisibleSourceFluid(client, "water");
        if (visible.isEmpty()) {
            if (!"visible_source_selecting".equals(phase)) return false;
            inventoryAutomation.closeOpenedScreen(client);
            inventoryAutomation.reset();
            target = null;
            stance = null;
            pendingRayObstructions = List.of();
            useFromCurrentPosition = false;
            setPhase("searching", nowNanos);
            return true;
        }

        if (!inventoryBaselineCaptured) {
            toolInventoryBefore = countItem(client, tool);
            resultInventoryBefore = countItem(client, expectedItem);
            inventoryBaselineCaptured = true;
        }
        toolInventoryObserved = countItem(client, tool);
        resultInventoryObserved = countItem(client, expectedItem);
        if (toolInventoryObserved < 1) {
            fail(client, planner, replay, bus, "USE_ON_TOOL_NOT_AVAILABLE", nowNanos);
            return true;
        }

        NativeTargeting.VisibleSourceFluid source = visible.get();
        boolean newlyAcquired = !"visible_source_selecting".equals(phase)
            || target == null
            || !target.equals(source.source());
        if (newlyAcquired) {
            planner.cancel("visible_water_source_acquired");
            replay.cancel(client, bus, planner, "visible_water_source_acquired");
            clearWorldWaterSearch();
            managedDive.begin(client);
            target = source.source();
            stance = new NativeTargeting.InteractionStance(
                client.player.getBlockPos().toImmutable(),
                target,
                source.hitPosition()
            );
            pendingRayObstructions = List.of();
            useFromCurrentPosition = true;
            waterSearchStrategy = "visible_source_fast_path";
            visibleSourceFastPathActivations++;
            setPhase("visible_source_selecting", nowNanos);
        }

        NativeInventoryAutomation.Outcome outcome = inventoryAutomation.ensureHotbar(client, tool);
        if (outcome == NativeInventoryAutomation.Outcome.WAITING) {
            bus.submit(MotorSource.AUTONOMOUS, MotorSnapshot.NEUTRAL, nowNanos);
            return true;
        }
        if (outcome == NativeInventoryAutomation.Outcome.FAILED) {
            fail(client, planner, replay, bus, inventoryAutomation.reason(), nowNanos);
            return true;
        }
        hotbarSlot = inventoryAutomation.readyHotbarSlot();
        if (!NativeTargeting.currentPlayerRaycastHitsSourceFluid(client, target)) return true;

        alignmentRaycastMatch = true;
        alignmentYawError = 0.0;
        alignmentPitchError = 0.0;
        if (usePulsesIssued == 0) heldItemBefore = tool;
        usePulsesIssued++;
        bus.submit(MotorSource.AUTONOMOUS, new MotorSnapshot(
            false, false, false, false, false, false, false,
            false, true, hotbarSlot, 0, 0
        ), nowNanos);
        setPhase("verifying", nowNanos);
        return true;
    }

    private void beginManagedDiveRetreat(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        planner.cancel("managed_dive_air_budget_retreat");
        replay.cancel(client, bus, planner, "managed_dive_air_budget_retreat");
        bus.release(MotorSource.AUTONOMOUS);
        clearWorldWaterSearch();
        target = null;
        stance = null;
        pendingRayObstructions = List.of();
        useFromCurrentPosition = false;
        inventoryAutomation.closeOpenedScreen(client);
        inventoryAutomation.reset();
        if (!managedDive.beginRetreat(planner, MotorSource.AUTONOMOUS)) {
            setPhase("searching", nowNanos);
            return;
        }
        setPhase("retreating_to_air", nowNanos);
    }

    private void monitorManagedDiveRetreat(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        ManagedDiveController.RetreatProgress progress = managedDive.monitorRetreat(client, planner);
        if (progress == ManagedDiveController.RetreatProgress.BREATHING) {
            planner.cancel("managed_dive_breathing_anchor_reached");
            bus.release(MotorSource.AUTONOMOUS);
            setPhase("recovering_air", nowNanos);
        } else if (progress == ManagedDiveController.RetreatProgress.RELINQUISHED) {
            setPhase("searching", nowNanos);
        }
    }

    private void monitorManagedDiveRecovery(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        bus.release(MotorSource.AUTONOMOUS);
        if (!managedDive.finishRecovery(client)) return;
        nextWaterSearchNanos = nowNanos + WATER_RESCAN_DELAY;
        setPhase("searching", nowNanos);
    }

    private void search(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (!inventoryBaselineCaptured) {
            toolInventoryBefore = countItem(client, tool);
            resultInventoryBefore = countItem(client, expectedItem);
            inventoryBaselineCaptured = true;
        }
        toolInventoryObserved = countItem(client, tool);
        resultInventoryObserved = countItem(client, expectedItem);
        if (toolInventoryObserved < 1) {
            fail(client, planner, replay, bus, "USE_ON_TOOL_NOT_AVAILABLE", nowNanos);
            return;
        }
        if ("water".equals(targetType)) {
            if (worldWaterSearchActive) {
                searchWorldWater(client, planner, replay, bus, nowNanos);
                return;
            }
            if (nowNanos < nextWaterSearchNanos) return;
            searchWaterFeedback(client, planner, replay, bus, nowNanos);
            return;
        }
        searchLegacyFluid(client, planner, replay, bus, nowNanos);
    }

    private void searchLegacyFluid(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        NativeTargeting.SourceFluidSearchResult fluidSearch =
            NativeTargeting.findSourceFluidCandidatesDetailed(
                client,
                targetType,
                SEARCH_RADIUS,
                SEARCH_VERTICAL_RADIUS,
                FLUID_CANDIDATE_LIMIT,
                java.util.Set.of()
            );
        Map<BlockPos, Double> sourceScores = new HashMap<>();
        for (NativeTargeting.FluidCandidateEvaluation evaluation : fluidSearch.evaluations()) {
            sourceScores.put(evaluation.coord(), evaluation.score());
        }
        Map<BlockPos, RankingDecisionLogger.FluidAccess> accessBySource = new HashMap<>();
        java.util.List<RankedFluidTarget> rankedTargets = new ArrayList<>();
        boolean currentPositionNonSubmerged = isCurrentPositionNonSubmerged(client);
        for (NativeTargeting.InteractionTarget candidate : fluidSearch.candidates()) {
            NativeTargeting.FluidCandidateDetails details = fluidSearch.details().getOrDefault(
                candidate.block(),
                new NativeTargeting.FluidCandidateDetails(0, List.of(), Double.POSITIVE_INFINITY)
            );
            Optional<Vec3d> currentAim = currentPositionNonSubmerged
                ? NativeTargeting.findVisibleSourceFluidAimPointFromCurrentEye(client, candidate.block())
                : Optional.empty();
            if (currentAim.isPresent() && details.rayObstructions().isEmpty()) {
                RankingDecisionLogger.FluidAccess access = new RankingDecisionLogger.FluidAccess(
                    0, "ACCEPTED_VISIBLE_FROM_CURRENT_NON_SUBMERGED_POSITION", "CURRENT_VISIBLE", true,
                    0, 0, 0, 0.0, 0, details.upstreamTraceSteps()
                );
                accessBySource.put(candidate.block(), access);
                rankedTargets.add(new RankedFluidTarget(
                    new NativeTargeting.InteractionTarget(
                        candidate.block(),
                        new NativeTargeting.InteractionStance(
                            client.player.getBlockPos(),
                            candidate.block(),
                            currentAim.get()
                        )
                    ),
                    access,
                    sourceScores.getOrDefault(candidate.block(), Double.POSITIVE_INFINITY)
                ));
                continue;
            }
            PlannerPort.RouteProbe probe = planner.probeWithoutDigging(
                client,
                Vec3d.ofBottomCenter(candidate.stance().feet())
            );
            if (planner.planningPending()) return;
            RankingDecisionLogger.FluidAccess access;
            if (probe.reachable()) {
                boolean swimming = probe.swimSteps() > 0;
                boolean scaffolding = probe.placementSteps() > 0;
                access = new RankingDecisionLogger.FluidAccess(
                    swimming ? 2 : 1,
                    swimming
                        ? "ACCEPTED_NON_SUBMERGED_STANCE_REACHABLE_BY_SWIMMING"
                        : scaffolding
                            ? "ACCEPTED_NON_SUBMERGED_STANCE_REACHABLE_BY_SCAFFOLDING"
                            : "ACCEPTED_NON_SUBMERGED_STANCE_REACHABLE_BY_WALKING",
                    swimming ? "SWIM_NO_DIG" : scaffolding ? "SCAFFOLD_NO_DIG" : "WALK_NO_DIG",
                    false,
                    probe.routeNodes(),
                    probe.swimSteps(),
                    probe.placementSteps(),
                    probe.cost(),
                    details.rayObstructions().size(),
                    details.upstreamTraceSteps()
                );
            } else {
                access = new RankingDecisionLogger.FluidAccess(
                    3,
                    "REJECTED_NO_WALK_SWIM_OR_SCAFFOLD_ROUTE_WITHOUT_DIGGING:" + probe.reason(),
                    "NONE",
                    false,
                    probe.routeNodes(),
                    probe.swimSteps(),
                    probe.placementSteps(),
                    probe.cost(),
                    details.rayObstructions().size(),
                    details.upstreamTraceSteps()
                );
            }
            accessBySource.put(candidate.block(), access);
            rankedTargets.add(new RankedFluidTarget(
                candidate,
                access,
                sourceScores.getOrDefault(candidate.block(), Double.POSITIVE_INFINITY)
            ));
        }
        rankedTargets.sort(Comparator
            .comparingInt((RankedFluidTarget value) -> value.access().priority())
            .thenComparingInt(value -> value.access().obstructionCount())
            .thenComparingDouble(value -> value.access().routeCost())
            .thenComparingDouble(RankedFluidTarget::sourceScore));
        RankedFluidTarget selected = rankedTargets.stream()
            .filter(value -> value.access().priority() <= 2)
            .findFirst()
            .orElse(null);
        NativeTargeting.InteractionTarget found = selected == null ? null : selected.target();
        rankingDecisions.recordFluidDecision(
            client.world.getTime(),
            targetType,
            client.player.getBlockPos(),
            SEARCH_RADIUS,
            SEARCH_VERTICAL_RADIUS,
            fluidSearch,
            found,
            accessBySource
        );
        if (found == null) {
            fail(client, planner, replay, bus, "NO_REACHABLE_SOURCE_FLUID_IN_SEARCH_RADIUS", nowNanos);
            return;
        }
        target = found.block();
        stance = found.stance();
        pendingRayObstructions = fluidSearch.details().getOrDefault(
            target,
            new NativeTargeting.FluidCandidateDetails(0, List.of(), 0.0)
        ).rayObstructions();
        useFromCurrentPosition = selected.access().currentVisible();
        if (useFromCurrentPosition) {
            beginClearingOrSelect(client, planner, replay, bus, nowNanos);
        } else {
            planner.goToWithoutDigging(
                Vec3d.ofBottomCenter(stance.feet()),
                MotorSource.AUTONOMOUS,
                ARRIVAL_RADIUS
            );
            setPhase("navigating", nowNanos);
        }
    }

    private void searchWaterFeedback(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        waterFeedbackCycles++;
        NativeTargeting.WaterObservation observation = NativeTargeting.observeVisibleWater(
            client,
            VISIBLE_WATER_RADIUS,
            VISIBLE_WATER_VERTICAL_RADIUS
        );
        List<NativeTargeting.UpstreamWaterTrace> traces = new ArrayList<>();
        LinkedHashSet<BlockPos> evidencedSources = new LinkedHashSet<>();
        for (NativeTargeting.VisibleWaterLead lead : observation.leads()) {
            if (lead.source()) {
                if (!rejectedWaterSources.contains(lead.pos())) evidencedSources.add(lead.pos());
                continue;
            }
            if (rejectedWaterLeads.contains(lead.pos())) continue;
            NativeTargeting.UpstreamWaterTrace trace =
                NativeTargeting.traceUpstreamFromVisibleFlow(client, lead.pos());
            traces.add(trace);
            for (BlockPos source : trace.sources()) {
                if (!rejectedWaterSources.contains(source)) evidencedSources.add(source);
                if (evidencedSources.size() >= MAX_EVIDENCED_SOURCES) break;
            }
            if (evidencedSources.size() >= MAX_EVIDENCED_SOURCES) break;
        }

        WaterPatchPlan visiblePlan = planWaterPatchAccess(client, planner,
            waterApproaches(client, evidencedSources, LOCAL_APPROACHES_PER_SOURCE));
        if (planner.planningPending()) return;
        if (visiblePlan != null) {
            activeObservationPost = null;
            rankingDecisions.recordWaterFeedback(
                client.world.getTime(),
                client.player.getBlockPos(),
                observation,
                traces,
                visiblePlan.selected().source(),
                visiblePlan.selected().approach().stance().feet(),
                "SOURCE_APPROACH_SELECTED"
            );
            beginWaterPatchPlan(visiblePlan, "visible_water_lead",
                client, planner, replay, bus, nowNanos);
            return;
        }

        ObservationMove move = waterObservationMoves >= MAX_WATER_OBSERVATION_MOVES
            ? null : chooseObservationMove(client, planner, traces);
        if (planner.planningPending()) return;
        if (move == null) {
            rankingDecisions.recordWaterFeedback(
                client.world.getTime(),
                client.player.getBlockPos(),
                observation,
                traces,
                null,
                null,
                observation.leads().isEmpty() ? "NO_VISIBLE_WATER" : "NO_REACHABLE_UPSTREAM_FRONTIER"
            );
            // Visual evidence is optional. Search the loaded world for a source
            // when Andy cannot see a useful lead from here.
            if (!surfaceSearchTried) {
                surfaceSearchTried = true;
                if (planner.beginSurfaceWaterSearch()) {
                    setPhase("surfacing_to_search_water", nowNanos);
                    return;
                }
            }
            worldWaterSearchActive = true;
            waterSearchStrategy = "world_source_scan";
            statusChanged = true;
            return;
        }
        activeWaterLead = move.trace().seed();
        activeObservationPost = move.feet();
        rankingDecisions.recordWaterFeedback(
            client.world.getTime(),
            client.player.getBlockPos(),
            observation,
            traces,
            move.trace().sources().isEmpty() ? null : move.trace().sources().getFirst(),
            move.feet(),
            "UPSTREAM_OBSERVATION_POST_SELECTED"
        );
        planner.followPatchAccess(move.access(), move.protectedSources());
        setPhase("approaching_water", nowNanos);
    }

    private void searchWorldWater(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos) {
        if (!worldWaterSearchComplete) {
            if (pendingWorldWaterSearch == null) {
                pendingWorldWaterSearch = worldWaterSearch.findCandidates(
                    BlockSearch.Target.of("water_source", Set.of()),
                    NativeBlockSearch.context(client),
                    BlockSearch.Options.defaults().withRadius(planner.prefersSurfaceWaterAccess() ? 56 : SEARCH_RADIUS).withLimit(64)
                        .withMaxRetainedCandidates(256));
                statusChanged = true;
                return;
            }
            if (!pendingWorldWaterSearch.isDone()) return;
            try {
                worldWaterSources = selectWorldWaterSources(pendingWorldWaterSearch.join());
                worldWaterApproaches = waterApproaches(
                    client, worldWaterSources, WORLD_APPROACHES_PER_SOURCE);
                worldWaterMacroCandidates = buildWaterMacroCandidates(
                    client, worldWaterSources, worldWaterApproaches, planner.prefersSurfaceWaterAccess());
                worldWaterMacroCandidateIndex = 0;
                worldWaterMacroBatchStart = 0;
                activeWaterMacroRank = -1;
                worldWaterMacroPlans.clear();
            } catch (CompletionException error) {
                fail(client, planner, replay, bus, "WATER_SOURCE_SEARCH_FAILED", nowNanos);
                return;
            }
            pendingWorldWaterSearch = null;
            worldWaterSearchComplete = true;
            statusChanged = true;
            LOGGER.info("water world search found {} source candidates and {} ranked macro candidates",
                worldWaterSources.size(), worldWaterMacroCandidates.size());
            for (int index = 0; index < worldWaterMacroCandidates.size(); index++) {
                var candidate = worldWaterMacroCandidates.get(index);
                LOGGER.info(
                    "water macro candidate rank={} source={} marker={} mode={} local_skill={} local_units={} estimate={}",
                    index + 1, candidate.target(), candidate.marker(), candidate.mode(),
                    candidate.localSkill() == null ? "NONE" : candidate.localSkill(),
                    candidate.localUnits(), candidate.estimatedCostTenths() / 10.0);
            }
        }
        if (worldWaterSources.isEmpty()) {
            fail(client, planner, replay, bus, "NO_SOURCE_WATER_IN_SEARCH_RADIUS", nowNanos);
            return;
        }
        planNextWorldWaterMacro(client, planner, replay, bus, nowNanos);
    }

    private List<ResourceApproachPlanner.Candidate<NativeTargeting.WaterApproach>>
        buildWaterMacroCandidates(
            MinecraftClient client,
            List<BlockPos> sources,
            List<RankedWaterApproach> directApproaches,
            boolean surfaceTravel
        ) {
        BlockPos start = client.player.getBlockPos();
        List<ResourceApproachPlanner.Candidate<NativeTargeting.WaterApproach>> candidates =
            new ArrayList<>();
        for (RankedWaterApproach direct : directApproaches) {
            BlockPos feet = direct.approach().stance().feet();
            candidates.add(ResourceApproachPlanner.direct(
                "direct:" + direct.source().toShortString() + ":" + feet.toShortString(),
                start, direct.source(), feet, direct.approach()));
        }
        for (BlockPos source : sources) {
            int markerIndex = 0;
            for (BlockPos marker : ResourceTravelHierarchy.stagingCandidates(client, source)) {
                if (marker.getY() < source.getY() + 2) continue;
                candidates.add(ResourceApproachPlanner.upperEntry(
                    "upper:" + source.toShortString() + ":" + marker.toShortString(),
                    start, source, marker, null));
                if (++markerIndex >= WORLD_UPPER_MARKERS_PER_SOURCE) break;
            }
        }
        if (!surfaceTravel) return ResourceApproachPlanner.rank(candidates, WORLD_MACRO_CANDIDATE_LIMIT);
        var surfaceDepth = new HashMap<BlockPos, Integer>();
        for (var source : sources) {
            var top = client.world.getTopY(net.minecraft.world.Heightmap.Type.MOTION_BLOCKING_NO_LEAVES,
                source.getX(), source.getZ());
            surfaceDepth.put(source, Math.max(0, top - source.getY() - 1));
        }
        return ResourceApproachPlanner.rank(candidates, WORLD_MACRO_CANDIDATE_LIMIT, candidate -> {
            // Going straight downhill to a cave stance omits the excavation
            // or cave access needed to get there and to leave it again.
            long depthCost = (long) surfaceDepth.get(candidate.target())
                * (PrimitivePathPlanner.Skill.DIG_STAIR_DOWN.unitCostTenths()
                    + PrimitivePathPlanner.Skill.DIG_STAIR_UP.unitCostTenths());
            return candidate.estimatedCostTenths() + depthCost;
        });
    }

    private void planNextWorldWaterMacro(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (worldWaterMacroCandidateIndex >= worldWaterMacroCandidates.size()) {
            if (!worldWaterMacroPlans.isEmpty()) {
                WorldWaterMacroPlan selected = worldWaterMacroPlans.stream()
                    .min(Comparator.comparingLong(WorldWaterMacroPlan::scoreTenths)
                        .thenComparingInt(WorldWaterMacroPlan::rank))
                    .orElseThrow();
                worldWaterMacroPlans.clear();
                activeWaterMacroRank = selected.rank();
                activeWaterMacro = selected.candidate();
                beginWorldWaterMacro(selected.candidate(), selected.access(),
                    Set.copyOf(worldWaterSources), client, planner, replay, bus, nowNanos);
                return;
            }
            fail(client, planner, replay, bus, "NO_REACHABLE_SOURCE_WATER_MACRO", nowNanos);
            return;
        }

        int batchEnd = Math.min(worldWaterMacroCandidates.size(),
            worldWaterMacroBatchStart + WORLD_MACRO_ROUTE_SHORTLIST);
        while (worldWaterMacroCandidateIndex < batchEnd) {
            int rank = worldWaterMacroCandidateIndex;
            var candidate = worldWaterMacroCandidates.get(worldWaterMacroCandidateIndex);
            if (rejectedWaterSources.contains(candidate.target())
                || !isSourceFluid(client, candidate.target(), "water")) {
                worldWaterMacroCandidateIndex++;
                continue;
            }
            Set<BlockPos> protectedSources = Set.copyOf(worldWaterSources);
            if (candidate.marker().equals(client.player.getBlockPos())) {
                worldWaterMacroPlans.add(new WorldWaterMacroPlan(
                    rank, candidate, null, localCostTenths(candidate)));
                worldWaterMacroCandidateIndex++;
                return;
            }
            Optional<PlannerPort.PatchAccess> access = candidate.mode()
                == ResourceApproachPlanner.Mode.UPPER_ENTRY
                ? planner.planSurfaceAccess(client, List.of(candidate.marker()), protectedSources)
                : planner.planPatchAccess(client, List.of(candidate.marker()), protectedSources);
            if (planner.planningPending()) return;
            if (access.isEmpty()) {
                LOGGER.info(
                    "water macro candidate rejected rank={} source={} marker={} reason={}",
                    worldWaterMacroCandidateIndex + 1, candidate.target(), candidate.marker(),
                    planner.lastPlanningReason());
                worldWaterMacroCandidateIndex++;
                // Try at most one failed macro candidate per tick. This keeps
                // planning cooperative even when a marker fails immediately.
                return;
            }
            long score = routeCostTenths(client.player.getBlockPos(), candidate, access.get())
                + localCostTenths(candidate);
            if (planner.prefersEstimatedApproachOrder()) {
                activeWaterMacroRank = rank;
                activeWaterMacro = candidate;
                beginWorldWaterMacro(candidate, access.get(), protectedSources, client, planner, replay, bus, nowNanos);
                return;
            }
            worldWaterMacroPlans.add(new WorldWaterMacroPlan(rank, candidate, access.get(), score));
            LOGGER.info(
                "water macro route evaluated rank={} source={} marker={} route_cost={} total_macro_cost={}",
                rank + 1, candidate.target(), candidate.marker(), access.get().route().cost(), score / 10.0);
            worldWaterMacroCandidateIndex++;
            return;
        }

        if (!worldWaterMacroPlans.isEmpty()) {
            WorldWaterMacroPlan selected = worldWaterMacroPlans.stream()
                .min(Comparator.comparingLong(WorldWaterMacroPlan::scoreTenths)
                    .thenComparingInt(WorldWaterMacroPlan::rank))
                .orElseThrow();
            worldWaterMacroPlans.clear();
            activeWaterMacroRank = selected.rank();
            activeWaterMacro = selected.candidate();
            beginWorldWaterMacro(selected.candidate(), selected.access(),
                Set.copyOf(worldWaterSources), client, planner, replay, bus, nowNanos);
            return;
        }
        worldWaterMacroBatchStart = batchEnd;
        worldWaterMacroCandidateIndex = batchEnd;
    }

    private static long routeCostTenths(
        BlockPos start,
        ResourceApproachPlanner.Candidate<NativeTargeting.WaterApproach> candidate,
        PlannerPort.PatchAccess access
    ) {
        long observed = Math.max(0L, Math.round(access.route().cost() * 10.0));
        if (access.primitiveCostProfile()) return observed;
        // Legacy swim routes use another cost profile. Preserve their observed
        // cost as a lower bound, but do not let a vertical route become cheap
        // merely because the units differ.
        return Math.max(observed,
            PrimitivePathPlanner.estimateTravelCostTenths(start, candidate.marker()));
    }

    private static long localCostTenths(
        ResourceApproachPlanner.Candidate<NativeTargeting.WaterApproach> candidate
    ) {
        return candidate.localSkill() == null ? 0L
            : Math.multiplyExact((long) candidate.localSkill().unitCostTenths(), candidate.localUnits());
    }

    private void beginWorldWaterMacro(
        ResourceApproachPlanner.Candidate<NativeTargeting.WaterApproach> candidate,
        PlannerPort.PatchAccess access,
        Set<BlockPos> protectedSources,
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        target = candidate.target();
        waterSearchStrategy = "world_macro_" + candidate.mode().name().toLowerCase();
        LOGGER.info(
            "water macro winner rank={} source={} marker={} mode={} estimated_cost={}",
            activeWaterMacroRank + 1, candidate.target(), candidate.marker(), candidate.mode(),
            candidate.estimatedCostTenths() / 10.0);
        waterExcavationSteps = 0;
        waterExcavationStepFeet = null;
        queuedWaterExcavationFeet = null;
        rejectedWaterExcavationSteps.clear();
        waterExcavationVisits.clear();
        waterExcavationVisits.put(client.player.getBlockPos().toImmutable(), 1);
        if (candidate.mode() == ResourceApproachPlanner.Mode.DIRECT) {
            stance = candidate.payload().stance();
            pendingRayObstructions = candidate.payload().blockers();
            useFromCurrentPosition = access == null;
            navigatingToFinalWaterStance = access != null;
            if (access == null) {
                beginClearingOrSelect(client, planner, replay, bus, nowNanos);
            } else {
                planner.followPatchAccess(access, protectedSources);
                setPhase("navigating", nowNanos);
            }
            return;
        }
        stance = null;
        pendingRayObstructions = List.of();
        useFromCurrentPosition = false;
        navigatingToFinalWaterStance = false;
        LOGGER.info(
            "water macro selected rank={} run({}, {}) then {}({}, {}) estimate={}",
            activeWaterMacroRank + 1, client.player.getBlockPos(), candidate.marker(),
            candidate.localSkill(), candidate.marker(), candidate.target(),
            candidate.estimatedCostTenths() / 10.0);
        if (access == null) {
            setPhase("planning_water_local", nowNanos);
        } else {
            planner.followPatchAccess(access, protectedSources);
            setPhase("navigating", nowNanos);
        }
    }

    static List<BlockPos> selectWorldWaterSources(BlockSearch.Result result) {
        Map<String, Integer> perRegion = new HashMap<>();
        List<BlockPos> sources = new ArrayList<>();
        for (BlockSearch.Candidate candidate : result.rankedReservoir()) {
            if (candidate.family() != BlockSearch.Family.WATER
                || !candidate.reasons().contains("source_like")) continue;
            String region = candidate.metadata().getOrDefault("patch_id", candidate.coord().toString());
            int count = perRegion.getOrDefault(region, 0);
            if (count >= 2) continue;
            perRegion.put(region, count + 1);
            sources.add(candidate.coord());
            if (sources.size() >= WORLD_WATER_SOURCE_LIMIT) break;
        }
        return List.copyOf(sources);
    }

    private List<RankedWaterApproach> waterApproaches(
        MinecraftClient client,
        Iterable<BlockPos> sources,
        int approachesPerSource
    ) {
        List<RankedWaterApproach> approaches = new ArrayList<>();
        int rank = 0;
        for (BlockPos source : sources) {
            rank++;
            if (rejectedWaterSources.contains(source) || !isSourceFluid(client, source, "water")) continue;
            for (NativeTargeting.WaterApproach approach : NativeTargeting.findWaterInteractionApproaches(
                client, source, approachesPerSource)) {
                approaches.add(new RankedWaterApproach(source.toImmutable(), approach, rank));
            }
        }
        return List.copyOf(approaches);
    }

    /** Visible or already-local water uses the shared resource interaction
     * stance query. World-scale water travel is decomposed above first. */
    private WaterPatchPlan planWaterPatchAccess(
        MinecraftClient client,
        PlannerPort planner,
        List<RankedWaterApproach> candidates
    ) {
        List<RankedWaterApproach> valid = candidates.stream()
            .filter(candidate -> !rejectedWaterSources.contains(candidate.source()))
            .filter(candidate -> isSourceFluid(client, candidate.source(), "water"))
            .toList();
        if (valid.isEmpty()) return null;
        Comparator<RankedWaterApproach> localOrder = Comparator
            .comparingInt((RankedWaterApproach value) -> value.approach().blockers().size())
            .thenComparingInt(RankedWaterApproach::evidenceRank)
            .thenComparingDouble(value -> value.approach().rayDistance());
        BlockPos currentFeet = client.player.getBlockPos();
        RankedWaterApproach current = valid.stream()
            .filter(candidate -> candidate.approach().stance().feet().equals(currentFeet))
            .min(localOrder).orElse(null);
        Set<BlockPos> protectedSources = valid.stream().map(RankedWaterApproach::source)
            .collect(java.util.stream.Collectors.toCollection(LinkedHashSet::new));
        if (current != null) return new WaterPatchPlan(current, null, protectedSources);

        List<BlockPos> markers = valid.stream()
            .map(candidate -> candidate.approach().stance().feet())
            .distinct()
            .toList();
        Optional<PlannerPort.PatchAccess> access = planner.planPatchAccess(
            client, markers, protectedSources);
        if (access.isEmpty()) return null;
        RankedWaterApproach selected = valid.stream()
            .filter(candidate -> candidate.approach().stance().feet().equals(access.get().feet()))
            .min(localOrder).orElse(null);
        return selected == null ? null : new WaterPatchPlan(selected, access.get(), protectedSources);
    }

    private void beginWaterPatchPlan(
        WaterPatchPlan plan,
        String strategy,
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        activeWaterMacro = null;
        navigatingToFinalWaterStance = true;
        RankedWaterApproach selected = plan.selected();
        target = selected.source();
        stance = selected.approach().stance();
        pendingRayObstructions = selected.approach().blockers();
        useFromCurrentPosition = plan.access() == null;
        waterSearchStrategy = strategy;
        if (useFromCurrentPosition) {
            beginClearingOrSelect(client, planner, replay, bus, nowNanos);
            return;
        }
        planner.followPatchAccess(plan.access(), plan.protectedSources());
        setPhase("navigating", nowNanos);
    }

    private void clearWorldWaterSearch() {
        if (pendingWorldWaterSearch != null) pendingWorldWaterSearch.cancel(false);
        pendingWorldWaterSearch = null;
        worldWaterSources = List.of();
        worldWaterApproaches = List.of();
        worldWaterMacroCandidates = List.of();
        worldWaterMacroCandidateIndex = 0;
        worldWaterMacroBatchStart = 0;
        activeWaterMacroRank = -1;
        worldWaterMacroPlans.clear();
        activeWaterMacro = null;
        navigatingToFinalWaterStance = false;
        waterExcavationSteps = 0;
        waterExcavationStepFeet = null;
        queuedWaterExcavationFeet = null;
        rejectedWaterExcavationSteps.clear();
        waterExcavationVisits.clear();
        worldWaterSearchActive = false;
        worldWaterSearchComplete = false;
    }

    private ObservationMove chooseObservationMove(
        MinecraftClient client,
        PlannerPort planner,
        List<NativeTargeting.UpstreamWaterTrace> traces
    ) {
        List<ObservationCandidate> candidates = new ArrayList<>();
        Set<BlockPos> protectedSources = new LinkedHashSet<>();
        for (NativeTargeting.UpstreamWaterTrace trace : traces) {
            protectedSources.addAll(trace.sources());
            BlockPos focus = trace.sources().isEmpty() ? trace.frontier() : trace.sources().getFirst();
            if (focus == null) continue;
            double currentToFocus = client.player.squaredDistanceTo(Vec3d.ofBottomCenter(focus));
            for (BlockPos feet : NativeTargeting.findWaterObservationPosts(client, focus, 24)) {
                if (feet.equals(client.player.getBlockPos())) continue;
                double postToFocus = Vec3d.ofBottomCenter(feet).squaredDistanceTo(Vec3d.ofBottomCenter(focus));
                if (postToFocus + 0.25 >= currentToFocus) continue;
                candidates.add(new ObservationCandidate(trace, feet.toImmutable(), postToFocus));
            }
        }
        if (candidates.isEmpty()) return null;
        List<BlockPos> markers = candidates.stream()
            .map(ObservationCandidate::feet)
            .distinct()
            .toList();
        Optional<PlannerPort.PatchAccess> access = planner.planPatchAccess(
            client, markers, protectedSources);
        if (access.isEmpty()) return null;
        ObservationCandidate selected = candidates.stream()
            .filter(candidate -> candidate.feet().equals(access.get().feet()))
            .min(Comparator.comparingDouble(ObservationCandidate::postToFocus))
            .orElse(null);
        return selected == null ? null : new ObservationMove(
            selected.trace(), selected.feet(), access.get(), protectedSources);
    }

    private void approachWater(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String plannerState = planner.status().get("state").getAsString();
        if ("succeeded".equals(plannerState)) {
            planner.cancel("water_observation_post_reached");
            waterObservationMoves++;
            activeObservationPost = null;
            setPhase("searching", nowNanos);
        } else if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            planner.cancel("water_observation_approach_failed");
            activeObservationPost = null;
            waterObservationMoves++;
            nextWaterSearchNanos = nowNanos + WATER_RESCAN_DELAY;
            setPhase("searching", nowNanos);
        }
    }

    private void navigate(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String plannerState = planner.status().get("state").getAsString();
        if ("succeeded".equals(plannerState)) {
            planner.cancel("use_on_stance_reached");
            if ("water".equals(targetType) && activeWaterMacro != null
                && !navigatingToFinalWaterStance) {
                setPhase("planning_water_local", nowNanos);
                return;
            }
            beginClearingOrSelect(client, planner, replay, bus, nowNanos);
        } else if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            if ("water".equals(targetType)) {
                rejectActiveWaterMacro(client, planner, replay, bus,
                    "water_navigation_" + plannerState, false, nowNanos);
            } else {
                fail(client, planner, replay, bus, "USE_ON_NAVIGATION_" + plannerState.toUpperCase(), nowNanos);
            }
        }
    }

    private void planWaterLocalApproach(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (target == null || !isSourceFluid(client, target, "water")) {
            rejectActiveWaterMacro(client, planner, replay, bus,
                "water_source_changed_during_local_approach", true, nowNanos);
            return;
        }
        BlockPos feet = client.player.getBlockPos();
        List<NativeTargeting.WaterApproach> approaches =
            NativeTargeting.findWaterInteractionApproaches(
                client, target, LOCAL_APPROACHES_PER_SOURCE);
        NativeTargeting.WaterApproach current = approaches.stream()
            .filter(value -> value.stance().feet().equals(feet))
            .min(Comparator
                .comparingInt((NativeTargeting.WaterApproach value) -> value.blockers().size())
                .thenComparingDouble(NativeTargeting.WaterApproach::rayDistance))
            .orElse(null);
        if (current != null) {
            stance = current.stance();
            pendingRayObstructions = current.blockers();
            useFromCurrentPosition = true;
            navigatingToFinalWaterStance = true;
            beginClearingOrSelect(client, planner, replay, bus, nowNanos);
            return;
        }

        List<RankedWaterApproach> local = approaches.stream()
            .filter(value -> taxicab(feet, value.stance().feet()) <= LOCAL_WATER_ROUTE_DISTANCE)
            .map(value -> new RankedWaterApproach(target.toImmutable(), value, 1))
            .toList();
        if (!local.isEmpty()) {
            WaterPatchPlan plan = planWaterPatchAccess(client, planner, local);
            if (planner.planningPending()) return;
            if (plan != null) {
                stance = plan.selected().approach().stance();
                pendingRayObstructions = plan.selected().approach().blockers();
                useFromCurrentPosition = plan.access() == null;
                navigatingToFinalWaterStance = true;
                if (plan.access() == null) {
                    beginClearingOrSelect(client, planner, replay, bus, nowNanos);
                } else {
                    planner.followPatchAccess(plan.access(), plan.protectedSources());
                    setPhase("navigating", nowNanos);
                }
                return;
            }
        }
        beginWaterExcavationStep(client, planner, replay, bus, nowNanos);
    }

    private void beginWaterExcavationStep(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        BlockPos feet = client.player.getBlockPos().toImmutable();
        if (waterExcavationSteps >= MAX_WATER_EXCAVATION_STEPS
            || waterExcavationVisits.getOrDefault(feet, 0) >= 3) {
            rejectActiveWaterMacro(client, planner, replay, bus,
                "water_excavation_budget_exhausted", true, nowNanos);
            return;
        }
        Set<BlockPos> protectedSources = Set.copyOf(worldWaterSources.isEmpty()
            ? List.of(target) : worldWaterSources);
        BlockPos next = ResourceTravelHierarchy.nextExcavationStep(
            client, feet, target, waterExcavationSteps, queuedWaterExcavationFeet,
            rejectedWaterExcavationSteps, protectedSources);
        if (next == null) {
            rejectActiveWaterMacro(client, planner, replay, bus,
                "water_excavation_no_safe_step", true, nowNanos);
            return;
        }
        waterExcavationStepFeet = next.toImmutable();
        queuedWaterExcavationFeet = ResourceTravelHierarchy.continuationAfter(
            next, target, waterExcavationSteps, protectedSources);
        List<BlockPos> continuation = queuedWaterExcavationFeet == null
            ? List.of()
            : List.of(queuedWaterExcavationFeet, queuedWaterExcavationFeet.up());
        PrimitivePathPlanner.Skill skill = ResourceApproachPlanner.localMacro(feet, next).skill();
        LOGGER.info("water local macro step={} function={}({}, {}) target={}",
            waterExcavationSteps + 1, skill, feet, next, target);
        planner.goToTacticalStepPreserving(
            new PlannerPort.TacticalStepGoal(waterExcavationStepFeet, continuation),
            MotorSource.AUTONOMOUS,
            protectedSources
        );
        setPhase("excavating_to_water", nowNanos);
    }

    private void monitorWaterExcavation(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String plannerState = planner.status().get("state").getAsString();
        if ("succeeded".equals(plannerState)) {
            planner.cancel("water_local_macro_step_reached");
            waterExcavationSteps++;
            BlockPos feet = client.player.getBlockPos().toImmutable();
            waterExcavationVisits.merge(feet, 1, Integer::sum);
            waterExcavationStepFeet = null;
            setPhase("planning_water_local", nowNanos);
            return;
        }
        if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            planner.cancel("water_local_macro_step_failed");
            if (waterExcavationStepFeet != null) {
                rejectedWaterExcavationSteps.add(waterExcavationStepFeet);
            }
            waterExcavationStepFeet = null;
            queuedWaterExcavationFeet = null;
            setPhase("planning_water_local", nowNanos);
        }
    }

    private void rejectActiveWaterMacro(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        String why,
        boolean rejectSource,
        long nowNanos
    ) {
        BlockPos rejectedSource = activeWaterMacro == null ? target : activeWaterMacro.target();
        if (rejectSource && rejectedSource != null) rejectedWaterSources.add(rejectedSource.toImmutable());
        planner.cancel(why);
        replay.cancel(client, bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        if (activeWaterMacroRank >= 0) {
            worldWaterMacroCandidateIndex = activeWaterMacroRank + 1;
            worldWaterMacroBatchStart = worldWaterMacroCandidateIndex;
            worldWaterMacroPlans.clear();
        }
        activeWaterMacro = null;
        activeWaterMacroRank = -1;
        navigatingToFinalWaterStance = false;
        waterExcavationStepFeet = null;
        queuedWaterExcavationFeet = null;
        target = null;
        stance = null;
        pendingRayObstructions = List.of();
        useFromCurrentPosition = false;
        setPhase("searching", nowNanos);
    }

    private static int taxicab(BlockPos first, BlockPos second) {
        return Math.abs(first.getX() - second.getX())
            + Math.abs(first.getY() - second.getY())
            + Math.abs(first.getZ() - second.getZ());
    }

    private void beginClearingOrSelect(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        pendingRayObstructions = pendingRayObstructions.stream()
            .filter(pos -> !client.world.getBlockState(pos).getCollisionShape(client.world, pos).isEmpty())
            .toList();
        if (pendingRayObstructions.isEmpty()) {
            setPhase("selecting_hotbar", nowNanos);
            return;
        }
        BlockPos obstruction = pendingRayObstructions.getFirst();
        replay.load(NativeCommandPrograms.breakBlock(
            obstruction,
            "!useOn(\"" + tool + "\", \"" + targetType + "\") ray obstruction"
        ));
        replay.start(bus);
        setPhase("clearing_obstruction", nowNanos);
    }

    private void clearObstruction(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String replayState = replay.status().get("state").getAsString();
        if ("failed".equals(replayState) || "interrupted".equals(replayState)) {
            String replayReason = replay.status().has("reason")
                ? replay.status().get("reason").getAsString()
                : "unknown";
            if (!restartWaterFeedback(
                client,
                planner,
                replay,
                bus,
                "WATER_RAY_CLEAR_FAILED:" + replayReason,
                nowNanos
            )) {
                fail(client, planner, replay, bus, "WATER_RAY_CLEAR_FAILED:" + replayReason, nowNanos);
            }
            return;
        }
        if (!"succeeded".equals(replayState)) return;
        if (!pendingRayObstructions.isEmpty()) {
            pendingRayObstructions = pendingRayObstructions.subList(1, pendingRayObstructions.size());
        }
        pendingRayObstructions = pendingRayObstructions.stream()
            .filter(pos -> !client.world.getBlockState(pos).getCollisionShape(client.world, pos).isEmpty())
            .toList();
        if (!pendingRayObstructions.isEmpty()) {
            beginClearingOrSelect(client, planner, replay, bus, nowNanos);
            return;
        }
        planner.goToPreserving(
            Vec3d.ofBottomCenter(stance.feet()),
            MotorSource.AUTONOMOUS,
            ARRIVAL_RADIUS,
            Set.of(target)
        );
        setPhase("navigating", nowNanos);
    }

    private void selectHotbar(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        NativeInventoryAutomation.Outcome outcome = inventoryAutomation.ensureHotbar(client, tool);
        if (outcome == NativeInventoryAutomation.Outcome.WAITING) {
            bus.submit(MotorSource.AUTONOMOUS, MotorSnapshot.NEUTRAL, nowNanos);
            return;
        }
        if (outcome == NativeInventoryAutomation.Outcome.FAILED) {
            fail(client, planner, replay, bus, inventoryAutomation.reason(), nowNanos);
            return;
        }
        hotbarSlot = inventoryAutomation.readyHotbarSlot();
        alignmentRaycastMatch = false;
        alignmentYawError = 0.0;
        alignmentPitchError = 0.0;
        if ("water".equals(targetType)) {
            // The route settles within a tolerance of the planned feet cell.
            NativeTargeting.findVisibleSourceFluidAimPointFromCurrentEye(client, target)
                .ifPresent(point -> stance = new NativeTargeting.InteractionStance(stance.feet(), target, point));
        }
        setPhase("aligning", nowNanos);
    }

    private void alignAndUse(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (!isSourceFluid(client, target, targetType)) {
            if (!restartWaterFeedback(
                client,
                planner,
                replay,
                bus,
                "TARGET_SOURCE_FLUID_CHANGED_BEFORE_USE",
                nowNanos
            )) {
                fail(client, planner, replay, bus, "TARGET_SOURCE_FLUID_CHANGED_BEFORE_USE", nowNanos);
            }
            return;
        }
        Vec3d stanceGoal = Vec3d.ofBottomCenter(stance.feet());
        double distance = new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ())
            .distanceTo(stanceGoal);
        if (!useFromCurrentPosition && distance > ARRIVAL_RADIUS + 0.05) {
            planner.goToPreserving(stanceGoal, MotorSource.AUTONOMOUS,
                ARRIVAL_RADIUS, Set.of(target));
            setPhase("navigating", nowNanos);
            return;
        }
        NativeLookController.Aim aim = NativeLookController.aimAt(client, stance.aimPoint());
        alignmentYawError = aim.yawError();
        alignmentPitchError = aim.pitchError();
        boolean raycastMatches = NativeTargeting.currentPlayerRaycastHitsSourceFluid(
            client,
            target
        );
        alignmentRaycastMatch = raycastMatches;
        boolean use = aim.aligned(3.0) && raycastMatches;
        bus.submit(MotorSource.AUTONOMOUS, new MotorSnapshot(
            false, false, false, false, false, false, false,
            false, use, hotbarSlot, aim.mouseDx(), aim.mouseDy()
        ), nowNanos);
        if (use) {
            if (usePulsesIssued == 0) heldItemBefore = heldItemName(client);
            usePulsesIssued++;
            setPhase("verifying", nowNanos);
            return;
        }
        if (nowNanos - phaseStartedNanos <= ALIGN_TIMEOUT) return;
        alignmentRecoveries++;
        if (activeWaterMacro != null && activeWaterMacro.mode() == ResourceApproachPlanner.Mode.DIRECT) {
            rejectActiveWaterMacro(client, planner, replay, bus, "WATER_ALIGNMENT_RAY_TIMEOUT", false, nowNanos);
            return;
        }
        if (!restartWaterFeedback(
            client,
            planner,
            replay,
            bus,
            "WATER_ALIGNMENT_RAY_TIMEOUT",
            nowNanos
        )) {
            fail(client, planner, replay, bus, "USE_ON_ALIGNMENT_TIMEOUT", nowNanos);
        }
    }

    private void verify(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        bus.submit(MotorSource.AUTONOMOUS, MotorSnapshot.NEUTRAL, nowNanos);
        toolInventoryObserved = countItem(client, tool);
        resultInventoryObserved = countItem(client, expectedItem);
        sourceChanged = !isSourceFluid(client, target, targetType);
        pickupSuccessEvidence = BucketPickupEvidence.evaluate(
            usePulsesIssued > 0,
            targetType,
            resultInventoryBefore,
            resultInventoryObserved,
            heldItemBefore,
            heldItemName(client),
            sourceChanged ? "" : targetType
        );
        if (!pickupSuccessEvidence.isBlank()) {
            clearWorldWaterSearch();
            managedDive.reset();
            planner.cancel("use_on_pickup_evidence_verified");
            bus.release(MotorSource.AUTONOMOUS);
            state = "succeeded";
            reason = "bucket_filled_from_source";
            setPhase("succeeded", nowNanos);
        } else if (nowNanos - phaseStartedNanos > VERIFY_TIMEOUT) {
            if (!restartWaterFeedback(
                client,
                planner,
                replay,
                bus,
                "BUCKET_FILL_NOT_CONFIRMED",
                nowNanos
            )) {
                fail(client, planner, replay, bus, "BUCKET_FILL_NOT_CONFIRMED", nowNanos);
            }
        }
    }

    private boolean restartWaterFeedback(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        String why,
        long nowNanos
    ) {
        if (!"water".equals(targetType)) return false;
        if (target != null) rejectedWaterSources.add(target.toImmutable());
        planner.cancel(why);
        replay.cancel(client, bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        inventoryAutomation.reset();
        target = null;
        stance = null;
        pendingRayObstructions = List.of();
        useFromCurrentPosition = false;
        if (activeWaterMacroRank >= 0) {
            worldWaterMacroCandidateIndex = activeWaterMacroRank + 1;
            worldWaterMacroBatchStart = worldWaterMacroCandidateIndex;
            worldWaterMacroPlans.clear();
        }
        activeWaterMacro = null;
        activeWaterMacroRank = -1;
        navigatingToFinalWaterStance = false;
        waterExcavationStepFeet = null;
        queuedWaterExcavationFeet = null;
        activeObservationPost = null;
        setPhase("searching", nowNanos);
        return true;
    }

    public synchronized void cancel(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        String why
    ) {
        if (!"running".equals(state)) return;
        clearWorldWaterSearch();
        managedDive.reset();
        inventoryAutomation.closeOpenedScreen(client);
        inventoryAutomation.reset();
        planner.cancel(why);
        replay.cancel(client, bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "interrupted";
        reason = why;
        setPhase("interrupted", System.nanoTime());
    }

    private void fail(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        String why,
        long nowNanos
    ) {
        clearWorldWaterSearch();
        managedDive.reset();
        inventoryAutomation.closeOpenedScreen(client);
        inventoryAutomation.reset();
        planner.cancel(why);
        replay.cancel(client, bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "failed";
        reason = why == null || why.isBlank() ? "USE_ON_FAILED" : why;
        setPhase("failed", nowNanos);
    }

    private static boolean isSourceFluid(MinecraftClient client, BlockPos pos, String targetType) {
        if (pos == null || client.world == null) return false;
        var fluid = client.world.getFluidState(pos);
        boolean matches = "water".equals(targetType)
            ? fluid.isIn(FluidTags.WATER)
            : fluid.isIn(FluidTags.LAVA);
        return matches && fluid.isStill();
    }

    private static boolean isCurrentPositionNonSubmerged(MinecraftClient client) {
        BlockPos feet = client.player.getBlockPos();
        var feetFluid = client.world.getFluidState(feet);
        var headFluid = client.world.getFluidState(feet.up());
        return !(feetFluid.isIn(FluidTags.WATER) && feetFluid.isStill()
            && headFluid.isIn(FluidTags.WATER) && headFluid.isStill());
    }

    private static int countItem(MinecraftClient client, String item) {
        int count = 0;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (!stack.isEmpty() && Registries.ITEM.getId(stack.getItem()).getPath().equals(item)) {
                count += stack.getCount();
            }
        }
        return count;
    }

    private void setPhase(String next, long nowNanos) {
        phase = next;
        phaseStartedNanos = nowNanos;
        statusChanged = true;
        LOGGER.info(
            "use_on state={} phase={} tool={} target_type={} target={} result={} reason={}",
            state,
            phase,
            tool,
            targetType,
            target,
            expectedItem,
            reason
        );
    }

    public synchronized boolean consumeStatusChanged() {
        boolean changed = statusChanged;
        statusChanged = false;
        return changed;
    }

    public synchronized boolean isManagingDive() {
        return "running".equals(state) && managedDive.isManaging();
    }

    public synchronized JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "native_task_status_v1");
        result.addProperty("task", "use_on");
        result.addProperty("state", state);
        result.addProperty("phase", phase);
        result.addProperty("reason", reason);
        result.addProperty("tool", tool);
        result.addProperty("target_type", targetType);
        result.addProperty("result_item", expectedItem);
        result.addProperty("tool_inventory_before", toolInventoryBefore);
        result.addProperty("tool_inventory_observed", toolInventoryObserved);
        result.addProperty("result_inventory_before", resultInventoryBefore);
        result.addProperty("result_inventory_observed", resultInventoryObserved);
        result.addProperty("source_changed", sourceChanged);
        result.addProperty("pickup_success_evidence", pickupSuccessEvidence);
        result.addProperty("water_feedback_cycles", waterFeedbackCycles);
        result.addProperty("water_observation_moves", waterObservationMoves);
        result.addProperty("water_world_search_active", worldWaterSearchActive);
        result.addProperty("water_world_search_pending", pendingWorldWaterSearch != null
            && !pendingWorldWaterSearch.isDone());
        result.addProperty("water_world_source_candidates", worldWaterSources.size());
        result.addProperty("water_world_approach_markers", worldWaterApproaches.stream()
            .map(candidate -> candidate.approach().stance().feet()).distinct().count());
        result.addProperty("water_macro_candidates", worldWaterMacroCandidates.size());
        result.addProperty("water_macro_candidate_index", worldWaterMacroCandidateIndex);
        result.addProperty("water_macro_active_rank", activeWaterMacroRank < 0
            ? 0 : activeWaterMacroRank + 1);
        result.addProperty("water_excavation_steps", waterExcavationSteps);
        result.addProperty("visible_source_fast_path_activations", visibleSourceFastPathActivations);
        result.addProperty("managed_dive", managedDive.isManaging());
        result.addProperty("retreat_air_threshold", managedDive.retreatAirThreshold());
        if (managedDive.breathingAnchor() != null) {
            result.add("breathing_anchor", coordinate(managedDive.breathingAnchor()));
        }
        if (activeWaterMacro != null) {
            result.addProperty("water_macro_mode", activeWaterMacro.mode().name().toLowerCase());
            result.addProperty("water_macro_local_skill", activeWaterMacro.localSkill() == null
                ? "none" : activeWaterMacro.localSkill().name().toLowerCase());
            result.addProperty("water_macro_estimated_cost",
                activeWaterMacro.estimatedCostTenths() / 10.0);
            result.add("water_macro_marker", coordinate(activeWaterMacro.marker()));
        }
        if (!waterSearchStrategy.isBlank()) result.addProperty("water_search_strategy", waterSearchStrategy);
        result.addProperty("alignment_recoveries", alignmentRecoveries);
        result.addProperty("alignment_raycast_match", alignmentRaycastMatch);
        result.addProperty("alignment_yaw_error", alignmentYawError);
        result.addProperty("alignment_pitch_error", alignmentPitchError);
        result.addProperty("use_pulses_issued", usePulsesIssued);
        result.addProperty("inventory_owner", NativeInventoryAutomation.activeOwnerName());
        result.addProperty("inventory_phase", inventoryAutomation.phase());
        result.addProperty("inventory_requested_item", inventoryAutomation.requestedItem());
        result.addProperty("inventory_deferred_item", inventoryAutomation.deferredItem());
        result.addProperty("inventory_cursor_item", inventoryAutomation.cursorItem());
        result.addProperty("inventory_open_pulse_sent", inventoryAutomation.openPulseSent());
        result.addProperty("inventory_close_pulse_sent", inventoryAutomation.closePulseSent());
        result.addProperty("inventory_open_pulses", inventoryAutomation.openPulseCount());
        result.addProperty("inventory_close_pulses", inventoryAutomation.closePulseCount());
        if (target != null) result.add("target", coordinate(target));
        if (stance != null) result.add("interaction_stance", coordinate(stance.feet()));
        if (activeWaterLead != null) result.add("active_water_lead", coordinate(activeWaterLead));
        if (activeObservationPost != null) {
            result.add("water_observation_post", coordinate(activeObservationPost));
        }
        return result;
    }

    public static String expectedResultItem(String toolIdentifier, String targetIdentifier) {
        String normalizedTool = stripNamespace(toolIdentifier);
        String normalizedTarget = stripNamespace(targetIdentifier);
        if (!"bucket".equals(normalizedTool)
            || !("water".equals(normalizedTarget) || "lava".equals(normalizedTarget))) {
            throw new IllegalArgumentException("native !useOn currently supports bucket on water or lava");
        }
        return normalizedTarget + "_bucket";
    }

    private static String heldItemName(MinecraftClient client) {
        ItemStack held = client.player.getMainHandStack();
        return held.isEmpty() ? "air" : Registries.ITEM.getId(held.getItem()).toString();
    }

    private static JsonObject coordinate(BlockPos pos) {
        JsonObject result = new JsonObject();
        result.addProperty("x", pos.getX());
        result.addProperty("y", pos.getY());
        result.addProperty("z", pos.getZ());
        return result;
    }

    private static String stripNamespace(String identifier) {
        int separator = identifier.indexOf(':');
        return separator < 0 ? identifier : identifier.substring(separator + 1);
    }

    private record RankedFluidTarget(
        NativeTargeting.InteractionTarget target,
        RankingDecisionLogger.FluidAccess access,
        double sourceScore
    ) {
    }

    private record RankedWaterApproach(
        BlockPos source,
        NativeTargeting.WaterApproach approach,
        int evidenceRank
    ) {
    }

    private record WaterPatchPlan(
        RankedWaterApproach selected,
        PlannerPort.PatchAccess access,
        Set<BlockPos> protectedSources
    ) {
        private WaterPatchPlan {
            protectedSources = Set.copyOf(protectedSources);
        }
    }

    private record WorldWaterMacroPlan(
        int rank,
        ResourceApproachPlanner.Candidate<NativeTargeting.WaterApproach> candidate,
        PlannerPort.PatchAccess access,
        long scoreTenths
    ) {
    }

    private record ObservationMove(
        NativeTargeting.UpstreamWaterTrace trace,
        BlockPos feet,
        PlannerPort.PatchAccess access,
        Set<BlockPos> protectedSources
    ) {
        private ObservationMove {
            protectedSources = Set.copyOf(protectedSources);
        }
    }

    private record ObservationCandidate(
        NativeTargeting.UpstreamWaterTrace trace,
        BlockPos feet,
        double postToFocus
    ) {
    }
}
