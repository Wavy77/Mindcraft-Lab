package com.wavy.andynative.control;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.ingame.HandledScreen;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.screen.slot.Slot;

/** Direct GUI observations and specified slot inputs, without recipe or task selection. */
public final class PrimitiveGuiControl {
    private PrimitiveGuiControl() {}

    public static JsonObject execute(MinecraftClient client, JsonObject request, boolean remoteOwner) {
        String action = request.has("action") ? request.get("action").getAsString() : "status";
        if (!"status".equals(action) && !remoteOwner) throw new IllegalStateException("REMOTE_TELEOP_REQUIRED");
        if (client.player == null) throw new IllegalStateException("PLAYER_NOT_IN_WORLD");
        switch (action) {
            case "status" -> {}
            case "inventory" -> {
                if (client.currentScreen != null) throw new IllegalStateException("SCREEN_ALREADY_OPEN");
                NativeGuiInput.pressKeyBinding(client.options.inventoryKey);
            }
            case "close" -> {
                if (client.currentScreen != null) NativeGuiInput.pressEscape(client.currentScreen);
            }
            case "click" -> {
                if (!(client.currentScreen instanceof HandledScreen<?> screen))
                    throw new IllegalStateException("HANDLED_SCREEN_REQUIRED");
                int slotId = request.get("slot").getAsInt();
                if (request.has("sync_id") && request.get("sync_id").getAsInt() != screen.getScreenHandler().syncId)
                    throw new IllegalStateException("STALE_SCREEN");
                Slot slot = screen.getScreenHandler().slots.stream().filter(s -> s.id == slotId)
                    .findFirst().orElseThrow(() -> new IllegalArgumentException("INVALID_SLOT"));
                String button = request.has("button") ? request.get("button").getAsString() : "left";
                boolean shift = request.has("shift") && request.get("shift").getAsBoolean();
                if ("left".equals(button)) NativeGuiInput.clickSlot(screen, slot, shift);
                else if ("right".equals(button) && !shift) NativeGuiInput.rightClickSlot(screen, slot);
                else throw new IllegalArgumentException("INVALID_BUTTON");
            }
            default -> throw new IllegalArgumentException("INVALID_GUI_ACTION");
        }
        JsonObject result = new JsonObject();
        result.addProperty("schema", "andy_primitive_gui_v1");
        if (request.has("request_id")) result.add("request_id", request.get("request_id").deepCopy());
        result.addProperty("screen", client.currentScreen == null ? "none" : client.currentScreen.getClass().getSimpleName());
        result.addProperty("sync_id", client.player.currentScreenHandler.syncId);
        result.add("cursor", stack(client.player.currentScreenHandler.getCursorStack()));
        JsonArray slots = new JsonArray();
        if (client.currentScreen instanceof HandledScreen<?> screen) {
            for (Slot slot : screen.getScreenHandler().slots) {
                JsonObject entry = stack(slot.getStack());
                entry.addProperty("slot", slot.id);
                entry.addProperty("inventory_index", slot.getIndex());
                entry.addProperty("x", slot.x);
                entry.addProperty("y", slot.y);
                slots.add(entry);
            }
        }
        result.add("slots", slots);
        return result;
    }

    private static JsonObject stack(ItemStack stack) {
        JsonObject result = new JsonObject();
        result.addProperty("item", Registries.ITEM.getId(stack.getItem()).toString());
        result.addProperty("count", stack.getCount());
        return result;
    }
}
