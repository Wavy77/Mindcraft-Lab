package com.wavy.andynative;

import com.google.gson.JsonObject;
import com.wavy.andynative.config.AndyConfig;
import com.wavy.andynative.control.MotorExecutor;
import com.wavy.andynative.control.DigDownSignalGate;
import com.wavy.andynative.control.HeldMotorAction;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.NativeInventoryAutomation;
import com.wavy.andynative.control.NativeWaterSafetyController;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.TeleoperationOwnership;
import com.wavy.andynative.hud.MotorHudState;
import com.wavy.andynative.hud.MotorHudStateProvider;
import com.wavy.andynative.ipc.InboundCommand;
import com.wavy.andynative.ipc.LocalIpcServer;
import com.wavy.andynative.record.MotorEpisodeRecorder;
import com.wavy.andynative.record.KeystrokeHistoryLogger;
import com.wavy.andynative.record.MotionTrajectoryLogger;
import com.wavy.andynative.record.PathPlanLogger;
import com.wavy.andynative.record.RouteFunctionLogger;
import com.wavy.andynative.record.RankingDecisionLogger;
import com.wavy.andynative.planner.NativeMotorPlanner;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.planner.ScaffoldMaterialService;
import com.wavy.andynative.perception.RaycastPerceptionBuffer;
import com.wavy.andynative.replay.MotorProgramReplay;
import com.wavy.andynative.task.NativeWoodCollector;
import com.wavy.andynative.task.NativeBlockCollector;
import com.wavy.andynative.task.NativeBlockApproachTask;
import com.wavy.andynative.task.NativeCommandPrograms;
import com.wavy.andynative.task.NativeCraftingTask;
import com.wavy.andynative.task.NativeSmeltingTask;
import com.wavy.andynative.task.NativeUseOnTask;
import com.wavy.andynative.task.NativePortalAnchorTask;
import com.wavy.andynative.task.NativePortalSupportTask;
import com.wavy.andynative.task.NativeStarterPackTask;
import com.wavy.andynative.task.NativeDigDownTask;
import com.wavy.andynative.task.NativeDigUpTask;
import com.wavy.andynative.task.NativeDigSideTask;
import com.wavy.andynative.task.NativeTowerUpTask;
import com.wavy.andynative.task.NativeMineUpTask;
import com.wavy.andynative.task.NativeAdaptiveTowerUpTask;
import java.io.Closeable;
import java.io.IOException;
import java.nio.file.Path;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.GameMenuScreen;
import net.minecraft.client.gui.screen.DeathScreen;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.text.Text;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class BodyRuntime implements Closeable, MotorHudStateProvider {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/body");
    private static final long DIG_DOWN_REMOTE_LEASE_NANOS = 750_000_000L;

    private final LocalIpcServer server;
    private final AndyConfig config;
    private final MotorIntentBus bus = new MotorIntentBus();
    private final TeleoperationOwnership teleoperation = new TeleoperationOwnership();
    private final MotorEpisodeRecorder recorder = new MotorEpisodeRecorder();
    private final KeystrokeHistoryLogger keystrokeHistory;
    private final MotionTrajectoryLogger motionTrajectory;
    private final RankingDecisionLogger rankingDecisions;
    private final PathPlanLogger pathPlans;
    private final RouteFunctionLogger routeFunctions;
    private final MotorExecutor executor;
    private final NativeWaterSafetyController waterSafety;
    private final PlannerPort planner;
    private final NativeInventoryAutomation placementInventory =
        new NativeInventoryAutomation("placement_owner");
    private final ScaffoldMaterialService scaffoldMaterials = new ScaffoldMaterialService();
    private final MotorProgramReplay replay;
    private final NativeWoodCollector woodCollector = new NativeWoodCollector();
    private final NativeBlockCollector blockCollector;
    private final NativeBlockApproachTask blockApproach = new NativeBlockApproachTask();
    private final NativeCraftingTask craftingTask = new NativeCraftingTask();
    private final NativeSmeltingTask smeltingTask = new NativeSmeltingTask();
    private final NativeUseOnTask useOnTask;
    private final NativePortalAnchorTask portalAnchorTask = new NativePortalAnchorTask();
    private final NativePortalSupportTask portalSupportTask = new NativePortalSupportTask();
    private final NativeStarterPackTask starterPackTask = new NativeStarterPackTask();
    private final NativeDigDownTask digDownTask = new NativeDigDownTask();
    private final NativeDigUpTask digUpTask = new NativeDigUpTask();
    private final NativeDigSideTask digSideTask = new NativeDigSideTask();
    private final NativeTowerUpTask towerUpTask = new NativeTowerUpTask();
    private final NativeMineUpTask mineUpTask = new NativeMineUpTask();
    private final NativeAdaptiveTowerUpTask adaptiveTowerUpTask;
    private final com.wavy.andynative.perception.SelfVelocitySensation selfVelocity;
    private final DigDownSignalGate digDownSignal = new DigDownSignalGate(DIG_DOWN_REMOTE_LEASE_NANOS);
    private HeldMotorAction activeHeldMotorAction = HeldMotorAction.NONE;
    private final RaycastPerceptionBuffer raycastPerception = new RaycastPerceptionBuffer();
    private final com.wavy.andynative.perception.LocalEnvironmentPerception environmentPerception =
        new com.wavy.andynative.perception.LocalEnvironmentPerception();
    private final com.wavy.andynative.conceptgrow.ConceptGrowSession conceptGrow;
    private final com.wavy.andynative.conceptgrow.ConceptApproachTrial conceptApproachTrial;
    private long clientTick;
    private long previousTickNanos;
    private double directMouseDx;
    private double directMouseDy;
    private boolean backgroundInputConfigured;
    private volatile boolean motorHudVisible;
    private static final long STALE_LIVE_INPUT_NANOS = 1_000_000_000L;

    public BodyRuntime(AndyConfig config) throws IOException {
        this.config = config;
        this.motorHudVisible = config.showMotorHud();
        this.server = new LocalIpcServer(config.socketPath(), config.readOrCreateSharedSecret());
        this.server.start();
        this.selfVelocity = new com.wavy.andynative.perception.SelfVelocitySensation(this::publishSelfVelocity);
        this.adaptiveTowerUpTask = new NativeAdaptiveTowerUpTask(config.keystrokeLogDirectory(), selfVelocity);
        this.keystrokeHistory = new KeystrokeHistoryLogger(config.keystrokeLogDirectory());
        this.motionTrajectory = new MotionTrajectoryLogger(config.motionTrajectoryLogDirectory());
        this.rankingDecisions = new RankingDecisionLogger(config.rankingLogDirectory());
        this.pathPlans = new PathPlanLogger(config.pathPlanLogDirectory());
        this.routeFunctions = new RouteFunctionLogger(config.functionLogDirectory());
        this.planner = new NativeMotorPlanner(
            config.motorSkillMemoryPath(),
            pathPlans,
            scaffoldMaterials,
            placementInventory,
            routeFunctions
        );
        this.replay = new MotorProgramReplay(scaffoldMaterials, placementInventory);
        this.waterSafety = new NativeWaterSafetyController(
            new NativeMotorPlanner(config.motorSkillMemoryPath(), pathPlans,
                new ScaffoldMaterialService(), new NativeInventoryAutomation("route_planner"), routeFunctions),
            rankingDecisions
        );
        this.blockCollector = new NativeBlockCollector(rankingDecisions);
        this.useOnTask = new NativeUseOnTask(rankingDecisions);
        this.executor = new MotorExecutor(bus, recorder, keystrokeHistory);
        this.conceptGrow = new com.wavy.andynative.conceptgrow.ConceptGrowSession(
            config.pathPlanLogDirectory(), preview -> server.broadcast("planner.conceptgrow", preview));
        this.conceptApproachTrial = new com.wavy.andynative.conceptgrow.ConceptApproachTrial(
            planner, bus, config.pathPlanLogDirectory(), preview -> server.broadcast("planner.conceptgrow", preview),
            () -> "running".equals(useOnTask.status().get("state").getAsString())
                ? "water:" + useOnTask.status().get("phase").getAsString()
                : blockCollector.status().get("phase").getAsString());
    }

    public void startTick(MinecraftClient client) {
        configureBackgroundBody(client);
        dismissUnfocusedPauseScreen(client);
        clientTick++;
        com.wavy.andynative.planner.PlanningBudget.beginTick();
        InboundCommand command;
        while ((command = server.poll()) != null) {
            process(client, command);
        }
        long nowNanos = System.nanoTime();
        long elapsedNanos = previousTickNanos == 0L ? 0L : Math.max(0L, nowNanos - previousTickNanos);
        previousTickNanos = nowNanos;
        if (!teleoperation.isLocal()) {
            // Resource travel owns the same breathing policy as underwater interaction.
            // Establish it before emergency safety decides whether to interrupt this tick.
            blockCollector.prepareTravelBreathing(client);
            // Emergency breathing permits work by default, including replay and future tasks.
            // Individual managed retreats remain owned by their resource task.
            waterSafety.tick(client, bus, nowNanos);
            blockCollector.observeWaterSafety(waterSafety.active());
            if (waterSafety.active()) {
                woodCollector.pauseForSafety(elapsedNanos);
                blockCollector.pauseForSafety(elapsedNanos);
                blockApproach.pauseForSafety(elapsedNanos);
                craftingTask.pauseForSafety(elapsedNanos);
                smeltingTask.pauseForSafety(elapsedNanos);
                useOnTask.pauseForSafety(elapsedNanos);
                starterPackTask.pauseForSafety(elapsedNanos);
                replay.pauseForSafety(elapsedNanos);
                planner.pauseForSafety(elapsedNanos);
                conceptApproachTrial.pauseForSafety(elapsedNanos);
                if (client.currentScreen instanceof net.minecraft.client.gui.screen.ingame.HandledScreen<?> screen) {
                    com.wavy.andynative.control.NativeGuiInput.pressEscape(screen);
                }
            } else {
            // Only one symbolic BODY task owns motion at a time. Give that
            // task a fresh cooperative planning slice after safety has yielded
            // instead of charging it for command ingestion and safety checks.
            com.wavy.andynative.planner.PlanningBudget.beginTick();
            woodCollector.tick(client, planner, bus, nowNanos);
            blockCollector.tick(client, conceptApproachTrial.planner(), replay, bus, nowNanos);
            blockApproach.tick(client, planner, bus, nowNanos);
            craftingTask.tick(client, planner, replay, bus, nowNanos);
            smeltingTask.tick(client, planner, replay, bus, nowNanos);
            useOnTask.tick(client, conceptApproachTrial.planner(), replay, bus, nowNanos);
            portalAnchorTask.tick(client);
            portalSupportTask.tick(client, planner, bus);
            starterPackTask.tick(client, planner, replay, bus, nowNanos);
            digDownTask.tick(client, bus);
            digUpTask.tick(client, bus);
            digSideTask.tick(client, bus);
            towerUpTask.tick(client, bus);
            mineUpTask.tick(client, bus);
            adaptiveTowerUpTask.tick(client, bus, clientTick);
            replay.tick(client, bus, planner, nowNanos);
            planner.tick(client, bus, nowNanos);
            conceptApproachTrial.tick(client, nowNanos);
            if (conceptApproachTrial.failed()) {
                blockCollector.cancel(planner, replay, bus, "concept_approach_failed:" + conceptApproachTrial.reason());
                useOnTask.cancel(client, planner, replay, bus, "concept_approach_failed:" + conceptApproachTrial.reason());
                conceptApproachTrial.reset("concept_approach_failed");
            } else if (conceptApproachTrial.enabled()
                && !"running".equals(blockCollector.status().get("state").getAsString())
                && !"running".equals(useOnTask.status().get("state").getAsString())) {
                conceptApproachTrial.reset("collection_ended");
            }
            }
        }
        if (woodCollector.consumeStatusChanged()) {
            server.broadcast("task.status", woodCollector.status());
        }
        if (blockCollector.consumeStatusChanged()) {
            server.broadcast("task.status", blockCollector.status());
        }
        if (blockApproach.consumeStatusChanged()) {
            server.broadcast("task.status", blockApproach.status());
        }
        if (craftingTask.consumeStatusChanged()) {
            server.broadcast("task.status", craftingTask.status());
        }
        if (smeltingTask.consumeStatusChanged()) {
            server.broadcast("task.status", smeltingTask.status());
        }
        if (useOnTask.consumeStatusChanged()) {
            server.broadcast("task.status", useOnTask.status());
        }
        if (portalAnchorTask.consumeStatusChanged()) {
            server.broadcast("task.status", portalAnchorTask.status());
        }
        if (portalSupportTask.consumeStatusChanged()) {
            server.broadcast("task.status", portalSupportTask.status());
        }
        if (starterPackTask.consumeStatusChanged()) {
            server.broadcast("task.status", starterPackTask.status());
        }
        if (digDownTask.consumeStatusChanged()) {
            server.broadcast("task.status", digDownTask.status());
        }
        if (digUpTask.consumeStatusChanged()) server.broadcast("task.status", digUpTask.status());
        if (digSideTask.consumeStatusChanged()) server.broadcast("task.status", digSideTask.status());
        if (towerUpTask.consumeStatusChanged()) server.broadcast("task.status", towerUpTask.status());
        if (mineUpTask.consumeStatusChanged()) server.broadcast("task.status", mineUpTask.status());
        if (adaptiveTowerUpTask.consumeStatusChanged()) server.broadcast("task.status", adaptiveTowerUpTask.status());
        if (replay.consumeStatusChanged()) {
            server.broadcast("replay.status", replay.status());
        }
        if (teleoperation.isLocal()) {
            executor.tickDirect(client, clientTick, directMouseDx, directMouseDy);
            directMouseDx = 0.0;
            directMouseDy = 0.0;
        } else {
            executor.tick(client, clientTick);
        }
        adaptiveTowerUpTask.recordApplied(clientTick, executor.lastSource(), executor.lastSnapshot());
    }

    private void publishSelfVelocity(JsonObject sensation) {
        adaptiveTowerUpTask.recordSensation(sensation);
        server.broadcast("perception.self_velocity", sensation);
    }

    public void setLocalHeldMotorSignal(MinecraftClient client, boolean active) {
        if (active && !digDownSignal.active(System.nanoTime())) activeHeldMotorAction = config.heldMotorAction();
        digDownSignal.setLocal(active);
        if (active) ensureHeldMotorTask(client, activeHeldMotorAction);
    }

    private void configureBackgroundBody(MinecraftClient client) {
        if (backgroundInputConfigured) {
            return;
        }
        // The BODY is expected to run unfocused while the human uses the OPERATOR
        // client. A focus-loss pause screen would otherwise neutralize every motor
        // intent because MotorExecutor intentionally refuses input through GUIs.
        client.options.pauseOnLostFocus = false;
        client.options.getFov().setValue(90);
        client.options.getBobView().setValue(false);
        client.options.write();
        backgroundInputConfigured = true;
        LOGGER.info("Andy BODY background input enabled; pause-on-lost-focus disabled");
        LOGGER.info("Andy BODY view defaults: gamma=500 (lightmap override), fov={}, view_bobbing={}",
            client.options.getFov().getValue(), client.options.getBobView().getValue());
    }

    private void dismissUnfocusedPauseScreen(MinecraftClient client) {
        if (!client.isWindowFocused() && client.currentScreen instanceof GameMenuScreen) {
            client.setScreen(null);
            LOGGER.info("Dismissed unfocused Andy BODY pause screen");
        }
    }

    public void endTick(MinecraftClient client) {
        boolean available = client.player != null && client.world != null;
        selfVelocity.observe(clientTick, available, available && client.player.isOnGround(),
            available ? client.player.getVelocity().y : 0);
        com.wavy.andynative.hud.PerceptionView.tick(client);
        environmentPerception.tick(client);
        conceptGrow.tick(client);
        if (client.player != null && client.world != null) {
            motionTrajectory.record(
                clientTick,
                client.player.getX(),
                client.player.getY(),
                client.player.getZ(),
                client.player.getYaw(),
                client.player.getPitch()
            );
        }
        JsonObject perception = raycastPerception.observe(
            clientTick,
            System.nanoTime(),
            BodyState.raycastSnapshot(client),
            BodyState.visualFluidRaycastSnapshot(client)
        );
        if (raycastPerception.channelEnabled()) {
            planner.observeRaycast(perception);
            server.broadcast("perception.raycast", perception);
        }
        if (clientTick % 2 == 0) {
            server.broadcast("state.telemetry", fullState(client));
        }
    }

    public boolean allowBackgroundWorldInputKey() {
        return !teleoperation.isLocal()
            && (executor.lastSnapshot().attack() || executor.lastSnapshot().use());
    }

    public boolean toggleDirectTeleoperation(MinecraftClient client) {
        if (teleoperation.isLocal()) {
            releaseDirectTeleoperation(client, "body_hotkey");
            feedback(client, "andy_native_body.direct_teleop.disabled");
            return false;
        }

        TeleoperationOwnership.Owner previous = teleoperation.acquireLocal();
        if (previous == TeleoperationOwnership.Owner.REMOTE_OPERATOR && recorder.isRecording()) {
            Path path = recorder.stop("direct_teleoperation_preempted_remote");
            broadcastEpisode("episode.completed", path);
        }
        cancelNativeTasks(client, "direct_teleoperation_acquired");
        planner.cancel("direct_teleoperation_acquired");
        replay.cancel(client, bus, planner, "direct_teleoperation_acquired");
        releaseAllMotorSources();
        directMouseDx = 0.0;
        directMouseDy = 0.0;
        executor.neutralize(client);
        broadcastTeleoperationStatus();
        feedback(client, previous == TeleoperationOwnership.Owner.REMOTE_OPERATOR
            ? "andy_native_body.direct_teleop.preempted_remote"
            : "andy_native_body.direct_teleop.enabled");
        LOGGER.info("Direct BODY teleoperation acquired; previous owner={}", previous);
        return true;
    }

    public boolean toggleDirectRecording(MinecraftClient client) {
        if (!teleoperation.isLocal()) {
            feedback(client, "andy_native_body.recording.requires_direct_teleop");
            return false;
        }
        try {
            if (recorder.isRecording()) {
                Path path = recorder.stop("body_hotkey_stopped");
                broadcastEpisode("episode.completed", path);
                feedback(client, "andy_native_body.recording.stopped");
                return false;
            }
            Path path = recorder.start(client, "body_direct_hotkey");
            broadcastEpisode("episode.started", path);
            feedback(client, "andy_native_body.recording.started");
            return true;
        } catch (IOException error) {
            LOGGER.warn("Could not toggle direct BODY recording", error);
            feedback(client, "andy_native_body.recording.failed");
            return false;
        }
    }

    public boolean isDirectTeleoperationActive() {
        return teleoperation.isLocal();
    }

    public void observeDirectMouse(double dx, double dy) {
        if (!teleoperation.isLocal()) {
            return;
        }
        directMouseDx += dx;
        directMouseDy += dy;
    }

    public void recordScreenChanged(Screen screen) {
        recorder.recordScreenChanged(screen, clientTick);
    }

    public void recordSemanticEvent(String type, JsonObject payload) {
        recorder.recordSemantic(type, payload, clientTick);
    }

    @Override
    public MotorHudState motorHudState(MinecraftClient client) {
        int selectedSlot = client.player == null ? -1 : client.player.getInventory().getSelectedSlot();
        return new MotorHudState(
            executor.lastSnapshot(),
            executor.lastSource(),
            selectedSlot,
            client.player != null && client.world != null
        );
    }

    @Override
    public boolean isMotorHudVisible() {
        return motorHudVisible;
    }

    @Override
    public boolean toggleMotorHud() {
        motorHudVisible = !motorHudVisible;
        config.saveShowMotorHud(motorHudVisible);
        return motorHudVisible;
    }

    private void process(MinecraftClient client, InboundCommand command) {
        String type = command.envelope().type();
        JsonObject payload = command.envelope().payload();
        recorder.recordIngress(command, clientTick);
        try {
            switch (type) {
                case "ping" -> {
                    JsonObject pong = new JsonObject();
                    pong.addProperty("echo_source_nanos", command.envelope().sourceNanos());
                    pong.addProperty("body_nanos", Long.toString(System.nanoTime()));
                    server.broadcast("pong", pong);
                }
                case "teleop.acquire" -> {
                    if (!teleoperation.acquireRemote()) {
                        command.peer().sendError(command.envelope().sequence(), "DIRECT_TELEOP_ACTIVE");
                        broadcastTeleoperationStatus();
                        return;
                    }
                    cancelNativeTasks(client, "teleoperation_acquired");
                    planner.cancel("teleoperation_acquired");
                    replay.cancel(client, bus, planner, "teleoperation_acquired");
                    bus.setTeleopActive(true);
                    bus.submit(MotorSource.TELEOP, MotorSnapshot.NEUTRAL, command.receivedNanos());
                    broadcastTeleoperationStatus();
                }
                case "teleop.release" -> {
                    if (teleoperation.releaseRemote()) {
                        bus.release(MotorSource.TELEOP);
                        if (recorder.isRecording()) {
                            Path path = recorder.stop("teleoperation_released");
                            broadcastEpisode("episode.completed", path);
                        }
                        broadcastTeleoperationStatus();
                    }
                }
                case "record.start" -> {
                    if (!teleoperation.isRemote()) {
                        command.peer().sendError(command.envelope().sequence(), "TELEOP_REQUIRED");
                        return;
                    }
                    Path path = recorder.start(client, "teleoperation_hotkey");
                    broadcastEpisode("episode.started", path);
                }
                case "record.stop" -> {
                    if (!teleoperation.isRemote()) {
                        command.peer().sendError(command.envelope().sequence(), "TELEOP_REQUIRED");
                        return;
                    }
                    Path path = recorder.stop("operator_stopped");
                    broadcastEpisode("episode.completed", path);
                }
                case "motor.state" -> {
                    rejectDuringDirectTeleoperation();
                    rejectStaleLiveInput(command);
                    MotorSource source = MotorSource.parse(string(payload, "source", command.peer().role()));
                    JsonObject state = payload.has("state") ? payload.getAsJsonObject("state") : payload;
                    bus.submit(source, MotorSnapshot.fromJson(state), command.receivedNanos());
                }
                case "camera.delta" -> {
                    rejectDuringDirectTeleoperation();
                    rejectStaleLiveInput(command);
                    MotorSource source = MotorSource.parse(string(payload, "source", command.peer().role()));
                    bus.addMouseDelta(
                        source,
                        decimal(payload, "dx"),
                        decimal(payload, "dy"),
                        command.receivedNanos()
                    );
                }
                case "digdown.signal", "held_motor.signal" -> {
                    rejectDuringDirectTeleoperation();
                    rejectStaleLiveInput(command);
                    boolean active = payload.has("active") && payload.get("active").getAsBoolean();
                    HeldMotorAction action = payload.has("action")
                        ? HeldMotorAction.parse(payload.get("action").getAsString())
                        : HeldMotorAction.DIG_DOWN;
                    if (active) activeHeldMotorAction = action;
                    digDownSignal.acceptRemote(active, command.receivedNanos());
                    if (active) ensureHeldMotorTask(client, action);
                }
                case "hotbar.select" -> {
                    rejectDuringDirectTeleoperation();
                    MotorSource source = MotorSource.parse(string(payload, "source", command.peer().role()));
                    MotorSnapshot selected = MotorSnapshot.NEUTRAL;
                    if (payload.has("state")) {
                        selected = MotorSnapshot.fromJson(payload.getAsJsonObject("state"));
                    }
                    selected = new MotorSnapshot(
                        selected.forward(), selected.backward(), selected.left(), selected.right(), selected.jump(),
                        selected.sprint(), selected.sneak(), selected.attack(), selected.use(),
                        payload.get("slot").getAsInt(), selected.mouseDx(), selected.mouseDy()
                    );
                    bus.submit(source, selected, command.receivedNanos());
                }
                // Cognition publishes observational scores; BODY only relays them to operator peers.
                case "concept.activation.publish" -> {
                    if (!"COGNITION".equals(command.peer().role())) {
                        command.peer().sendError(command.envelope().sequence(), "COGNITION_REQUIRED");
                        return;
                    }
                    JsonObject observation = payload.deepCopy();
                    boolean sameContext = client.player != null && client.world != null
                        && client.player.getUuidAsString().equals(string(payload, "player_uuid", ""))
                        && client.world.getRegistryKey().getValue().toString().equals(string(payload, "dimension", ""));
                    if (!sameContext) observation.addProperty("valid", false);
                    server.broadcast("concept.activation.telemetry", observation);
                }
                case "state.request" -> server.broadcast("state.telemetry", fullState(client));
                case "player.respawn" -> {
                    if (client.player == null || client.world == null) {
                        command.peer().sendError(command.envelope().sequence(), "PLAYER_NOT_IN_WORLD");
                        return;
                    }
                    cancelNativeTasks(client, "fixture_respawn");
                    planner.cancel("fixture_respawn");
                    bus.release(MotorSource.TELEOP);
                    bus.release(MotorSource.REPLAY);
                    bus.release(MotorSource.AUTONOMOUS);
                    if (client.player.getHealth() <= 0.0F || client.currentScreen instanceof DeathScreen) {
                        client.player.requestRespawn();
                        client.setScreen(null);
                    }
                }
                case "perception.raycast.configure" -> {
                    boolean enabled = payload.has("enabled") && payload.get("enabled").getAsBoolean();
                    raycastPerception.setChannelEnabled(enabled);
                    planner.setRaycastPerceptionEnabled(enabled);
                    server.broadcast("perception.raycast.status", raycastPerception.status());
                }
                case "perception.raycast.status" ->
                    server.broadcast("perception.raycast.status", raycastPerception.status());
                case "perception.raycast.history" ->
                    server.broadcast("perception.raycast.history", raycastPerception.history(System.nanoTime()));
                case "trajectory.start" -> {
                    String executionId = string(payload, "execution_id", "");
                    String trajectoryCommand = string(payload, "command", "command");
                    Path path = motionTrajectory.start(executionId, trajectoryCommand);
                    broadcastTrajectory("started", executionId, path);
                }
                case "trajectory.stop" -> {
                    String executionId = string(payload, "execution_id", "");
                    Path path = motionTrajectory.stop(executionId);
                    broadcastTrajectory("completed", executionId, path);
                }
                case "planner.macroplan" -> {
                    JsonObject goal = payload.getAsJsonObject("goal");
                    BlockPos target = BlockPos.ofFloored(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    JsonObject preview = planner.previewMacro(client, target).toJson(string(payload, "request_id", ""));
                    preview.addProperty("dimension", client.world == null ? ""
                        : client.world.getRegistryKey().getValue().toString());
                    server.broadcast("planner.macroplan", preview);
                }
                case "planner.conceptgrow" -> {
                    JsonObject goal = payload.getAsJsonObject("goal");
                    BlockPos target = BlockPos.ofFloored(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    long seed = payload.has("seed") ? payload.get("seed").getAsBigDecimal().longValueExact()
                        : System.currentTimeMillis() & 0x7fffffffL;
                    conceptGrow.start(client, target, seed, string(payload, "request_id", ""));
                }
                case "planner.conceptgrow.stop", "planner.conceptgrow.clear" -> {
                    conceptGrow.stop(string(payload, "request_id", ""), "planner.conceptgrow.clear".equals(command.envelope().type()));
                }
                case "planner.conceptplan" -> {
                    JsonObject goal = payload.getAsJsonObject("goal");
                    BlockPos target = BlockPos.ofFloored(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    var world = new com.wavy.andynative.conceptpath.MinecraftConceptWorld(client);
                    if (!world.available()) throw new IllegalStateException("CONCEPTPLAN_REQUIRES_OVERWORLD_BODY");
                    // Independent, read-only V1: no planner requests, task cancellation or motor intents.
                    var plan = com.wavy.andynative.conceptpath.ConceptPathPlanner.plan(world,
                        client.player.getBlockPos(), target, System.nanoTime() + 150_000_000L);
                    String dimension = client.world.getRegistryKey().getValue().toString();
                    JsonObject preview = plan.toJson(string(payload, "request_id", ""));
                    preview.addProperty("dimension", dimension);
                    preview.add("graph", plan.graph(dimension));
                    server.broadcast("planner.conceptplan", preview);
                }
                case "planner.getto", "planner.gettownodes" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "resource_approach_requested");
                    replay.cancel(client, bus, planner, "resource_approach_requested");
                    JsonObject goal = payload.getAsJsonObject("goal");
                    BlockPos target = BlockPos.ofFloored(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    String name = "planner.gettownodes".equals(type) ? "gettownodes" : "getto";
                    String dimension = client.world == null ? "" : client.world.getRegistryKey().getValue().toString();
                    if ("gettownodes".equals(name)) {
                        blockApproach.start(target, planner, graph -> {
                            graph.addProperty("dimension", dimension);
                            server.broadcast("planner.route_nodes", graph);
                        }, System.nanoTime());
                    } else {
                        blockCollector.startApproach(client, target, name, planner, replay, bus, null);
                    }
                }
                case "planner.gettownodeslegacy" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "legacy_planner_goal");
                    replay.cancel(client, bus, planner, "legacy_planner_goal");
                    JsonObject goal = payload.getAsJsonObject("goal");
                    Vec3d destination = new Vec3d(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    String dimension = client.world == null ? "" : client.world.getRegistryKey().getValue().toString();
                    // Reuse the retained pre-resource-approach command entry; no candidate/stance collector.
                    planner.getToWithNodes(destination, graph -> {
                        graph.addProperty("dimension", dimension);
                        server.broadcast("planner.route_nodes", graph);
                    });
                }
                case "planner.goto" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "direct_planner_goal");
                    replay.cancel(client, bus, planner, "direct_planner_goal");
                    JsonObject goal = payload.getAsJsonObject("goal");
                    Vec3d destination = new Vec3d(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    planner.goTo(destination);
                }
                case "planner.cancel" -> {
                    planner.cancel("remote_cancel");
                    bus.release(MotorSource.AUTONOMOUS);
                }
                case "planner.status" -> server.broadcast("planner.status", conceptApproachTrial.planner().status());
                case "replay.load" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "replay_loaded");
                    replay.load(payload.getAsJsonObject("program"));
                }
                case "replay.start" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "replay_started");
                    planner.cancel("replay_started");
                    replay.start(bus);
                }
                case "replay.pause", "replay.cancel" -> replay.cancel(client, bus, planner, type);
                case "replay.status" -> server.broadcast("replay.status", replay.status());
                case "task.collect_wood" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "collect_wood_started");
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    woodCollector.start(count, planner, bus);
                }
                case "task.collect_portal_dirt" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "collect_portal_dirt_started");
                    JsonObject anchor = payload.getAsJsonObject("anchor");
                    java.util.Set<net.minecraft.util.math.BlockPos> protectedBlocks = new java.util.HashSet<>();
                    for (var value : payload.getAsJsonArray("protected_blocks")) {
                        JsonObject p = value.getAsJsonObject();
                        protectedBlocks.add(new net.minecraft.util.math.BlockPos(p.get("x").getAsInt(), p.get("y").getAsInt(), p.get("z").getAsInt()));
                    }
                    blockCollector.startPortalDirt(new net.minecraft.util.math.BlockPos(anchor.get("x").getAsInt(), anchor.get("y").getAsInt(), anchor.get("z").getAsInt()), protectedBlocks, planner, replay, bus);
                }
                case "task.collect_blocks" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "collect_blocks_started");
                    String block = string(payload, "block", "");
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    conceptApproachTrial.configure(client, string(payload, "approach_trial", ""), block);
                    if (payload.has("until_item")) {
                        blockCollector.startUntil(
                            block,
                            count,
                            string(payload, "until_item", ""),
                            payload.has("until_count") ? payload.get("until_count").getAsInt() : 1,
                            payload.has("max_attempts") ? payload.get("max_attempts").getAsInt() : 1,
                            conceptApproachTrial.planner(),
                            replay,
                            bus
                        );
                    } else {
                        blockCollector.start(block, count, conceptApproachTrial.planner(), replay, bus);
                    }
                }
                case "task.craft_recipe" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "craft_recipe_started");
                    String item = string(payload, "item", "");
                    int applications = payload.has("applications") ? payload.get("applications").getAsInt() : 1;
                    craftingTask.start(item, applications, planner, replay, bus);
                }
                case "task.smelt_item" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "smelt_item_started");
                    String item = string(payload, "item", "");
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    smeltingTask.start(item, count, planner, replay, bus);
                }
                case "task.use_on" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "use_on_started");
                    String tool = string(payload, "tool", "");
                    String target = string(payload, "target", "");
                    if (tool.replace("minecraft:", "").equals("bucket")
                        && target.replace("minecraft:", "").equals("water")) {
                        conceptApproachTrial.configure(client, string(payload, "approach_trial", ""), "water");
                    }
                    useOnTask.start(tool, target, conceptApproachTrial.planner(), replay, bus);
                }
                case "task.place_here" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "place_here_started");
                    replay.cancel(client, bus, planner, "place_here_started");
                    String item = string(payload, "item", "");
                    replay.load(NativeCommandPrograms.placeHere(client, item, "!placeHere(\"" + item + "\")"));
                    replay.start(bus);
                }
                case "task.find_portal_anchor" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "find_portal_anchor_started");
                    int radius = payload.has("radius") ? payload.get("radius").getAsInt() : 48;
                    portalAnchorTask.start(radius);
                }
                case "task.prepare_portal_support" -> {
                    rejectDuringDirectTeleoperation();
                    var orderedPortalCandidates = portalAnchorTask.orderedCandidates();
                    cancelNativeTasks(client, "prepare_portal_support_started");
                    BlockPos support = new BlockPos(
                        payload.get("support_x").getAsInt(),
                        payload.get("support_y").getAsInt(),
                        payload.get("support_z").getAsInt()
                    );
                    boolean required = payload.has("required") && payload.get("required").getAsBoolean();
                    boolean clearanceRequired = payload.has("clearance_required")
                        && payload.get("clearance_required").getAsBoolean();
                    portalSupportTask.start(client, support, required, clearanceRequired,
                        orderedPortalCandidates, planner, bus);
                }
                case "task.starter_stone_worksite", "task.dig_down_until_stoneish" -> {
                    rejectDuringDirectTeleoperation();
                    int maxDepth = payload.has("max_depth") ? payload.get("max_depth").getAsInt() : 16;
                    if (maxDepth < 1 || maxDepth > 64) throw new IllegalArgumentException("max_depth must be between 1 and 64");
                    cancelNativeTasks(client, "dig_down_until_stoneish_started");
                    starterPackTask.startDigDownUntilStoneish(client, planner, replay, bus, maxDepth);
                }
                case "task.digdown" -> {
                    rejectDuringDirectTeleoperation();
                    int startY = payload.get("start").getAsInt();
                    int endY = payload.get("end").getAsInt();
                    cancelNativeTasks(client, "digdown_started");
                    planner.cancel("digdown_started");
                    digDownTask.start(startY, endY);
                }
                case "task.digup" -> {
                    rejectDuringDirectTeleoperation();
                    int startY = payload.get("start").getAsInt(); int endY = payload.get("end").getAsInt();
                    cancelNativeTasks(client, "digup_started"); planner.cancel("digup_started"); digUpTask.start(startY, endY);
                }
                case "task.digside" -> {
                    rejectDuringDirectTeleoperation();
                    int distance = payload.get("distance").getAsInt();
                    if (distance < 0 || distance > Integer.MAX_VALUE / 2) {
                        throw new IllegalArgumentException("digSide distance out of range");
                    }
                    cancelNativeTasks(client, "digside_started");
                    planner.cancel("digside_started"); digSideTask.start(distance);
                }
                case "task.towerup" -> {
                    rejectDuringDirectTeleoperation();
                    int startY = payload.get("start").getAsInt(); int endY = payload.get("end").getAsInt();
                    cancelNativeTasks(client, "towerup_started"); planner.cancel("towerup_started"); towerUpTask.start(startY, endY);
                }
                case "task.mineup" -> {
                    rejectDuringDirectTeleoperation();
                    int startY = payload.get("start").getAsInt(); int endY = payload.get("end").getAsInt();
                    com.wavy.andynative.motor.MineUpFunction.mineUp(startY, endY).bind();
                    cancelNativeTasks(client, "mineup_started"); planner.cancel("mineup_started"); mineUpTask.start(startY, endY);
                }
                case "task.adaptive_towerup" -> {
                    rejectDuringDirectTeleoperation();
                    int startY = payload.get("start").getAsInt(); int endY = payload.get("end").getAsInt();
                    com.wavy.andynative.motor.AdaptiveTowerUpFunction.adaptiveTowerUp(startY, endY).bind();
                    cancelNativeTasks(client, "adaptive_towerup_started"); planner.cancel("adaptive_towerup_started");
                    adaptiveTowerUpTask.start(startY, endY);
                }
                case "task.starter_crafting_workspace" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "starter_crafting_workspace_started");
                    starterPackTask.startEnsureWorkspace(client, planner, replay, bus);
                }
                case "task.starter_place_table" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "starter_place_table_started");
                    starterPackTask.startPlaceTable(client, planner, replay, bus);
                }
                case "task.starter_open_table" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "starter_open_table_started");
                    starterPackTask.startOpenTable(client, planner, replay, bus);
                }
                case "task.collect_worksite_stone" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "collect_worksite_stone_started");
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    blockCollector.startLocalWorksiteStone(count, planner, replay, bus);
                }
                case "task.starter_recover_table" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "starter_recover_table_started");
                    starterPackTask.startRecoverTable(client, planner, replay, bus);
                }
                case "task.starter_reach_surface" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "starter_reach_surface_started");
                    starterPackTask.startReturnSurface(client, planner, replay, bus);
                }
                case "task.starter_verify" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "starter_verify_started");
                    starterPackTask.startVerify(client, planner, replay, bus,
                        payload.has("require_furnace") && payload.get("require_furnace").getAsBoolean());
                }
                case "task.cancel" -> {
                    cancelNativeTasks(client, "remote_cancel");
                    replay.cancel(client, bus, planner, "remote_cancel");
                }
                case "task.status" -> server.broadcast("task.status", combinedTaskStatus());
                case "local.instruction" -> server.broadcast("local.instruction", payload);
                case "local.trace" -> server.broadcast("local.trace", payload);
                default -> {
                    command.peer().sendError(command.envelope().sequence(), "UNKNOWN_COMMAND");
                    return;
                }
            }
            command.peer().sendAck(command.envelope(), clientTick);
        } catch (Exception error) {
            if (error instanceof IllegalStateException
                && "DIRECT_TELEOP_ACTIVE".equals(error.getMessage())) {
                command.peer().sendError(command.envelope().sequence(), "DIRECT_TELEOP_ACTIVE");
            } else {
                LOGGER.warn("Rejected body command {}", type, error);
                command.peer().sendError(command.envelope().sequence(), "COMMAND_FAILED");
            }
        }
    }

    private void broadcastEpisode(String type, Path path) {
        if (path == null) {
            return;
        }
        JsonObject payload = new JsonObject();
        payload.addProperty("path", path.toAbsolutePath().toString());
        server.broadcast(type, payload);
    }

    private void broadcastTrajectory(String state, String executionId, Path path) {
        JsonObject payload = new JsonObject();
        payload.addProperty("schema", "andy_motion_trajectory_status_v1");
        payload.addProperty("state", state);
        payload.addProperty("execution_id", executionId);
        if (path != null) payload.addProperty("path", path.toAbsolutePath().toString());
        server.broadcast("trajectory.status", payload);
    }

    private JsonObject fullState(MinecraftClient client) {
        JsonObject state = BodyState.snapshot(client, executor, clientTick, server.peerCount());
        state.add("environment_perception", environmentPerception.snapshot(client));
        state.add("planner", conceptApproachTrial.planner().status());
        if (conceptApproachTrial.enabled()) state.add("concept_approach", conceptApproachTrial.status());
        state.add("water_safety", waterSafety.status());
        state.add("replay", replay.status());
        state.add("raycast_perception", raycastPerception.status());
        state.add("task", combinedTaskStatus());
        state.add("teleoperation", teleoperationStatus());
        state.addProperty("active_motion_trajectories", motionTrajectory.activeCount());
        return state;
    }

    private void cancelNativeTasks(MinecraftClient client, String reason) {
        conceptApproachTrial.reset(reason);
        woodCollector.cancel(planner, bus, reason);
        blockCollector.cancel(planner, replay, bus, reason);
        blockApproach.cancel(planner, bus, reason);
        craftingTask.cancel(client, planner, replay, bus, reason);
        smeltingTask.cancel(client, planner, replay, bus, reason);
        useOnTask.cancel(client, planner, replay, bus, reason);
        portalAnchorTask.cancel(reason);
        portalSupportTask.cancel(planner, bus, reason);
        starterPackTask.cancel(planner, replay, bus, reason);
        digDownTask.cancel(bus, reason);
        digUpTask.cancel(bus, reason);
        digSideTask.cancel(bus, reason);
        towerUpTask.cancel(bus, reason);
        mineUpTask.cancel(bus, reason);
        adaptiveTowerUpTask.cancel(bus, reason);
        replay.cancel(client, bus, planner, reason);
    }

    private void ensureHeldMotorTask(MinecraftClient client, HeldMotorAction action) {
        if (client.player == null || client.world == null || teleoperation.isActive() || action == HeldMotorAction.NONE) return;
        boolean alreadyRunning = switch (action) {
            case DIG_DOWN -> digDownTask.isRunningWhileSignal();
            case DIG_UP -> digUpTask.isRunningWhileSignal();
            case DIG_SIDE -> digSideTask.isRunningWhileSignal();
            case TOWER_UP -> towerUpTask.isRunningWhileSignal();
            case MINE_UP -> mineUpTask.isRunningWhileSignal();
            case ADAPTIVE_TOWER_UP -> adaptiveTowerUpTask.isRunningWhileSignal();
            case NONE -> true;
        };
        if (alreadyRunning) return;
        cancelNativeTasks(client, "held_motor_signal_started"); planner.cancel("held_motor_signal_started");
        java.util.function.BooleanSupplier held = () -> digDownSignal.active(System.nanoTime())
            && activeHeldMotorAction == action;
        switch (action) {
            case DIG_DOWN -> digDownTask.startWhile(held);
            case DIG_UP -> digUpTask.startWhile(held);
            case DIG_SIDE -> digSideTask.startWhile(held);
            case TOWER_UP -> towerUpTask.startWhile(held);
            case MINE_UP -> mineUpTask.startWhile(held);
            case ADAPTIVE_TOWER_UP -> adaptiveTowerUpTask.startWhile(held);
            case NONE -> { }
        }
    }

    private JsonObject combinedTaskStatus() {
        JsonObject status = new JsonObject();
        status.addProperty("schema", "native_task_set_status_v1");
        status.add("collect_wood", woodCollector.status());
        status.add("collect_blocks", blockCollector.status());
        status.add("block_approach", blockApproach.status());
        status.add("craft_recipe", craftingTask.status());
        status.add("smelt_item", smeltingTask.status());
        status.add("use_on", useOnTask.status());
        status.add("find_portal_anchor", portalAnchorTask.status());
        status.add("prepare_portal_support", portalSupportTask.status());
        status.add("starter_pack", starterPackTask.status());
        status.add("digdown", digDownTask.status());
        status.add("digup", digUpTask.status());
        status.add("digside", digSideTask.status());
        status.add("towerup", towerUpTask.status());
        status.add("mineup", mineUpTask.status());
        status.add("adaptive_towerup", adaptiveTowerUpTask.status());
        return status;
    }

    private static String string(JsonObject object, String key, String fallback) {
        return object.has(key) ? object.get(key).getAsString() : fallback;
    }

    private static double decimal(JsonObject object, String key) {
        return object.has(key) ? object.get(key).getAsDouble() : 0.0;
    }

    private static void rejectStaleLiveInput(InboundCommand command) {
        if (System.nanoTime() - command.receivedNanos() > STALE_LIVE_INPUT_NANOS) {
            throw new IllegalStateException("STALE_LIVE_INPUT");
        }
    }

    private void rejectDuringDirectTeleoperation() {
        if (teleoperation.isLocal()) {
            throw new IllegalStateException("DIRECT_TELEOP_ACTIVE");
        }
    }

    private void releaseDirectTeleoperation(MinecraftClient client, String reason) {
        if (!teleoperation.releaseLocal()) {
            return;
        }
        if (recorder.isRecording()) {
            Path path = recorder.stop("direct_teleoperation_released");
            broadcastEpisode("episode.completed", path);
        }
        releaseAllMotorSources();
        directMouseDx = 0.0;
        directMouseDy = 0.0;
        executor.neutralize(client);
        broadcastTeleoperationStatus();
        LOGGER.info("Direct BODY teleoperation released: {}", reason);
    }

    private void releaseAllMotorSources() {
        bus.release(MotorSource.TELEOP);
        bus.release(MotorSource.REPLAY);
        bus.release(MotorSource.AUTONOMOUS);
        bus.release(MotorSource.SAFETY);
    }

    private JsonObject teleoperationStatus() {
        JsonObject status = new JsonObject();
        status.addProperty("schema", "andy_teleoperation_status_v1");
        status.addProperty("active", teleoperation.isActive());
        status.addProperty("recording", recorder.isRecording());
        status.addProperty("owner", switch (teleoperation.owner()) {
            case LOCAL_BODY -> "BODY_LOCAL";
            case REMOTE_OPERATOR -> "OPERATOR_REMOTE";
            case NONE -> "NONE";
        });
        return status;
    }

    private void broadcastTeleoperationStatus() {
        server.broadcast("teleop.status", teleoperationStatus());
    }

    private static void feedback(MinecraftClient client, String translationKey) {
        if (client.player != null) {
            client.player.sendMessage(Text.translatable(translationKey), true);
        }
    }

    @Override
    public void close() {
        selfVelocity.close();
        adaptiveTowerUpTask.close();
        conceptGrow.close();
        conceptApproachTrial.reset("body_shutdown");
        recorder.stop("body_shutdown");
        keystrokeHistory.close();
        motionTrajectory.close();
        rankingDecisions.close();
        pathPlans.close();
        routeFunctions.close();
        server.close();
    }
}
