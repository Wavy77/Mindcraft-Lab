package com.wavy.andynative.mixin;

import com.google.gson.JsonObject;
import com.wavy.andynative.AndyNativeBodyClient;
import net.minecraft.client.network.ClientPlayerInteractionManager;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.recipe.NetworkRecipeId;
import net.minecraft.registry.Registries;
import net.minecraft.screen.ScreenHandler;
import net.minecraft.screen.slot.Slot;
import net.minecraft.screen.slot.SlotActionType;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ClientPlayerInteractionManager.class)
public abstract class ClientPlayerInteractionManagerMixin {
    @Inject(method = "clickSlot", at = @At("HEAD"))
    private void andyNativeBody$recordSlotAction(
        int syncId,
        int slotId,
        int button,
        SlotActionType actionType,
        PlayerEntity player,
        CallbackInfo callback
    ) {
        JsonObject event = new JsonObject();
        event.addProperty("sync_id", syncId);
        event.addProperty("slot_id", slotId);
        event.addProperty("button", button);
        event.addProperty("action", actionType.name());
        ScreenHandler handler = player.currentScreenHandler;
        event.addProperty("handler", handler.getClass().getName());
        addItem(event, "cursor", handler.getCursorStack());
        if (slotId >= 0 && slotId < handler.slots.size()) {
            Slot slot = handler.getSlot(slotId);
            event.addProperty("slot_class", slot.getClass().getName());
            event.addProperty("inventory_index", slot.getIndex());
            addItem(event, "slot", slot.getStack());
        }
        AndyNativeBodyClient.recordBodySemanticEvent("inventory.slot_action", event);
    }

    @Inject(method = "clickRecipe", at = @At("HEAD"))
    private void andyNativeBody$recordRecipeSelected(
        int syncId,
        NetworkRecipeId recipeId,
        boolean craftAll,
        CallbackInfo callback
    ) {
        JsonObject event = new JsonObject();
        event.addProperty("sync_id", syncId);
        event.addProperty("network_recipe_index", recipeId.index());
        event.addProperty("craft_all", craftAll);
        AndyNativeBodyClient.recordBodySemanticEvent("recipe.selected", event);
    }

    @Inject(method = "clickButton", at = @At("HEAD"))
    private void andyNativeBody$recordContainerButton(int syncId, int buttonId, CallbackInfo callback) {
        JsonObject event = new JsonObject();
        event.addProperty("sync_id", syncId);
        event.addProperty("button_id", buttonId);
        AndyNativeBodyClient.recordBodySemanticEvent("container.button_clicked", event);
    }

    private static void addItem(JsonObject event, String prefix, ItemStack stack) {
        event.addProperty(prefix + "_item", stack.isEmpty()
            ? "minecraft:air"
            : Registries.ITEM.getId(stack.getItem()).toString());
        event.addProperty(prefix + "_count", stack.getCount());
    }
}
