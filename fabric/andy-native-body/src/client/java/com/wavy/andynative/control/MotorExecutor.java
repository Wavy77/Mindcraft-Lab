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
        recorder.recordApplied(client, clientTick, resolved.source(), requested);
        keystrokeHistory.record(clientTick, requested);
        last = requested.withoutMouseDelta();
        lastSource = resolved.source();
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
