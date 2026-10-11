package com.wavy.andynative.mixin;

import com.wavy.andynative.hud.PerceptionView;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.client.render.block.entity.BlockEntityRenderManager;
import net.minecraft.client.render.block.entity.state.BlockEntityRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(BlockEntityRenderManager.class)
public abstract class PerceptionBlockEntityMixin {
    @Inject(method = "getRenderState", at = @At("HEAD"), cancellable = true)
    private void andy$visibleBlockEntity(BlockEntity entity, float progress,
        net.minecraft.client.render.command.ModelCommandRenderer.CrumblingOverlayCommand overlay,
        CallbackInfoReturnable<BlockEntityRenderState> ci) {
        if (!PerceptionView.allows(entity.getPos())) ci.setReturnValue(null);
    }
}
