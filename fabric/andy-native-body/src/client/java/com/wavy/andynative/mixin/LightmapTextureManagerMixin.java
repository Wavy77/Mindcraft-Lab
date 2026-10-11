package com.wavy.andynative.mixin;

import com.wavy.andynative.AndyNativeBodyClient;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.SimpleOption;
import net.minecraft.client.render.LightmapTextureManager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/** Apply extended brightness only to Andy without bypassing option validation. */
@Mixin(LightmapTextureManager.class)
public abstract class LightmapTextureManagerMixin {
    @Redirect(method = "update", at = @At(value = "INVOKE",
        target = "Lnet/minecraft/client/option/SimpleOption;getValue()Ljava/lang/Object;"))
    private Object andyNative$bodyGamma(SimpleOption<?> option) {
        if (AndyNativeBodyClient.isBodyClient()
            && option == MinecraftClient.getInstance().options.getGamma()) {
            return 500.0D;
        }
        return option.getValue();
    }
}
