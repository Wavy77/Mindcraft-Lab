package com.wavy.andynative.mixin;

import com.google.gson.JsonObject;
import com.wavy.andynative.AndyNativeBodyClient;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.screen.slot.CraftingResultSlot;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(CraftingResultSlot.class)
public abstract class CraftingResultSlotMixin {
    @Inject(method = "onTakeItem", at = @At("HEAD"))
    private void andyNativeBody$recordCraftCompleted(
        PlayerEntity player,
        ItemStack stack,
        CallbackInfo callback
    ) {
        JsonObject event = new JsonObject();
        event.addProperty("item", stack.isEmpty()
            ? "minecraft:air"
            : Registries.ITEM.getId(stack.getItem()).toString());
        event.addProperty("count", stack.getCount());
        AndyNativeBodyClient.recordBodySemanticEvent("craft.completed", event);
    }
}
