package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.wavy.andynative.search.BlockSearch;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class NativeBlockCollectorTest {
    @Test void localContinuationIncludesHiddenMembersAndExcludesOtherOrDistantPatches() {
        BlockPos feet = new BlockPos(0, 64, 0);
        BlockSearch.Candidate hidden = continuationCandidate(feet.east(2), "active", false);
        BlockSearch.Candidate near = continuationCandidate(feet.north(), "active", true);
        BlockSearch.Candidate different = continuationCandidate(feet, "other", true);
        BlockSearch.Candidate distant = continuationCandidate(feet.east(20), "active", true);
        assertEquals(List.of(near, hidden), NativeBlockCollector.activePatchContinuationCandidates(
            List.of(different, distant, hidden, near), "active", feet));
    }

    @Test void localContinuationIsBoundedEvenForALargePatch() {
        BlockPos feet = new BlockPos(0, 64, 0);
        var candidates = java.util.stream.IntStream.range(0, 30)
            .mapToObj(i -> continuationCandidate(feet.add(i % 6, 0, i / 6), "active", true)).toList();
        assertEquals(16, NativeBlockCollector.activePatchContinuationCandidates(candidates, "active", feet).size());
        assertTrue(NativeBlockCollector.activePatchContinuationCandidates(candidates, "", feet).isEmpty());
    }

    private static BlockSearch.Candidate continuationCandidate(BlockPos p, String patch, boolean frontier) {
        return new BlockSearch.Candidate(p, "iron_ore", BlockSearch.Family.ORE, 0.5, 1.0, 0,
            List.of(), 30, "mineral_vein", Map.of("patch_id", patch, "patch_frontier", Boolean.toString(frontier)));
    }
    @Test void acceptingTheCurrentCellDoesNotCountAsAnExcavationStep() {
        BlockPos from = new BlockPos(985, 70, 1263);
        assertFalse(NativeBlockCollector.reactiveStepMadeProgress(from, from.north(), from));
        assertFalse(NativeBlockCollector.reactiveStepMadeProgress(from, from, from));
        assertFalse(NativeBlockCollector.reactiveStepMadeProgress(from, from.north(), from.south()));
        assertTrue(NativeBlockCollector.reactiveStepMadeProgress(from, from.north(), from.north()));
    }

    @Test
    void successfulBreakReopensTheActivePatchForTheNewlyExposedVein() {
        Set<String> attempted = new LinkedHashSet<>(List.of("vein-a", "vein-b"));
        NativeBlockCollector.reopenPatchAfterSuccessfulBreak(attempted, "vein-a");
        assertEquals(Set.of("vein-b"), attempted);
    }

    @Test
    void buriedCollectionReturnsToItsServiceAnchorBeforeSuccess() {
        BlockPos anchor = new BlockPos(10, 65, 10);
        assertTrue(NativeBlockCollector.shouldReturnToServiceAnchor(
            true, anchor, new BlockPos(10, 49, 10)));
        assertFalse(NativeBlockCollector.shouldReturnToServiceAnchor(true, anchor, anchor));
        assertFalse(NativeBlockCollector.shouldReturnToServiceAnchor(
            false, anchor, new BlockPos(10, 49, 10)));
    }

    @Test
    void toolFamiliesDoNotMistakePickaxesForAxes() {
        assertTrue(NativeBlockCollector.toolMatchesFamily("iron_pickaxe", BlockSearch.Family.ORE));
        assertTrue(NativeBlockCollector.toolMatchesFamily("stone_axe", BlockSearch.Family.LOG));
        assertFalse(NativeBlockCollector.toolMatchesFamily("iron_pickaxe", BlockSearch.Family.LOG));
        assertFalse(NativeBlockCollector.toolMatchesFamily("bucket", BlockSearch.Family.WATER));
    }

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

    @Test
    void connectedLogAtCurrentValidatedStanceSkipsAnotherRouteProbe() {
        BlockPos feet = new BlockPos(-396, 64, 212);
        BlockSearch.Candidate upperLog = new BlockSearch.Candidate(
            new BlockPos(-397, 65, 213),
            "oak_log",
            BlockSearch.Family.LOG,
            0.9,
            1.0,
            1,
            List.of("inferred_vertical_continuation"),
            3,
            "vertical_trace",
            Map.of("patch_id", "vertical_trace@-397,64,213", "patch_frontier", "true")
        );
        NativeTargeting.InteractionStance stance = new NativeTargeting.InteractionStance(
            feet,
            upperLog.coord(),
            Vec3d.ofCenter(upperLog.coord())
        );

        assertTrue(NativeBlockCollector.canMineConnectedLogWithoutRouteProbe(
            "any_log", 1, "vertical_trace@-397,64,213", upperLog, feet, stance
        ));
        assertFalse(NativeBlockCollector.canMineConnectedLogWithoutRouteProbe(
            "any_log", 0, "vertical_trace@-397,64,213", upperLog, feet, stance
        ));
        assertFalse(NativeBlockCollector.canMineConnectedLogWithoutRouteProbe(
            "stone", 1, "vertical_trace@-397,64,213", upperLog, feet, stance
        ));
    }

    @Test
    void pickupRecoveryAcceptsOnlyDrySupportedClearanceThatPreservesTheItem() {
        assertTrue(NativeTargeting.pickupRecoveryEndpointAllowed(true, true, false, true, false));
        assertTrue(NativeTargeting.pickupRecoveryEndpointAllowed(true, true, true, true, false));
        assertFalse(NativeTargeting.pickupRecoveryEndpointAllowed(false, true, false, true, false));
        assertFalse(NativeTargeting.pickupRecoveryEndpointAllowed(true, false, false, true, false));
        assertFalse(NativeTargeting.pickupRecoveryEndpointAllowed(true, true, true, false, true));
        assertFalse(NativeTargeting.pickupRecoveryEndpointAllowed(true, true, false, false, false));
    }
}
