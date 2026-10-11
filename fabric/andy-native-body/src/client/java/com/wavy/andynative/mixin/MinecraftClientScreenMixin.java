package com.wavy.andynative.mixin;

import com.wavy.andynative.AndyNativeBodyClient;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MinecraftClient.class)
public abstract class MinecraftClientScreenMixin {
    @Inject(method = "setScreen", at = @At("TAIL"))
    private void andyNativeBody$recordScreenChanged(Screen screen, CallbackInfo callback) {
        AndyNativeBodyClient.recordBodyScreenChanged(screen);
    }
}
