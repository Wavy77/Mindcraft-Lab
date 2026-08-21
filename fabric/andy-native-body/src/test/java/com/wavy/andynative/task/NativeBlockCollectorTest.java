package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Set;
import org.junit.jupiter.api.Test;

final class NativeBlockCollectorTest {
    @Test
    void validatesBoundedCollectionCounts() {
        assertDoesNotThrow(() -> NativeBlockCollector.validateRequestedCount(1));
        assertDoesNotThrow(() -> NativeBlockCollector.validateRequestedCount(64));
        assertThrows(IllegalArgumentException.class, () -> NativeBlockCollector.validateRequestedCount(0));
        assertThrows(IllegalArgumentException.class, () -> NativeBlockCollector.validateRequestedCount(65));
    }

    @Test
    void preservesLegacyBlockAliasesAndSemanticDrops() {
        assertEquals(Set.of("dirt", "grass_block"), NativeBlockCollector.acceptedBlockPaths("dirt"));
        assertTrue(NativeBlockCollector.acceptedBlockPaths("iron_ore").contains("deepslate_iron_ore"));
        assertEquals(Set.of("cobblestone"), NativeBlockCollector.acceptedDropPaths("stone"));
        assertEquals(Set.of("gravel", "flint"), NativeBlockCollector.acceptedDropPaths("gravel"));
    }
}
