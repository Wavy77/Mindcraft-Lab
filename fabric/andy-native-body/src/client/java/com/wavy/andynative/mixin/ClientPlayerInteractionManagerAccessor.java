package com.wavy.andynative.mixin;

import net.minecraft.client.network.ClientPlayerInteractionManager;
import net.minecraft.util.math.BlockPos;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

@Mixin(ClientPlayerInteractionManager.class)
public interface ClientPlayerInteractionManagerAccessor {
    @Accessor("breakingBlock")
    boolean andyNativeBody$isBreakingBlock();

    @Accessor("currentBreakingPos")
    BlockPos andyNativeBody$getCurrentBreakingPos();

    @Accessor("currentBreakingProgress")
    float andyNativeBody$getCurrentBreakingProgress();

    @Accessor("blockBreakingCooldown")
    int andyNativeBody$getBlockBreakingCooldown();

    @Accessor("blockBreakingSoundCooldown")
    float andyNativeBody$getBlockBreakingSoundCooldown();
}
