package com.wavy.andynative.mixin;

import com.wavy.andynative.hud.PerceptionView;
import java.util.List;
import net.minecraft.block.BlockState;
import net.minecraft.client.render.VertexConsumer;
import net.minecraft.client.render.block.BlockRenderManager;
import net.minecraft.client.render.model.BlockModelPart;
import net.minecraft.client.util.math.MatrixStack;
import net.minecraft.fluid.FluidState;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.BlockRenderView;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(BlockRenderManager.class)
public abstract class PerceptionBlockRenderMixin {
    @Inject(method = "renderBlock", at = @At("HEAD"), cancellable = true)
    private void andy$visibleBlock(BlockState state, BlockPos pos, BlockRenderView world, MatrixStack matrices,
        VertexConsumer vertices, boolean cull, List<BlockModelPart> parts, CallbackInfo ci) {
        if (!PerceptionView.allows(pos)) ci.cancel();
    }
    @Inject(method = "renderFluid", at = @At("HEAD"), cancellable = true)
    private void andy$visibleFluid(BlockPos pos, BlockRenderView world, VertexConsumer vertices,
        BlockState state, FluidState fluid, CallbackInfo ci) {
        if (!PerceptionView.allows(pos)) ci.cancel();
    }
}
