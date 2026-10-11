package com.wavy.andynative.mixin;

import net.minecraft.client.render.BuiltChunkStorage;
import net.minecraft.client.render.WorldRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** Read-only access to existing terrain storage; F10 must never replace or wait on it. */
@Mixin(WorldRenderer.class)
public interface PerceptionWorldRendererAccessor {
    @Accessor("chunks")
    BuiltChunkStorage andy$perceptionChunks();
}
