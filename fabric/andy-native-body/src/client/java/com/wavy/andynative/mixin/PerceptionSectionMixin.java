package com.wavy.andynative.mixin;

import com.wavy.andynative.hud.PerceptionView;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.client.render.chunk.ChunkRendererRegion;
import net.minecraft.client.render.chunk.SectionBuilder;
import net.minecraft.util.math.BlockPos;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(SectionBuilder.class)
public abstract class PerceptionSectionMixin {
    // Filter at the section's initial state read, before Indigo can redirect model rendering.
    // Only the mesh sees AIR; collision, raycasts and the real world remain untouched.
    @WrapOperation(method = "build", at = @At(value = "INVOKE",
        target = "Lnet/minecraft/client/render/chunk/ChunkRendererRegion;getBlockState(Lnet/minecraft/util/math/BlockPos;)Lnet/minecraft/block/BlockState;"))
    private BlockState andy$sampledMesh(ChunkRendererRegion region, BlockPos pos, Operation<BlockState> original) {
        return PerceptionView.allows(pos) ? original.call(region, pos) : Blocks.AIR.getDefaultState();
    }
    @Inject(method = "build", at = @At("HEAD"))
    private void andy$captureSample(CallbackInfoReturnable<SectionBuilder.RenderData> ci) { PerceptionView.beginSection(); }
    @Inject(method = "build", at = @At("RETURN"))
    private void andy$releaseSample(CallbackInfoReturnable<SectionBuilder.RenderData> ci) { PerceptionView.endSection(); }
}
