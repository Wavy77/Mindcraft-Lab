package com.wavy.andynative.control;

import com.wavy.andynative.record.KeystrokeHistoryLogger;
import com.wavy.andynative.record.MotorEpisodeRecorder;
import net.minecraft.client.MinecraftClient;

public final class MotorExecutor {
    private final MotorIntentBus bus;
    private final MotorEpisodeRecorder recorder;
    private final KeystrokeHistoryLogger keystrokeHistory;
    private MotorSnapshot last = MotorSnapshot.NEUTRAL;
    private MotorSource lastSource = MotorSource.NEUTRAL;

    public MotorExecutor(
        MotorIntentBus bus,
        MotorEpisodeRecorder recorder,
        KeystrokeHistoryLogger keystrokeHistory
    ) {
        this.bus = bus;
        this.recorder = recorder;
        this.keystrokeHistory = keystrokeHistory;
    }

    public void tick(MinecraftClient client, long clientTick) {
        MotorIntentBus.ResolvedIntent resolved = bus.drain(System.nanoTime());
        MotorSnapshot requested = client.currentScreen == null ? resolved.snapshot() : MotorSnapshot.NEUTRAL;
        apply(client, requested);
        observe(client, clientTick, resolved.source(), requested);
    }

    /**
     * Observes vanilla input without writing any key state back to Minecraft.
     * This is the critical boundary for focused, direct BODY teleoperation.
     */
    public void tickDirect(MinecraftClient client, long clientTick, double mouseDx, double mouseDy) {
        int hotbarSlot = client.player == null ? -1 : client.player.getInventory().getSelectedSlot();
        MotorSnapshot physical = client.currentScreen == null
            ? new MotorSnapshot(
                client.options.forwardKey.isPressed(),
                client.options.backKey.isPressed(),
                client.options.leftKey.isPressed(),
                client.options.rightKey.isPressed(),
                client.options.jumpKey.isPressed(),
                client.options.sprintKey.isPressed(),
                client.options.sneakKey.isPressed(),
                client.options.attackKey.isPressed(),
                client.options.useKey.isPressed(),
                hotbarSlot,
                mouseDx,
                mouseDy
            )
            : new MotorSnapshot(
                false, false, false, false, false, false, false, false, false,
                hotbarSlot, 0.0, 0.0
            );
        observe(client, clientTick, MotorSource.TELEOP, physical);
    }

    public void neutralize(MinecraftClient client) {
        apply(client, MotorSnapshot.NEUTRAL);
        last = MotorSnapshot.NEUTRAL;
        lastSource = MotorSource.NEUTRAL;
    }

    public MotorSnapshot lastSnapshot() {
        return last;
    }

    public MotorSource lastSource() {
        return lastSource;
    }

    private void observe(MinecraftClient client, long clientTick, MotorSource source, MotorSnapshot snapshot) {
        recorder.recordApplied(client, clientTick, source, snapshot);
        keystrokeHistory.record(clientTick, snapshot);
        last = snapshot.withoutMouseDelta();
        lastSource = source;
    }

    private void apply(MinecraftClient client, MotorSnapshot state) {
        client.options.forwardKey.setPressed(state.forward());
        client.options.backKey.setPressed(state.backward());
        client.options.leftKey.setPressed(state.left());
        client.options.rightKey.setPressed(state.right());
        client.options.jumpKey.setPressed(state.jump());
        client.options.sprintKey.setPressed(state.sprint());
        client.options.sneakKey.setPressed(state.sneak());
        // World attacks and uses intentionally end at the vanilla keybindings.
        // Minecraft's normal input loop owns all block interaction and packets.
        client.options.attackKey.setPressed(state.attack());
        if (state.use() && !last.use()) {
            // A physical mouse press both marks the binding held and increments
            // its press counter. setPressed(true) alone does only the former, so
            // vanilla's wasPressed() right-click path never sees a background
            // BODY click. Reproduce the missing key-binding edge, not the world
            // interaction or packet.
            NativeGuiInput.pressKeyBinding(client.options.useKey);
        }
        client.options.useKey.setPressed(state.use());

        if (client.player == null) {
            return;
        }
        if (state.hotbarSlot() >= 0 && state.hotbarSlot() <= 8) {
            client.player.getInventory().setSelectedSlot(state.hotbarSlot());
        }
        if (state.mouseDx() != 0.0 || state.mouseDy() != 0.0) {
            MouseCountScaler.ScaledDelta scaled = MouseCountScaler.scale(
                state.mouseDx(),
                state.mouseDy(),
                client.options.getMouseSensitivity().getValue(),
                client.options.getInvertMouseX().getValue(),
                client.options.getInvertMouseY().getValue()
            );
            client.player.changeLookDirection(scaled.dx(), scaled.dy());
        }
    }
}
