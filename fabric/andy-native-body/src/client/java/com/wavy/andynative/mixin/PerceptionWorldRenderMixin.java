package com.wavy.andynative.mixin;

import com.wavy.andynative.hud.PerceptionView;
import net.minecraft.client.render.WorldRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(WorldRenderer.class)
public abstract class PerceptionWorldRenderMixin {
    // The block stream contains no entity, sky, cloud, weather or particle observations.
    @Inject(method = {"renderSky", "renderClouds", "renderWeather", "renderParticles", "fillEntityRenderStates", "fillEntityOutlineRenderStates"},
        at = @At("HEAD"), cancellable = true)
    private void andy$observedWorldOnly(CallbackInfo ci) { if (PerceptionView.filtering()) ci.cancel(); }
}
