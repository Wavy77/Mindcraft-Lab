package com.wavy.andynative.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.wavy.andynative.AndyNativeBodyClient;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.BlockItem;
import net.minecraft.item.ItemPlacementContext;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(BlockItem.class)
public abstract class BlockItemPlacementMixin {
    @WrapOperation(
        method = "place(Lnet/minecraft/item/ItemPlacementContext;)Lnet/minecraft/util/ActionResult;",
        at = @At(value = "INVOKE", target = "Lnet/minecraft/item/BlockItem;place(Lnet/minecraft/item/ItemPlacementContext;Lnet/minecraft/block/BlockState;)Z")
    )
    private boolean andyNativeBody$observePlacedBlock(BlockItem item, ItemPlacementContext context, BlockState state, Operation<Boolean> original) {
        if (!context.getWorld().isClient()) return original.call(item, context, state);
        var client = MinecraftClient.getInstance();
        var action = context.getPlayer() == client.player && context.getWorld() == client.world
            ? AndyNativeBodyClient.beforeLearningPlacement(client, context.getBlockPos(), context.getHand()) : null;
        boolean placed = original.call(item, context, state);
        AndyNativeBodyClient.learningActionChanged(client, action, placed);
        return placed;
    }
}
