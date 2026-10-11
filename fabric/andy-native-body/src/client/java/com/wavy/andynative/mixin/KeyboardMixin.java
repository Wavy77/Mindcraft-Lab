package com.wavy.andynative.mixin;

import com.wavy.andynative.AndyNativeBodyClient;
import net.minecraft.client.Keyboard;
import net.minecraft.client.input.KeyInput;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Keyboard.class)
public abstract class KeyboardMixin {
    @Inject(method = "onKey", at = @At("HEAD"), cancellable = true)
    private void andyNativeBody$handleBodyControlKeys(
        long window,
        int action,
        KeyInput input,
        CallbackInfo callback
    ) {
        if (AndyNativeBodyClient.handleBodyKeyInput(input, action)) {
            callback.cancel();
        }
    }
}
