package com.wavy.andynative.task;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.concept.StarterStoneConcept;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.replay.MotorProgramReplay;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.ingame.CraftingScreen;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.ItemTags;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Embodied controller for the concept-specific portions of the starter-pack
 * chain. The central chain remains authoritative; this task only returns
 * grounded evidence and the result of one requested symbolic node.
 */
public final class NativeStarterPackTask {
    /** Safety owns the motor this tick; task deadlines must not consume its time. */
    public synchronized void pauseForSafety(long elapsedNanos) {
        if (startedNanos > 0) startedNanos += Math.max(0L, elapsedNanos);
        if (phaseStartedNanos > 0) phaseStartedNanos += Math.max(0L, elapsedNanos);
        tablePickupRecovery.pause(Math.max(0L, elapsedNanos));
        if ("dig_down_until_stoneish".equals(operation) && digDown != null) {
            digDown.pauseForSafety(elapsedNanos);
            digAlignment.pauseForSafety(elapsedNanos);
        }
    }

    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/starter_pack");
    private static final long ACTION_TIMEOUT = Duration.ofSeconds(30).toNanos();
    private static final long TASK_TIMEOUT = Duration.ofMinutes(3).toNanos();
    private static final long PICKUP_TIMEOUT = Duration.ofSeconds(12).toNanos();
    private static final double ARRIVAL_RADIUS = 0.25;

    private String state = "idle";
    private String phase = "idle";
    private String reason = "";
    private String operation = "";
    private String conceptStatus = "UNKNOWN";
    private String conceptSituation = "INSUFFICIENT_OBSERVATION";
    private List<String> evidence = List.of();
    private List<String> blockers = List.of();
    private BlockPos surfaceAnchor;
    private Vec3d digStartPosition;
    private DigStartReturn digStartReturn;
    private BlockPos stoneTarget;
    private BlockPos stoneStance;
    private BlockPos workspaceTarget;
    private BlockPos tableTarget;
    private BlockPos tableRecoveryStance;
    private boolean tableRecoveryReturnStarted;
    private BlockPos actionTarget;
    private DigDownUntilStoneish digDown;
    private NativeDigDownTask digMotor = new NativeDigDownTask();
    private final NativeAlignTask digAlignment = new NativeAlignTask();
    private boolean digAlignmentStarted;
    private String skillOutcome = "";
    private final List<BlockPos> workspaceClearance = new ArrayList<>();
    private int probeDepth;
    private int inventoryBefore;
    private long startedNanos;
    private long phaseStartedNanos;
    private boolean pickupNavigationStarted;
    private final PickupArrivalRecovery tablePickupRecovery = new PickupArrivalRecovery();
    private boolean statusChanged;

    /** Compatibility entry point for callers of the former worksite search. */
    public synchronized void startStoneWorksite(
        MinecraftClient client, PlannerPort planner, MotorProgramReplay replay, MotorIntentBus bus
    ) {
        startDigDownUntilStoneish(client, planner, replay, bus, DigDownUntilStoneish.DEFAULT_MAX_DEPTH);
    }

    public synchronized void startDigDownUntilStoneish(
        MinecraftClient client, PlannerPort planner, MotorProgramReplay replay, MotorIntentBus bus, int maxDepth
    ) {
        requireWorld(client);
        DigDownUntilStoneish skill = new DigDownUntilStoneish(maxDepth);
        begin("dig_down_until_stoneish", planner, replay, bus);
        surfaceAnchor = client.player.getBlockPos().toImmutable();
        digStartPosition = new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ());
        stoneTarget = null;
        stoneStance = null;
        workspaceTarget = null;
        tableTarget = null;
        tableRecoveryStance = null;
        workspaceClearance.clear();
        probeDepth = 0;
        digDown = skill;
        digAlignmentStarted = false;
        skill.start(surfaceAnchor, startedNanos);
        setPhase("dig_down_observe", startedNanos);
    }

    public synchronized void startEnsureWorkspace(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus
    ) {
        requireWorld(client);
        begin("ensure_crafting_workspace", planner, replay, bus);
        workspaceTarget = null;
        workspaceClearance.clear();
        setPhase("evaluating_crafting_workspace", startedNanos);
    }

    public synchronized void startPlaceTable(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        boolean requirePreparedWorkspace
    ) {
        requireWorld(client);
        begin("place_crafting_table", planner, replay, bus);
        NativeCommandPrograms.PlacementProgram placement;
        try {
            String source = "starter pack place crafting table";
            if (requirePreparedWorkspace) {
                Vec3d aim = workspacePlacementAim(client).orElse(null);
                if (aim == null) {
                    fail(planner, replay, bus, "PREPARED_CRAFTING_WORKSPACE_CHANGED", startedNanos);
                    return;
                }
                placement = NativeCommandPrograms.currentEyeFloorPlacementProgram(
                    "crafting_table", source, workspaceTarget, aim, client.player.getEntityPos(),
                    client.player.getBlockPos().down()
                );
            } else {
                placement = NativeCommandPrograms.placeNearPlayer(client, "crafting_table", source);
            }
        } catch (RuntimeException error) {
            fail(planner, replay, bus, "CRAFTING_TABLE_PLACEMENT_NOT_GROUNDED:" + error.getMessage(), startedNanos);
            return;
        }
        workspaceTarget = placement.target();
        tableTarget = placement.target();
        tableRecoveryStance = null;
        actionTarget = placement.target();
        replay.load(placement.program());
        replay.start(bus);
        setPhase("placing_crafting_table", startedNanos);
    }

    public synchronized void startOpenTable(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus
    ) {
        requireWorld(client);
        begin("open_crafting_table", planner, replay, bus);
        if (client.currentScreen instanceof CraftingScreen) {
            succeed("crafting_table_screen_open", startedNanos);
            return;
        }
        if (!isBlock(client, tableTarget, "crafting_table")) {
            tableRecoveryStance = null;
            tableTarget = NativeTargeting.findBlockCandidates(
                client, Set.of("crafting_table"), 8, 6, 8, Set.of()
            ).stream().map(NativeTargeting.InteractionTarget::block).findFirst().orElse(null);
        }
        if (tableTarget == null) {
            fail(planner, replay, bus, "CRAFTING_TABLE_NOT_FOUND", startedNanos);
            return;
        }
        actionTarget = tableTarget;
        replay.load(NativeCommandPrograms.useBlock(tableTarget, "starter pack open crafting table"));
        replay.start(bus);
        setPhase("opening_crafting_table", startedNanos);
    }

    public synchronized void startRecoverTable(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        boolean requireBoundTable
    ) {
        requireWorld(client);
        begin("recover_crafting_table", planner, replay, bus);
        if (!requireBoundTable && !isBlock(client, tableTarget, "crafting_table")) {
            tableRecoveryStance = null;
            tableTarget = NativeTargeting.findBlockCandidates(
                client, Set.of("crafting_table"), 10, 8, 12, Set.of()
            ).stream().map(NativeTargeting.InteractionTarget::block).findFirst().orElse(null);
        }
        if (tableTarget == null) {
            fail(planner, replay, bus, "PLACED_CRAFTING_TABLE_NOT_FOUND", startedNanos);
            return;
        }
        inventoryBefore = countItem(client, "crafting_table");
        actionTarget = tableTarget;
        tableRecoveryReturnStarted = false;
        if (tableRecoveryStance != null && !hasTableRecoveryRay(client)) {
            approachTableRecoveryStance(planner, replay, bus, startedNanos);
        } else {
            beginTableBreak(client, replay, bus, startedNanos);
        }
    }

    public synchronized void startReturnSurface(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus
    ) {
        requireWorld(client);
        begin("return_to_dig_start", planner, replay, bus);
        if (digStartPosition == null) {
            fail(planner, replay, bus, "DIG_START_UNAVAILABLE", startedNanos);
            return;
        }
        digStartReturn = new DigStartReturn();
        planner.goToWithoutSprintJump(
            digStartPosition,
            MotorSource.AUTONOMOUS,
            ARRIVAL_RADIUS
        );
        conceptStatus = "UNSATISFIED";
        conceptSituation = "RETURN_TO_DIG_START";
        evidence = List.of("return to the recorded pre-descent coordinates; wait for three grounded ticks");
        setPhase("navigating_to_surface", startedNanos);
    }

    public synchronized void startVerify(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus, boolean requireFurnace
    ) {
        requireWorld(client);
        begin("verify_starter_pack", planner, replay, bus);
        List<String> missing = new ArrayList<>();
        requireCount(missing, "wooden_pickaxe", countItem(client, "wooden_pickaxe"), 1);
        requireCount(missing, "stone_pickaxe", countItem(client, "stone_pickaxe"), 1);
        requireCount(missing, "stone_axe", countItem(client, "stone_axe"), 1);
        requireCount(missing, "stone_shovel", countItem(client, "stone_shovel"), 1);
        requireCount(missing, "crafting_table", countItem(client, "crafting_table"), 1);
        requireCount(missing, "convertible_logs", countLogs(client), 3);
        requireCount(missing, "planks", countPlanks(client), 24);
        if (requireFurnace) requireCount(missing, "furnace", countItem(client, "furnace"), 1);
        if (missing.isEmpty()) {
            conceptStatus = "SATISFIED";
            conceptSituation = "STARTER_PACK_COMPLETE";
            evidence = List.of("all strict inventory postconditions are present");
            succeed("starter_pack_complete", startedNanos);
        } else {
            blockers = List.copyOf(missing);
            fail(planner, replay, bus, "STARTER_PACK_INCOMPLETE:" + String.join(",", missing), startedNanos);
        }
    }

    public synchronized void tick(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) {
            fail(planner, replay, bus, "BODY_NOT_IN_WORLD", nowNanos);
            return;
        }
        if (nowNanos - startedNanos > TASK_TIMEOUT) {
            if ("dig_down_until_stoneish".equals(operation)) {
                skillOutcome = "BLOCKED";
                blockers = List.of("skill_total_timeout");
                fail(planner, replay, bus, skillOutcome, nowNanos);
            } else {
                fail(planner, replay, bus, "STARTER_PACK_NODE_TIMEOUT", nowNanos);
            }
            return;
        }
        switch (phase) {
            case "dig_down_align", "dig_down_observe", "dig_down_break", "dig_down_settle" ->
                tickDigDown(client, planner, replay, bus, nowNanos);
            case "navigating_to_surface", "settling_at_dig_start" ->
                monitorNavigation(client, planner, replay, bus, nowNanos);
            case "evaluating_crafting_workspace" -> evaluateWorkspace(client, planner, replay, bus, nowNanos);
            case "clearing_crafting_workspace" -> monitorWorkspaceClearance(client, planner, replay, bus, nowNanos);
            case "placing_crafting_table" -> monitorTablePlacement(client, planner, replay, bus, nowNanos);
            case "opening_crafting_table" -> monitorTableOpening(client, planner, replay, bus, nowNanos);
            case "approaching_crafting_table_recovery", "breaking_crafting_table", "collecting_crafting_table" ->
                monitorTableRecovery(client, planner, replay, bus, nowNanos);
            default -> fail(planner, replay, bus, "INVALID_STARTER_PACK_PHASE", nowNanos);
        }
    }

    private void tickDigDown(
        MinecraftClient client, PlannerPort planner, MotorProgramReplay replay, MotorIntentBus bus, long nowNanos
    ) {
        digDown.tick(new DigDownUntilStoneish.Port() {
            public BlockPos feet() { return client.player.getBlockPos(); }
            public boolean grounded() { return client.player.isOnGround(); }
            public void recordInitialLanding(BlockPos feet) {
                surfaceAnchor = feet;
                digStartPosition = client.player.getEntityPos();
                digAlignment.cancel(bus, "dig_start_landing");
                digAlignmentStarted = false;
            }
            public boolean immersed() {
                return client.player.isTouchingWater() || client.player.isInLava();
            }
            public boolean isAligned(BlockPos column) {
                return NativeAlignTask.isAligned(client);
            }
            public boolean align(BlockPos column) {
                if (!digAlignmentStarted) {
                    digAlignment.start(client);
                    digAlignmentStarted = true;
                }
                digAlignment.tick(client, bus, nowNanos);
                return "succeeded".equals(digAlignment.status().get("state").getAsString());
            }
            public DigDownUntilStoneish.Cell observe(BlockPos position) {
                if (!client.world.isChunkLoaded(position.getX() >> 4, position.getZ() >> 4)) {
                    return new DigDownUntilStoneish.Cell("unloaded", false, true, false);
                }
                BlockState block = client.world.getBlockState(position);
                return new DigDownUntilStoneish.Cell(
                    Registries.BLOCK.getId(block.getBlock()).getPath(),
                    !block.getFluidState().isEmpty(),
                    !block.getCollisionShape(client.world, position).isEmpty(),
                    block.getHardness(client.world, position) >= 0.0F
                );
            }
            public void attackDown(BlockPos target) {
                if (client.currentScreen != null) { release(); return; }
                // The shared raw motor does not veto plants such as leaf litter.
                // Material classification and stopping stay in the outer supervisor.
                if (beginDigDownMotor(digMotor, () -> digDown.outcome() == DigDownUntilStoneish.Outcome.RUNNING
                    && digDown.phase() == DigDownUntilStoneish.Phase.BREAK)) digMotor.tick(client, bus);
            }
            public void release() {
                digMotor.cancel(bus, "stoneish_supervisor_released");
                bus.release(MotorSource.AUTONOMOUS);
            }
            public boolean overlapsColumnEdge(BlockPos column) {
                var bounds = client.player.getBoundingBox();
                return bounds.minX < column.getX() || bounds.maxX > column.getX() + 1
                    || bounds.minZ < column.getZ() || bounds.maxZ > column.getZ() + 1;
            }
            public void fixInitialFall(BlockPos hole) {
                if (client.currentScreen != null) { release(); return; }
                double dx = hole.getX() + 0.5 - client.player.getX();
                double dz = hole.getZ() + 0.5 - client.player.getZ();
                double error = NativeLookController.shortestYawError(
                    Math.toDegrees(Math.atan2(-dx, dz)), client.player.getYaw());
                // Walk into this one hole; no attack, jump, sprint, or edge-protecting sneak.
                boolean move = Math.hypot(dx, dz) > 0.08 && Math.abs(error) <= 10.0;
                bus.submit(MotorSource.AUTONOMOUS, new MotorSnapshot(
                    move, false, false, false, false, false, false,
                    false, false, -1, NativeLookController.yawCounts(client, error), 0
                ), nowNanos);
            }
        }, nowNanos);
        probeDepth = digDown.depth();
        actionTarget = digDown.target();
        evidence = List.of(digDown.detail());
        if ("failed".equals(digMotor.status().get("state").getAsString())) {
            skillOutcome = "BLOCKED";
            blockers = List.of(digMotor.status().get("reason").getAsString());
            fail(planner, replay, bus, "DIGDOWN_MOTOR_FAILED:" + blockers.getFirst(), nowNanos);
            return;
        }
        skillOutcome = digDown.outcome().name();
        conceptSituation = skillOutcome;
        if (digDown.outcome() == DigDownUntilStoneish.Outcome.FOUND_STONE) {
            stoneTarget = actionTarget;
            stoneStance = client.player.getBlockPos().toImmutable();
            conceptStatus = "SATISFIED";
            succeed("FOUND_STONE", nowNanos);
        } else if (digDown.outcome() != DigDownUntilStoneish.Outcome.RUNNING) {
            conceptStatus = "UNSATISFIED";
            blockers = List.of(digDown.detail());
            fail(planner, replay, bus, skillOutcome, nowNanos);
        } else {
            conceptStatus = "UNSATISFIED";
            String next = "dig_down_" + digDown.phase().name().toLowerCase(java.util.Locale.ROOT);
            if (!next.equals(phase)) setPhase(next, nowNanos);
        }
    }

    private void monitorNavigation(
        MinecraftClient client, PlannerPort planner, MotorProgramReplay replay, MotorIntentBus bus, long nowNanos
    ) {
        String plannerState = plannerState(planner);
        if ("succeeded".equals(plannerState) || "settling_at_dig_start".equals(phase)) {
            if (!"settling_at_dig_start".equals(phase)) setPhase("settling_at_dig_start", nowNanos);
            planner.cancel("starter_pack_navigation_complete");
            bus.release(MotorSource.AUTONOMOUS);
            if (digStartReturn.observe(digStartPosition,
                new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ()), client.player.isOnGround())) {
                conceptStatus = "SATISFIED";
                conceptSituation = "AT_DIG_START";
                evidence = List.of("player is grounded at the recorded dig-start coordinates");
                succeed("dig_start_reached", nowNanos);
            } else if (nowNanos - phaseStartedNanos > Duration.ofSeconds(3).toNanos()) {
                fail(planner, replay, bus, "DIG_START_NOT_REACHED_AFTER_SETTLING", nowNanos);
            }
        } else if ("failed".equals(plannerState) || "cancelled".equals(plannerState)
            || nowNanos - phaseStartedNanos > ACTION_TIMEOUT) {
            fail(planner, replay, bus, "STARTER_NAVIGATION_FAILED:" + plannerState, nowNanos);
        }
    }

    private void evaluateWorkspace(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (!client.player.isOnGround()) return;
        NativeCommandPrograms.PlacementProgram placement = null;
        try {
            placement = NativeCommandPrograms.placeNearPlayer(
                client, "crafting_table", "starter pack inspect crafting workspace"
            );
        } catch (IllegalStateException unavailable) {
            // Try the starter's local clearance fallback when no placement plan was found.
        }
        if (placement != null) {
            workspaceTarget = placement.target();
            var clearance = placement.clearanceProgram();
            if (clearance.isPresent()) {
                replay.load(clearance.get());
                replay.start(bus);
                setPhase("clearing_crafting_workspace", nowNanos);
                return;
            }
            conceptStatus = "SATISFIED";
            conceptSituation = "CRAFTING_WORKSPACE_AVAILABLE";
            evidence = List.of("an air cell, clear head cell, solid support, and interaction stance are grounded");
            succeed("crafting_workspace_available", nowNanos);
            return;
        }
        if (workspaceClearance.isEmpty()) {
            workspaceClearance.addAll(findWorkspaceClearance(client));
        }
        if (workspaceClearance.isEmpty()) {
            fail(planner, replay, bus, "NO_LOCAL_CRAFTING_WORKSPACE", nowNanos);
            return;
        }
        beginWorkspaceClearance(client, replay, bus, nowNanos);
    }

    private void beginWorkspaceClearance(
        MinecraftClient client,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        actionTarget = workspaceClearance.removeFirst();
        NativeTargeting.InteractionStance stance = new NativeTargeting.InteractionStance(
            client.player.getBlockPos().toImmutable(), actionTarget, Vec3d.ofCenter(actionTarget)
        );
        replay.load(NativeCommandPrograms.breakBlock(
            actionTarget, stance, false, "starter pack reveal crafting workspace"
        ));
        replay.start(bus);
        setPhase("clearing_crafting_workspace", nowNanos);
    }

    private void monitorWorkspaceClearance(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String replayState = replayState(replay);
        if ("succeeded".equals(replayState)) {
            if (workspaceClearance.isEmpty()) setPhase("evaluating_crafting_workspace", nowNanos);
            else beginWorkspaceClearance(client, replay, bus, nowNanos);
        } else if (terminalFailure(replayState) || nowNanos - phaseStartedNanos > ACTION_TIMEOUT) {
            fail(planner, replay, bus, "CRAFTING_WORKSPACE_CLEARANCE_FAILED:" + replayReason(replay), nowNanos);
        }
    }

    private void monitorTablePlacement(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String replayState = replayState(replay);
        if ("succeeded".equals(replayState) && isBlock(client, tableTarget, "crafting_table")) {
            if (hasTableRecoveryRay(client)) tableRecoveryStance = client.player.getBlockPos().toImmutable();
            succeed("crafting_table_placed", nowNanos);
        } else if (terminalFailure(replayState) || nowNanos - phaseStartedNanos > ACTION_TIMEOUT) {
            fail(planner, replay, bus, "CRAFTING_TABLE_PLACEMENT_FAILED:" + replayReason(replay), nowNanos);
        }
    }

    private void monitorTableOpening(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (client.currentScreen instanceof CraftingScreen) {
            replay.cancel(bus, planner, "starter_crafting_table_screen_opened");
            if (hasTableRecoveryRay(client)) tableRecoveryStance = client.player.getBlockPos().toImmutable();
            succeed("crafting_table_screen_open", nowNanos);
        } else {
            String replayState = replayState(replay);
            if (terminalFailure(replayState) || nowNanos - phaseStartedNanos > ACTION_TIMEOUT) {
                fail(planner, replay, bus, "CRAFTING_TABLE_OPEN_FAILED:" + replayReason(replay), nowNanos);
            }
        }
    }

    private boolean hasTableRecoveryRay(MinecraftClient client) {
        return client.player.isOnGround() && isBlock(client, tableTarget, "crafting_table")
            && NativeTargeting.findVisibleAimPointFromCurrentEye(client, tableTarget, null, null).isPresent();
    }

    private void approachTableRecoveryStance(
        PlannerPort planner, MotorProgramReplay replay, MotorIntentBus bus, long nowNanos
    ) {
        replay.cancel(bus, planner, "returning_to_crafting_table");
        planner.goToPreserving(Vec3d.ofBottomCenter(tableRecoveryStance), MotorSource.AUTONOMOUS, 0.35, Set.of(tableTarget));
        tableRecoveryReturnStarted = true;
        setPhase("approaching_crafting_table_recovery", nowNanos);
    }

    private void beginTableBreak(MinecraftClient client, MotorProgramReplay replay, MotorIntentBus bus, long nowNanos) {
        String description = "starter pack recover crafting table";
        var aim = NativeTargeting.findVisibleAimPointFromCurrentEye(client, tableTarget, null, null);
        replay.load(aim.map(point -> NativeCommandPrograms.breakBlockFromCurrentPosition(tableTarget, point, description))
            .orElseGet(() -> NativeCommandPrograms.breakBlock(tableTarget, description)));
        replay.start(bus);
        setPhase("breaking_crafting_table", nowNanos);
    }

    private void monitorTableRecovery(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (countItem(client, "crafting_table") > inventoryBefore) {
            planner.cancel("crafting_table_pickup_confirmed");
            bus.release(MotorSource.AUTONOMOUS);
            tableTarget = null;
            tableRecoveryStance = null;
            succeed("crafting_table_recovered", nowNanos);
            return;
        }
        if ("approaching_crafting_table_recovery".equals(phase)) {
            String route = plannerState(planner);
            if ("succeeded".equals(route) && client.player.isOnGround()) {
                planner.cancel("crafting_table_recovery_arrived");
                if (isBlock(client, tableTarget, "crafting_table")) beginTableBreak(client, replay, bus, nowNanos);
                else fail(planner, replay, bus, "PLACED_CRAFTING_TABLE_NOT_FOUND", nowNanos);
            } else if ("failed".equals(route) || "cancelled".equals(route)) {
                fail(planner, replay, bus, "CRAFTING_TABLE_RETURN_FAILED:" + route, nowNanos);
            }
            return;
        }
        if ("breaking_crafting_table".equals(phase)) {
            String replayState = replayState(replay);
            if ("succeeded".equals(replayState)) {
                planner.cancel("locating_crafting_table_drop");
                pickupNavigationStarted = false;
                setPhase("collecting_crafting_table", nowNanos);
            } else if (terminalFailure(replayState) && tableRecoveryStance != null && !tableRecoveryReturnStarted
                && !tableRecoveryStance.equals(client.player.getBlockPos())) {
                approachTableRecoveryStance(planner, replay, bus, nowNanos);
            } else if (terminalFailure(replayState) || nowNanos - phaseStartedNanos > ACTION_TIMEOUT) {
                fail(planner, replay, bus, "CRAFTING_TABLE_BREAK_FAILED:" + replayReason(replay), nowNanos);
            }
            return;
        }
        if (nowNanos - phaseStartedNanos > PICKUP_TIMEOUT) {
            fail(planner, replay, bus, "CRAFTING_TABLE_PICKUP_NOT_CONFIRMED", nowNanos);
            return;
        }
        String routeState = plannerState(planner);
        if (pickupNavigationStarted && !"failed".equals(routeState)
            && !"cancelled".equals(routeState) && !"succeeded".equals(routeState)) return;
        pickupNavigationStarted = false;
        var drop = client.world.getEntitiesByClass(net.minecraft.entity.ItemEntity.class,
            new net.minecraft.util.math.Box(actionTarget).expand(8, 16, 8),
            item -> !item.isRemoved() && item.getStack().isOf(net.minecraft.item.Items.CRAFTING_TABLE))
            .stream().min(java.util.Comparator.comparingDouble(item -> item.squaredDistanceTo(Vec3d.ofCenter(actionTarget))));
        if (tablePickupRecovery.tick(client, drop.orElse(null), planner, bus, nowNanos)) return;
        var pickup = drop.isPresent()
            ? NativeTargeting.findPlannerReachablePickupStance(client, planner, drop.get().getEntityPos(), true)
            : NativeTargeting.findPlannerReachableFallenDropStance(client, planner, actionTarget, 12);
        if (planner.planningPending() || pickup.isEmpty()) return;
        BlockPos itemVoxel = drop.isPresent() ? BlockPos.ofFloored(drop.get().getEntityPos()) : actionTarget;
        tablePickupRecovery.reset();
        planner.goToPreserving(Vec3d.ofBottomCenter(pickup.get()), MotorSource.AUTONOMOUS, 0.35, Set.of(itemVoxel));
        pickupNavigationStarted = true;
    }

    private List<BlockPos> findWorkspaceClearance(MinecraftClient client) {
        BlockPos feet = client.player.getBlockPos();
        for (Direction direction : List.of(Direction.NORTH, Direction.SOUTH, Direction.EAST, Direction.WEST)) {
            BlockPos base = feet.offset(direction);
            BlockPos head = base.up();
            if (client.world.getBlockState(base.down()).getCollisionShape(client.world, base.down()).isEmpty()) continue;
            if (!client.world.getFluidState(base).isEmpty() || !client.world.getFluidState(head).isEmpty()) continue;
            if (!clearableWorkspaceBlock(client, base) || !clearableWorkspaceBlock(client, head)) continue;
            List<BlockPos> result = new ArrayList<>();
            if (!client.world.getBlockState(head).isAir()) result.add(head.toImmutable());
            if (!client.world.getBlockState(base).isAir()) result.add(base.toImmutable());
            if (!result.isEmpty()) {
                workspaceTarget = base.toImmutable();
                return result;
            }
        }
        return List.of();
    }

    /** Invoke the shared primitive without changing its keys, aiming, tools or hit policy. */
    static boolean beginDigDownMotor(NativeDigDownTask motor, java.util.function.BooleanSupplier keepDigging) {
        String current = motor.status().get("state").getAsString();
        if ("failed".equals(current)) return false;
        if (!"running".equals(current)) motor.startWhile(keepDigging);
        return true;
    }

    private void begin(String requestedOperation, PlannerPort planner, MotorProgramReplay replay, MotorIntentBus bus) {
        digMotor.cancel(bus, "starter_pack_node_started");
        digMotor = new NativeDigDownTask();
        tablePickupRecovery.reset();
        digAlignment.cancel(bus, "starter_pack_node_started");
        planner.cancel("starter_pack_node_started");
        replay.cancel(bus, planner, "starter_pack_node_started");
        bus.release(MotorSource.AUTONOMOUS);
        state = "running";
        phase = "starting";
        reason = "";
        operation = requestedOperation;
        skillOutcome = "";
        conceptStatus = "UNKNOWN";
        conceptSituation = "INSUFFICIENT_OBSERVATION";
        evidence = List.of();
        blockers = List.of();
        actionTarget = null;
        inventoryBefore = 0;
        pickupNavigationStarted = false;
        startedNanos = System.nanoTime();
        phaseStartedNanos = startedNanos;
        statusChanged = true;
    }

    public synchronized void cancel(
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        String why
    ) {
        if (!"running".equals(state)) return;
        digMotor.cancel(bus, why);
        digAlignment.cancel(bus, why);
        planner.cancel(why);
        replay.cancel(bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "interrupted";
        reason = why;
        setPhase("interrupted", System.nanoTime());
    }

    private void succeed(String why, long nowNanos) {
        state = "succeeded";
        reason = why;
        setPhase("succeeded", nowNanos);
    }

    private void fail(
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        String why,
        long nowNanos
    ) {
        digMotor.cancel(bus, why);
        digAlignment.cancel(bus, why);
        planner.cancel(why);
        replay.cancel(bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "failed";
        reason = why;
        setPhase("failed", nowNanos);
    }

    private void setPhase(String next, long nowNanos) {
        phase = next;
        phaseStartedNanos = nowNanos;
        statusChanged = true;
        LOGGER.info(
            "starter_pack state={} operation={} phase={} concept={}/{} probe_depth={} target={} reason={}",
            state, operation, phase, conceptStatus, conceptSituation, probeDepth, actionTarget, reason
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
        result.addProperty("task", "starter_pack");
        result.addProperty("state", state);
        result.addProperty("phase", phase);
        result.addProperty("reason", reason);
        result.addProperty("operation", operation);
        result.addProperty("concept_status", conceptStatus);
        result.addProperty("concept_situation", conceptSituation);
        result.addProperty("probe_depth", probeDepth);
        if (!skillOutcome.isEmpty()) result.addProperty("outcome", skillOutcome);
        if ("dig_down_until_stoneish".equals(operation) && digDown != null) {
            result.addProperty("primitive_motor", "digdown");
            result.add("digdown_motor", digMotor.status());
            result.addProperty("max_depth", digDown.maxDepth());
            result.addProperty("skill_detail", digDown.detail());
        }
        if (surfaceAnchor != null) result.add("surface_anchor", coordinate(surfaceAnchor));
        if (digStartPosition != null) {
            JsonObject start = new JsonObject();
            start.addProperty("x", digStartPosition.x);
            start.addProperty("y", digStartPosition.y);
            start.addProperty("z", digStartPosition.z);
            result.add("dig_start_position", start);
        }
        if (stoneTarget != null) result.add("stone_target", coordinate(stoneTarget));
        if (stoneStance != null) result.add("stone_stance", coordinate(stoneStance));
        if (workspaceTarget != null) result.add("workspace_target", coordinate(workspaceTarget));
        if (tableTarget != null) result.add("table_target", coordinate(tableTarget));
        JsonArray evidenceJson = new JsonArray();
        evidence.forEach(evidenceJson::add);
        result.add("evidence", evidenceJson);
        JsonArray blockersJson = new JsonArray();
        blockers.forEach(blockersJson::add);
        result.add("blockers", blockersJson);
        return result;
    }

    public synchronized JsonObject needEvidence(MinecraftClient client) {
        JsonObject result = new JsonObject();
        if (client.player == null || client.world == null) return result;
        boolean tablePresent = tableTarget != null && client.world.isChunkLoaded(tableTarget)
            && isBlock(client, tableTarget, "crafting_table");
        result.addProperty("bound_table_present", tablePresent);
        result.addProperty("bound_table_nearby", tablePresent
            && client.player.squaredDistanceTo(Vec3d.ofCenter(tableTarget)) <= 25);
        result.addProperty("workspace_available", "ensure_crafting_workspace".equals(operation)
            && "succeeded".equals(state) && workspacePlacementAim(client).isPresent());
        if (stoneStance != null) {
            result.addProperty("at_stone_worksite", client.player.isOnGround()
                && client.player.squaredDistanceTo(Vec3d.ofCenter(stoneStance)) <= 16);
        }
        return result;
    }

    private Optional<Vec3d> workspacePlacementAim(MinecraftClient client) {
        if (workspaceTarget == null || !client.player.isOnGround()) return Optional.empty();
        return NativeCommandPrograms.clearFloorPlacementAim(client, workspaceTarget);
    }

    private static boolean breakable(MinecraftClient client, BlockPos position) {
        BlockState state = client.world.getBlockState(position);
        return state.getHardness(client.world, position) >= 0.0F && state.getFluidState().isEmpty();
    }

    private static boolean clearableWorkspaceBlock(MinecraftClient client, BlockPos position) {
        BlockState state = client.world.getBlockState(position);
        if (state.isAir()) return true;
        String name = Registries.BLOCK.getId(state.getBlock()).getPath();
        return StarterStoneConcept.isProbeMaterial(name, !state.getFluidState().isEmpty())
            && breakable(client, position);
    }

    private static boolean isBlock(MinecraftClient client, BlockPos position, String expected) {
        return position != null && client.world != null
            && Registries.BLOCK.getId(client.world.getBlockState(position).getBlock()).getPath().equals(expected);
    }

    private static String replayState(MotorProgramReplay replay) {
        JsonObject status = replay.status();
        return status.has("state") ? status.get("state").getAsString() : "unknown";
    }

    private static String replayReason(MotorProgramReplay replay) {
        JsonObject status = replay.status();
        return status.has("reason") ? status.get("reason").getAsString() : "unknown";
    }

    private static String plannerState(PlannerPort planner) {
        JsonObject status = planner.status();
        return status.has("state") ? status.get("state").getAsString() : "unknown";
    }

    private static boolean terminalFailure(String state) {
        return "failed".equals(state) || "interrupted".equals(state);
    }

    private static int countItem(MinecraftClient client, String expected) {
        int count = 0;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (!stack.isEmpty() && Registries.ITEM.getId(stack.getItem()).getPath().equals(expected)) {
                count += stack.getCount();
            }
        }
        return count;
    }

    private static int countLogs(MinecraftClient client) {
        int count = 0;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (!stack.isEmpty() && stack.isIn(ItemTags.LOGS)) count += stack.getCount();
        }
        return count;
    }

    private static int countPlanks(MinecraftClient client) {
        int count = 0;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty()) continue;
            String item = Registries.ITEM.getId(stack.getItem()).getPath();
            if (item.endsWith("_planks")) count += stack.getCount();
        }
        return count;
    }

    private static void requireCount(List<String> missing, String item, int observed, int required) {
        if (observed < required) missing.add(item + "=" + observed + "/" + required);
    }

    private static void requireWorld(MinecraftClient client) {
        if (client.player == null || client.world == null) {
            throw new IllegalStateException("BODY_NOT_IN_WORLD");
        }
    }

    private static JsonObject coordinate(BlockPos position) {
        JsonObject result = new JsonObject();
        result.addProperty("x", position.getX());
        result.addProperty("y", position.getY());
        result.addProperty("z", position.getZ());
        return result;
    }
}
