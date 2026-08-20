package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

final class NativeWoodCollectorTest {
    @Test
    void validatesBoundedCollectionCounts() {
        assertDoesNotThrow(() -> NativeWoodCollector.validateRequestedCount(1));
        assertDoesNotThrow(() -> NativeWoodCollector.validateRequestedCount(64));
        assertThrows(IllegalArgumentException.class, () -> NativeWoodCollector.validateRequestedCount(0));
        assertThrows(IllegalArgumentException.class, () -> NativeWoodCollector.validateRequestedCount(65));
    }
}
