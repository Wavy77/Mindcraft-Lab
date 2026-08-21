package com.wavy.andynative.control;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.ingame.HandledScreen;
import net.minecraft.client.gui.screen.ingame.InventoryScreen;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.screen.slot.Slot;

/**
 * Moves an existing inventory item to the hotbar by opening the player's inventory
 * with its configured key and performing ordinary left-click slot transitions.
 */
public final class NativeInventoryAutomation {
    public enum Outcome {
        WAITING,
        READY,
        FAILED
    }

    private String requestedItem = "";
    private String phase = "idle";
    private String reason = "";
    private int sourceInventoryIndex = -1;
    private int targetHotbarIndex = -1;
    private int readyHotbarSlot = -1;
    private boolean openedInventory;

    public Outcome ensureHotbar(MinecraftClient client, String itemIdentifier) {
        String normalized = stripNamespace(itemIdentifier);
        if (normalized.isBlank() || client.player == null) {
            return fail("INVALID_ITEM");
        }
        if (!normalized.equals(requestedItem)) {
            begin(normalized);
        }

        int existing = findHotbar(client, normalized);
        if (existing >= 0 && !openedInventory) {
            readyHotbarSlot = existing;
            phase = "ready";
            return Outcome.READY;
        }

        if ("opening_inventory".equals(phase)) {
            if (client.currentScreen == null) {
                NativeGuiInput.pressKeyBinding(client.options.inventoryKey);
                return Outcome.WAITING;
            }
            if (!(client.currentScreen instanceof InventoryScreen)) {
                return fail("SCREEN_CONFLICT");
            }
            openedInventory = true;
            sourceInventoryIndex = findMainInventory(client, normalized);
            if (sourceInventoryIndex < 0) return fail("ITEM_NOT_IN_INVENTORY");
            targetHotbarIndex = chooseHotbarTarget(client);
            phase = "pick_source";
        }

        if (!(client.currentScreen instanceof InventoryScreen inventoryScreen)) {
            if ("closing_inventory".equals(phase) && existing >= 0) {
                openedInventory = false;
                readyHotbarSlot = existing;
                phase = "ready";
                return Outcome.READY;
            }
            return Outcome.WAITING;
        }

        if ("pick_source".equals(phase)) {
            Slot source = playerSlot(inventoryScreen, client, sourceInventoryIndex);
            if (source == null || !source.hasStack()) return fail("SOURCE_SLOT_MISSING");
            NativeGuiInput.clickSlot(inventoryScreen, source, false);
            phase = "place_hotbar";
            return Outcome.WAITING;
        }
        if ("place_hotbar".equals(phase)) {
            Slot target = playerSlot(inventoryScreen, client, targetHotbarIndex);
            if (target == null) return fail("HOTBAR_SLOT_MISSING");
            NativeGuiInput.clickSlot(inventoryScreen, target, false);
            phase = inventoryScreen.getScreenHandler().getCursorStack().isEmpty()
                ? "verify_hotbar"
                : "return_displaced";
            return Outcome.WAITING;
        }
        if ("return_displaced".equals(phase)) {
            Slot source = playerSlot(inventoryScreen, client, sourceInventoryIndex);
            if (source == null) return fail("SOURCE_SLOT_MISSING");
            NativeGuiInput.clickSlot(inventoryScreen, source, false);
            phase = "verify_hotbar";
            return Outcome.WAITING;
        }
        if ("verify_hotbar".equals(phase)) {
            existing = findHotbar(client, normalized);
            if (existing < 0) return fail("HOTBAR_TRANSFER_NOT_CONFIRMED");
            readyHotbarSlot = existing;
            NativeGuiInput.pressScreenBinding(inventoryScreen, client.options.inventoryKey);
            phase = "closing_inventory";
            return Outcome.WAITING;
        }
        if ("closing_inventory".equals(phase)) {
            if (client.currentScreen != null) return Outcome.WAITING;
            openedInventory = false;
            existing = findHotbar(client, normalized);
            if (existing < 0) return fail("HOTBAR_TRANSFER_LOST");
            readyHotbarSlot = existing;
            phase = "ready";
            return Outcome.READY;
        }
        if ("ready".equals(phase)) return Outcome.READY;
        if ("failed".equals(phase)) return Outcome.FAILED;
        return Outcome.WAITING;
    }

    public void reset() {
        requestedItem = "";
        phase = "idle";
        reason = "";
        sourceInventoryIndex = -1;
        targetHotbarIndex = -1;
        readyHotbarSlot = -1;
        openedInventory = false;
    }

    /** Close only the inventory screen opened by this automation. Minecraft's
     * normal screen close path returns any cursor-held stack to the inventory. */
    public void closeOpenedScreen(MinecraftClient client) {
        if (openedInventory && client.currentScreen instanceof InventoryScreen screen) {
            NativeGuiInput.pressEscape(screen);
        }
        openedInventory = false;
    }

    public int readyHotbarSlot() {
        return readyHotbarSlot;
    }

    public String phase() {
        return phase;
    }

    public String reason() {
        return reason;
    }

    private void begin(String normalized) {
        reset();
        requestedItem = normalized;
        phase = "opening_inventory";
    }

    private Outcome fail(String why) {
        reason = why;
        phase = "failed";
        return Outcome.FAILED;
    }

    private static int findHotbar(MinecraftClient client, String item) {
        for (int slot = 0; slot < 9; slot++) {
            if (matches(client.player.getInventory().getStack(slot), item)) return slot;
        }
        return -1;
    }

    private static int findMainInventory(MinecraftClient client, String item) {
        for (int slot = 9; slot < 36; slot++) {
            if (matches(client.player.getInventory().getStack(slot), item)) return slot;
        }
        return -1;
    }

    private static int chooseHotbarTarget(MinecraftClient client) {
        for (int slot = 0; slot < 9; slot++) {
            if (client.player.getInventory().getStack(slot).isEmpty()) return slot;
        }
        return client.player.getInventory().getSelectedSlot();
    }

    private static Slot playerSlot(HandledScreen<?> screen, MinecraftClient client, int inventoryIndex) {
        for (Slot slot : screen.getScreenHandler().slots) {
            if (slot.inventory == client.player.getInventory() && slot.getIndex() == inventoryIndex) return slot;
        }
        return null;
    }

    private static boolean matches(ItemStack stack, String item) {
        return !stack.isEmpty() && Registries.ITEM.getId(stack.getItem()).getPath().equals(item);
    }

    private static String stripNamespace(String identifier) {
        int separator = identifier.indexOf(':');
        return separator < 0 ? identifier : identifier.substring(separator + 1);
    }
}
