package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

final class NativeCraftingTaskTest {
    @Test
    void validatesBoundedRecipeApplications() {
        assertDoesNotThrow(() -> NativeCraftingTask.validateApplications(1));
        assertDoesNotThrow(() -> NativeCraftingTask.validateApplications(64));
        assertThrows(IllegalArgumentException.class, () -> NativeCraftingTask.validateApplications(0));
        assertThrows(IllegalArgumentException.class, () -> NativeCraftingTask.validateApplications(65));
    }

    @Test
    void ownedCraftingTableTakesPriorityOverWorldSearch() {
        assertTrue(NativeCraftingTask.shouldPlaceOwnedTableBeforeWorldSearch(1));
        assertFalse(NativeCraftingTask.shouldPlaceOwnedTableBeforeWorldSearch(0));
    }

    @Test
    void staleInterruptedReplayIsIgnoredUntilCraftingStartsItsOwnInteraction() {
        assertFalse(NativeCraftingTask.shouldRejectCraftingTableReplay(false, "interrupted"));
        assertTrue(NativeCraftingTask.shouldRejectCraftingTableReplay(true, "interrupted"));
        assertTrue(NativeCraftingTask.shouldRejectCraftingTableReplay(true, "failed"));
        assertFalse(NativeCraftingTask.shouldRejectCraftingTableReplay(true, "running"));
    }
}
