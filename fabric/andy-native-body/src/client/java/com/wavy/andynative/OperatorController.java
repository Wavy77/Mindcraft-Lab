package com.wavy.andynative;

import com.google.gson.JsonObject;
import com.wavy.andynative.config.AndyConfig;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.HeldMotorAction;
import com.wavy.andynative.hud.MotorHudState;
import com.wavy.andynative.hud.MotorHudStateProvider;
import com.wavy.andynative.hud.OperatorBodyTelemetry;
import com.wavy.andynative.hud.MacroPlanOverlay;
import com.wavy.andynative.hud.TreeRootOverlay;
import com.wavy.andynative.ipc.LocalIpcClient;
import com.wavy.andynative.protocol.ProtocolEnvelope;
import java.io.Closeable;
import java.io.IOException;
import java.util.concurrent.ArrayBlockingQueue;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import net.minecraft.text.Text;
import org.lwjgl.glfw.GLFW;

public final class OperatorController implements Closeable, MotorHudStateProvider {
    private static final long RECONNECT_INTERVAL_NANOS = 2_000_000_000L;
    private static final long HEARTBEAT_INTERVAL_NANOS = 250_000_000L;
    private static final long HELD_MOTOR_SIGNAL_HEARTBEAT_NANOS = 250_000_000L;

    private final LocalIpcClient client;
    private final AndyConfig config;
    private final OperatorBodyTelemetry bodyTelemetry = new OperatorBodyTelemetry();
    private final com.wavy.andynative.hud.ConceptActivationTelemetry conceptTelemetry =
        new com.wavy.andynative.hud.ConceptActivationTelemetry();
    private final com.wavy.andynative.hud.PhysicsDiffuserInspector physicsDiffuser =
        new com.wavy.andynative.hud.PhysicsDiffuserInspector();
    private final ArrayBlockingQueue<String> traceFeedback = new ArrayBlockingQueue<>(256);
    private volatile boolean motorHudVisible;
    private volatile JsonObject treeSettings;
    private volatile double treeClose;
    public void openTreeHarvestSettings(MinecraftClient minecraft){
        client.send("tree_harvest.settings.get",new JsonObject());
        minecraft.setScreen(new com.wavy.andynative.hud.TreeHarvestSettingsScreen(()->treeSettings==null?null:treeSettings.deepCopy(),
            update->client.send("tree_harvest.settings.set",update),()->treeClose));
    }
    private volatile com.wavy.andynative.hud.ConceptHudMode conceptHudMode;
    private volatile boolean teleopActive;
    private volatile boolean recording;
    private long lastConnectAttempt;
    private long lastStateSent;
    private MotorSnapshot previous = MotorSnapshot.NEUTRAL;
    private int preservedLocalHotbar = -1;
    private int teleopHotbarSlot = -1;
    private HeldMotorAction heldMotorAction;
    private HeldMotorAction latchedHeldMotorAction = HeldMotorAction.NONE;
    private boolean desiredHeldMotorSignal;
    private boolean sentHeldMotorSignal;
    private boolean heldMotorSignalWasSent;
    private long lastHeldMotorSignalSent;

    public OperatorController(AndyConfig config) throws IOException {
        this.config = config;
        this.client = new LocalIpcClient(config.socketPath(), config.readOrCreateSharedSecret(), "TELEOP");
        this.client.setMessageListener(this::acceptMessage);
        this.motorHudVisible = config.showMotorHud();
        this.conceptHudMode = config.conceptHudMode();
        this.heldMotorAction = config.heldMotorAction();
    }

    public void tick(MinecraftClient minecraft) {
        long now = System.nanoTime();
        if (!client.isConnected() && now - lastConnectAttempt >= RECONNECT_INTERVAL_NANOS) {
            lastConnectAttempt = now;
            client.connect();
            if (!client.isConnected() && teleopActive) {
                leaveTeleop(minecraft, "andy_native_body.teleop.unavailable");
            }
        }
        physicsDiffuser.tick(minecraft);
        drainTraceFeedback(minecraft);
        flushHeldMotorSignal(now);

        if (!teleopActive) {
            return;
        }
        if (!client.isConnected()) {
            leaveTeleop(minecraft, "andy_native_body.teleop.unavailable");
            return;
        }

        MotorSnapshot state = capture(minecraft);
        if (!state.withoutMouseDelta().equals(previous.withoutMouseDelta())
            || now - lastStateSent >= HEARTBEAT_INTERVAL_NANOS) {
            sendMotor(state);
            previous = state;
            lastStateSent = now;
        }
        suppressLocal(minecraft);
    }

    public boolean toggleTeleop(MinecraftClient minecraft) {
        if (teleopActive) {
            leaveTeleop(minecraft, "andy_native_body.teleop.disabled");
            return false;
        }
        if (!client.isConnected() && !client.connect()) {
            feedback(minecraft, "andy_native_body.teleop.unavailable");
            return false;
        }
        teleopActive = true;
        recording = false;
        preservedLocalHotbar = minecraft.player == null ? -1 : minecraft.player.getInventory().getSelectedSlot();
        teleopHotbarSlot = -1;
        previous = MotorSnapshot.NEUTRAL;
        JsonObject payload = new JsonObject();
        payload.addProperty("source", "TELEOP");
        client.send("teleop.acquire", payload);
        feedback(minecraft, "andy_native_body.teleop.enabled");
        return true;
    }

    public boolean toggleRecording(MinecraftClient minecraft) {
        if (!teleopActive) {
            feedback(minecraft, "andy_native_body.recording.requires_teleop");
            return false;
        }
        recording = !recording;
        client.send(recording ? "record.start" : "record.stop", new JsonObject());
        feedback(minecraft, recording
            ? "andy_native_body.recording.started"
            : "andy_native_body.recording.stopped");
        return recording;
    }

    public void registerPhysicsDiffuserHud() {
        physicsDiffuser.register();
        com.wavy.andynative.hud.ConceptActivationHud.registerModes(
            this::conceptHudState, this::conceptHudMode, physicsDiffuser::selectedConcepts);
    }

    public void togglePhysicsDiffuserPause(MinecraftClient minecraft) {
        physicsDiffuser.togglePause(minecraft, request -> client.send("planner.physicsdiffuser.pause", request));
    }

    public boolean inspectPhysicsDiffuser(MinecraftClient minecraft) {
        return !teleopActive && physicsDiffuser.click(minecraft);
    }

    public boolean captureMouse(double dx, double dy) {
        if (!teleopActive || !client.isConnected()) {
            return false;
        }
        if (dx != 0.0 || dy != 0.0) {
            JsonObject payload = new JsonObject();
            payload.addProperty("source", "TELEOP");
            payload.addProperty("dx", dx);
            payload.addProperty("dy", dy);
            client.send("camera.delta", payload);
        }
        return true;
    }

    public boolean isTeleopActive() {
        return teleopActive;
    }

    @Override
    public MotorHudState motorHudState(MinecraftClient minecraft) {
        return bodyTelemetry.snapshot(client.isConnected());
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

    public boolean isConceptHudVisible() { return conceptHudMode != com.wavy.andynative.hud.ConceptHudMode.OFF; }
    public com.wavy.andynative.hud.ConceptHudMode conceptHudMode() { return conceptHudMode; }
    public com.wavy.andynative.hud.ConceptHudMode cycleConceptHud() {
        conceptHudMode = conceptHudMode.next(); config.saveConceptHudMode(conceptHudMode); return conceptHudMode;
    }
    /** Binary visibility API retained for callers that explicitly show/hide the HUD. */
    public boolean toggleConceptHud() {
        conceptHudMode = isConceptHudVisible() ? com.wavy.andynative.hud.ConceptHudMode.OFF : com.wavy.andynative.hud.ConceptHudMode.ALL;
        config.saveConceptHudMode(conceptHudMode); return isConceptHudVisible();
    }

    public boolean forwardInstruction(String instruction) {
        JsonObject payload = new JsonObject();
        payload.addProperty("instruction", instruction);
        return client.send("local.instruction", payload);
    }

    public void setHeldMotorSignal(boolean active) {
        if (active && !desiredHeldMotorSignal) latchedHeldMotorAction = heldMotorAction;
        desiredHeldMotorSignal = active;
    }

    public HeldMotorAction heldMotorAction() {
        return heldMotorAction;
    }

    public void setHeldMotorAction(HeldMotorAction action) {
        if (desiredHeldMotorSignal) {
            throw new IllegalStateException("Release the held motor key before changing its action");
        }
        heldMotorAction = action;
        config.saveHeldMotorAction(action);
    }

    public com.wavy.andynative.hud.ConceptHudState conceptHudState() {
        return conceptTelemetry.snapshot(client.isConnected() && bodyTelemetry.snapshot(true).connected());
    }

    private void acceptMessage(ProtocolEnvelope envelope) {
        if(envelope.type().equals("tree_harvest.settings"))treeSettings=envelope.payload().deepCopy();
        if(envelope.type().equals("state.telemetry")) {
            var p=envelope.payload();if(p.has("tree_harvest_settings"))treeSettings=p.getAsJsonObject("tree_harvest_settings").deepCopy();
            if(p.has("embodied_concepts")){var c=p.getAsJsonObject("embodied_concepts");if(c.has("values")&&c.getAsJsonObject("values").has("CLOSE"))treeClose=c.getAsJsonObject("values").get("CLOSE").getAsDouble();}
        }
        conceptTelemetry.accept(envelope);
        bodyTelemetry.accept(envelope);
        if (TreeRootOverlay.EVENT.equals(envelope.type())) {
            var minecraft = MinecraftClient.getInstance();
            minecraft.execute(() -> TreeRootOverlay.show(minecraft, envelope.payload()));
            return;
        }
        if ("planner.route_nodes".equals(envelope.type())) {
            JsonObject graph = envelope.payload().deepCopy();
            MinecraftClient minecraft = MinecraftClient.getInstance();
            minecraft.execute(() -> MacroPlanOverlay.showGraph(minecraft, graph, "A* route"));
            return;
        }
        if ("planner.macroplan".equals(envelope.type())) {
            JsonObject preview = envelope.payload().deepCopy();
            MinecraftClient minecraft = MinecraftClient.getInstance();
            minecraft.execute(() -> MacroPlanOverlay.show(minecraft, preview));
            return;
        }
        if ("planner.diffuserimage".equals(envelope.type())) {
            var report=envelope.payload().deepCopy();
            MinecraftClient minecraft=MinecraftClient.getInstance();
            minecraft.execute(()->{
                if(report.has("frozen_exploration_graph"))MacroPlanOverlay.showGraph(minecraft,report.getAsJsonObject("frozen_exploration_graph"),"Frozen diffuser exploration");
                if(report.has("graph"))MacroPlanOverlay.showGraph(minecraft,report.getAsJsonObject("graph"),"Frozen diffuser inspection");
                if(minecraft.player!=null && report.has("chat_lines")) for(var line:report.getAsJsonArray("chat_lines"))
                    minecraft.player.sendMessage(net.minecraft.text.Text.literal(line.getAsString()),false);
            });
        }
        if (com.wavy.andynative.diffuser.PhysicsDiffuserSession.EVENT.equals(envelope.type())) {
            JsonObject frame = envelope.payload().deepCopy();
            MinecraftClient minecraft = MinecraftClient.getInstance();
            minecraft.execute(() -> {
                physicsDiffuser.accept(minecraft, frame);
                String reason = frame.get("reason").getAsString();
                if (!reason.isEmpty() && minecraft.player != null)
                    minecraft.player.sendMessage(net.minecraft.text.Text.literal("[Physics diffuser] " + reason), false);
            });
            return;
        }
        if ("planner.conceptgrow".equals(envelope.type())) {
            JsonObject preview = envelope.payload().deepCopy();
            MinecraftClient minecraft = MinecraftClient.getInstance();
            minecraft.execute(() -> com.wavy.andynative.hud.ConceptGrowHud.accept(minecraft, preview));
            return;
        }
        if ("planner.conceptplan".equals(envelope.type())) {
            JsonObject graph = envelope.payload().getAsJsonObject("graph").deepCopy();
            MinecraftClient minecraft = MinecraftClient.getInstance();
            minecraft.execute(() -> MacroPlanOverlay.showGraph(minecraft, graph, "Conceptplan"));
            return;
        }
        if ("teleop.status".equals(envelope.type())) {
            acceptTeleoperationStatus(envelope.payload());
            return;
        }
        if (!"local.trace".equals(envelope.type())) return;
        JsonObject payload = envelope.payload();
        if (!payload.has("line") || payload.get("line").isJsonNull()) return;
        String line = payload.get("line").getAsString();
        if (line.isBlank()) return;
        if (!traceFeedback.offer(line)) {
            traceFeedback.poll();
            traceFeedback.offer(line);
        }
    }

    private void acceptTeleoperationStatus(JsonObject payload) {
        String owner = payload.has("owner") ? payload.get("owner").getAsString() : "NONE";
        if (!"BODY_LOCAL".equals(owner) || !teleopActive) {
            return;
        }
        teleopActive = false;
        recording = false;
        previous = MotorSnapshot.NEUTRAL;
        preservedLocalHotbar = -1;
        teleopHotbarSlot = -1;
        if (!traceFeedback.offer("Direct control was enabled in Andy's window; remote teleoperation released.")) {
            traceFeedback.poll();
            traceFeedback.offer("Direct control was enabled in Andy's window; remote teleoperation released.");
        }
    }

    private void drainTraceFeedback(MinecraftClient minecraft) {
        if (minecraft.player == null) return;
        String line;
        while ((line = traceFeedback.poll()) != null) {
            minecraft.player.sendMessage(Text.literal("[Andy] " + line), false);
        }
    }

    private MotorSnapshot capture(MinecraftClient minecraft) {
        for (int slot = 0; slot < minecraft.options.hotbarKeys.length; slot++) {
            if (isPhysicallyPressed(minecraft, minecraft.options.hotbarKeys[slot])) {
                teleopHotbarSlot = slot;
            }
        }
        return new MotorSnapshot(
            isPhysicallyPressed(minecraft, minecraft.options.forwardKey),
            isPhysicallyPressed(minecraft, minecraft.options.backKey),
            isPhysicallyPressed(minecraft, minecraft.options.leftKey),
            isPhysicallyPressed(minecraft, minecraft.options.rightKey),
            isPhysicallyPressed(minecraft, minecraft.options.jumpKey),
            isPhysicallyPressed(minecraft, minecraft.options.sprintKey),
            isPhysicallyPressed(minecraft, minecraft.options.sneakKey),
            isPhysicallyPressed(minecraft, minecraft.options.attackKey),
            isPhysicallyPressed(minecraft, minecraft.options.useKey),
            teleopHotbarSlot,
            0.0,
            0.0
        );
    }

    private static boolean isPhysicallyPressed(MinecraftClient minecraft, KeyBinding binding) {
        InputUtil.Key key = KeyBindingHelper.getBoundKeyOf(binding);
        if (key.equals(InputUtil.UNKNOWN_KEY)) {
            return false;
        }
        if (key.getCategory() == InputUtil.Type.MOUSE) {
            return GLFW.glfwGetMouseButton(minecraft.getWindow().getHandle(), key.getCode()) == GLFW.GLFW_PRESS;
        }
        if (key.getCategory() == InputUtil.Type.KEYSYM) {
            return InputUtil.isKeyPressed(minecraft.getWindow(), key.getCode());
        }
        // Minecraft normally stores player-configured keys as KEYSYM or MOUSE.
        // Keep the logical state as a conservative fallback for rare scan-code bindings.
        return binding.isPressed();
    }

    private void sendMotor(MotorSnapshot state) {
        JsonObject payload = new JsonObject();
        payload.addProperty("source", "TELEOP");
        payload.add("state", state.toJson());
        client.send("motor.state", payload);
    }

    private void flushHeldMotorSignal(long nowNanos) {
        if (!client.isConnected()) return;
        boolean effectiveSignal = desiredHeldMotorSignal && !teleopActive
            && latchedHeldMotorAction != HeldMotorAction.NONE;
        boolean heartbeatDue = effectiveSignal
            && nowNanos - lastHeldMotorSignalSent >= HELD_MOTOR_SIGNAL_HEARTBEAT_NANOS;
        if (heldMotorSignalWasSent && effectiveSignal == sentHeldMotorSignal && !heartbeatDue) return;

        JsonObject payload = new JsonObject();
        payload.addProperty("active", effectiveSignal);
        payload.addProperty("action", latchedHeldMotorAction.id());
        if (client.send("held_motor.signal", payload)) {
            sentHeldMotorSignal = effectiveSignal;
            heldMotorSignalWasSent = true;
            lastHeldMotorSignalSent = nowNanos;
            if (!effectiveSignal) latchedHeldMotorAction = HeldMotorAction.NONE;
        }
    }

    private void suppressLocal(MinecraftClient minecraft) {
        minecraft.options.forwardKey.setPressed(false);
        minecraft.options.backKey.setPressed(false);
        minecraft.options.leftKey.setPressed(false);
        minecraft.options.rightKey.setPressed(false);
        minecraft.options.jumpKey.setPressed(false);
        minecraft.options.sprintKey.setPressed(false);
        minecraft.options.sneakKey.setPressed(false);
        minecraft.options.attackKey.setPressed(false);
        minecraft.options.useKey.setPressed(false);
        while (minecraft.options.attackKey.wasPressed()) {
            // Drain local click counts while input is redirected.
        }
        while (minecraft.options.useKey.wasPressed()) {
            // Drain local click counts while input is redirected.
        }
        if (minecraft.player != null && preservedLocalHotbar >= 0) {
            minecraft.player.getInventory().setSelectedSlot(preservedLocalHotbar);
        }
    }

    private void leaveTeleop(MinecraftClient minecraft, String feedbackKey) {
        if (recording) {
            client.send("record.stop", new JsonObject());
        }
        JsonObject neutralPayload = new JsonObject();
        neutralPayload.addProperty("source", "TELEOP");
        neutralPayload.add("state", MotorSnapshot.NEUTRAL.toJson());
        client.send("motor.state", neutralPayload);
        client.send("teleop.release", new JsonObject());
        teleopActive = false;
        recording = false;
        previous = MotorSnapshot.NEUTRAL;
        preservedLocalHotbar = -1;
        teleopHotbarSlot = -1;
        feedback(minecraft, feedbackKey);
    }

    private static void feedback(MinecraftClient client, String translationKey) {
        if (client.player != null) {
            client.player.sendMessage(Text.translatable(translationKey), true);
        }
    }

    @Override
    public void close() {
        if (client.isConnected()) {
            JsonObject signal = new JsonObject();
            signal.addProperty("active", false);
            signal.addProperty("action", latchedHeldMotorAction.id());
            client.send("held_motor.signal", signal);
        }
        if (teleopActive) {
            if (recording) {
                client.send("record.stop", new JsonObject());
            }
            JsonObject neutralPayload = new JsonObject();
            neutralPayload.addProperty("source", "TELEOP");
            neutralPayload.add("state", MotorSnapshot.NEUTRAL.toJson());
            client.send("motor.state", neutralPayload);
            client.send("teleop.release", new JsonObject());
            teleopActive = false;
            recording = false;
        }
        client.close();
    }
}
