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
    private static final int SCREEN_TRANSITION_TIMEOUT_TICKS = 40;
    private static final OwnerGate OWNER_GATE = new OwnerGate();

    public enum Outcome {
        WAITING,
        READY,
        FAILED
    }

    private final String ownerName;
    private String requestedItem = "";
    private String deferredItem = "";
    private String phase = "idle";
    private String reason = "";
    private String cursorItem = "";
    private int sourceInventoryIndex = -1;
    private int targetHotbarIndex = -1;
    private int readyHotbarSlot = -1;
    private int phaseTicks;
    private long openPulseCount;
    private long closePulseCount;
    private boolean openedInventory;
    private boolean ownsInventory;
    private boolean openPulseSent;
    private boolean closePulseSent;

    public NativeInventoryAutomation() {
        this("inventory_automation");
    }

    public NativeInventoryAutomation(String ownerName) {
        this.ownerName = ownerName == null || ownerName.isBlank() ? "inventory_automation" : ownerName;
    }

    public Outcome ensureHotbar(MinecraftClient client, String itemIdentifier) {
        String incomingItem = stripNamespace(itemIdentifier);
        updateCursorItem(client);
        if (client.player == null) {
            return fail(client, "INVALID_ITEM");
        }
        // Moving a stack temporarily removes it from PlayerInventory while the
        // InventoryScreen cursor owns it. Callers that recompute a preferred
        // material/tool from PlayerInventory can consequently report an empty
        // preference in the middle of our transaction. Continue the latched
        // request until the cursor stack has been placed and returned instead of
        // abandoning the GUI state machine with an item still on the cursor.
        incomingItem = requestForTick(requestedItem, incomingItem, phase);
        if (incomingItem.isBlank()) {
            return fail(client, "INVALID_ITEM");
        }
        if (requestedItem.isBlank()) {
            begin(incomingItem);
        } else if (!incomingItem.equals(requestedItem)) {
            if (shouldKeepLatchedRequest(requestedItem, incomingItem, phase)) {
                // Inventory clicks span multiple client ticks. Keep completing the
                // item selected at transaction start even if a caller recomputes a
                // different preference while the original stack is on the cursor.
                deferredItem = incomingItem;
            } else {
                begin(incomingItem);
            }
        } else {
            deferredItem = "";
        }
        boolean requestDeferred = !incomingItem.equals(requestedItem);
        String activeItem = requestedItem;

        // A second automation may observe an empty screen during the tick between
        // the owner's E pulse and InventoryScreen becoming visible. It must not
        // start or finish a competing operation in that gap.
        if (ownedByAnotherAutomation()) return Outcome.WAITING;

        int existing = findHotbar(client, activeItem);
        if ("ready".equals(phase) && existing < 0) {
            // Another owner may have replaced our cached hotbar slot.
            begin(activeItem);
        }
        if (canReturnReadyFromHotbar(existing, openedInventory, client.currentScreen != null)) {
            readyHotbarSlot = existing;
            setPhase("ready");
            releaseOwnership();
            return requestDeferred ? Outcome.WAITING : Outcome.READY;
        }

        if ("waiting_for_inventory_owner".equals(phase)) {
            if (client.currentScreen != null || !acquireOwnership()) {
                return Outcome.WAITING;
            }
            NativeGuiInput.pressKeyBinding(client.options.inventoryKey);
            openPulseSent = true;
            openPulseCount++;
            setPhase("awaiting_inventory_open");
            return Outcome.WAITING;
        }

        if ("awaiting_inventory_open".equals(phase)) {
            phaseTicks++;
            if (client.currentScreen == null) {
                return phaseTicks > SCREEN_TRANSITION_TIMEOUT_TICKS
                    ? fail(client, "INVENTORY_OPEN_TIMEOUT")
                    : Outcome.WAITING;
            }
            if (!(client.currentScreen instanceof InventoryScreen)) {
                return fail(client, "SCREEN_CONFLICT");
            }
            openedInventory = true;
            setPhase("inventory_open");
        }

        if ("inventory_open".equals(phase)) {
            // The requested stack can arrive in the hotbar during the tick
            // between requesting the inventory screen and observing it open.
            // We still own that screen and must close it before reporting READY;
            // otherwise MotorExecutor correctly suppresses all world input.
            if (existing >= 0) {
                readyHotbarSlot = existing;
                requestClose((InventoryScreen) client.currentScreen);
                return Outcome.WAITING;
            }
            sourceInventoryIndex = findMainInventory(client, activeItem);
            if (sourceInventoryIndex < 0) return fail(client, "ITEM_NOT_IN_INVENTORY");
            targetHotbarIndex = chooseHotbarTarget(client);
            setPhase("pick_source");
        }

        if (!(client.currentScreen instanceof InventoryScreen inventoryScreen)) {
            if (client.currentScreen != null) {
                return fail(client, "SCREEN_CONFLICT");
            }
            if ("closing_inventory".equals(phase)
                && canFinishClosing(existing, client.currentScreen != null)) {
                openedInventory = false;
                readyHotbarSlot = existing;
                setPhase("ready");
                releaseOwnership();
                return requestDeferred ? Outcome.WAITING : Outcome.READY;
            }
            if ("closing_inventory".equals(phase)) {
                phaseTicks++;
                if (phaseTicks > SCREEN_TRANSITION_TIMEOUT_TICKS) {
                    return fail(client, "INVENTORY_CLOSE_TIMEOUT");
                }
            } else if (requiresInventoryScreen(phase)) {
                phaseTicks++;
                if (phaseTicks > SCREEN_TRANSITION_TIMEOUT_TICKS) {
                    return fail(client, "INVENTORY_SCREEN_LOST_DURING_" + phase.toUpperCase());
                }
            }
            return Outcome.WAITING;
        }

        if ("pick_source".equals(phase)) {
            Slot source = playerSlot(inventoryScreen, client, sourceInventoryIndex);
            if (source == null || !source.hasStack()) return fail(client, "SOURCE_SLOT_MISSING");
            NativeGuiInput.clickSlot(inventoryScreen, source, false);
            updateCursorItem(client);
            if (!matches(inventoryScreen.getScreenHandler().getCursorStack(), activeItem)) {
                return fail(client, "SOURCE_PICKUP_NOT_CONFIRMED");
            }
            setPhase("place_hotbar");
            return Outcome.WAITING;
        }
        if ("place_hotbar".equals(phase)) {
            Slot target = playerSlot(inventoryScreen, client, targetHotbarIndex);
            if (target == null) return fail(client, "HOTBAR_SLOT_MISSING");
            NativeGuiInput.clickSlot(inventoryScreen, target, false);
            updateCursorItem(client);
            setPhase(inventoryScreen.getScreenHandler().getCursorStack().isEmpty()
                ? "verify_hotbar"
                : "return_displaced");
            return Outcome.WAITING;
        }
        if ("return_displaced".equals(phase)) {
            Slot source = playerSlot(inventoryScreen, client, sourceInventoryIndex);
            if (source == null) return fail(client, "SOURCE_SLOT_MISSING");
            NativeGuiInput.clickSlot(inventoryScreen, source, false);
            updateCursorItem(client);
            setPhase("verify_hotbar");
            return Outcome.WAITING;
        }
        if ("verify_hotbar".equals(phase)) {
            existing = findHotbar(client, activeItem);
            if (existing < 0) return fail(client, "HOTBAR_TRANSFER_NOT_CONFIRMED");
            if (!inventoryScreen.getScreenHandler().getCursorStack().isEmpty()) {
                return fail(client, "CURSOR_STACK_NOT_RETURNED");
            }
            readyHotbarSlot = existing;
            requestClose(inventoryScreen);
            return Outcome.WAITING;
        }
        if ("closing_inventory".equals(phase)) {
            phaseTicks++;
            if (client.currentScreen != null) {
                return phaseTicks > SCREEN_TRANSITION_TIMEOUT_TICKS
                    ? fail(client, "INVENTORY_CLOSE_TIMEOUT")
                    : Outcome.WAITING;
            }
            openedInventory = false;
            existing = findHotbar(client, activeItem);
            if (existing < 0) return fail(client, "HOTBAR_TRANSFER_LOST");
            readyHotbarSlot = existing;
            setPhase("ready");
            releaseOwnership();
            return requestDeferred ? Outcome.WAITING : Outcome.READY;
        }
        if ("ready".equals(phase)) {
            return client.currentScreen == null ? Outcome.READY : Outcome.WAITING;
        }
        if ("failed".equals(phase)) return Outcome.FAILED;
        return Outcome.WAITING;
    }

    public void reset() {
        releaseOwnership();
        requestedItem = "";
        deferredItem = "";
        phase = "idle";
        reason = "";
        cursorItem = "";
        sourceInventoryIndex = -1;
        targetHotbarIndex = -1;
        readyHotbarSlot = -1;
        phaseTicks = 0;
        openedInventory = false;
        openPulseSent = false;
        closePulseSent = false;
    }

    /** Close only the inventory screen opened by this automation. Minecraft's
     * normal screen close path returns any cursor-held stack to the inventory. */
    public void closeOpenedScreen(MinecraftClient client) {
        if (openedInventory && !closePulseSent && client.currentScreen instanceof InventoryScreen screen) {
            NativeGuiInput.pressEscape(screen);
            closePulseSent = true;
            closePulseCount++;
        }
        openedInventory = false;
        releaseOwnership();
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

    public String ownerName() {
        return ownerName;
    }

    public String requestedItem() {
        return requestedItem;
    }

    public String deferredItem() {
        return deferredItem;
    }

    public String cursorItem() {
        return cursorItem;
    }

    public boolean hasActiveRequest() {
        return hasActiveRequest(requestedItem, phase);
    }

    public boolean ownsInventory() {
        return ownsInventory;
    }

    public boolean openPulseSent() {
        return openPulseSent;
    }

    public boolean closePulseSent() {
        return closePulseSent;
    }

    public long openPulseCount() {
        return openPulseCount;
    }

    public long closePulseCount() {
        return closePulseCount;
    }

    public static String activeOwnerName() {
        return OWNER_GATE.ownerName();
    }

    private void begin(String normalized) {
        reset();
        requestedItem = normalized;
        setPhase("waiting_for_inventory_owner");
    }

    private Outcome fail(MinecraftClient client, String why) {
        if (openedInventory && !closePulseSent && client != null
            && client.currentScreen instanceof InventoryScreen screen) {
            NativeGuiInput.pressEscape(screen);
            closePulseSent = true;
            closePulseCount++;
        }
        reason = why;
        setPhase("failed");
        openedInventory = false;
        releaseOwnership();
        return Outcome.FAILED;
    }

    private void requestClose(InventoryScreen screen) {
        if (!closePulseSent) {
            NativeGuiInput.pressEscape(screen);
            closePulseSent = true;
            closePulseCount++;
        }
        setPhase("closing_inventory");
    }

    private void setPhase(String next) {
        if (!next.equals(phase)) {
            phase = next;
            phaseTicks = 0;
        }
    }

    private boolean acquireOwnership() {
        if (OWNER_GATE.acquire(this)) {
            ownsInventory = true;
            return true;
        }
        return false;
    }

    private boolean ownedByAnotherAutomation() {
        return OWNER_GATE.ownedByAnother(this);
    }

    private void releaseOwnership() {
        OWNER_GATE.release(this);
        ownsInventory = false;
    }

    private void updateCursorItem(MinecraftClient client) {
        if (client == null || !(client.currentScreen instanceof InventoryScreen screen)) {
            cursorItem = "";
            return;
        }
        ItemStack cursor = screen.getScreenHandler().getCursorStack();
        cursorItem = cursor.isEmpty() ? "" : Registries.ITEM.getId(cursor.getItem()).getPath();
    }

    static boolean canReturnReadyFromHotbar(int existingSlot, boolean openedInventory, boolean screenOpen) {
        return existingSlot >= 0 && !openedInventory && !screenOpen;
    }

    static boolean canFinishClosing(int existingSlot, boolean screenOpen) {
        return existingSlot >= 0 && !screenOpen;
    }

    static boolean shouldKeepLatchedRequest(String currentItem, String incomingItem, String phase) {
        return currentItem != null
            && !currentItem.isBlank()
            && incomingItem != null
            && !currentItem.equals(incomingItem)
            && !"idle".equals(phase)
            && !"ready".equals(phase)
            && !"failed".equals(phase);
    }

    static boolean hasActiveRequest(String currentItem, String phase) {
        return currentItem != null
            && !currentItem.isBlank()
            && phase != null
            && !"idle".equals(phase)
            && !"ready".equals(phase)
            && !"failed".equals(phase);
    }

    static String requestForTick(String currentItem, String incomingItem, String phase) {
        String incoming = incomingItem == null ? "" : incomingItem;
        return incoming.isBlank() && hasActiveRequest(currentItem, phase)
            ? currentItem
            : incoming;
    }

    static boolean requiresInventoryScreen(String phase) {
        return "inventory_open".equals(phase)
            || "pick_source".equals(phase)
            || "place_hotbar".equals(phase)
            || "return_displaced".equals(phase)
            || "verify_hotbar".equals(phase);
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

    static final class OwnerGate {
        private NativeInventoryAutomation owner;

        synchronized boolean acquire(NativeInventoryAutomation candidate) {
            if (owner != null && owner != candidate) return false;
            owner = candidate;
            return true;
        }

        synchronized boolean ownedByAnother(NativeInventoryAutomation candidate) {
            return owner != null && owner != candidate;
        }

        synchronized void release(NativeInventoryAutomation candidate) {
            if (owner == candidate) owner = null;
        }

        synchronized String ownerName() {
            return owner == null ? "" : owner.ownerName;
        }
    }
}
