package com.wavy.andynative.control;

import com.wavy.andynative.mixin.MinecraftClientInvoker;
import com.wavy.andynative.record.MotorEpisodeRecorder;
import net.minecraft.client.MinecraftClient;

public final class MotorExecutor {
    private final MotorIntentBus bus;
    private final MotorEpisodeRecorder recorder;
    private MotorSnapshot last = MotorSnapshot.NEUTRAL;
    private MotorSource lastSource = MotorSource.NEUTRAL;

    public MotorExecutor(MotorIntentBus bus, MotorEpisodeRecorder recorder) {
        this.bus = bus;
        this.recorder = recorder;
    }

    public void tick(MinecraftClient client, long clientTick) {
        MotorIntentBus.ResolvedIntent resolved = bus.drain(System.nanoTime());
        MotorSnapshot requested = client.currentScreen == null ? resolved.snapshot() : MotorSnapshot.NEUTRAL;
        apply(client, requested);
        recorder.recordApplied(client, clientTick, resolved.source(), requested);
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
        client.options.attackKey.setPressed(state.attack());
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
        if (state.attack() && !last.attack()) {
            ((MinecraftClientInvoker) client).andyNativeBody$doAttack();
        }
        ((MinecraftClientInvoker) client).andyNativeBody$handleBlockBreaking(state.attack());
        if (state.use() && !last.use()) {
            ((MinecraftClientInvoker) client).andyNativeBody$doItemUse();
        }
    }
}
