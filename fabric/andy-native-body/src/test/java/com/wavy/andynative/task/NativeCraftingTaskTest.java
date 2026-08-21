package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

final class NativeCraftingTaskTest {
    @Test
    void validatesBoundedRecipeApplications() {
        assertDoesNotThrow(() -> NativeCraftingTask.validateApplications(1));
        assertDoesNotThrow(() -> NativeCraftingTask.validateApplications(64));
        assertThrows(IllegalArgumentException.class, () -> NativeCraftingTask.validateApplications(0));
        assertThrows(IllegalArgumentException.class, () -> NativeCraftingTask.validateApplications(65));
    }
}
