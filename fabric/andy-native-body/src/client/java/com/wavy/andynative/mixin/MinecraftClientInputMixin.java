package com.wavy.andynative.mixin;

import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import com.wavy.andynative.AndyNativeBodyClient;
import com.wavy.andynative.control.BackgroundKeyInputGate;
import net.minecraft.client.MinecraftClient;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

/**
 * Keeps background BODY world interaction inside Minecraft's vanilla key-input channel.
 *
 * Minecraft normally requires the mouse cursor to be locked before it passes a
 * held attack/use key into its interaction routine. The separate OPERATOR window
 * necessarily leaves the BODY unfocused and its real cursor unlocked. We relax
 * only that boolean guard, only while MotorExecutor is holding a BODY world-input
 * key. Vanilla still owns the raycast, breaking state, interaction manager, and
 * packets.
 */
@Mixin(MinecraftClient.class)
public abstract class MinecraftClientInputMixin {
    @ModifyExpressionValue(
        method = "handleInputEvents",
        at = @At(
            value = "INVOKE",
            target = "Lnet/minecraft/client/Mouse;isCursorLocked()Z"
        )
    )
    private boolean andyNativeBody$allowHeldWorldInputWhileUnfocused(boolean cursorLocked) {
        return BackgroundKeyInputGate.effectiveCursorLocked(
            cursorLocked,
            AndyNativeBodyClient.allowBackgroundWorldInputKey()
        );
    }
}
