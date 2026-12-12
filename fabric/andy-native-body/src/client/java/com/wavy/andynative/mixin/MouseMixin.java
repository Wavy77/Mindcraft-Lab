package com.wavy.andynative.mixin;

import com.wavy.andynative.AndyNativeBodyClient;
import net.minecraft.client.Mouse;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.input.MouseInput;
import org.lwjgl.glfw.GLFW;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Mouse.class)
public abstract class MouseMixin {
    @Shadow private double cursorDeltaX;
    @Shadow private double cursorDeltaY;

    @Inject(method = "onMouseButton", at = @At("HEAD"), cancellable = true)
    private void andyNativeBody$inspectDiffuserNode(long window, MouseInput mouse, int action, CallbackInfo callback) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (action == GLFW.GLFW_PRESS && mouse.button() == GLFW.GLFW_MOUSE_BUTTON_LEFT
            && window == client.getWindow().getHandle() && AndyNativeBodyClient.inspectPhysicsDiffuser(client))
            callback.cancel();
    }

    @Inject(method = "updateMouse", at = @At("HEAD"), cancellable = true)
    private void andyNativeBody$captureTeleopMouse(double timeDelta, CallbackInfo callback) {
        if (AndyNativeBodyClient.captureOperatorMouse(cursorDeltaX, cursorDeltaY)) {
            cursorDeltaX = 0.0;
            cursorDeltaY = 0.0;
            callback.cancel();
            return;
        }
        AndyNativeBodyClient.observeBodyMouse(cursorDeltaX, cursorDeltaY);
    }
}
