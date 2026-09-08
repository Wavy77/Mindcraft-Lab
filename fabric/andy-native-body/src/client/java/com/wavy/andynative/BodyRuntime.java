package com.wavy.andynative;

import com.google.gson.JsonObject;
import com.wavy.andynative.config.AndyConfig;
import com.wavy.andynative.control.MotorExecutor;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.NativeWaterSafetyController;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.hud.MotorHudState;
import com.wavy.andynative.hud.MotorHudStateProvider;
import com.wavy.andynative.ipc.InboundCommand;
import com.wavy.andynative.ipc.LocalIpcServer;
import com.wavy.andynative.record.MotorEpisodeRecorder;
import com.wavy.andynative.record.KeystrokeHistoryLogger;
import com.wavy.andynative.record.MotionTrajectoryLogger;
import com.wavy.andynative.record.PathPlanLogger;
import com.wavy.andynative.record.RankingDecisionLogger;
import com.wavy.andynative.planner.NativeMotorPlanner;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.perception.RaycastPerceptionBuffer;
import com.wavy.andynative.replay.MotorProgramReplay;
import com.wavy.andynative.task.NativeWoodCollector;
import com.wavy.andynative.task.NativeBlockCollector;
import com.wavy.andynative.task.NativeCommandPrograms;
import com.wavy.andynative.task.NativeCraftingTask;
import com.wavy.andynative.task.NativeSmeltingTask;
import com.wavy.andynative.task.NativeUseOnTask;
import com.wavy.andynative.task.NativePortalAnchorTask;
import java.io.Closeable;
import java.io.IOException;
import java.nio.file.Path;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.GameMenuScreen;
import net.minecraft.client.gui.screen.DeathScreen;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class BodyRuntime implements Closeable, MotorHudStateProvider {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/body");

    private final LocalIpcServer server;
    private final AndyConfig config;
    private final MotorIntentBus bus = new MotorIntentBus();
    private final MotorEpisodeRecorder recorder = new MotorEpisodeRecorder();
    private final KeystrokeHistoryLogger keystrokeHistory;
    private final MotionTrajectoryLogger motionTrajectory;
    private final RankingDecisionLogger rankingDecisions;
    private final PathPlanLogger pathPlans;
    private final MotorExecutor executor;
    private final NativeWaterSafetyController waterSafety;
    private final PlannerPort planner;
    private final MotorProgramReplay replay = new MotorProgramReplay();
    private final NativeWoodCollector woodCollector = new NativeWoodCollector();
    private final NativeBlockCollector blockCollector;
    private final NativeCraftingTask craftingTask = new NativeCraftingTask();
    private final NativeSmeltingTask smeltingTask = new NativeSmeltingTask();
    private final NativeUseOnTask useOnTask;
    private final NativePortalAnchorTask portalAnchorTask = new NativePortalAnchorTask();
    private final RaycastPerceptionBuffer raycastPerception = new RaycastPerceptionBuffer();
    private long clientTick;
    private boolean backgroundInputConfigured;
    private volatile boolean motorHudVisible;
    private static final long STALE_LIVE_INPUT_NANOS = 1_000_000_000L;

    public BodyRuntime(AndyConfig config) throws IOException {
        this.config = config;
        this.motorHudVisible = config.showMotorHud();
        this.server = new LocalIpcServer(config.socketPath(), config.readOrCreateSharedSecret());
        this.server.start();
        this.keystrokeHistory = new KeystrokeHistoryLogger(config.keystrokeLogDirectory());
        this.motionTrajectory = new MotionTrajectoryLogger(config.motionTrajectoryLogDirectory());
        this.rankingDecisions = new RankingDecisionLogger(config.rankingLogDirectory());
        this.pathPlans = new PathPlanLogger(config.pathPlanLogDirectory());
        this.planner = new NativeMotorPlanner(config.motorSkillMemoryPath(), pathPlans);
        this.waterSafety = new NativeWaterSafetyController(
            new NativeMotorPlanner(config.motorSkillMemoryPath(), pathPlans),
            rankingDecisions
        );
        this.blockCollector = new NativeBlockCollector(rankingDecisions);
        this.useOnTask = new NativeUseOnTask(rankingDecisions);
        this.executor = new MotorExecutor(bus, recorder, keystrokeHistory);
    }

    public void startTick(MinecraftClient client) {
        configureBackgroundBody(client);
        dismissUnfocusedPauseScreen(client);
        clientTick++;
        InboundCommand command;
        while ((command = server.poll()) != null) {
            process(client, command);
        }
        long nowNanos = System.nanoTime();
        woodCollector.tick(client, planner, bus, nowNanos);
        blockCollector.tick(client, planner, replay, bus, nowNanos);
        craftingTask.tick(client, planner, replay, bus, nowNanos);
        smeltingTask.tick(client, planner, replay, bus, nowNanos);
        useOnTask.tick(client, planner, replay, bus, nowNanos);
        portalAnchorTask.tick(client);
        replay.tick(client, bus, planner, nowNanos);
        planner.tick(client, bus, nowNanos);
        waterSafety.setTaskManagedDive(blockCollector.isManagingGravelDive());
        waterSafety.tick(client, bus, nowNanos);
        if (woodCollector.consumeStatusChanged()) {
            server.broadcast("task.status", woodCollector.status());
        }
        if (blockCollector.consumeStatusChanged()) {
            server.broadcast("task.status", blockCollector.status());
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
        if (replay.consumeStatusChanged()) {
            server.broadcast("replay.status", replay.status());
        }
        executor.tick(client, clientTick);
    }

    private void configureBackgroundBody(MinecraftClient client) {
        if (backgroundInputConfigured) {
            return;
        }
        // The BODY is expected to run unfocused while the human uses the OPERATOR
        // client. A focus-loss pause screen would otherwise neutralize every motor
        // intent because MotorExecutor intentionally refuses input through GUIs.
        client.options.pauseOnLostFocus = false;
        client.options.write();
        backgroundInputConfigured = true;
        LOGGER.info("Andy BODY background input enabled; pause-on-lost-focus disabled");
    }

    private void dismissUnfocusedPauseScreen(MinecraftClient client) {
        if (!client.isWindowFocused() && client.currentScreen instanceof GameMenuScreen) {
            client.setScreen(null);
            LOGGER.info("Dismissed unfocused Andy BODY pause screen");
        }
    }

    public void endTick(MinecraftClient client) {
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
        return executor.lastSnapshot().attack() || executor.lastSnapshot().use();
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
                    cancelNativeTasks(client, "teleoperation_acquired");
                    planner.cancel("teleoperation_acquired");
                    replay.cancel(client, bus, planner, "teleoperation_acquired");
                    bus.setTeleopActive(true);
                    bus.submit(MotorSource.TELEOP, MotorSnapshot.NEUTRAL, command.receivedNanos());
                }
                case "teleop.release" -> {
                    bus.release(MotorSource.TELEOP);
                    if (recorder.isRecording()) {
                        Path path = recorder.stop("teleoperation_released");
                        broadcastEpisode("episode.completed", path);
                    }
                }
                case "record.start" -> {
                    if (!bus.isTeleopActive()) {
                        command.peer().sendError(command.envelope().sequence(), "TELEOP_REQUIRED");
                        return;
                    }
                    Path path = recorder.start(client, "teleoperation_hotkey");
                    broadcastEpisode("episode.started", path);
                }
                case "record.stop" -> {
                    Path path = recorder.stop("operator_stopped");
                    broadcastEpisode("episode.completed", path);
                }
                case "motor.state" -> {
                    rejectStaleLiveInput(command);
                    MotorSource source = MotorSource.parse(string(payload, "source", command.peer().role()));
                    JsonObject state = payload.has("state") ? payload.getAsJsonObject("state") : payload;
                    bus.submit(source, MotorSnapshot.fromJson(state), command.receivedNanos());
                }
                case "camera.delta" -> {
                    rejectStaleLiveInput(command);
                    MotorSource source = MotorSource.parse(string(payload, "source", command.peer().role()));
                    bus.addMouseDelta(
                        source,
                        decimal(payload, "dx"),
                        decimal(payload, "dy"),
                        command.receivedNanos()
                    );
                }
                case "hotbar.select" -> {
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
                case "planner.goto" -> {
                    cancelNativeTasks(client, "direct_planner_goal");
                    replay.cancel(client, bus, planner, "direct_planner_goal");
                    JsonObject goal = payload.getAsJsonObject("goal");
                    planner.goTo(new Vec3d(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z")));
                }
                case "planner.cancel" -> {
                    planner.cancel("remote_cancel");
                    bus.release(MotorSource.AUTONOMOUS);
                }
                case "planner.status" -> server.broadcast("planner.status", planner.status());
                case "replay.load" -> {
                    cancelNativeTasks(client, "replay_loaded");
                    replay.load(payload.getAsJsonObject("program"));
                }
                case "replay.start" -> {
                    cancelNativeTasks(client, "replay_started");
                    planner.cancel("replay_started");
                    replay.start(bus);
                }
                case "replay.pause", "replay.cancel" -> replay.cancel(client, bus, planner, type);
                case "replay.status" -> server.broadcast("replay.status", replay.status());
                case "task.collect_wood" -> {
                    cancelNativeTasks(client, "collect_wood_started");
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    woodCollector.start(count, planner, bus);
                }
                case "task.collect_blocks" -> {
                    cancelNativeTasks(client, "collect_blocks_started");
                    String block = string(payload, "block", "");
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    blockCollector.start(block, count, planner, replay, bus);
                }
                case "task.craft_recipe" -> {
                    cancelNativeTasks(client, "craft_recipe_started");
                    String item = string(payload, "item", "");
                    int applications = payload.has("applications") ? payload.get("applications").getAsInt() : 1;
                    craftingTask.start(item, applications, planner, replay, bus);
                }
                case "task.smelt_item" -> {
                    cancelNativeTasks(client, "smelt_item_started");
                    String item = string(payload, "item", "");
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    smeltingTask.start(item, count, planner, replay, bus);
                }
                case "task.use_on" -> {
                    cancelNativeTasks(client, "use_on_started");
                    String tool = string(payload, "tool", "");
                    String target = string(payload, "target", "");
                    useOnTask.start(tool, target, planner, replay, bus);
                }
                case "task.place_here" -> {
                    cancelNativeTasks(client, "place_here_started");
                    replay.cancel(client, bus, planner, "place_here_started");
                    String item = string(payload, "item", "");
                    replay.load(NativeCommandPrograms.placeHere(client, item, "!placeHere(\"" + item + "\")"));
                    replay.start(bus);
                }
                case "task.find_portal_anchor" -> {
                    cancelNativeTasks(client, "find_portal_anchor_started");
                    int radius = payload.has("radius") ? payload.get("radius").getAsInt() : 48;
                    portalAnchorTask.start(radius);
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
            LOGGER.warn("Rejected body command {}", type, error);
            command.peer().sendError(command.envelope().sequence(), "COMMAND_FAILED");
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
        state.add("planner", planner.status());
        state.add("water_safety", waterSafety.status());
        state.add("replay", replay.status());
        state.add("raycast_perception", raycastPerception.status());
        state.add("task", combinedTaskStatus());
        state.addProperty("active_motion_trajectories", motionTrajectory.activeCount());
        return state;
    }

    private void cancelNativeTasks(MinecraftClient client, String reason) {
        woodCollector.cancel(planner, bus, reason);
        blockCollector.cancel(planner, replay, bus, reason);
        craftingTask.cancel(client, planner, replay, bus, reason);
        smeltingTask.cancel(client, planner, replay, bus, reason);
        useOnTask.cancel(client, planner, replay, bus, reason);
        portalAnchorTask.cancel(reason);
        replay.cancel(client, bus, planner, reason);
    }

    private JsonObject combinedTaskStatus() {
        JsonObject status = new JsonObject();
        status.addProperty("schema", "native_task_set_status_v1");
        status.add("collect_wood", woodCollector.status());
        status.add("collect_blocks", blockCollector.status());
        status.add("craft_recipe", craftingTask.status());
        status.add("smelt_item", smeltingTask.status());
        status.add("use_on", useOnTask.status());
        status.add("find_portal_anchor", portalAnchorTask.status());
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

    @Override
    public void close() {
        recorder.stop("body_shutdown");
        keystrokeHistory.close();
        motionTrajectory.close();
        rankingDecisions.close();
        pathPlans.close();
        server.close();
    }
}
