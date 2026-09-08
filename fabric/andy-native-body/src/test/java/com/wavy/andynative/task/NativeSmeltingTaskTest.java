package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

final class NativeSmeltingTaskTest {
    @Test
    void validatesRequestedCounts() {
        assertDoesNotThrow(() -> NativeSmeltingTask.validateRequestedCount(1));
        assertDoesNotThrow(() -> NativeSmeltingTask.validateRequestedCount(64));
        assertThrows(IllegalArgumentException.class, () -> NativeSmeltingTask.validateRequestedCount(0));
        assertThrows(IllegalArgumentException.class, () -> NativeSmeltingTask.validateRequestedCount(65));
    }

    @Test
    void mapsSupportedInputsToAuthoritativeOutputs() {
        assertEquals("iron_ingot", NativeSmeltingTask.outputForInput("raw_iron"));
        assertEquals("iron_ingot", NativeSmeltingTask.outputForInput("minecraft:iron_ore"));
        assertEquals("glass", NativeSmeltingTask.outputForInput("sand"));
        assertEquals("", NativeSmeltingTask.outputForInput("oak_log"));
    }

    @Test
    void countsFuelTransferredEvenWhenTheFurnaceConsumesItImmediately() {
        assertEquals(0, NativeSmeltingTask.transferredFromSource(2, 0, 2));
        assertEquals(1, NativeSmeltingTask.transferredFromSource(2, 0, 1));
        assertEquals(2, NativeSmeltingTask.transferredFromSource(2, 0, 0));
    }

    @Test
    void doesNotTreatAnUnpickedSourceStackAsTransferredFuel() {
        assertEquals(0, NativeSmeltingTask.transferredFromSource(2, 2, 0));
    }

    @Test
    void ownedFurnaceTakesPriorityOverWorldSearch() {
        assertTrue(NativeSmeltingTask.shouldPlaceOwnedFurnaceBeforeWorldSearch(1));
        assertFalse(NativeSmeltingTask.shouldPlaceOwnedFurnaceBeforeWorldSearch(0));
    }

    @Test
    void staleInterruptedReplayIsIgnoredUntilSmeltingStartsItsOwnInteraction() {
        assertFalse(NativeSmeltingTask.shouldRejectFurnaceReplay(false, "interrupted"));
        assertTrue(NativeSmeltingTask.shouldRejectFurnaceReplay(true, "interrupted"));
        assertTrue(NativeSmeltingTask.shouldRejectFurnaceReplay(true, "failed"));
        assertFalse(NativeSmeltingTask.shouldRejectFurnaceReplay(true, "running"));
    }
}
