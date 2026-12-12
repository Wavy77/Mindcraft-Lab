package com.wavy.andynative.control;

import com.wavy.andynative.record.KeystrokeHistoryLogger;
import com.wavy.andynative.record.MotorEpisodeRecorder;
import com.wavy.andynative.record.TeleoperationMemory;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;

public final class MotorExecutor {
    private final MotorIntentBus bus;
    private final MotorEpisodeRecorder recorder;
    private final KeystrokeHistoryLogger keystrokeHistory;
    private final TeleoperationMemory teleoperationMemory;
    private MotorSnapshot last = MotorSnapshot.NEUTRAL;
    private MotorSnapshot directKeys = MotorSnapshot.NEUTRAL;
    private MotorSource lastSource = MotorSource.NEUTRAL;

    public MotorExecutor(
        MotorIntentBus bus,
        MotorEpisodeRecorder recorder,
        KeystrokeHistoryLogger keystrokeHistory,
        TeleoperationMemory teleoperationMemory
    ) {
        this.bus = bus;
        this.recorder = recorder;
        this.keystrokeHistory = keystrokeHistory;
        this.teleoperationMemory = teleoperationMemory;
    }

    public MotorSnapshot tick(MinecraftClient client, long clientTick, MotorSnapshot panel) {
        directKeys = MotorSnapshot.NEUTRAL;
        MotorIntentBus.ResolvedIntent resolved = bus.drain(System.nanoTime());
        MotorSnapshot requested = client.currentScreen == null ? resolved.snapshot() : MotorSnapshot.NEUTRAL;
        if (client.currentScreen == null && resolved.source() == MotorSource.TELEOP) {
            requested = requested.withPanelInput(panel);
        }
        apply(client, requested);
        observe(client, clientTick, resolved.source(), requested);
        return requested;
    }

    /** Reads physical state before exposing the panel overlay to vanilla's key queries. */
    public MotorSnapshot tickDirect(MinecraftClient client, long clientTick, double mouseDx, double mouseDy, MotorSnapshot panel) {
        directKeys = MotorSnapshot.NEUTRAL;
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
        MotorSnapshot applied = physical.withPanelInput(panel);
        if (client.currentScreen == null && !panel.equals(MotorSnapshot.NEUTRAL)) {
            directKeys = applied.extraKeysOver(physical);
            if (applied.use() && !physical.use() && !last.use()) {
                // Queue the vanilla use edge without changing the physical key state.
                KeyBinding.onKeyPressed(InputUtil.fromTranslationKey(client.options.useKey.getBoundKeyTranslationKey()));
            }
            if (mouseDx == 0 && mouseDy == 0) applyLook(client, applied);
        }
        observe(client, clientTick, MotorSource.TELEOP, applied);
        return applied;
    }

    public boolean directKeyHeld(MinecraftClient client, KeyBinding key) {
        if (client.currentScreen != null || directKeys == MotorSnapshot.NEUTRAL) return false;
        var keys = client.options;
        return (key == keys.forwardKey && directKeys.forward()) || (key == keys.backKey && directKeys.backward())
            || (key == keys.leftKey && directKeys.left()) || (key == keys.rightKey && directKeys.right())
            || (key == keys.jumpKey && directKeys.jump()) || (key == keys.sprintKey && directKeys.sprint())
            || (key == keys.sneakKey && directKeys.sneak()) || (key == keys.attackKey && directKeys.attack())
            || (key == keys.useKey && directKeys.use());
    }

    public void clearDirectKeys() { directKeys = MotorSnapshot.NEUTRAL; }

    public void neutralize(MinecraftClient client) {
        clearDirectKeys();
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
        if (source == MotorSource.TELEOP) {
            teleoperationMemory.recordMotor(snapshot, clientTick);
        }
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
        applyLook(client, state);
    }

    private static void applyLook(MinecraftClient client, MotorSnapshot state) {
        if (client.player != null && (state.mouseDx() != 0.0 || state.mouseDy() != 0.0)) {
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
