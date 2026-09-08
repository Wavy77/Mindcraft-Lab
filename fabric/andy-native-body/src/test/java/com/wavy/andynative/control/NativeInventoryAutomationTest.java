package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

final class NativeInventoryAutomationTest {
    @Test
    void neverReportsImmediateReadyWhileAnyGuiIsOpen() {
        assertFalse(NativeInventoryAutomation.canReturnReadyFromHotbar(4, false, true));
    }

    @Test
    void neverBypassesClosureForAnOwnedInventory() {
        assertFalse(NativeInventoryAutomation.canReturnReadyFromHotbar(4, true, false));
    }

    @Test
    void permitsImmediateReadyOnlyForHotbarItemInWorldView() {
        assertTrue(NativeInventoryAutomation.canReturnReadyFromHotbar(4, false, false));
        assertFalse(NativeInventoryAutomation.canReturnReadyFromHotbar(-1, false, false));
    }

    @Test
    void finishesClosureOnlyAfterMinecraftReportsWorldView() {
        assertFalse(NativeInventoryAutomation.canFinishClosing(4, true));
        assertTrue(NativeInventoryAutomation.canFinishClosing(4, false));
        assertFalse(NativeInventoryAutomation.canFinishClosing(-1, false));
    }

    @Test
    void inventoryOwnerIsExclusiveAndReentrantForTheSameAutomation() {
        NativeInventoryAutomation.OwnerGate gate = new NativeInventoryAutomation.OwnerGate();
        NativeInventoryAutomation planner = new NativeInventoryAutomation("route_planner");
        NativeInventoryAutomation replay = new NativeInventoryAutomation("motor_replay");

        assertTrue(gate.acquire(planner));
        assertTrue(gate.acquire(planner));
        assertFalse(gate.acquire(replay));
        assertTrue(gate.ownedByAnother(replay));
        assertEquals("route_planner", gate.ownerName());

        gate.release(replay);
        assertEquals("route_planner", gate.ownerName());
        gate.release(planner);
        assertEquals("", gate.ownerName());
        assertTrue(gate.acquire(replay));
    }

    @Test
    void itemPreferenceCannotChangeDuringAnInventoryTransaction() {
        assertTrue(NativeInventoryAutomation.shouldKeepLatchedRequest("dirt", "cobblestone", "pick_source"));
        assertTrue(NativeInventoryAutomation.shouldKeepLatchedRequest("dirt", "cobblestone", "return_displaced"));
        assertTrue(NativeInventoryAutomation.shouldKeepLatchedRequest("dirt", "cobblestone", "closing_inventory"));
        assertTrue(NativeInventoryAutomation.shouldKeepLatchedRequest("stone_shovel", "", "place_hotbar"));
        assertFalse(NativeInventoryAutomation.shouldKeepLatchedRequest("dirt", "cobblestone", "ready"));
        assertFalse(NativeInventoryAutomation.shouldKeepLatchedRequest("dirt", "dirt", "pick_source"));
    }

    @Test
    void cursorHeldToolKeepsItsLatchedTransactionActive() {
        assertTrue(NativeInventoryAutomation.hasActiveRequest("stone_shovel", "pick_source"));
        assertTrue(NativeInventoryAutomation.hasActiveRequest("stone_shovel", "place_hotbar"));
        assertTrue(NativeInventoryAutomation.hasActiveRequest("dirt", "return_displaced"));
        assertFalse(NativeInventoryAutomation.hasActiveRequest("", "place_hotbar"));
        assertFalse(NativeInventoryAutomation.hasActiveRequest("stone_shovel", "ready"));
        assertFalse(NativeInventoryAutomation.hasActiveRequest("stone_shovel", "failed"));
    }

    @Test
    void emptyRecomputedPreferenceStillServicesCursorHeldTool() {
        assertEquals(
            "stone_shovel",
            NativeInventoryAutomation.requestForTick("stone_shovel", "", "place_hotbar")
        );
        assertEquals(
            "dirt",
            NativeInventoryAutomation.requestForTick("dirt", "", "return_displaced")
        );
        assertEquals("", NativeInventoryAutomation.requestForTick("stone_shovel", "", "ready"));
        assertEquals("cobblestone", NativeInventoryAutomation.requestForTick("dirt", "cobblestone", "place_hotbar"));
    }

    @Test
    void inventoryClickPhasesRequireTheOwnedInventoryScreen() {
        assertTrue(NativeInventoryAutomation.requiresInventoryScreen("inventory_open"));
        assertTrue(NativeInventoryAutomation.requiresInventoryScreen("pick_source"));
        assertTrue(NativeInventoryAutomation.requiresInventoryScreen("place_hotbar"));
        assertTrue(NativeInventoryAutomation.requiresInventoryScreen("return_displaced"));
        assertTrue(NativeInventoryAutomation.requiresInventoryScreen("verify_hotbar"));
        assertFalse(NativeInventoryAutomation.requiresInventoryScreen("awaiting_inventory_open"));
        assertFalse(NativeInventoryAutomation.requiresInventoryScreen("closing_inventory"));
        assertFalse(NativeInventoryAutomation.requiresInventoryScreen("ready"));
    }
}
