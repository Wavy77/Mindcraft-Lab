package com.wavy.andynative.mixin;

import net.minecraft.client.MinecraftClient;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Invoker;

@Mixin(MinecraftClient.class)
public interface MinecraftClientInvoker {
    @Invoker("doAttack")
    boolean andyNativeBody$doAttack();

    @Invoker("doItemUse")
    void andyNativeBody$doItemUse();

    @Invoker("handleBlockBreaking")
    void andyNativeBody$handleBlockBreaking(boolean breaking);
}
