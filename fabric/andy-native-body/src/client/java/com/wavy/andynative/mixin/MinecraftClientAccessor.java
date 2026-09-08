package com.wavy.andynative.mixin;

import net.minecraft.client.MinecraftClient;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** Read-only client diagnostics; this accessor cannot initiate attacks or interactions. */
@Mixin(MinecraftClient.class)
public interface MinecraftClientAccessor {
    @Accessor("attackCooldown")
    int andyNativeBody$getAttackCooldown();
}
