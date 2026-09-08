package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeInventoryAutomation;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.record.RankingDecisionLogger;
import com.wavy.andynative.replay.MotorProgramReplay;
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
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/use_on");
    private static final long TASK_TIMEOUT = Duration.ofMinutes(2).toNanos();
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

    private final NativeInventoryAutomation inventoryAutomation = new NativeInventoryAutomation("use_on_task");
    private final RankingDecisionLogger rankingDecisions;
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
    private List<BlockPos> pendingRayObstructions = List.of();
    private boolean inventoryBaselineCaptured;
    private int waterFeedbackCycles;
    private int waterObservationMoves;
    private int alignmentRecoveries;
    private int usePulsesIssued;
    private boolean alignmentRaycastMatch;
    private double alignmentYawError;
    private double alignmentPitchError;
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
        pendingRayObstructions = List.of();
        inventoryBaselineCaptured = false;
        waterFeedbackCycles = 0;
        waterObservationMoves = 0;
        alignmentRecoveries = 0;
        usePulsesIssued = 0;
        alignmentRaycastMatch = false;
        alignmentYawError = 0.0;
        alignmentPitchError = 0.0;
        activeWaterLead = null;
        activeObservationPost = null;
        nextWaterSearchNanos = 0L;
        rejectedWaterLeads.clear();
        rejectedWaterSources.clear();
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
        if (!"water".equals(targetType) && nowNanos - startedNanos > TASK_TIMEOUT) {
            fail(client, planner, replay, bus, "USE_ON_TASK_TIMEOUT", nowNanos);
            return;
        }
        switch (phase) {
            case "searching" -> search(client, planner, replay, bus, nowNanos);
            case "approaching_water" -> approachWater(client, planner, replay, bus, nowNanos);
            case "navigating" -> navigate(client, planner, replay, bus, nowNanos);
            case "clearing_obstruction" -> clearObstruction(client, planner, replay, bus, nowNanos);
            case "selecting_hotbar" -> selectHotbar(client, planner, replay, bus, nowNanos);
            case "aligning" -> alignAndUse(client, planner, replay, bus, nowNanos);
            case "verifying" -> verify(client, planner, replay, bus, nowNanos);
            default -> fail(client, planner, replay, bus, "INVALID_USE_ON_PHASE", nowNanos);
        }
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

        List<RankedWaterApproach> reachableApproaches = new ArrayList<>();
        int evidenceRank = 0;
        for (BlockPos source : evidencedSources) {
            if (evidenceRank >= MAX_EVIDENCED_SOURCES) break;
            evidenceRank++;
            if (!isSourceFluid(client, source, "water")) continue;
            List<NativeTargeting.WaterApproach> localApproaches =
                NativeTargeting.findWaterInteractionApproaches(
                    client,
                    source,
                    LOCAL_APPROACHES_PER_SOURCE
                );
            int reachableBeforeSource = reachableApproaches.size();
            for (NativeTargeting.WaterApproach approach : localApproaches) {
                PlannerPort.RouteProbe probe = planner.probe(
                    client,
                    Vec3d.ofBottomCenter(approach.stance().feet())
                );
                if (!probe.reachable()) continue;
                boolean current = approach.stance().feet().equals(client.player.getBlockPos());
                reachableApproaches.add(new RankedWaterApproach(
                    source.toImmutable(),
                    approach,
                    probe,
                    evidenceRank,
                    current
                ));
            }
            if (reachableApproaches.size() == reachableBeforeSource) {
                int sourceEvidenceRank = evidenceRank;
                NativeTargeting.findExcavationApproach(
                    client,
                    planner,
                    source,
                    Set.of(source)
                ).ifPresent(excavation -> reachableApproaches.add(new RankedWaterApproach(
                    source.toImmutable(),
                    new NativeTargeting.WaterApproach(
                        excavation.stance(),
                        List.of(),
                        Vec3d.ofBottomCenter(excavation.stance().feet())
                            .add(0.0, client.player.getStandingEyeHeight(), 0.0)
                            .distanceTo(excavation.stance().aimPoint()),
                        client.world.getFluidState(excavation.stance().feet()).isIn(FluidTags.WATER)
                    ),
                    excavation.probe(),
                    sourceEvidenceRank,
                    false
                )));
            }
        }
        reachableApproaches.sort(Comparator
            .comparing((RankedWaterApproach value) -> !value.currentPosition())
            .thenComparing((RankedWaterApproach value) -> value.approach().wet())
            .thenComparingInt(value -> value.approach().blockers().size())
            .thenComparingDouble(value -> value.probe().cost())
            .thenComparingInt(RankedWaterApproach::evidenceRank));
        if (!reachableApproaches.isEmpty()) {
            RankedWaterApproach selected = reachableApproaches.getFirst();
            target = selected.source();
            stance = selected.approach().stance();
            pendingRayObstructions = selected.approach().blockers();
            useFromCurrentPosition = selected.currentPosition();
            activeObservationPost = null;
            rankingDecisions.recordWaterFeedback(
                client.world.getTime(),
                client.player.getBlockPos(),
                observation,
                traces,
                target,
                stance.feet(),
                "SOURCE_APPROACH_SELECTED"
            );
            if (useFromCurrentPosition) {
                beginClearingOrSelect(client, planner, replay, bus, nowNanos);
            } else {
                planner.goTo(
                    Vec3d.ofBottomCenter(stance.feet()),
                    MotorSource.AUTONOMOUS,
                    ARRIVAL_RADIUS
                );
                setPhase("navigating", nowNanos);
            }
            return;
        }

        ObservationMove move = chooseObservationMove(client, planner, traces);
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
            // No current viewpoint is a terminal result. Loaded terrain and
            // flowing-water evidence can change as Andy moves; keep the task
            // alive and reconsider every candidate rather than blacklisting it.
            rejectedWaterLeads.clear();
            rejectedWaterSources.clear();
            nextWaterSearchNanos = nowNanos + WATER_RESCAN_DELAY;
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
        planner.goTo(
            Vec3d.ofBottomCenter(move.feet()),
            MotorSource.AUTONOMOUS,
            ARRIVAL_RADIUS
        );
        setPhase("approaching_water", nowNanos);
    }

    private ObservationMove chooseObservationMove(
        MinecraftClient client,
        PlannerPort planner,
        List<NativeTargeting.UpstreamWaterTrace> traces
    ) {
        ObservationMove selected = null;
        for (NativeTargeting.UpstreamWaterTrace trace : traces) {
            BlockPos focus = trace.sources().isEmpty() ? trace.frontier() : trace.sources().getFirst();
            if (focus == null) continue;
            double currentToFocus = client.player.squaredDistanceTo(Vec3d.ofBottomCenter(focus));
            for (BlockPos feet : NativeTargeting.findWaterObservationPosts(client, focus, 24)) {
                if (feet.equals(client.player.getBlockPos())) continue;
                double postToFocus = Vec3d.ofBottomCenter(feet).squaredDistanceTo(Vec3d.ofBottomCenter(focus));
                if (postToFocus + 0.25 >= currentToFocus) continue;
                PlannerPort.RouteProbe probe = planner.probe(
                    client,
                    Vec3d.ofBottomCenter(feet)
                );
                if (!probe.reachable()) continue;
                boolean wet = client.world.getFluidState(feet).isIn(FluidTags.WATER);
                double score = probe.cost() + Math.sqrt(postToFocus) * 0.2 + (wet ? 1.0 : 0.0);
                ObservationMove candidate = new ObservationMove(trace, feet.toImmutable(), probe, score);
                if (selected == null || candidate.score() < selected.score()) selected = candidate;
            }
        }
        return selected;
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
            beginClearingOrSelect(client, planner, replay, bus, nowNanos);
        } else if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            if ("water".equals(targetType)) {
                planner.cancel("water_source_stance_changed");
                target = null;
                stance = null;
                pendingRayObstructions = List.of();
                useFromCurrentPosition = false;
                setPhase("searching", nowNanos);
            } else {
                fail(client, planner, replay, bus, "USE_ON_NAVIGATION_" + plannerState.toUpperCase(), nowNanos);
            }
        }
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
        planner.goTo(
            Vec3d.ofBottomCenter(stance.feet()),
            MotorSource.AUTONOMOUS,
            ARRIVAL_RADIUS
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
            planner.goTo(stanceGoal, MotorSource.AUTONOMOUS, ARRIVAL_RADIUS);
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
        planner.cancel(why);
        replay.cancel(client, bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        inventoryAutomation.reset();
        target = null;
        stance = null;
        pendingRayObstructions = List.of();
        useFromCurrentPosition = false;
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
        PlannerPort.RouteProbe probe,
        int evidenceRank,
        boolean currentPosition
    ) {
    }

    private record ObservationMove(
        NativeTargeting.UpstreamWaterTrace trace,
        BlockPos feet,
        PlannerPort.RouteProbe probe,
        double score
    ) {
    }
}
