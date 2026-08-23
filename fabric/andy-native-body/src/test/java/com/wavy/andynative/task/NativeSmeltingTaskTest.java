package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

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
}
