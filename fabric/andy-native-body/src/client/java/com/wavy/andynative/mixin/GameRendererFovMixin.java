package com.wavy.andynative.mixin;

import net.minecraft.client.render.Camera;
import net.minecraft.client.render.GameRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(GameRenderer.class)
public abstract class GameRendererFovMixin {
    // Observe the renderer's result; never invoke client actions or rendering from perception.
    @Inject(method = "getFov", at = @At("RETURN"))
    private void andy$observeProjection(Camera camera, float progress, boolean changingFov, CallbackInfoReturnable<Float> ci) {
        if (changingFov && com.wavy.andynative.AndyNativeBodyClient.isBodyClient())
            com.wavy.andynative.perception.ViewRayGrid.recordRenderedFov(ci.getReturnValue());
    }
}
