package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class NativeBlockCollectorTest {
    @Test
    void exhaustsAnUnchangedLocalSearchAfterTwoCompletePasses() {
        assertFalse(NativeBlockCollector.searchPassExhausted(1));
        assertTrue(NativeBlockCollector.searchPassExhausted(2));
    }

    @Test
    void pickupEvidenceAcceptsInventoryRecoveryAfterScaffoldConsumption() {
        assertTrue(NativeBlockCollector.pickupInventoryEvidence(3, 2, 3, true));
        assertTrue(NativeBlockCollector.pickupInventoryEvidence(3, 3, 4, false));
        assertFalse(NativeBlockCollector.pickupInventoryEvidence(3, 2, 2, true));
        assertFalse(NativeBlockCollector.pickupInventoryEvidence(3, 2, 3, false));
    }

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
        assertEquals(Set.of("stone"), NativeBlockCollector.acceptedBlockPaths("Stone"));
    }

    @Test
    void resolvesAnyLogFamiliesToStablePlankBindings() {
        assertTrue(NativeBlockCollector.isAnyLog("any_log"));
        assertTrue(NativeBlockCollector.isAnyLog("minecraft:logs"));
        assertEquals("oak_planks", NativeBlockCollector.plankTypeForLog("oak_log"));
        assertEquals("spruce_planks", NativeBlockCollector.plankTypeForLog("stripped_spruce_wood"));
        assertEquals("crimson_planks", NativeBlockCollector.plankTypeForLog("crimson_stem"));
        assertEquals("bamboo_planks", NativeBlockCollector.plankTypeForLog("bamboo_block"));
    }

    @Test
    void fallenDropFallbackIncludesGroundBelowTallTrunks() {
        BlockPos upperLog = new BlockPos(-386, 67, 206);
        List<BlockPos> candidates = NativeTargeting.pickupCandidateFeet(upperLog, 2, 12, 1);

        assertTrue(candidates.contains(new BlockPos(-386, 64, 206)));
        assertTrue(candidates.contains(new BlockPos(-384, 55, 208)));
        assertEquals(350, candidates.size());
    }
}
