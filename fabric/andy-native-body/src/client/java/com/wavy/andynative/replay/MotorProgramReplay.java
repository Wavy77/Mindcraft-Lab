package com.wavy.andynative.replay;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.control.NativeInventoryAutomation;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.planner.QuantizedStanceGoal;
import com.wavy.andynative.planner.BlockSupportChecks;
import com.wavy.andynative.planner.ScaffoldMaterialService;
import com.wavy.andynative.planner.ScaffoldRequirement;
import com.wavy.andynative.planner.ConstructionRequirements;
import com.wavy.andynative.task.InteractionRayPolicy;
import com.wavy.andynative.task.BucketPickupEvidence;
import com.wavy.andynative.task.NativeCommandPrograms;
import com.wavy.andynative.task.NativeTargeting;
import com.wavy.andynative.task.PlacementAttachments;
import com.wavy.andynative.task.TargetAcquisitionController;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;

public final class MotorProgramReplay {
    /** Safety owns the motor this tick; task deadlines must not consume its time. */
    public synchronized void pauseForSafety(long elapsedNanos) {
        if (actionStartedNanos > 0) actionStartedNanos += Math.max(0L, elapsedNanos);
        if (symbolicIntermediateObservedNanos > 0) symbolicIntermediateObservedNanos += Math.max(0L, elapsedNanos);
        if (lastUsePulseNanos > 0) lastUsePulseNanos += Math.max(0L, elapsedNanos);
        if (sourceFluidResolutionStartedNanos > 0) sourceFluidResolutionStartedNanos += Math.max(0L, elapsedNanos);
        if (nextSourceFluidRescanNanos > 0) nextSourceFluidRescanNanos += Math.max(0L, elapsedNanos);
        if (swimSettleStartedNanos > 0) swimSettleStartedNanos += Math.max(0L, elapsedNanos);
        if (interactionStanceSettlingStartedNanos > 0) {
            interactionStanceSettlingStartedNanos += Math.max(0L, elapsedNanos);
        }
        if (recordedEdgePoseStartedNanos > 0L) recordedEdgePoseStartedNanos += Math.max(0L, elapsedNanos);
    }

    private static final long ACTION_TIMEOUT_NANOS = 240_000_000_000L;
    // This radius belongs only to the navigation phase. Once A* has accepted a
    // quantized stance, replay holds the exact support/feet identity and lets
    // the raycast supply the interaction precision instead of rechecking this
    // continuous radius while residual movement is still decaying.
    private static final double INTERACTION_NAVIGATION_ARRIVAL_RADIUS = 0.18;
    private static final double INTERACTION_SETTLED_HORIZONTAL_SPEED = 0.012;
    private static final long INTERACTION_SETTLE_TIMEOUT_NANOS = Duration.ofMillis(500).toNanos();
    private static final int MAX_INTERACTION_STANCE_REACQUISITIONS = 4;
    private static final double LOCAL_INTERACTION_POSE_RADIUS = 0.02;
    private static final int MAX_LOCAL_INTERACTION_TICKS = 40;
    private static final int MAX_LOCAL_INTERACTION_STALL_TICKS = 8;
    private static final long USE_PULSE_INTERVAL_NANOS = Duration.ofMillis(350).toNanos();
    private static final long LIVE_PLACEMENT_FEEDBACK_NANOS = Duration.ofMillis(200).toNanos();
    private static final double LIVE_PLACEMENT_CLEARANCE_MARGIN = 0.03;
    private static final double LIVE_PLACEMENT_BACKWARD_PROBE = 0.12;
    private static final int MAX_LIVE_PLACEMENT_BACKOFF_TICKS = 8;
    private static final int MAX_INTERACTION_OBSTRUCTIONS = 8;
    private static final int MAX_PLACEMENT_SUPPORT_BLOCKS = 3;
    private static final long SWIM_SETTLE_TIMEOUT_NANOS = Duration.ofMillis(900).toNanos();
    private static final long SOURCE_FLUID_RESOLUTION_TIMEOUT_NANOS = Duration.ofSeconds(8).toNanos();
    private static final long SOURCE_FLUID_RESCAN_INTERVAL_NANOS = Duration.ofMillis(100).toNanos();

    private final PortalFlowDangerGate flowDangerGate = new PortalFlowDangerGate();
    private JsonObject program;
    private JsonArray actions = new JsonArray();
    private final Map<String, Integer> actionIndexes = new HashMap<>();
    private int actionIndex;
    private long actionStartedNanos;
    private long symbolicIntermediateObservedNanos;
    private String state = "empty";
    private String reason = "";
    private String preState = "";
    private String observedState = "";
    private String phase = "idle";
    private InteractionStancePlan interactionPlan;
    private NativeTargeting.InteractionStance interactionStance;
    private PlacementAttachments.Attachment placementAttachment;
    private final Map<PlacementAttachments.Attachment, Set<BlockPos>> rejectedPlacementFeet = new HashMap<>();
    private int placementSupportActionsQueued;
    private int restorationActionsQueued;
    private final ConstructionRequirements worldRequirements=new ConstructionRequirements();
    private PlannerPort requirementPlanner;
    private Vec3d interactionNavigationGoal;
    private QuantizedStanceGoal interactionStanceGoal;
    private long recordedEdgePoseStartedNanos;
    private BlockPos resolvedInteractionTarget;
    private String interactionViewpointSource = "";
    private String interactionPriorEpisode = "";
    private boolean interactionNavigationStarted;
    private boolean interactionStanceReached;
    private long interactionStanceSettlingStartedNanos;
    private int interactionStanceReacquisitions;
    private NativeTargeting.LocalInteractionPose localInteractionPose;
    private BlockPos localInteractionRejectedFeet;
    private int localInteractionTicks;
    private int localInteractionStallTicks;
    private double localInteractionBestDistance = Double.POSITIVE_INFINITY;
    private int localInteractionNudgeTicks;
    private int localInteractionStalls;
    private boolean liveCurrentEyeRejected;
    private boolean livePlacementBackoffActive;
    private int livePlacementBackoffAttemptTicks;
    private int livePlacementBackoffTicks;
    private int livePlacementBackoffAttempts;
    private String livePlacementFallbackReason = "";
    private long lastUsePulseNanos;
    private int usePulses;
    private int obstructionActionsQueued;
    private int actionInventoryBefore;
    private boolean interactionIssued;
    private String interactionExpectedFluid = "";
    private String interactionItemBefore = "";
    private String interactionSuccessEvidence = "";
    private boolean interactionTargetDiverged;
    private long sourceFluidResolutionStartedNanos;
    private long nextSourceFluidRescanNanos;
    private int sourceFluidFallbacks;
    private String sourceFluidObservation = "";
    private final Set<BlockPos> rejectedSourceFluidTargets = new HashSet<>();
    private long swimSettleStartedNanos;
    private final TargetAcquisitionController targetAcquisition = new TargetAcquisitionController();
    private final NativeInventoryAutomation inventoryAutomation;
    private final ScaffoldMaterialService scaffoldMaterials;
    private boolean statusChanged;

    public MotorProgramReplay() {
        this(new ScaffoldMaterialService(), new NativeInventoryAutomation("motor_replay"));
    }

    public MotorProgramReplay(
        ScaffoldMaterialService scaffoldMaterials,
        NativeInventoryAutomation inventoryAutomation
    ) {
        this.scaffoldMaterials = java.util.Objects.requireNonNull(scaffoldMaterials);
        this.inventoryAutomation = java.util.Objects.requireNonNull(inventoryAutomation);
    }

    public synchronized void acceptConceptObservation(JsonObject observation) {
        flowDangerGate.accept(observation);
    }

    public synchronized void load(JsonObject nextProgram) {
        if (!nextProgram.has("schema") || !"motor_program_v1".equals(nextProgram.get("schema").getAsString())) {
            throw new IllegalArgumentException("Unsupported motor program schema");
        }
        if (!nextProgram.has("actions") || !nextProgram.get("actions").isJsonArray()) {
            throw new IllegalArgumentException("Motor program has no actions");
        }
        program = nextProgram.deepCopy();
        flowDangerGate.reset();
        if (program.has("scaffold_requirement")
            && program.get("scaffold_requirement").isJsonObject()) {
            scaffoldMaterials.activate(
                stringField(program, "scaffold_scope", "motor_program"),
                scaffoldRequirement(program.getAsJsonObject("scaffold_requirement"))
            );
        } else {
            scaffoldMaterials.resetToRouteDefault();
        }
        actions = program.getAsJsonArray("actions");
        for(int i=0;i<actions.size();i++) {
            var action=actions.get(i).getAsJsonObject();
            if(!action.has("id")) action.addProperty("id","program_action_"+i);
        }
        detachRequirements(); worldRequirements.reset(); restorationActionsQueued=0;
        rebuildActionIndexes();
        actionIndex = 0;
        actionStartedNanos = 0L;
        state = "loaded";
        reason = "";
        preState = "";
        observedState = "";
        setPhase("loaded");
        interactionStance = null;
        interactionPlan = null;
        interactionNavigationGoal = null;
        interactionStanceGoal = null;
        resolvedInteractionTarget = null;
        interactionViewpointSource = "";
        interactionPriorEpisode = "";
        interactionNavigationStarted = false;
        interactionStanceReached = false;
        interactionStanceSettlingStartedNanos = 0L;
        interactionStanceReacquisitions = 0;
        resetLocalInteraction();
        localInteractionNudgeTicks = 0;
        localInteractionStalls = 0;
        resetLivePlacementRecovery();
        lastUsePulseNanos = 0L;
        usePulses = 0;
        obstructionActionsQueued = 0;
        placementSupportActionsQueued = 0;
        resetPlacementAttachments();
        actionInventoryBefore = 0;
        interactionIssued = false;
        interactionExpectedFluid = "";
        interactionItemBefore = "";
        interactionSuccessEvidence = "";
        interactionTargetDiverged = false;
        sourceFluidResolutionStartedNanos = 0L;
        nextSourceFluidRescanNanos = 0L;
        sourceFluidFallbacks = 0;
        sourceFluidObservation = "";
        rejectedSourceFluidTargets.clear();
        swimSettleStartedNanos = 0L;
        targetAcquisition.reset();
        inventoryAutomation.reset();
        statusChanged = true;
    }

    public synchronized void start(MotorIntentBus bus) {
        if (program == null) throw new IllegalStateException("No motor program loaded");
        if (actions.isEmpty()) {
            state = "succeeded";
            return;
        }
        bus.setReplayActive(true);
        bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, System.nanoTime());
        state = "running";
        setPhase("starting");
        actionStartedNanos = 0L;
    }

    public synchronized void cancel(MotorIntentBus bus, PlannerPort planner, String why) {
        detachRequirements();
        planner.cancel(why);
        inventoryAutomation.reset();
        scaffoldMaterials.resetToRouteDefault();
        bus.release(MotorSource.REPLAY);
        if ("running".equals(state)) {
            state = "interrupted";
            reason = why;
            setPhase("interrupted");
            statusChanged = true;
        }
    }

    public synchronized void cancel(
        MinecraftClient client,
        MotorIntentBus bus,
        PlannerPort planner,
        String why
    ) {
        detachRequirements();
        inventoryAutomation.closeOpenedScreen(client);
        planner.cancel(client, why);
        inventoryAutomation.reset();
        scaffoldMaterials.resetToRouteDefault();
        bus.release(MotorSource.REPLAY);
        if ("running".equals(state)) {
            state = "interrupted";
            reason = why;
            setPhase("interrupted");
            statusChanged = true;
        }
    }

    public synchronized void tick(
        MinecraftClient client,
        MotorIntentBus bus,
        PlannerPort planner,
        long nowNanos
    ) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) {
            planner.cancel("replay_body_not_in_world");
            fail(bus, "BODY_NOT_IN_WORLD", "");
            return;
        }
        requirementPlanner=planner;
        worldRequirements.initialize(actions,p -> requirementCell(client,p));
        worldRequirements.observe(p -> requirementCell(client,p));
        planner.setConstructionRequirements(worldRequirements);
        if(actionIndex>=actions.size()) {
            if(queueRequiredRepairs(client,planner,bus,null,nowNanos)) return;
            detachRequirements(); bus.release(MotorSource.REPLAY); state="succeeded";
            reason="program_complete"; setPhase("complete"); scaffoldMaterials.resetToRouteDefault(); statusChanged=true;
            return;
        }
        JsonObject action = actions.get(actionIndex).getAsJsonObject();
        JsonObject gatedFields = action.getAsJsonObject("fields");
        if (gatedFields != null && gatedFields.has("activation_gate")) {
            if (!flowDangerGate.active(gatedFields.getAsJsonObject("activation_gate"),
                client.player.getUuidAsString(), client.world.getRegistryKey().getValue().toString(),
                System.currentTimeMillis())) {
                succeedAction(client, bus, false);
                return;
            }
        }
        if (action.has("condition") && !action.get("condition").isJsonNull()) {
            if (!action.get("condition").isJsonObject()) {
                fail(bus, "INVALID_CONDITION", action.get("condition").toString());
                return;
            }
            if (!conditionSatisfied(client, action.getAsJsonObject("condition"))) {
                succeedAction(client,bus,false);
                return;
            }
        }
        if(actionStartedNanos==0L && queueRequiredRepairs(client,planner,bus,action,nowNanos)) return;
        if (actionStartedNanos == 0L) {
            actionStartedNanos = nowNanos;
            symbolicIntermediateObservedNanos = 0L;
            BlockPos initialTarget = outcomeTarget(action);
            preState = initialTarget == null ? "" : blockId(client, initialTarget);
            setPhase("resolving_target");
            interactionStance = null;
            interactionPlan = null;
            interactionNavigationGoal = null;
            interactionStanceGoal = null;
            resolvedInteractionTarget = null;
            interactionViewpointSource = "";
            interactionPriorEpisode = "";
            interactionNavigationStarted = false;
            interactionStanceReached = false;
            interactionStanceSettlingStartedNanos = 0L;
            interactionStanceReacquisitions = 0;
            resetLocalInteraction();
            localInteractionNudgeTicks = 0;
            localInteractionStalls = 0;
            resetLivePlacementRecovery();
            resetPlacementAttachments();
            lastUsePulseNanos = 0L;
            interactionIssued = false;
            swimSettleStartedNanos = 0L;
            String actionType = action.get("type").getAsString();
            actionInventoryBefore = switch (actionType) {
                case "use_bucket" -> countItem(client, expectedFilledBucket(client, action, initialTarget));
                case "place_fluid" -> countItem(client, requiredItem(action));
                default -> 0;
            };
            interactionExpectedFluid = "";
            interactionItemBefore = "";
            interactionSuccessEvidence = "";
            interactionTargetDiverged = false;
            sourceFluidResolutionStartedNanos = 0L;
            nextSourceFluidRescanNanos = 0L;
            sourceFluidFallbacks = 0;
            sourceFluidObservation = "";
            rejectedSourceFluidTargets.clear();
            targetAcquisition.reset();
            inventoryAutomation.reset();
        }
        if (nowNanos - actionStartedNanos > ACTION_TIMEOUT_NANOS) {
            planner.cancel("replay_action_timeout");
            fail(bus, "ACTION_TIMEOUT", observedState);
            return;
        }

        String type = action.get("type").getAsString();
        switch (type) {
            case "move", "jump_to" -> tickMovement(client, bus, action, type.equals("jump_to"), nowNanos);
            case "assert_inventory" -> tickInventoryAssertion(client, bus, action);
            case "assert_block" -> tickBlockAssertion(client, bus, action, nowNanos);
            case "break_block" -> tickInteraction(client, bus, planner, action, true, nowNanos);
            case "place_block", "place_fluid", "use_bucket", "use_item_on_block" ->
                tickInteraction(client, bus, planner, action, false, nowNanos);
            default -> fail(bus, "UNSUPPORTED_ACTION", type);
        }
    }

    private void tickInventoryAssertion(MinecraftClient client, MotorIntentBus bus, JsonObject action) {
        JsonObject fields = action.getAsJsonObject("fields");
        JsonObject requirements = fields == null ? null : fields.getAsJsonObject("requirements");
        List<String> missing = new ArrayList<>();
        if (requirements != null) {
            for (Map.Entry<String, JsonElement> requirement : requirements.entrySet()) {
                int required = requirement.getValue().getAsInt();
                int available = countItem(client, requirement.getKey());
                if (available < required) missing.add(requirement.getKey() + ":" + available + "/" + required);
            }
        }
        if (fields != null && fields.has("require_pickaxe") && fields.get("require_pickaxe").getAsBoolean()) {
            boolean found = false;
            for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
                ItemStack stack = client.player.getInventory().getStack(slot);
                if (!stack.isEmpty() && Registries.ITEM.getId(stack.getItem()).getPath().endsWith("_pickaxe")) {
                    found = true;
                    break;
                }
            }
            if (!found) missing.add("usable_pickaxe:0/1");
        }
        if (fields != null && fields.has("required_scaffold_blocks")) {
            int required = Math.max(0, fields.get("required_scaffold_blocks").getAsInt());
            if (fields.has("additional_scaffold_cells")) {
                for (var element : fields.getAsJsonArray("additional_scaffold_cells")) {
                    var coordinate = element.getAsJsonObject();
                    var position = new BlockPos(coordinate.get("x").getAsInt(), coordinate.get("y").getAsInt(), coordinate.get("z").getAsInt());
                    if (!BlockSupportChecks.isSafeSolidSupport(client, position)) required++;
                }
            }
            var selected = scaffoldMaterials.selectForRoute(client);
            int available = selected == null ? 0 : selected.count();
            if (selected != null && requirements != null && requirements.has(selected.item())) {
                // Explicit action materials are reserved before counting the
                // same inventory stack as structural scaffold supply.
                available = Math.max(0, available - requirements.get(selected.item()).getAsInt());
            }
            if (available < required) {
                missing.add("portal_scaffold:" + available + "/" + required);
            }
        }
        if (fields != null && fields.has("min_source_lava")) {
            int required = Math.max(0, fields.get("min_source_lava").getAsInt());
            int available = countSourceFluid(client, action, "lava");
            if (available < required) missing.add("source_lava:" + available + "/" + required);
        }
        if (!missing.isEmpty()) {
            fail(bus, "PORTAL_PREFLIGHT_MISSING:" + String.join(",", missing), "inventory");
            return;
        }
        succeedAction(client,bus);
    }

    private void tickBlockAssertion(MinecraftClient client, MotorIntentBus bus, JsonObject action, long nowNanos) {
        BlockPos target = outcomeTarget(action);
        JsonObject fields = action.getAsJsonObject("fields");
        if (target == null || fields == null || !fields.has("block")) {
            fail(bus, "INVALID_BLOCK_ASSERTION", "");
            return;
        }
        String expected = stripNamespace(fields.get("block").getAsString());
        String actual = Registries.BLOCK.getId(client.world.getBlockState(target).getBlock()).getPath();
        observedState = actual;
        if (expected.equals(actual)) {
            succeedAction(client,bus);
            return;
        }
        if (failureTarget(action, actual) != null) {
            fail(bus, "ASSERT_BLOCK_REACTIVE_RESULT:" + actual, actual);
            return;
        }
        long timeoutMillis = fields.has("timeout_ms") ? Math.max(0L, fields.get("timeout_ms").getAsLong()) : 0L;
        setPhase("waiting_block_assertion");
        if (nowNanos - actionStartedNanos >= Duration.ofMillis(timeoutMillis).toNanos()) {
            fail(bus, "ASSERT_BLOCK_FAILED:expected_" + expected + "_got_" + actual, actual);
        }
    }

    private void tickMovement(MinecraftClient client, MotorIntentBus bus, JsonObject action, boolean jump, long now) {
        BlockPos target = actionCoord(action, "result_coord", "to_coord");
        if (target == null) {
            fail(bus, "MISSING_TARGET_COORDINATE", "");
            return;
        }
        Vec3d goal = Vec3d.ofBottomCenter(target);
        double dx = goal.x - client.player.getX();
        double dz = goal.z - client.player.getZ();
        double distance = Math.hypot(dx, dz);
        if (distance <= 0.65 && Math.abs(goal.y - client.player.getY()) <= 1.25) {
            succeedAction(client,bus);
            return;
        }
        bus.submit(MotorSource.REPLAY, movementToward(client, dx, dz, jump), now);
    }

    private void tickInteraction(
        MinecraftClient client,
        MotorIntentBus bus,
        PlannerPort planner,
        JsonObject action,
        boolean breaking,
        long now
    ) {
        boolean mimic = booleanField(action, "mimic");
        if(!mimic && !interactionIssued && interactionStanceReached && !interactionNavigationStarted
            && queueRequiredRepairs(client,planner,bus,action,now)) return;
        String type = action.get("type").getAsString();
        BlockPos outcomeTarget = resolvedInteractionTarget == null ? outcomeTarget(action) : resolvedInteractionTarget;
        BlockPos aimTarget = resolvedInteractionTarget == null
            ? interactionRayTarget(action, outcomeTarget)
            : resolvedInteractionTarget;
        if (outcomeTarget == null || aimTarget == null) {
            fail(bus, "MISSING_TARGET_COORDINATE", "");
            return;
        }
        InteractionRayPolicy rayPolicy = interactionRayPolicy(action);
        if (rayPolicy == InteractionRayPolicy.SOURCE_FLUID && !interactionIssued) {
            String expectedFluid = expectedTargetFluid(action, blockId(client, aimTarget));
            SourceFluidObservation observation = observeSourceFluid(client, aimTarget, expectedFluid);
            sourceFluidObservation = observation.kind().name().toLowerCase();
            if (!observation.validSource()) {
                if (!coordinateSourceFluidRecovery(
                    client,
                    bus,
                    planner,
                    action,
                    aimTarget,
                    observation,
                    now
                )) return;
                outcomeTarget = resolvedInteractionTarget;
                aimTarget = resolvedInteractionTarget;
                expectedFluid = expectedTargetFluid(action, blockId(client, aimTarget));
                observation = observeSourceFluid(client, aimTarget, expectedFluid);
                sourceFluidObservation = observation.kind().name().toLowerCase();
                if (!observation.validSource()) {
                    setPhase("source_fluid_candidate_changed");
                    bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, now);
                    return;
                }
            }
            if (expectedFluid.isBlank()) {
                fail(bus, "INVALID_SOURCE_FLUID_EXPECTATION", blockId(client, aimTarget));
                return;
            }
            sourceFluidResolutionStartedNanos = 0L;
            if (interactionExpectedFluid.isBlank()) {
                interactionExpectedFluid = expectedFluid;
                actionInventoryBefore = countItem(client, expectedFluid + "_bucket");
            }
        }
        observedState = blockId(client, outcomeTarget);
        boolean exactAir = breaking && exactAirVerification(action);
        boolean breakResultSatisfied = breaking && (client.world.getBlockState(outcomeTarget).isAir()
            || !exactAir && !client.world.getBlockState(outcomeTarget).getFluidState().isEmpty());
        if (breakResultSatisfied) {
            planner.cancel("replay_interaction_complete");
            if (requiredInteractionSatisfied(action, interactionIssued)) {
                succeedAction(client,bus);
            } else {
                fail(bus, "SYMBOLIC_ACTION_NOT_EXECUTED:preexisting_result", observedState);
            }
            return;
        }
        if (!breaking && placementSatisfied(client, outcomeTarget, action)) {
            planner.cancel("replay_interaction_complete");
            succeedAction(client,bus);
            return;
        }
        if (mimic) {
            String targetBlock = stripNamespace(stringActionField(action, "mimic_target_block"));
            boolean targetStillMatches = client.world.isChunkLoaded(aimTarget)
                && targetBlock.equals(stripNamespace(blockId(client, aimTarget)));
            boolean destinationAvailable = breaking || client.world.isChunkLoaded(outcomeTarget)
                && client.world.getBlockState(outcomeTarget).isAir();
            if (!targetStillMatches || !destinationAvailable) {
                planner.cancel("mimic_target_changed");
                fail(bus, "MIMIC_TARGET_CHANGED", observedState);
                return;
            }
        }
        if (isScaffoldAction(action) && scaffoldMaterials.selectForRoute(client) == null) {
            fail(bus, "SCAFFOLD_MATERIAL_UNAVAILABLE", "inventory");
            return;
        }
        if (!breaking && interactionIssued && actionField(action, "intermediate_block") != null) {
            String actual = stripNamespace(blockId(client, outcomeTarget));
            if (stringArrayField(action, "terminal_wrong_blocks").contains(actual)) {
                planner.cancel("replay_symbolic_wrong_result");
                fail(bus, "SYMBOLIC_POSTCONDITION_WRONG_BLOCK:" + actual, actual);
                return;
            }
            long waitMillis = longField(action, "postcondition_timeout_ms", 3000L);
            if (actual.equals(stripNamespace(actionField(action, "intermediate_block")))) {
                if (symbolicIntermediateObservedNanos == 0L) symbolicIntermediateObservedNanos = now;
                if (now - symbolicIntermediateObservedNanos >= Duration.ofMillis(waitMillis).toNanos()) {
                    planner.cancel("replay_symbolic_postcondition_timeout");
                    fail(bus, "SYMBOLIC_POSTCONDITION_TIMEOUT:" + actual, actual);
                    return;
                }
                setPhase("waiting_symbolic_postcondition");
                bus.submit(MotorSource.REPLAY, new MotorSnapshot(
                    false, false, false, false, false, false,
                    interactionRequiresSneak(action), false, false, -1, 0.0, 0.0
                ), now);
                return;
            }
        }
        if (isPlacementAction(action)) {
            if (interactionRequiresSneak(action)
                && client.player.getPose() != net.minecraft.entity.EntityPose.CROUCHING) {
                setPhase("adopting_placement_pose");
                bus.submit(MotorSource.REPLAY, new MotorSnapshot(false, false, false, false,
                    false, false, true, false, false, -1, 0, 0), now);
                return;
            }
            if (placementAttachment != null
                && !NativeTargeting.isPlacementSupport(client, placementAttachment.block())) {
                clearInteractionPlan();
                placementAttachment = null;
                planner.cancel("placement_attachment_changed");
            }
            if (interactionStance == null) {
                var attachments = placementCandidates(client, action, outcomeTarget);
                if (attachments.isEmpty()) {
                    if (mimic || !queuePlacementSupport(client, planner, bus, action, outcomeTarget, now))
                        fail(bus, "NO_CONSTRUCTIBLE_PLACEMENT_ATTACHMENT", observedState);
                    return;
                }
                if (!acquirePlacementPlan(client, action, outcomeTarget, attachments)) {
                    planner.cancel("placement_viewpoint_unavailable");
                    fail(bus, "TARGET_ACQUISITION_FAILED:NO_PLACEMENT_VIEWPOINT", observedState);
                    return;
                }
            }
            aimTarget = placementAttachment.block();
        }

        // Stance navigation may need to place route support. Do not compete
        // with that operation for the inventory; select the interaction item
        // only after the planner has released the completed stance route.
        int hotbar = -1;

        if (breaking && booleanField(action, "mining_approach_arrived") && interactionStance == null) {
            var visible = NativeTargeting.findVisibleAimPointFromCurrentEye(
                client, aimTarget, interactionAimPoint(action, aimTarget), null);
            if (visible.isEmpty()) {
                fail(bus, "MINING_APPROACH_CHANGED", observedState);
                return;
            }
            NativeTargeting.InteractionStance selected = new NativeTargeting.InteractionStance(
                client.player.getBlockPos(), aimTarget, visible.get());
            adoptInteractionPlan(InteractionStancePlan.current(
                InteractionStancePlan.Source.MINING_ASTAR,
                selected,
                new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ())
            ));
            interactionStanceReached = true;
        }
        if (interactionStance == null) {
            Vec3d aimPoint = activeInteractionAimPoint(action, aimTarget, rayPolicy);
            Direction face = activeExpectedFace(action, rayPolicy);
            boolean allowWaterStance = booleanField(action, "allow_water_stance");
            BlockPos preferredFeet = blockField(action, "preferred_stance");
            Optional<Vec3d> currentAim = liveCurrentEyeRejected
                ? Optional.empty()
                : targetAcquisition.acquireAimFromCurrentEye(
                    client,
                    aimTarget,
                    aimPoint,
                    face,
                    rayPolicy
                );
            if (currentAim.isPresent()) {
                BlockPos currentFeet = BlockPos.ofFloored(
                    client.player.getX(),
                    client.player.getY() + 0.01,
                    client.player.getZ()
                );
                NativeTargeting.InteractionStance selected = new NativeTargeting.InteractionStance(
                    currentFeet,
                    aimTarget,
                    currentAim.get()
                );
                adoptInteractionPlan(InteractionStancePlan.current(
                    InteractionStancePlan.Source.LIVE_CURRENT_EYE,
                    selected,
                    new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ())
                ));
                interactionStanceReached = true;
            } else {
                for (RecordedViewpoint prior : interactionTargetDiverged
                    ? List.<RecordedViewpoint>of()
                    : recordedPlayerPositions(action)) {
                    Vec3d recordedAim = recordedAimPoint(
                        prior,
                        client.player.getEyeHeight(prior.sneaking()
                            ? net.minecraft.entity.EntityPose.CROUCHING : net.minecraft.entity.EntityPose.STANDING),
                        client.player.getBlockInteractionRange(),
                        aimPoint
                    );
                    interactionStance = targetAcquisition.acquireRecordedViewpoint(
                        client,
                        aimTarget,
                        recordedAim,
                        aimPoint,
                        face,
                        prior.position(),
                        prior.support(),
                        breaking ? null : outcomeTarget,
                        rayPolicy,
                        prior.sneaking()
                    ).orElse(null);
                    if (interactionStance != null) {
                        adoptInteractionPlan(InteractionStancePlan.recorded(
                            interactionStance,
                            prior.position(),
                            interactionStance.feet().down(),
                            prior.episode(),
                            prior.sneaking()
                        ));
                        break;
                    }
                }
            }
            if (interactionStance == null && allowWaterStance) {
                interactionStance = targetAcquisition.acquireGravelViewpoint(
                    client,
                    aimTarget,
                    preferredFeet,
                    aimPoint,
                    face
                ).orElse(null);
                if (interactionStance != null) {
                    adoptInteractionPlan(InteractionStancePlan.generated(
                        InteractionStancePlan.Source.WATER_CAPABLE,
                        interactionStance
                    ));
                }
            }
            if (interactionStance == null) {
                interactionStance = targetAcquisition.acquireViewpoint(
                    client,
                    aimTarget,
                    aimPoint,
                    face,
                    breaking ? null : outcomeTarget,
                    rayPolicy
                ).orElse(null);
                if (interactionStance != null) {
                    adoptInteractionPlan(InteractionStancePlan.generated(
                        InteractionStancePlan.Source.GENERATED,
                        interactionStance
                    ));
                }
            }
            if (interactionStance == null) {
                planner.cancel("replay_no_interaction_stance");
                fail(bus, "TARGET_ACQUISITION_FAILED:NO_VISIBLE_VIEWPOINT", observedState);
                return;
            }
        }
        Vec3d stanceGoal = interactionNavigationGoal == null
            ? Vec3d.ofBottomCenter(interactionStance.feet())
            : interactionNavigationGoal;
        if (interactionStanceGoal == null && !interactionStanceReached
            && !booleanField(action, "require_swimming_stance")
            && !booleanField(action, "mining_approach_arrived")) {
            interactionStanceGoal = interactionPlan.quantizedGoal(
                INTERACTION_NAVIGATION_ARRIVAL_RADIUS,
                true,
                booleanField(action, "sprint_forbidden")
            );
            stanceGoal = interactionStanceGoal.navigationPoint();
            interactionNavigationGoal = stanceGoal;
        }
        if (!interactionStanceReached) {
            if (!interactionNavigationStarted) {
                if (mimic && interactionStanceGoal == null) {
                    fail(bus, "MIMIC_STANCE_UNAVAILABLE", observedState);
                    return;
                }
                if (interactionStanceGoal != null) {
                    if (interactionTargetDiverged && rayPolicy == InteractionRayPolicy.SOURCE_FLUID) {
                        planner.goToStanceWithoutDigging(interactionStanceGoal, MotorSource.REPLAY);
                    } else {
                        navigateInteractionStance(client, planner, action);
                    }
                } else if (booleanField(action, "sprint_forbidden")) {
                    planner.goToWithoutSprintJump(
                        stanceGoal,
                        MotorSource.REPLAY,
                        INTERACTION_NAVIGATION_ARRIVAL_RADIUS
                    );
                } else {
                    planner.goTo(stanceGoal, MotorSource.REPLAY, INTERACTION_NAVIGATION_ARRIVAL_RADIUS);
                }
                interactionNavigationStarted = true;
            }
            String plannerState = planner.status().has("state")
                ? planner.status().get("state").getAsString()
                : "unknown";
            if (!"succeeded".equals(plannerState)) {
                setPhase("navigating_to_interaction_stance");
                if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
                    if (rejectRecordedPlanAndContinue(
                        planner,
                        bus,
                        now,
                        "recorded_route_" + plannerState
                    )) return;
                    if (isPlacementAction(action)
                        && rejectPlacementPlanAndContinue(planner, bus, now, "placement_route_" + plannerState)) return;
                    if (rayPolicy == InteractionRayPolicy.SOURCE_FLUID
                        && interactionTargetDiverged
                        && !interactionIssued) {
                        rejectCurrentSourceAndReplan(planner, bus, now, "source_route_changed");
                        return;
                    }
                    String plannerDetail = planner.status().has("detail")
                        ? planner.status().get("detail").getAsString()
                        : "unknown";
                    fail(
                        bus,
                        "INTERACTION_NAVIGATION_" + plannerState.toUpperCase() + ":" + plannerDetail,
                        observedState
                    );
                }
                return;
            }
            if(!mimic && queueRequiredRepairs(client,planner,bus,action,now)) return;
            planner.cancel("replay_interaction_stance_reached");
            interactionNavigationStarted = false;
            interactionStanceReached = true;
            if (interactionStanceGoal != null) {
                interactionStanceSettlingStartedNanos = now;
                setPhase("settling_interaction_stance");
                bus.submit(MotorSource.REPLAY, neutralInteractionSnapshot(action, hotbar), now);
                return;
            }
        }

        // The continuous arrival radius is an A* terminal condition, not a
        // permanent interaction constraint. After arrival, retain the accepted
        // stance while the player remains grounded on the exact required
        // support in the exact feet cell.
        boolean stanceSatisfied = interactionStanceGoal == null
            ? legacyStanceSatisfied(client, interactionStance, stanceGoal)
            : interactionStanceGoal.hasRequiredDiscreteStance(client);
        if (!stanceSatisfied) {
            if (interactionStanceGoal != null && interactionStanceGoal.needsRecordedEdgeApproach()
                && rejectRecordedPlanAndContinue(planner, bus, now, "recorded_edge_support_lost")) return;
            if (booleanField(action, "mining_approach_arrived")) {
                fail(bus, "MINING_APPROACH_DISPLACED", observedState);
                return;
            }
            interactionStanceReacquisitions++;
            interactionStanceSettlingStartedNanos = 0L;
            if (interactionStanceReacquisitions > MAX_INTERACTION_STANCE_REACQUISITIONS) {
                planner.cancel("replay_interaction_stance_reacquisition_limit");
                fail(bus, "INTERACTION_STANCE_REACQUISITION_LIMIT", observedState);
                return;
            }
            interactionStanceReached = false;
            interactionNavigationStarted = false;
            if (mimic && interactionStanceGoal == null) {
                fail(bus, "MIMIC_STANCE_UNAVAILABLE", observedState);
                return;
            }
            if (interactionStanceGoal != null) {
                if (interactionTargetDiverged && rayPolicy == InteractionRayPolicy.SOURCE_FLUID) {
                    planner.goToStanceWithoutDigging(interactionStanceGoal, MotorSource.REPLAY);
                } else {
                    navigateInteractionStance(client, planner, action);
                }
            } else if (booleanField(action, "sprint_forbidden")) {
                planner.goToWithoutSprintJump(
                    stanceGoal,
                    MotorSource.REPLAY,
                    INTERACTION_NAVIGATION_ARRIVAL_RADIUS
                );
            } else {
                planner.goTo(stanceGoal, MotorSource.REPLAY, INTERACTION_NAVIGATION_ARRIVAL_RADIUS);
            }
            interactionNavigationStarted = true;
            setPhase("reacquiring_interaction_stance");
            return;
        }

        if (interactionStanceGoal != null && interactionStanceGoal.needsRecordedEdgeApproach()) {
            double dx = interactionStanceGoal.navigationPoint().x - client.player.getX();
            double dz = interactionStanceGoal.navigationPoint().z - client.player.getZ();
            if (Math.hypot(dx, dz) > .04) {
                if (recordedEdgePoseStartedNanos == 0L) recordedEdgePoseStartedNanos = now;
                if (now - recordedEdgePoseStartedNanos > 5_000_000_000L) {
                    if (!rejectRecordedPlanAndContinue(planner, bus, now, "recorded_edge_alignment_timeout"))
                        fail(bus, "RECORDED_EDGE_ALIGNMENT_TIMEOUT", observedState);
                    return;
                }
                setPhase("aligning_recorded_edge_pose");
                bus.submit(MotorSource.REPLAY, recordedEdgeMotor(dx, dz, client.player.getYaw(), hotbar), now);
                return;
            }
            if (recordedEdgePoseStartedNanos != 0L) {
                recordedEdgePoseStartedNanos = 0L;
                interactionStanceSettlingStartedNanos = now;
            }
        }

        hotbar = ensureInteractionHotbar(client, bus, planner, action, type, breaking, outcomeTarget, now);
        if (hotbar == Integer.MIN_VALUE) return;
        if (hotbar < -1) return;

        if (interactionStanceSettlingStartedNanos > 0L) {
            Vec3d velocity = client.player.getVelocity();
            double horizontalSpeed = Math.hypot(velocity.x, velocity.z);
            if (horizontalSpeed > INTERACTION_SETTLED_HORIZONTAL_SPEED
                && now - interactionStanceSettlingStartedNanos < INTERACTION_SETTLE_TIMEOUT_NANOS) {
                setPhase("settling_interaction_stance");
                bus.submit(MotorSource.REPLAY, neutralInteractionSnapshot(action, hotbar), now);
                return;
            }
            interactionStanceSettlingStartedNanos = 0L;
        }

        if (booleanField(action, "require_swimming_stance") && !client.player.isSwimming()) {
            if (swimSettleStartedNanos == 0L) swimSettleStartedNanos = now;
            if (now - swimSettleStartedNanos > SWIM_SETTLE_TIMEOUT_NANOS) {
                planner.cancel("replay_swim_stance_not_acquired");
                fail(bus, "SWIM_STANCE_NOT_ACQUIRED", observedState);
                return;
            }
            NativeLookController.Aim settleLook = NativeLookController.aimAt(
                client,
                interactionStance.aimPoint()
            );
            setPhase("settling_swimming_stance");
            bus.submit(MotorSource.REPLAY, new MotorSnapshot(
                settleLook.aligned(8.0), false, false, false, false, true, false,
                false, false, hotbar, settleLook.mouseDx(), settleLook.mouseDy()
            ), now);
            return;
        }
        swimSettleStartedNanos = 0L;

        if (handleLivePlacementFeedback(
            client,
            bus,
            planner,
            action,
            type,
            outcomeTarget,
            hotbar,
            now
        )) return;

        Direction requiredFace = activeExpectedFace(action, rayPolicy);
        Vec3d preferredAim = activeInteractionAimPoint(action, aimTarget, rayPolicy);
        Optional<Vec3d> visibleAim = targetAcquisition.acquireAimFromCurrentEye(
            client,
            aimTarget,
            preferredAim,
            requiredFace,
            rayPolicy
        );
        if (visibleAim.isPresent()) {
            interactionStance = new NativeTargeting.InteractionStance(
                interactionStance.feet(),
                interactionStance.raycastTarget(),
                visibleAim.get()
            );
            resetLocalInteraction();
        } else if (!booleanField(action, "require_swimming_stance")) {
            BlockPos currentFeet = BlockPos.ofFloored(
                client.player.getX(),
                client.player.getY() + 0.01,
                client.player.getZ()
            );
            boolean sameFeetCell = currentFeet.equals(interactionStance.feet());
            boolean locallyRejected = currentFeet.equals(localInteractionRejectedFeet);
            if (sameFeetCell && !locallyRejected && localInteractionPose == null) {
                localInteractionPose = NativeTargeting.findLocalInteractionPose(
                    client,
                    currentFeet,
                    aimTarget,
                    preferredAim,
                    requiredFace,
                    rayPolicy,
                    interactionNavigationGoal
                ).orElse(null);
                localInteractionTicks = 0;
                localInteractionStallTicks = 0;
                localInteractionBestDistance = Double.POSITIVE_INFINITY;
            }
            if (sameFeetCell && localInteractionPose != null) {
                double dx = localInteractionPose.position().x - client.player.getX();
                double dz = localInteractionPose.position().z - client.player.getZ();
                double distance = Math.hypot(dx, dz);
                if (distance > LOCAL_INTERACTION_POSE_RADIUS) {
                    if (distance + 0.005 < localInteractionBestDistance) {
                        localInteractionBestDistance = distance;
                        localInteractionStallTicks = 0;
                    } else {
                        localInteractionStallTicks++;
                    }
                    localInteractionTicks++;
                    if (localInteractionTicks >= MAX_LOCAL_INTERACTION_TICKS
                        || localInteractionStallTicks >= MAX_LOCAL_INTERACTION_STALL_TICKS) {
                        localInteractionStalls++;
                        localInteractionRejectedFeet = currentFeet.toImmutable();
                        localInteractionPose = null;
                    } else {
                        localInteractionNudgeTicks++;
                        NativeLookController.Aim localLook = NativeLookController.aimAt(
                            client,
                            localInteractionPose.aimPoint()
                        );
                        LocalMovement movement = localMovementToward(
                            dx,
                            dz,
                            client.player.getYaw(),
                            LOCAL_INTERACTION_POSE_RADIUS
                        );
                        setPhase("nudging_within_interaction_cell");
                        bus.submit(MotorSource.REPLAY, new MotorSnapshot(
                            movement.forward(), movement.backward(), movement.left(), movement.right(),
                            false, false, interactionRequiresSneak(action), false, false,
                            hotbar, localLook.mouseDx(), localLook.mouseDy()
                        ), now);
                        return;
                    }
                }
            }
        }

        NativeLookController.Aim look = NativeLookController.aimAt(client, interactionStance.aimPoint());
        boolean raycastMatches = NativeTargeting.currentPlayerRaycastMatches(
            client,
            aimTarget,
            requiredFace,
            rayPolicy
        );
        boolean angularlyAligned = Math.abs(look.yawError()) <= 3.0 && Math.abs(look.pitchError()) <= 3.0;
        if (!mimic && angularlyAligned && !raycastMatches && rayPolicy.permitsObstructionClearing()) {
            java.util.Optional<BlockPos> obstruction = NativeTargeting.currentSafeInteractionObstruction(
                client,
                aimTarget,
                interactionStance.aimPoint(),
                Set.of()
            );
            if (obstruction.isPresent()) {
                if (obstructionActionsQueued >= MAX_INTERACTION_OBSTRUCTIONS) {
                    planner.cancel("replay_interaction_obstruction_limit");
                    fail(bus, "INTERACTION_OBSTRUCTION_LIMIT", observedState);
                    return;
                }
                queueObstructionBeforeCurrent(planner, bus, action, obstruction.get(), now);
                return;
            }
        }
        if (targetAcquisition.shouldReposition(angularlyAligned, raycastMatches)) {
            if (booleanField(action, "mining_approach_arrived")) {
                planner.cancel("mining_approach_changed");
                fail(bus, "MINING_APPROACH_CHANGED", observedState);
                return;
            }
            if (isPlacementAction(action)) {
                // Return through the same current -> recorded -> generated
                // pipeline. Never change the destination or mine a missing attachment.
                rejectPlacementPlanAndContinue(planner, bus, now, "placement_ray_changed_reacquiring");
                return;
            }
            targetAcquisition.rejectViewpoint(interactionStance.feet());
            NativeTargeting.InteractionStance replacement = booleanField(action, "allow_water_stance")
                ? targetAcquisition.acquireGravelViewpoint(
                    client,
                    aimTarget,
                    null,
                    preferredAim,
                    requiredFace
                ).orElse(null)
                : targetAcquisition.acquireViewpoint(
                    client,
                    aimTarget,
                    preferredAim,
                    requiredFace,
                    breaking ? null : outcomeTarget,
                    rayPolicy
                ).orElse(null);
            interactionStance = replacement;
            interactionPlan = null;
            if (replacement != null) {
                adoptInteractionPlan(InteractionStancePlan.generated(
                    booleanField(action, "allow_water_stance")
                        ? InteractionStancePlan.Source.WATER_CAPABLE
                        : InteractionStancePlan.Source.GENERATED,
                    replacement
                ));
            }
            interactionStanceGoal = null;
            if (interactionStance == null) {
                if (rayPolicy == InteractionRayPolicy.SOURCE_FLUID
                    && interactionTargetDiverged
                    && !interactionIssued) {
                    rejectCurrentSourceAndReplan(planner, bus, now, "source_viewpoint_changed");
                    return;
                }
                planner.cancel("replay_target_occluded");
                fail(bus, "TARGET_ACQUISITION_FAILED:TARGET_OCCLUDED", observedState);
                return;
            }
            interactionStanceReached = false;
            interactionNavigationStarted = false;
            interactionStanceSettlingStartedNanos = 0L;
            resetLocalInteraction();
            planner.cancel("replay_target_occluded_repositioning");
            setPhase("target_occluded_repositioning");
            bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, now);
            return;
        }
        boolean aligned = angularlyAligned && raycastMatches;
        if (completeApproachIfReady(action, breaking, aligned, bus)) return;
        if (breaking && aligned) interactionIssued = true;
        boolean usePulse = !breaking
            && aligned
            && (lastUsePulseNanos == 0L || now - lastUsePulseNanos >= USE_PULSE_INTERVAL_NANOS);
        if (usePulse) {
            if (!interactionIssued && "use_bucket".equals(type)) {
                interactionItemBefore = heldItemName(client);
            }
            lastUsePulseNanos = now;
            usePulses++;
            interactionIssued = true;
        }
        setPhase(aligned
            ? (breaking ? "holding_attack" : usePulse ? "pressing_use" : "waiting_use_retry")
            : "aligning_raycast");
        bus.submit(MotorSource.REPLAY, new MotorSnapshot(
            false, false, false, false, false, false, interactionRequiresSneak(action),
            breaking && aligned,
            usePulse,
            hotbar,
            look.mouseDx(),
            look.mouseDy()
        ), now);
    }

    static boolean shouldStopBeforeTargetAttack(JsonObject action, boolean breaking, boolean aligned) {
        return breaking && aligned && booleanField(action, "stop_before_attack");
    }

    boolean completeApproachIfReady(JsonObject action, boolean breaking, boolean aligned, MotorIntentBus bus) {
        if (!shouldStopBeforeTargetAttack(action, breaking, aligned)) return false;
        // Run the original stance/tool/raycast preparation, then end atomically
        // before the first attack intent. The normal collection path has no flag.
        bus.release(MotorSource.REPLAY);
        bus.release(MotorSource.AUTONOMOUS);
        inventoryAutomation.reset();
        scaffoldMaterials.resetToRouteDefault();
        state = "succeeded";
        reason = "ready_to_mine";
        detachRequirements();
        setPhase("ready_to_mine");
        statusChanged = true;
        return true;
    }

    private boolean exactAirVerification(JsonObject action) {
        JsonObject fields = action.getAsJsonObject("fields");
        return fields != null
            && fields.has("verification")
            && "exact_air".equals(fields.get("verification").getAsString());
    }

    /**
     * The observation layer reports only facts. This coordinator owns policy:
     * prefer the recorded target, ask A* to select a reachable live fallback,
     * keep retrying during the bounded server-settle window, and only then
     * emit a terminal symbolic failure.
     */
    private boolean coordinateSourceFluidRecovery(
        MinecraftClient client,
        MotorIntentBus bus,
        PlannerPort planner,
        JsonObject action,
        BlockPos rejectedTarget,
        SourceFluidObservation observation,
        long now
    ) {
        observedState = blockId(client, rejectedTarget);
        if (sourceFluidResolutionStartedNanos == 0L) sourceFluidResolutionStartedNanos = now;
        rejectedSourceFluidTargets.add(rejectedTarget.toImmutable());

        boolean allowFallback = booleanField(action, "allow_nearby_source_fallback");
        Optional<NativeTargeting.InteractionTarget> selected = Optional.empty();
        if (allowFallback && now >= nextSourceFluidRescanNanos) {
            nextSourceFluidRescanNanos = now + SOURCE_FLUID_RESCAN_INTERVAL_NANOS;
            selected = plannerSelectedSourceFluid(
                client,
                planner,
                action,
                observation.expectedFluid()
            );
            if (planner.planningPending()) nextSourceFluidRescanNanos = now;
        }

        long timeoutNanos = Duration.ofMillis(
            Math.max(0L, longField(action, "source_resolution_timeout_ms", 8_000L))
        ).toNanos();
        SourceFluidCoordinatorPolicy.Decision decision = SourceFluidCoordinatorPolicy.decide(
            observation,
            allowFallback,
            selected.isPresent(),
            now - sourceFluidResolutionStartedNanos >= timeoutNanos
        );
        switch (decision) {
            case USE_RECORDED_TARGET -> {
                return true;
            }
            case USE_FALLBACK -> {
                adoptSourceFluidFallback(client, action, selected.orElseThrow());
                sourceFluidFallbacks++;
                setPhase("source_fluid_fallback_selected");
                return true;
            }
            case WAIT -> {
                setPhase(allowFallback
                    ? "waiting_for_source_fluid_fallback"
                    : "waiting_for_recorded_source_fluid");
                bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, now);
                return false;
            }
            case FAIL_INVALID_EXPECTATION -> {
                fail(bus, "INVALID_SOURCE_FLUID_EXPECTATION", observedState);
                return false;
            }
            case FAIL_EXHAUSTED -> {
                planner.cancel("replay_source_fluid_candidates_exhausted");
                fail(
                    bus,
                    allowFallback ? "SOURCE_FLUID_CANDIDATES_EXHAUSTED" : "SOURCE_FLUID_UNAVAILABLE",
                    observation.kind().name().toLowerCase()
                );
                return false;
            }
        }
        throw new IllegalStateException("Unhandled source-fluid coordinator decision " + decision);
    }

    private Optional<NativeTargeting.InteractionTarget> plannerSelectedSourceFluid(
        MinecraftClient client,
        PlannerPort planner,
        JsonObject action,
        String fluid
    ) {
        BlockPos anchor = blockField(action, "portal_anchor");
        if (anchor == null) return Optional.empty();
        int radius = (int) Math.max(1L, Math.min(16L, longField(action, "source_search_radius", 8L)));
        List<NativeTargeting.InteractionTarget> candidates = new ArrayList<>();
        for (int dx = -radius; dx <= radius; dx++) {
            for (int dz = -radius; dz <= radius; dz++) {
                BlockPos candidate = anchor.add(dx, 0, dz);
                if (rejectedSourceFluidTargets.contains(candidate)) continue;
                SourceFluidObservation observation = observeSourceFluid(client, candidate, fluid);
                if (!observation.validSource()) continue;
                NativeTargeting.findFluidInteractionStance(client, candidate, Vec3d.ofCenter(candidate))
                    .ifPresent(stance -> candidates.add(new NativeTargeting.InteractionTarget(
                        candidate.toImmutable(),
                        stance
                    )));
            }
        }
        candidates.sort(Comparator.comparingDouble(candidate ->
            client.player.squaredDistanceTo(Vec3d.ofCenter(candidate.block()))
        ));
        Optional<BlockPos> selectedFeet = planner.findReachableGoalWithoutDigging(
            client,
            candidates.stream().map(candidate -> candidate.stance().feet()).distinct().toList()
        );
        if (selectedFeet.isEmpty()) return Optional.empty();
        return candidates.stream()
            .filter(candidate -> candidate.stance().feet().equals(selectedFeet.get()))
            .findFirst();
    }

    private void adoptSourceFluidFallback(
        MinecraftClient client,
        JsonObject action,
        NativeTargeting.InteractionTarget selected
    ) {
        resolvedInteractionTarget = selected.block().toImmutable();
        interactionTargetDiverged = !resolvedInteractionTarget.equals(outcomeTarget(action));
        preState = blockId(client, resolvedInteractionTarget);
        adoptInteractionPlan(InteractionStancePlan.generated(
            InteractionStancePlan.Source.LIVE_SOURCE_PLANNER,
            selected.stance()
        ));
        interactionStanceGoal = null;
        interactionNavigationStarted = false;
        interactionStanceReached = false;
        interactionStanceSettlingStartedNanos = 0L;
        resetLocalInteraction();
        targetAcquisition.reset();
    }

    private void rejectCurrentSourceAndReplan(
        PlannerPort planner,
        MotorIntentBus bus,
        long now,
        String reason
    ) {
        if (resolvedInteractionTarget != null) {
            rejectedSourceFluidTargets.add(resolvedInteractionTarget.toImmutable());
        }
        planner.cancel(reason);
        resolvedInteractionTarget = null;
        interactionTargetDiverged = false;
        interactionStance = null;
        interactionPlan = null;
        interactionNavigationGoal = null;
        interactionStanceGoal = null;
        interactionViewpointSource = "";
        interactionPriorEpisode = "";
        interactionNavigationStarted = false;
        interactionStanceReached = false;
        interactionStanceSettlingStartedNanos = 0L;
        resetLocalInteraction();
        nextSourceFluidRescanNanos = 0L;
        targetAcquisition.reset();
        setPhase("source_fluid_replanning");
        bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, now);
    }

    private SourceFluidObservation observeSourceFluid(
        MinecraftClient client,
        BlockPos target,
        String expectedFluid
    ) {
        BlockState state = client.world.getBlockState(target);
        return SourceFluidObservation.classify(
            expectedFluid,
            fluidName(state),
            state.getFluidState().isStill()
        );
    }

    private Direction activeExpectedFace(JsonObject action, InteractionRayPolicy rayPolicy) {
        if (isPlacementAction(action) && placementAttachment != null) return placementAttachment.face();
        return interactionTargetDiverged && rayPolicy == InteractionRayPolicy.SOURCE_FLUID
            ? null
            : expectedFace(action).orElse(null);
    }

    private Vec3d activeInteractionAimPoint(
        JsonObject action,
        BlockPos target,
        InteractionRayPolicy rayPolicy
    ) {
        if (isPlacementAction(action) && placementAttachment != null) return placementAttachment.aim();
        return interactionTargetDiverged && rayPolicy == InteractionRayPolicy.SOURCE_FLUID
            ? Vec3d.ofCenter(target)
            : interactionAimPoint(action, target);
    }

    private void queueObstructionBeforeCurrent(
        PlannerPort planner,
        MotorIntentBus bus,
        JsonObject currentAction,
        BlockPos obstruction,
        long now
    ) {
        JsonObject obstructionProgram = NativeCommandPrograms.breakBlock(
            obstruction,
            sourceText(currentAction) + " clear interaction obstruction"
        );
        JsonObject obstructionAction = obstructionProgram.getAsJsonArray("actions")
            .get(0)
            .getAsJsonObject()
            .deepCopy();
        obstructionAction.addProperty("id", "interaction_obstruction_" + obstructionActionsQueued);
        obstructionAction.getAsJsonObject("fields").addProperty("replay_recovery", true);
        obstructionActionsQueued++;
        queueRecoveryBeforeCurrent(planner, bus, List.of(obstructionAction), now,
            "queued_interaction_obstruction");
    }

    private ConstructionRequirements.Cell requirementCell(MinecraftClient client,BlockPos p) {
        if(client.world==null || !client.world.isChunkLoaded(p)) return null;
        var block=client.world.getBlockState(p);
        return new ConstructionRequirements.Cell(Registries.BLOCK.getId(block.getBlock()).toString(),
            NativeTargeting.isPlacementSupport(client,p),block.isReplaceable());
    }

    private void detachRequirements() {
        if(requirementPlanner!=null) requirementPlanner.setConstructionRequirements(null);
        requirementPlanner=null;
    }

    /** Restoration uses ordinary chain actions at the next dependency boundary. */
    private boolean queueRequiredRepairs(MinecraftClient client,PlannerPort planner,MotorIntentBus bus,
        JsonObject consumer,long now) {
        var repairs=worldRequirements.repairsBefore(consumer,p -> requirementCell(client,p));
        if(repairs.isEmpty()) return false;
        var need=repairs.getFirst();
        var cell=requirementCell(client,need.position());
        if(cell==null) {
            planner.cancel("restoration_requires_loaded_block");
            fail(bus,"RESTORATION_REQUIRES_LOADED_BLOCK",need.position().toShortString()); return true;
        }
        var repair=new ArrayList<JsonObject>();
        if(!cell.replaceable()) {
            var clear=NativeCommandPrograms.breakBlock(need.position(),"clear changed block before restoration")
                .getAsJsonArray("actions").get(0).getAsJsonObject();
            clear.addProperty("id","requirement_clear_"+restorationActionsQueued++);
            clear.getAsJsonObject("fields").addProperty("restores_requirement",need.producer());
            clear.getAsJsonObject("fields").addProperty("replay_recovery",true);
            repair.add(clear);
        }
        var candidates=PlacementAttachments.candidates(need.position(),null,p -> NativeTargeting.isPlacementSupport(client,p));
        var attachment=candidates.isEmpty() ? new PlacementAttachments.Attachment(need.position().down(),Direction.UP) : candidates.getFirst();
        String item=need.supportOnly() ? "" : need.block();
        boolean fluid=Set.of("water","lava").contains(need.block()) && !need.supportOnly();
        if(fluid) item+="_bucket";
        var place=NativeCommandPrograms.placeBlockAt(need.position(),attachment.block(),attachment.face(),item,false,
            "restore requirement from "+need.producer()).getAsJsonArray("actions").get(0).getAsJsonObject();
        place.addProperty("id","requirement_restore_"+restorationActionsQueued++);
        var fields=place.getAsJsonObject("fields");
        fields.addProperty("restores_requirement",need.producer()); fields.addProperty("replay_recovery",true);
        fields.addProperty("completion_mode","ensure_state");
        if(need.supportOnly()) {
            fields.remove("item"); fields.remove("result_block"); fields.addProperty("result_predicate","scaffold_requirement");
            var requirement=program.has("scaffold_requirement") ? program.getAsJsonObject("scaffold_requirement").deepCopy() : new JsonObject();
            requirement.addProperty("solid_support",true); fields.add("scaffold_requirement",requirement);
        } else if(fluid) {
            place.addProperty("type","place_fluid"); fields.addProperty("result_block",need.block());
            fields.addProperty("require_source_fluid_result",true); fields.addProperty("allow_preexisting_result",true);
        }
        repair.add(place);
        queueRecoveryBeforeCurrent(planner,bus,repair,now,"queued_requirement_restoration");
        return true;
    }

    private void queueRecoveryBeforeCurrent(PlannerPort planner, MotorIntentBus bus,
        List<JsonObject> recovery, long now, String nextPhase) {
        for(var added:recovery) worldRequirements.registerAdded(added,nextPhase);
        JsonArray expanded = new JsonArray();
        for (int index = 0; index < actions.size(); index++) {
            if (index == actionIndex) recovery.forEach(expanded::add);
            expanded.add(actions.get(index));
        }
        if(actionIndex>=actions.size()) recovery.forEach(expanded::add);
        actions = expanded;
        program.add("actions", actions);
        rebuildActionIndexes();
        actionStartedNanos = 0L;
        preState = "";
        observedState = "";
        interactionStance = null;
        interactionPlan = null;
        interactionNavigationGoal = null;
        interactionStanceGoal = null;
        resolvedInteractionTarget = null;
        interactionViewpointSource = "";
        interactionPriorEpisode = "";
        interactionNavigationStarted = false;
        interactionStanceReached = false;
        interactionStanceSettlingStartedNanos = 0L;
        interactionStanceReacquisitions = 0;
        resetLivePlacementRecovery();
        resetPlacementAttachments();
        lastUsePulseNanos = 0L;
        actionInventoryBefore = 0;
        interactionIssued = false;
        interactionExpectedFluid = "";
        interactionItemBefore = "";
        interactionSuccessEvidence = "";
        interactionTargetDiverged = false;
        sourceFluidResolutionStartedNanos = 0L;
        nextSourceFluidRescanNanos = 0L;
        sourceFluidFallbacks = 0;
        sourceFluidObservation = "";
        rejectedSourceFluidTargets.clear();
        targetAcquisition.reset();
        inventoryAutomation.reset();
        planner.cancel("replay_" + nextPhase);
        setPhase(nextPhase);
        bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, now);
    }

    private static String sourceText(JsonObject action) {
        return action.has("source_text") ? action.get("source_text").getAsString() : "native interaction";
    }

    private MotorSnapshot movementToward(MinecraftClient client, double dx, double dz, boolean jump) {
        float desiredYaw = (float) Math.toDegrees(Math.atan2(-dx, dz));
        float yawError = (float) NativeLookController.shortestYawError(desiredYaw, client.player.getYaw());
        double mouseDx = NativeLookController.yawCounts(client, yawError);
        boolean aligned = Math.abs(yawError) < 28.0;
        return new MotorSnapshot(
            aligned, false, false, false,
            jump && client.player.horizontalCollision && client.player.isOnGround(),
            aligned && Math.hypot(dx, dz) > 4.0,
            false, false, false, -1, mouseDx, 0.0
        );
    }

    static LocalMovement localMovementToward(
        double dx,
        double dz,
        double currentYaw,
        double deadband
    ) {
        if (Math.hypot(dx, dz) <= deadband) {
            return new LocalMovement(false, false, false, false);
        }
        double desiredYaw = Math.toDegrees(Math.atan2(-dx, dz));
        double error = NativeLookController.shortestYawError(desiredYaw, currentYaw);
        boolean forward = Math.abs(error) <= 67.5;
        boolean backward = Math.abs(error) >= 112.5;
        boolean right = error >= 22.5 && error <= 157.5;
        boolean left = error <= -22.5 && error >= -157.5;
        return new LocalMovement(forward, backward, left, right);
    }

    static MotorSnapshot recordedEdgeMotor(double dx, double dz, double yaw, int hotbar) {
        var move = localMovementToward(dx, dz, yaw, .04);
        return new MotorSnapshot(move.forward(), move.backward(), move.left(), move.right(),
            false, false, true, false, false, hotbar, 0, 0);
    }

    private void resetLocalInteraction() {
        recordedEdgePoseStartedNanos = 0L;
        localInteractionPose = null;
        localInteractionRejectedFeet = null;
        localInteractionTicks = 0;
        localInteractionStallTicks = 0;
        localInteractionBestDistance = Double.POSITIVE_INFINITY;
    }

    private void resetLivePlacementRecovery() {
        liveCurrentEyeRejected = false;
        livePlacementBackoffActive = false;
        livePlacementBackoffAttemptTicks = 0;
        livePlacementBackoffTicks = 0;
        livePlacementBackoffAttempts = 0;
        livePlacementFallbackReason = "";
    }

    /**
     * Gives a rejected placement from the exact live eye pose one bounded,
     * human-like correction before invoking the normal stance pipeline. The
     * correction exists only for body/target overlap: keep looking at the
     * clicked face, release use, and tap backward until the target volume is
     * clear. A second rejected use abandons this shortcut entirely.
     */
    private boolean handleLivePlacementFeedback(
        MinecraftClient client,
        MotorIntentBus bus,
        PlannerPort planner,
        JsonObject action,
        String type,
        BlockPos target,
        int hotbar,
        long now
    ) {
        if (!"place_block".equals(type)
            || interactionPlan == null
            || interactionPlan.source() != InteractionStancePlan.Source.LIVE_CURRENT_EYE
            || !interactionIssued
            || lastUsePulseNanos == 0L) return false;

        BlockState targetState = client.world.getBlockState(target);
        if (!targetState.isReplaceable()) return false;
        if (!livePlacementBackoffActive
            && now - lastUsePulseNanos < LIVE_PLACEMENT_FEEDBACK_NANOS) return false;

        boolean overlaps = placementBodyOverlapsTarget(
            client.player.getBoundingBox(),
            target,
            LIVE_PLACEMENT_CLEARANCE_MARGIN
        );
        if (!livePlacementBackoffActive) {
            if (livePlacementBackoffAttempts > 0) {
                return rejectLiveCurrentEyeAndContinue(
                    planner,
                    bus,
                    now,
                    "retry_rejected"
                );
            }
            if (!overlaps) {
                return rejectLiveCurrentEyeAndContinue(
                    planner,
                    bus,
                    now,
                    "placement_rejected_without_body_overlap"
                );
            }
            livePlacementBackoffActive = true;
            livePlacementBackoffAttempts++;
            livePlacementBackoffAttemptTicks = 0;
            livePlacementFallbackReason = "body_overlap";
        }

        if (!overlaps) {
            livePlacementBackoffActive = false;
            livePlacementBackoffAttemptTicks = 0;
            interactionIssued = false;
            lastUsePulseNanos = 0L;
            setPhase("live_placement_backoff_complete");
            bus.submit(MotorSource.REPLAY, neutralInteractionSnapshot(action, hotbar), now);
            return true;
        }
        if (livePlacementBackoffAttemptTicks >= MAX_LIVE_PLACEMENT_BACKOFF_TICKS) {
            return rejectLiveCurrentEyeAndContinue(
                planner,
                bus,
                now,
                "body_overlap_backoff_limit"
            );
        }

        Vec3d current = new Vec3d(
            client.player.getX(),
            client.player.getY(),
            client.player.getZ()
        );
        Vec3d probe = backwardProbePosition(
            current,
            client.player.getYaw(),
            LIVE_PLACEMENT_BACKWARD_PROBE
        );
        Box candidateBody = client.player.getBoundingBox().offset(
            probe.x - current.x,
            0.0,
            probe.z - current.z
        );
        BlockPos currentFeet = BlockPos.ofFloored(current.x, current.y + 0.01, current.z);
        BlockPos probeFeet = BlockPos.ofFloored(probe.x, probe.y + 0.01, probe.z);
        boolean collisionFree = client.world.isSpaceEmpty(client.player, candidateBody);
        boolean supported = !client.world.isSpaceEmpty(
            client.player,
            candidateBody.offset(0.0, -0.08, 0.0)
        );
        if (!client.player.isOnGround()
            || !currentFeet.equals(probeFeet)
            || !collisionFree
            || !supported) {
            return rejectLiveCurrentEyeAndContinue(
                planner,
                bus,
                now,
                "body_overlap_backoff_unsafe"
            );
        }

        livePlacementBackoffAttemptTicks++;
        livePlacementBackoffTicks++;
        NativeLookController.Aim look = NativeLookController.aimAt(
            client,
            interactionStance.aimPoint()
        );
        setPhase("live_placement_backing_clear");
        bus.submit(MotorSource.REPLAY, new MotorSnapshot(
            false, true, false, false, false, false,
            interactionRequiresSneak(action), false, false,
            hotbar, look.mouseDx(), look.mouseDy()
        ), now);
        return true;
    }

    private boolean rejectLiveCurrentEyeAndContinue(
        PlannerPort planner,
        MotorIntentBus bus,
        long now,
        String why
    ) {
        if (interactionPlan == null
            || interactionPlan.source() != InteractionStancePlan.Source.LIVE_CURRENT_EYE) return false;
        planner.cancel("live_current_eye_" + why);
        liveCurrentEyeRejected = true;
        livePlacementBackoffActive = false;
        livePlacementBackoffAttemptTicks = 0;
        livePlacementFallbackReason = why;
        interactionPlan = null;
        interactionStance = null;
        interactionNavigationGoal = null;
        interactionStanceGoal = null;
        interactionViewpointSource = "";
        interactionPriorEpisode = "";
        interactionNavigationStarted = false;
        interactionStanceReached = false;
        interactionStanceSettlingStartedNanos = 0L;
        interactionStanceReacquisitions = 0;
        interactionIssued = false;
        lastUsePulseNanos = 0L;
        resetLocalInteraction();
        setPhase("live_current_eye_rejected");
        bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, now);
        return true;
    }

    static boolean placementBodyOverlapsTarget(Box playerBox, BlockPos target, double margin) {
        return playerBox.intersects(new Box(target).expand(Math.max(0.0, margin)));
    }

    static Vec3d backwardProbePosition(Vec3d current, double yawDegrees, double distance) {
        double yawRadians = Math.toRadians(yawDegrees);
        return current.add(
            Math.sin(yawRadians) * distance,
            0.0,
            -Math.cos(yawRadians) * distance
        );
    }

    private boolean placementSatisfied(MinecraftClient client, BlockPos target, JsonObject action) {
        String type = action.get("type").getAsString();
        BlockState stateAtTarget = client.world.getBlockState(target);
        JsonObject fields = action.getAsJsonObject("fields");
        if (isScaffoldAction(action)) {
            return BlockSupportChecks.satisfies(
                client,
                target,
                scaffoldRequirement(fields.getAsJsonObject("scaffold_requirement"))
            );
        }
        if (!requiredInteractionSatisfied(action, interactionIssued)) return false;
        if ("place_fluid".equals(type)) {
            String expected = fields != null && fields.has("result_block")
                ? stripNamespace(fields.get("result_block").getAsString())
                : stripNamespace(requiredItem(action)).replace("_bucket", "");
            boolean worldSatisfied;
            if ("water".equals(expected) || "lava".equals(expected)) {
                worldSatisfied = fluidPlacementResultSatisfied(
                    expected,
                    fluidName(stateAtTarget),
                    stateAtTarget.getFluidState().isStill(),
                    booleanField(action, "require_source_fluid_result")
                );
            } else {
                worldSatisfied = Registries.BLOCK.getId(stateAtTarget.getBlock()).getPath().equals(expected);
            }
            if (!worldSatisfied) return false;
            if (!booleanField(action, "allow_preexisting_result")) {
                String required = requiredItem(action);
                int inventoryAfter = countItem(client, required);
                if (!bucketPlacementHasCausalEvidence(
                    interactionIssued,
                    actionInventoryBefore,
                    inventoryAfter
                )) return false;
                interactionSuccessEvidence = "use_pulse,inventory_delta:" + stripNamespace(required);
                if (booleanField(action, "require_source_fluid_result")) {
                    interactionSuccessEvidence += ",source_fluid_at_target:" + expected;
                }
            }
            return true;
        }
        if ("use_bucket".equals(type)) {
            String expectedFluid = interactionExpectedFluid.isBlank()
                ? expectedTargetFluid(action, preState)
                : interactionExpectedFluid;
            String evidence = bucketPickupEvidence(
                interactionIssued,
                expectedFluid,
                actionInventoryBefore,
                expectedFluid.isBlank() ? 0 : countItem(client, expectedFluid + "_bucket"),
                interactionItemBefore,
                heldItemName(client),
                fluidName(stateAtTarget)
            );
            if (evidence.isBlank()) return false;
            interactionSuccessEvidence = evidence;
            return true;
        }
        String required = requiredItem(action);
        if ("use_item_on_block".equals(type)) {
            if (fields == null || !fields.has("result_block")) return false;
            String expected = stripNamespace(fields.get("result_block").getAsString());
            if (expected.isBlank() || "unknown".equals(expected)) return false;
            return Registries.BLOCK.getId(stateAtTarget.getBlock()).getPath().equals(expected);
        }
        if (required.isBlank()) return false;
        String expected = fields != null && fields.has("result_block")
            ? fields.get("result_block").getAsString()
            : required;
        String block = Registries.BLOCK.getId(stateAtTarget.getBlock()).getPath();
        return block.equals(stripNamespace(expected));
    }

    static boolean requiredInteractionSatisfied(JsonObject action, boolean interactionIssued) {
        return "ensure_state".equals(stringActionField(action, "completion_mode"))
            || interactionIssued
            || booleanField(action, "allow_preexisting_result");
    }

    private int ensureInteractionHotbar(
        MinecraftClient client,
        MotorIntentBus bus,
        PlannerPort planner,
        JsonObject action,
        String type,
        boolean breaking,
        BlockPos outcomeTarget,
        long now
    ) {
        int hotbar;
        if (breaking) {
            BlockState targetState = client.world.getBlockState(outcomeTarget);
            String tool = bestToolItem(client, targetState);
            if (targetState.isToolRequired() && tool.isBlank() && !inventoryAutomation.hasActiveRequest()) {
                planner.cancel("replay_suitable_tool_missing");
                fail(bus, "SUITABLE_TOOL_NOT_AVAILABLE", observedState);
                return -2;
            }
            hotbar = ensureHotbar(client, bus, tool, now);
        } else if ("use_item_on_block".equals(type) && requiredItem(action).isBlank()) {
            hotbar = -1;
        } else {
            String required = requiredItem(action);
            if (required.isBlank()) {
                fail(bus, "MISSING_REQUIRED_ITEM", observedState);
                return -2;
            }
            hotbar = ensureHotbar(client, bus, required, now);
        }
        if (hotbar < -1 && hotbar != Integer.MIN_VALUE) {
            planner.cancel("replay_inventory_selection_failed");
            fail(bus, inventoryAutomation.reason(), breaking ? observedState : requiredItem(action));
        }
        return hotbar;
    }

    static boolean fluidPlacementResultSatisfied(
        String expectedFluid,
        String observedFluid,
        boolean observedStill,
        boolean requireSourceFluidResult
    ) {
        if (!stripNamespace(expectedFluid).equals(stripNamespace(observedFluid))) return false;
        return !requireSourceFluidResult || observedStill;
    }

    static boolean bucketPlacementHasCausalEvidence(
        boolean interactionIssued,
        int filledBucketBefore,
        int filledBucketAfter
    ) {
        return interactionIssued && filledBucketBefore > filledBucketAfter;
    }

    private int ensureHotbar(MinecraftClient client, MotorIntentBus bus, String item, long now) {
        if (item.isBlank() && !inventoryAutomation.hasActiveRequest()) return -1;
        NativeInventoryAutomation.Outcome outcome = inventoryAutomation.ensureHotbar(client, item);
        if (outcome == NativeInventoryAutomation.Outcome.WAITING) {
            setPhase("selecting_hotbar_item");
            bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, now);
            return Integer.MIN_VALUE;
        }
        if (outcome == NativeInventoryAutomation.Outcome.FAILED) {
            inventoryAutomation.closeOpenedScreen(client);
            return -2;
        }
        return inventoryAutomation.readyHotbarSlot();
    }

    static String bucketPickupEvidence(
        boolean interactionIssued,
        String expectedFluid,
        int filledBucketBefore,
        int filledBucketAfter,
        String heldItemBefore,
        String heldItemAfter,
        String currentTargetFluid
    ) {
        return BucketPickupEvidence.evaluate(
            interactionIssued,
            expectedFluid,
            filledBucketBefore,
            filledBucketAfter,
            heldItemBefore,
            heldItemAfter,
            currentTargetFluid
        );
    }

    private static String heldItemName(MinecraftClient client) {
        ItemStack held = client.player.getMainHandStack();
        return held.isEmpty() ? "air" : Registries.ITEM.getId(held.getItem()).toString();
    }

    private String bestToolItem(MinecraftClient client, BlockState state) {
        float bestSpeed = 1.0F;
        String best = "";
        for (int slot = 0; slot < 36; slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty()) continue;
            if (state.isToolRequired() && !stack.isSuitableFor(state)) continue;
            float speed = stack.getMiningSpeedMultiplier(state);
            if (speed > bestSpeed) {
                bestSpeed = speed;
                best = Registries.ITEM.getId(stack.getItem()).toString();
            }
        }
        return best;
    }

    private Vec3d interactionAimPoint(JsonObject action, BlockPos clickedBlock) {
        JsonObject fields = action.getAsJsonObject("fields");
        if (fields != null && fields.has("aim_point") && fields.get("aim_point").isJsonObject()) {
            JsonObject aim = fields.getAsJsonObject("aim_point");
            return new Vec3d(
                aim.get("x").getAsDouble(),
                aim.get("y").getAsDouble(),
                aim.get("z").getAsDouble()
            );
        }
        Direction face = expectedFace(action).orElse(null);
        Vec3d center = Vec3d.ofCenter(clickedBlock);
        // Keep the endpoint just inside the clicked block.  An endpoint just
        // outside the face can make the stance preflight raycast report MISS,
        // even though the same camera direction would visibly target the face.
        return face == null ? center : center.add(
            face.getOffsetX() * 0.499,
            face.getOffsetY() * 0.499,
            face.getOffsetZ() * 0.499
        );
    }

    static Vec3d recordedPlayerPosition(JsonObject action) {
        List<RecordedViewpoint> viewpoints = recordedPlayerPositions(action);
        return viewpoints.isEmpty() ? null : viewpoints.getFirst().position();
    }

    private void adoptInteractionPlan(InteractionStancePlan plan) {
        interactionPlan = plan;
        interactionStance = plan.stance();
        interactionNavigationGoal = plan.navigationPoint();
        interactionViewpointSource = plan.source().protocolName();
        interactionPriorEpisode = plan.episode();
    }

    private void resetPlacementAttachments() {
        placementAttachment = null;
        rejectedPlacementFeet.clear();
    }

    private void clearInteractionPlan() {
        interactionPlan = null;
        interactionStance = null;
        interactionNavigationGoal = null;
        interactionStanceGoal = null;
        interactionViewpointSource = "";
        interactionPriorEpisode = "";
        interactionNavigationStarted = false;
        interactionStanceReached = false;
        interactionStanceSettlingStartedNanos = 0L;
        interactionIssued = false;
        lastUsePulseNanos = 0L;
        resetLocalInteraction();
    }

    static boolean isPlacementAction(JsonObject action) {
        String type = stringField(action, "type", "");
        return "place_block".equals(type) || "place_fluid".equals(type);
    }

    private List<PlacementAttachments.Attachment> placementCandidates(MinecraftClient client,
        JsonObject action, BlockPos target) {
        BlockPos clicked = blockField(action, "clicked_block");
        Direction face = expectedFace(action).orElse(null);
        var preferred = clicked == null || face == null ? null
            : new PlacementAttachments.Attachment(clicked, face);
        var candidates = PlacementAttachments.candidates(target, preferred,
            p -> NativeTargeting.isPlacementSupport(client, p));
        return booleanField(action, "mimic") ? candidates.stream().filter(candidate -> candidate.equals(preferred)).toList()
            : candidates;
    }

    private boolean acquirePlacementPlan(MinecraftClient client, JsonObject action, BlockPos target,
        List<PlacementAttachments.Attachment> attachments) {
        // All six attachment faces share the existing ray/stance algorithms.
        // Try the live eye for every face before asking Andy to move.
        if (!liveCurrentEyeRejected) for (var attachment : attachments) {
            var aim = targetAcquisition.acquireAimFromCurrentEye(client, attachment.block(),
                attachment.aim(), attachment.face(), InteractionRayPolicy.BLOCK);
            if (aim.isEmpty()) continue;
            var stance = new NativeTargeting.InteractionStance(client.player.getBlockPos(),
                attachment.block(), aim.get());
            placementAttachment = attachment;
            adoptInteractionPlan(InteractionStancePlan.current(InteractionStancePlan.Source.LIVE_CURRENT_EYE,
                stance, client.player.getEntityPos()));
            interactionStanceReached = true;
            return true;
        }
        for (var prior : recordedPlayerPositions(action)) for (var attachment : attachments) {
            // Rejection uses the resolved support feet inside NativeTargeting, never the legacy center hint.
            targetAcquisition.useRejectedViewpoints(attachment.block(),
                rejectedPlacementFeet.getOrDefault(attachment,Set.of()));
            boolean priorSneak=booleanField(action,"require_sneak") || prior.sneaking();
            Vec3d preferredAim = recordedAimPoint(prior, client.player.getEyeHeight(priorSneak
                ? net.minecraft.entity.EntityPose.CROUCHING : net.minecraft.entity.EntityPose.STANDING),
                client.player.getBlockInteractionRange(), attachment.aim());
            var stance = targetAcquisition.acquireRecordedViewpoint(client, attachment.block(), preferredAim,
                attachment.aim(), attachment.face(), prior.position(), prior.support(), target,
                InteractionRayPolicy.BLOCK, booleanField(action,"require_sneak") || prior.sneaking());
            if (stance.isEmpty()) continue;
            placementAttachment = attachment;
            adoptInteractionPlan(InteractionStancePlan.recorded(stance.get(), prior.position(),
                stance.get().feet().down(), prior.episode(), prior.sneaking()));
            return true;
        }
        for (var attachment : attachments) {
            // Rejections belong to (attachment, feet), not to a whole face or another attachment.
            targetAcquisition.useRejectedViewpoints(attachment.block(),
                rejectedPlacementFeet.getOrDefault(attachment, Set.of()));
            var stance = targetAcquisition.acquireViewpoint(client, attachment.block(), attachment.aim(),
                attachment.face(), target, InteractionRayPolicy.BLOCK);
            if (stance.isEmpty()) continue;
            placementAttachment = attachment;
            adoptInteractionPlan(InteractionStancePlan.generated(InteractionStancePlan.Source.GENERATED,
                stance.get()));
            return true;
        }
        return false;
    }

    private void navigateInteractionStance(MinecraftClient client, PlannerPort planner, JsonObject action) {
        var navigationStance = interactionStanceGoal.stagingGoal();
        if (booleanField(action, "mimic")) {
            planner.goToStanceWithoutEdits(navigationStance, MotorSource.REPLAY);
            return;
        }
        worldRequirements.requireSupport(action,interactionStanceGoal.requiredSupport(),p -> requirementCell(client,p));
        if (!isPlacementAction(action)) {
            planner.goToStance(navigationStance, MotorSource.REPLAY);
            return;
        }
        BlockPos feet = client.player.getBlockPos();
        BlockPos goal = interactionStanceGoal.feet();
        if (Math.abs(goal.getX() - feet.getX()) <= 8 && Math.abs(goal.getY() - feet.getY()) <= 8
            && Math.abs(goal.getZ() - feet.getZ()) <= 8)
            planner.goToLocalStancePreserving(navigationStance, MotorSource.REPLAY, Set.of());
        else planner.goToStance(navigationStance, MotorSource.REPLAY);
    }

    private boolean queuePlacementSupport(MinecraftClient client, PlannerPort planner, MotorIntentBus bus,
        JsonObject action, BlockPos target, long now) {
        // Failed viewpoints on existing supports must not trigger more terrain edits.
        if (!PlacementAttachments.candidates(target, null,
            p -> NativeTargeting.isPlacementSupport(client, p)).isEmpty()) return false;
        int used = (int) longField(action, "placement_support_repairs", 0);
        BlockPos clicked = blockField(action, "clicked_block");
        Direction face = expectedFace(action).orElse(null);
        var preferred = clicked == null || face == null ? null
            : new PlacementAttachments.Attachment(clicked, face);
        var supports = PlacementAttachments.repair(target, preferred,
            p -> NativeTargeting.isPlacementSupport(client, p),
            p -> client.world.isChunkLoaded(p)
                && client.world.getBlockState(p).isReplaceable()
                && client.world.getBlockState(p).getFluidState().isEmpty()
                && !client.player.getBoundingBox().intersects(new Box(p)),
            MAX_PLACEMENT_SUPPORT_BLOCKS - used);
        if (supports.isEmpty()) return false;
        JsonObject requirement = program.has("scaffold_requirement")
            ? program.getAsJsonObject("scaffold_requirement").deepCopy() : new JsonObject();
        requirement.addProperty("solid_support", true);
        requirement.addProperty("allow_gravity", false);
        scaffoldMaterials.activate(stringField(program, "scaffold_scope", "placement_support"),
            scaffoldRequirement(requirement));
        var recovery = new ArrayList<JsonObject>();
        for (var support : supports) {
            // Inventory choice and all motor/route execution remain with their existing owners.
            JsonObject supportAction = NativeCommandPrograms.placeBlockAt(support.target(),
                support.attachment().block(), support.attachment().face(), "", false,
                sourceText(action) + " create placement attachment").getAsJsonArray("actions")
                .get(0).getAsJsonObject().deepCopy();
            supportAction.addProperty("id", "placement_support_" + placementSupportActionsQueued++);
            JsonObject fields = supportAction.getAsJsonObject("fields");
            fields.remove("item");
            fields.remove("result_block");
            fields.addProperty("result_predicate", "scaffold_requirement");
            fields.add("scaffold_requirement", requirement.deepCopy());
            fields.addProperty("completion_mode", "ensure_state");
            fields.addProperty("placement_support_repairs", MAX_PLACEMENT_SUPPORT_BLOCKS);
            fields.addProperty("replay_recovery", true);
            recovery.add(supportAction);
        }
        action.getAsJsonObject("fields").addProperty("placement_support_repairs", used + supports.size());
        queueRecoveryBeforeCurrent(planner, bus, recovery, now, "queued_placement_support");
        return true;
    }

    private boolean rejectRecordedPlanAndContinue(
        PlannerPort planner,
        MotorIntentBus bus,
        long now,
        String why
    ) {
        if (interactionPlan == null
            || interactionPlan.source() != InteractionStancePlan.Source.RECORDED
            || interactionIssued) return false;
        if (placementAttachment != null) {
            rejectedPlacementFeet.computeIfAbsent(placementAttachment, ignored -> new HashSet<>())
                .add(interactionPlan.stance().feet());
        }
        targetAcquisition.rejectViewpoint(interactionPlan.stance().feet());
        planner.cancel(why);
        interactionPlan = null;
        interactionStance = null;
        interactionNavigationGoal = null;
        interactionStanceGoal = null;
        interactionViewpointSource = "";
        interactionPriorEpisode = "";
        interactionNavigationStarted = false;
        interactionStanceReached = false;
        interactionStanceSettlingStartedNanos = 0L;
        resetLocalInteraction();
        setPhase("recorded_stance_rejected");
        bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, now);
        return true;
    }

    private boolean rejectPlacementPlanAndContinue(PlannerPort planner, MotorIntentBus bus,
        long now, String why) {
        if (placementAttachment == null || interactionPlan == null) return false;
        targetAcquisition.rejectViewpoint(interactionStance.feet());
        rejectedPlacementFeet.computeIfAbsent(placementAttachment, ignored -> new HashSet<>())
            .add(interactionStance.feet());
        if (interactionPlan.source() == InteractionStancePlan.Source.LIVE_CURRENT_EYE)
            liveCurrentEyeRejected = true;
        clearInteractionPlan();
        placementAttachment = null;
        planner.cancel(why);
        setPhase("reacquiring_placement_attachment");
        bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, now);
        return true;
    }

    private static boolean legacyStanceSatisfied(
        MinecraftClient client,
        NativeTargeting.InteractionStance stance,
        Vec3d stanceGoal
    ) {
        double distance = Math.hypot(
            client.player.getX() - stanceGoal.x,
            client.player.getZ() - stanceGoal.z
        );
        BlockPos geometricFeet = BlockPos.ofFloored(
            client.player.getX(),
            client.player.getY(),
            client.player.getZ()
        );
        return geometricFeet.equals(stance.feet())
            && distance <= INTERACTION_NAVIGATION_ARRIVAL_RADIUS + 0.04;
    }

    private boolean interactionRequiresSneak(JsonObject action) {
        return booleanField(action,"require_sneak") || interactionStanceGoal != null
            && interactionStanceGoal.replayRecordedSneakOnFinalApproach();
    }

    private MotorSnapshot neutralInteractionSnapshot(JsonObject action, int hotbar) {
        boolean sneak = interactionRequiresSneak(action)
            || interactionStanceGoal != null
                && interactionStanceGoal.replayRecordedSneakOnFinalApproach();
        return new MotorSnapshot(
            false, false, false, false, false, false,
            sneak, false, false, hotbar, 0.0, 0.0
        );
    }

    static List<RecordedViewpoint> recordedPlayerPositions(JsonObject action) {
        JsonObject fields = action == null ? null : action.getAsJsonObject("fields");
        if (fields == null) return List.of();
        List<RecordedViewpoint> result = new ArrayList<>();
        if (fields.has("motor_priors") && fields.get("motor_priors").isJsonArray()) {
            for (JsonElement element : fields.getAsJsonArray("motor_priors")) {
                if (!element.isJsonObject()) continue;
                JsonObject prior = element.getAsJsonObject();
                Vec3d position = vectorField(prior, "player_pos");
                if (position == null) continue;
                result.add(new RecordedViewpoint(
                    position,
                    prior.has("episode") ? prior.get("episode").getAsString() : "recorded_motor_episode",
                    prior.has("sneaking") && prior.get("sneaking").getAsBoolean(),
                    finiteNumber(prior, "yaw"),
                    finiteNumber(prior, "pitch"),
                    recordedSupport(position, vectorField(prior, "standing_on"))
                ));
            }
        }
        if (result.isEmpty()) {
            Vec3d position = vectorField(fields, "player_pos");
            if (position != null) result.add(new RecordedViewpoint(
                position,
                "legacy_player_pos",
                fields.has("require_sneak") && fields.get("require_sneak").getAsBoolean(),
                finiteNumber(fields, "preferred_yaw"),
                finiteNumber(fields, "preferred_pitch"),
                recordedSupport(position, vectorField(fields, "standing_on"))
            ));
        }
        return List.copyOf(result);
    }

    static BlockPos recordedSupport(Vec3d position, Vec3d support) {
        // Legacy center-cell metadata is only a hint; NativeTargeting resolves actual collision support before use.
        return support == null ? BlockPos.ofFloored(position.x, position.y - 0.01, position.z)
            : BlockPos.ofFloored(support);
    }

    private static Vec3d vectorField(JsonObject object, String key) {
        if (object == null || !object.has(key) || !object.get(key).isJsonObject()) return null;
        JsonObject position = object.getAsJsonObject(key);
        if (!position.has("x") || !position.has("y") || !position.has("z")) return null;
        double x = position.get("x").getAsDouble();
        double y = position.get("y").getAsDouble();
        double z = position.get("z").getAsDouble();
        return Double.isFinite(x) && Double.isFinite(y) && Double.isFinite(z)
            ? new Vec3d(x, y, z)
            : null;
    }

    static Vec3d recordedAimPoint(
        RecordedViewpoint viewpoint,
        double eyeHeight,
        double interactionRange,
        Vec3d fallback
    ) {
        if (viewpoint == null
            || !Double.isFinite(viewpoint.yaw())
            || !Double.isFinite(viewpoint.pitch())) return fallback;
        double yaw = Math.toRadians(viewpoint.yaw());
        double pitch = Math.toRadians(viewpoint.pitch());
        double horizontal = Math.cos(pitch);
        Vec3d direction = new Vec3d(
            -Math.sin(yaw) * horizontal,
            -Math.sin(pitch),
            Math.cos(yaw) * horizontal
        );
        Vec3d eye = viewpoint.position().add(0.0, eyeHeight, 0.0);
        return eye.add(direction.multiply(Math.max(1.0, interactionRange)));
    }

    private static double finiteNumber(JsonObject object, String key) {
        if (object == null || !object.has(key) || object.get(key).isJsonNull()) return Double.NaN;
        double value = object.get(key).getAsDouble();
        return Double.isFinite(value) ? value : Double.NaN;
    }

    record RecordedViewpoint(
        Vec3d position,
        String episode,
        boolean sneaking,
        double yaw,
        double pitch,
        BlockPos support
    ) {
    }

    record LocalMovement(boolean forward, boolean backward, boolean left, boolean right) {
    }

    private static boolean booleanField(JsonObject action, String key) {
        JsonObject fields = action == null ? null : action.getAsJsonObject("fields");
        return fields != null && fields.has(key) && fields.get(key).getAsBoolean();
    }

    private static String actionField(JsonObject action, String key) {
        JsonObject fields = action == null ? null : action.getAsJsonObject("fields");
        return fields != null && fields.has(key) ? fields.get(key).getAsString() : null;
    }

    private static long longField(JsonObject action, String key, long fallback) {
        JsonObject fields = action == null ? null : action.getAsJsonObject("fields");
        return fields != null && fields.has(key) ? fields.get(key).getAsLong() : fallback;
    }

    private static List<String> stringArrayField(JsonObject action, String key) {
        JsonObject fields = action == null ? null : action.getAsJsonObject("fields");
        if (fields == null || !fields.has(key) || !fields.get(key).isJsonArray()) return List.of();
        List<String> result = new ArrayList<>();
        for (JsonElement element : fields.getAsJsonArray(key)) result.add(stripNamespace(element.getAsString()));
        return List.copyOf(result);
    }

    private static BlockPos blockField(JsonObject action, String key) {
        JsonObject fields = action == null ? null : action.getAsJsonObject("fields");
        if (fields == null || !fields.has(key) || !fields.get(key).isJsonObject()) return null;
        JsonObject position = fields.getAsJsonObject(key);
        return new BlockPos(
            position.get("x").getAsInt(),
            position.get("y").getAsInt(),
            position.get("z").getAsInt()
        );
    }

    static InteractionRayPolicy interactionRayPolicy(JsonObject action) {
        String configured = actionField(action, "raycast_mode");
        if ("source_fluid".equals(configured)) return InteractionRayPolicy.SOURCE_FLUID;
        if ("block".equals(configured)) return InteractionRayPolicy.BLOCK;
        return action != null
            && action.has("type")
            && "use_bucket".equals(action.get("type").getAsString())
            ? InteractionRayPolicy.SOURCE_FLUID
            : InteractionRayPolicy.BLOCK;
    }

    static BlockPos interactionRayTarget(JsonObject action, BlockPos outcomeTarget) {
        return interactionRayPolicy(action) == InteractionRayPolicy.SOURCE_FLUID
            ? outcomeTarget
            : actionCoord(action, "clicked_block", "result_coord");
    }

    static java.util.Optional<Direction> expectedFace(JsonObject action) {
        // Bucket pickup selects a source, not an attachment face. Historical
        // ACTION templates may name a face from a different recorded stance.
        if (interactionRayPolicy(action) == InteractionRayPolicy.SOURCE_FLUID) {
            return java.util.Optional.empty();
        }
        JsonObject fields = action.getAsJsonObject("fields");
        if (fields == null || !fields.has("clicked_face")) return java.util.Optional.empty();
        return java.util.Optional.ofNullable(Direction.byId(fields.get("clicked_face").getAsString()));
    }

    private String expectedFilledBucket(MinecraftClient client, JsonObject action, BlockPos target) {
        String fluid = expectedTargetFluid(action, target == null ? "" : blockId(client, target));
        return fluid.isBlank() ? "" : fluid + "_bucket";
    }

    private String expectedTargetFluid(JsonObject action, String observedBefore) {
        JsonObject fields = action.getAsJsonObject("fields");
        if (fields != null && fields.has("target_fluid")) {
            return stripNamespace(fields.get("target_fluid").getAsString());
        }
        String observed = stripNamespace(observedBefore);
        return "water".equals(observed) || "lava".equals(observed) ? observed : "";
    }

    private String fluidName(BlockState state) {
        if (state.getFluidState().isIn(FluidTags.WATER)) return "water";
        if (state.getFluidState().isIn(FluidTags.LAVA)) return "lava";
        return "";
    }

    private int countSourceFluid(MinecraftClient client, JsonObject action, String fluid) {
        BlockPos anchor = blockField(action, "portal_anchor");
        if (anchor == null) return 0;
        int radius = (int) Math.max(1L, Math.min(16L, longField(action, "source_search_radius", 8L)));
        int total = 0;
        for (int dx = -radius; dx <= radius; dx++) {
            for (int dz = -radius; dz <= radius; dz++) {
                BlockState state = client.world.getBlockState(anchor.add(dx, 0, dz));
                if (fluid.equals(fluidName(state)) && state.getFluidState().isStill()) total++;
            }
        }
        return total;
    }

    private int countItem(MinecraftClient client, String itemName) {
        if (itemName == null || itemName.isBlank()) return 0;
        String expected = stripNamespace(itemName);
        int total = 0;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (!stack.isEmpty() && Registries.ITEM.getId(stack.getItem()).getPath().equals(expected)) {
                total += stack.getCount();
            }
        }
        return total;
    }

    private boolean conditionSatisfied(MinecraftClient client, JsonObject condition) {
        String type = condition.get("type").getAsString();
        boolean matched;
        if ("block".equals(type)) {
            JsonObject coord = condition.getAsJsonObject("coord");
            BlockPos pos = new BlockPos(coord.get("x").getAsInt(), coord.get("y").getAsInt(), coord.get("z").getAsInt());
            BlockState state = client.world.getBlockState(pos);
            String actual = Registries.BLOCK.getId(state.getBlock()).getPath();
            matched = blockConditionMatches(condition.get("value").getAsString(), actual, state.isAir());
        } else if ("item".equals(type)) {
            String expected = stripNamespace(condition.get("value").getAsString());
            matched = false;
            for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
                ItemStack stack = client.player.getInventory().getStack(slot);
                if (!stack.isEmpty() && Registries.ITEM.getId(stack.getItem()).getPath().equals(expected)) {
                    matched = true;
                    break;
                }
            }
        } else {
            throw new IllegalArgumentException("Unknown condition type " + type);
        }
        return condition.has("negated") && condition.get("negated").getAsBoolean() ? !matched : matched;
    }

    static boolean blockConditionMatches(String expectedBlock, String actualBlock, boolean actualIsAir) {
        String expected = stripNamespace(expectedBlock);
        if ("air".equals(expected)) return actualIsAir;
        return stripNamespace(actualBlock).equals(expected);
    }

    private String requiredItem(JsonObject action) {
        if (isScaffoldAction(action)) return scaffoldMaterials.item();
        JsonObject fields = action.getAsJsonObject("fields");
        return fields != null && fields.has("item") ? fields.get("item").getAsString() : "";
    }

    private static boolean isScaffoldAction(JsonObject action) {
        JsonObject fields = action == null ? null : action.getAsJsonObject("fields");
        return fields != null
            && fields.has("result_predicate")
            && "scaffold_requirement".equals(fields.get("result_predicate").getAsString())
            && fields.has("scaffold_requirement")
            && fields.get("scaffold_requirement").isJsonObject();
    }

    private static ScaffoldRequirement scaffoldRequirement(JsonObject object) {
        if (object == null) return ScaffoldRequirement.ROUTE_DEFAULT;
        return new ScaffoldRequirement(
            !object.has("solid_support") || object.get("solid_support").getAsBoolean(),
            !object.has("allow_gravity") || object.get("allow_gravity").getAsBoolean(),
            !object.has("allow_flammable") || object.get("allow_flammable").getAsBoolean()
        );
    }

    private static String stringActionField(JsonObject action, String key) {
        JsonObject fields = action == null ? null : action.getAsJsonObject("fields");
        return fields != null && fields.has(key) ? fields.get(key).getAsString() : "";
    }

    private static String stringField(JsonObject object, String key, String fallback) {
        return object != null && object.has(key) ? object.get(key).getAsString() : fallback;
    }

    private BlockPos outcomeTarget(JsonObject action) {
        return actionCoord(action, "result_coord", "clicked_block", "to_coord");
    }

    private static BlockPos actionCoord(JsonObject action, String... keys) {
        JsonObject fields = action.getAsJsonObject("fields");
        if (fields == null) return null;
        for (String key : keys) {
            if (!fields.has(key) || !fields.get(key).isJsonObject()) continue;
            JsonObject coord = fields.getAsJsonObject(key);
            return new BlockPos(coord.get("x").getAsInt(), coord.get("y").getAsInt(), coord.get("z").getAsInt());
        }
        return null;
    }

    private String blockId(MinecraftClient client, BlockPos pos) {
        return Registries.BLOCK.getId(client.world.getBlockState(pos).getBlock()).toString();
    }

    private void succeedAction(MinecraftClient client,MotorIntentBus bus) {
        succeedAction(client,bus,true);
    }
    private void succeedAction(MinecraftClient client,MotorIntentBus bus,boolean realized) {
        bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, System.nanoTime());
        JsonObject completed = actionIndex < actions.size() ? actions.get(actionIndex).getAsJsonObject() : null;
        if(realized && completed!=null) {
            var effect=completed;
            if(resolvedInteractionTarget!=null) {
                effect=completed.deepCopy();
                effect.getAsJsonObject("fields").add("result_coord",NativeCommandPrograms.coordinate(resolvedInteractionTarget));
            }
            worldRequirements.completed(effect,p -> requirementCell(client,p));
        } else if(completed!=null) worldRequirements.skipped(completed);
        String target = completed != null && completed.has("success_edge")
            ? completed.get("success_edge").getAsString()
            : null;
        if (target == null || target.isBlank()) actionIndex++;
        else if ("complete".equals(target)) actionIndex = actions.size();
        else actionIndex = actionIndexes.getOrDefault(target, actionIndex + 1);
        actionStartedNanos = 0L;
        preState = "";
        observedState = "";
        setPhase("action_complete");
        interactionStance = null;
        interactionPlan = null;
        interactionNavigationGoal = null;
        interactionStanceGoal = null;
        resolvedInteractionTarget = null;
        interactionViewpointSource = "";
        interactionPriorEpisode = "";
        interactionNavigationStarted = false;
        interactionStanceReached = false;
        interactionStanceSettlingStartedNanos = 0L;
        interactionStanceReacquisitions = 0;
        resetLivePlacementRecovery();
        resetPlacementAttachments();
        lastUsePulseNanos = 0L;
        actionInventoryBefore = 0;
        interactionIssued = false;
        interactionExpectedFluid = "";
        interactionItemBefore = "";
        interactionSuccessEvidence = "";
        interactionTargetDiverged = false;
        sourceFluidResolutionStartedNanos = 0L;
        nextSourceFluidRescanNanos = 0L;
        sourceFluidObservation = "";
        rejectedSourceFluidTargets.clear();
        swimSettleStartedNanos = 0L;
        targetAcquisition.reset();
        inventoryAutomation.reset();
        if (actionIndex >= actions.size()) {
            setPhase("checking_world_requirements");
            statusChanged = true;
        }
    }

    private void fail(MotorIntentBus bus, String why, String observed) {
        if (actionIndex < actions.size()) {
            JsonObject action = actions.get(actionIndex).getAsJsonObject();
            String recovery = failureTarget(action, observed);
            if (recovery != null && actionIndexes.containsKey(recovery)) {
                bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, System.nanoTime());
                actionIndex = actionIndexes.get(recovery);
                actionStartedNanos = 0L;
                preState = "";
                observedState = observed;
                setPhase("following_failure_edge");
                interactionStance = null;
                interactionPlan = null;
                interactionNavigationGoal = null;
                interactionStanceGoal = null;
                resolvedInteractionTarget = null;
                interactionViewpointSource = "";
                interactionPriorEpisode = "";
                interactionNavigationStarted = false;
                interactionStanceReached = false;
                interactionStanceSettlingStartedNanos = 0L;
                interactionStanceReacquisitions = 0;
                resetLivePlacementRecovery();
                lastUsePulseNanos = 0L;
                interactionIssued = false;
                interactionExpectedFluid = "";
                interactionItemBefore = "";
                interactionSuccessEvidence = "";
                interactionTargetDiverged = false;
                sourceFluidResolutionStartedNanos = 0L;
                nextSourceFluidRescanNanos = 0L;
                sourceFluidFallbacks = 0;
                sourceFluidObservation = "";
                rejectedSourceFluidTargets.clear();
                targetAcquisition.reset();
                inventoryAutomation.reset();
                statusChanged = true;
                return;
            }
        }
        bus.release(MotorSource.REPLAY);
        detachRequirements();
        state = "failed";
        reason = why;
        scaffoldMaterials.resetToRouteDefault();
        observedState = observed;
        setPhase("failed");
        statusChanged = true;
    }

    static String failureTarget(JsonObject action, String observed) {
        if (action == null || !action.has("failure_edge")) return null;
        JsonElement edge = action.get("failure_edge");
        if (edge.isJsonPrimitive()) {
            String target = edge.getAsString();
            return "failure".equals(target) ? null : target;
        }
        if (!edge.isJsonObject()) return null;
        JsonObject branch = edge.getAsJsonObject();
        String actual = stripNamespace(observed == null ? "" : observed);
        if (branch.has("cases") && branch.get("cases").isJsonArray()) {
            for (JsonElement element : branch.getAsJsonArray("cases")) {
                if (!element.isJsonObject()) continue;
                JsonObject candidate = element.getAsJsonObject();
                if (candidate.has("block") && candidate.has("target")
                    && actual.equals(stripNamespace(candidate.get("block").getAsString()))) {
                    return candidate.get("target").getAsString();
                }
            }
        }
        if (branch.has("otherwise")) {
            String target = branch.get("otherwise").getAsString();
            return "failure".equals(target) ? null : target;
        }
        return null;
    }

    public synchronized JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "motor_program_status_v1");
        result.addProperty("state", state);
        result.addProperty("action_index", actionIndex);
        result.addProperty("reason", reason);
        result.addProperty("phase", phase);
        result.add("world_requirements",worldRequirements.status());
        result.add("portal_flow_containment", flowDangerGate.status());
        result.addProperty("restoration_actions_queued",restorationActionsQueued);
        result.addProperty("pre_state", preState);
        result.addProperty("observed_state", observedState);
        result.addProperty("inventory_owner", NativeInventoryAutomation.activeOwnerName());
        result.addProperty("inventory_phase", inventoryAutomation.phase());
        result.addProperty("inventory_requested_item", inventoryAutomation.requestedItem());
        result.addProperty("inventory_deferred_item", inventoryAutomation.deferredItem());
        result.addProperty("inventory_cursor_item", inventoryAutomation.cursorItem());
        result.addProperty("inventory_open_pulse_sent", inventoryAutomation.openPulseSent());
        result.addProperty("inventory_close_pulse_sent", inventoryAutomation.closePulseSent());
        result.addProperty("inventory_open_pulses", inventoryAutomation.openPulseCount());
        result.addProperty("inventory_close_pulses", inventoryAutomation.closePulseCount());
        if (actionIndex < actions.size()) {
            JsonObject action = actions.get(actionIndex).getAsJsonObject();
            result.addProperty("action_origin",worldRequirements.isAddedAction(action) ? "added" : "original");
            if (action.has("source_line")) result.addProperty("source_line", action.get("source_line").getAsInt());
            if (action.has("source_text")) result.addProperty("source_text", action.get("source_text").getAsString());
            result.addProperty("interaction_raycast_policy", interactionRayPolicy(action).protocolName());
        }
        if (interactionStance != null) {
            JsonObject stance = new JsonObject();
            stance.addProperty("x", interactionStance.feet().getX());
            stance.addProperty("y", interactionStance.feet().getY());
            stance.addProperty("z", interactionStance.feet().getZ());
            result.add("interaction_stance", stance);
        }
        if (interactionNavigationGoal != null) {
            JsonObject navigationGoal = new JsonObject();
            navigationGoal.addProperty("x", interactionNavigationGoal.x);
            navigationGoal.addProperty("y", interactionNavigationGoal.y);
            navigationGoal.addProperty("z", interactionNavigationGoal.z);
            result.add("interaction_navigation_goal", navigationGoal);
        }
        if (interactionStanceGoal != null) {
            JsonObject feet = new JsonObject();
            result.addProperty("recorded_edge_pose_alignment", interactionStanceGoal.needsRecordedEdgeApproach());
            feet.addProperty("x", interactionStanceGoal.feet().getX());
            feet.addProperty("y", interactionStanceGoal.feet().getY());
            feet.addProperty("z", interactionStanceGoal.feet().getZ());
            result.add("quantized_feet_goal", feet);
            JsonObject support = new JsonObject();
            support.addProperty("x", interactionStanceGoal.requiredSupport().getX());
            support.addProperty("y", interactionStanceGoal.requiredSupport().getY());
            support.addProperty("z", interactionStanceGoal.requiredSupport().getZ());
            result.add("required_support", support);
        }
        if (resolvedInteractionTarget != null) {
            JsonObject resolvedTarget = new JsonObject();
            resolvedTarget.addProperty("x", resolvedInteractionTarget.getX());
            resolvedTarget.addProperty("y", resolvedInteractionTarget.getY());
            resolvedTarget.addProperty("z", resolvedInteractionTarget.getZ());
            result.add("resolved_interaction_target", resolvedTarget);
        }
        result.addProperty("interaction_viewpoint_source", interactionViewpointSource);
        if (placementAttachment != null) {
            JsonObject attachment = new JsonObject();
            attachment.add("clicked_block", NativeCommandPrograms.coordinate(placementAttachment.block()));
            attachment.addProperty("clicked_face", placementAttachment.face().asString());
            result.add("placement_attachment", attachment);
        }
        result.addProperty("placement_support_actions_queued", placementSupportActionsQueued);
        result.addProperty("interaction_prior_episode", interactionPriorEpisode);
        result.addProperty("interaction_stance_reacquisitions", interactionStanceReacquisitions);
        result.addProperty("interaction_stance_settling", interactionStanceSettlingStartedNanos > 0L);
        result.addProperty("local_interaction_nudge_ticks", localInteractionNudgeTicks);
        result.addProperty("local_interaction_stalls", localInteractionStalls);
        result.addProperty("live_current_eye_rejected", liveCurrentEyeRejected);
        result.addProperty("live_placement_backoff_active", livePlacementBackoffActive);
        result.addProperty("live_placement_backoff_ticks", livePlacementBackoffTicks);
        result.addProperty("live_placement_backoff_attempts", livePlacementBackoffAttempts);
        result.addProperty("live_placement_fallback_reason", livePlacementFallbackReason);
        result.addProperty("target_acquisition_viewpoints", targetAcquisition.viewpointAttempts());
        result.addProperty("target_acquisition_rejected", targetAcquisition.rejectedViewpoints());
        result.addProperty("use_pulses", usePulses);
        result.addProperty("obstruction_actions_queued", obstructionActionsQueued);
        result.addProperty("interaction_success_evidence", interactionSuccessEvidence);
        result.addProperty("interaction_target_diverged", interactionTargetDiverged);
        result.addProperty("source_fluid_observation", sourceFluidObservation);
        result.addProperty("source_fluid_fallbacks", sourceFluidFallbacks);
        result.addProperty("source_fluid_rejected_targets", rejectedSourceFluidTargets.size());
        if (actionIndex < actions.size()) {
            JsonObject fields = actions.get(actionIndex).getAsJsonObject().getAsJsonObject("fields");
            if (fields != null && fields.has("symbolic_node")) {
                result.addProperty("symbolic_node", fields.get("symbolic_node").getAsString());
            }
            if (fields != null && fields.has("symbolic_goal")) {
                result.addProperty("symbolic_goal", fields.get("symbolic_goal").getAsString());
            }
        }
        return result;
    }

    public synchronized boolean consumeStatusChanged() {
        boolean changed = statusChanged;
        statusChanged = false;
        return changed;
    }

    private void setPhase(String nextPhase) {
        if (!nextPhase.equals(phase)) {
            phase = nextPhase;
            statusChanged = true;
        }
    }

    private void rebuildActionIndexes() {
        actionIndexes.clear();
        for (int index = 0; index < actions.size(); index++) {
            JsonObject action = actions.get(index).getAsJsonObject();
            if (action.has("id")) actionIndexes.put(action.get("id").getAsString(), index);
        }
    }

    private static String stripNamespace(String identifier) {
        int separator = identifier.indexOf(':');
        return separator < 0 ? identifier : identifier.substring(separator + 1);
    }

}
