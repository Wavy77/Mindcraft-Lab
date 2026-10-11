package com.wavy.andynative.mixin;

import com.google.gson.JsonObject;
import com.wavy.andynative.AndyNativeBodyClient;
import net.minecraft.client.network.ClientPlayerEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(ClientPlayerEntity.class)
public abstract class ClientPlayerEntityMixin {
    @Inject(method = "dropSelectedItem", at = @At("HEAD"))
    private void andyNativeBody$recordItemDrop(boolean entireStack, CallbackInfoReturnable<Boolean> callback) {
        ClientPlayerEntity player = (ClientPlayerEntity) (Object) this;
        ItemStack stack = player.getMainHandStack();
        JsonObject event = new JsonObject();
        event.addProperty("item", stack.isEmpty()
            ? "minecraft:air"
            : Registries.ITEM.getId(stack.getItem()).toString());
        event.addProperty("count_before", stack.getCount());
        event.addProperty("entire_stack", entireStack);
        AndyNativeBodyClient.recordBodySemanticEvent("item.dropped", event);
    }
}
