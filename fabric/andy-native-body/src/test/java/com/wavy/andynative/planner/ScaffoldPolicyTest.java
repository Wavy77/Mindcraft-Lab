package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.*;
import java.util.List;
import org.junit.jupiter.api.Test;

class ScaffoldPolicyTest {
    @Test void selectionStaysUntilAllowanceExhaustionEvenIfCheaperInventoryArrives() {
        var selection = new ScaffoldPolicy.Selection();
        var wood = new ScaffoldPolicy.Material("oak_planks", 2, false, true, 0.8);
        var dirt = new ScaffoldPolicy.Material("dirt", 64, false, false, 0.2);
        assertEquals(wood, selection.select(List.of(wood), true, false));
        selection.placed();
        assertEquals(wood, selection.select(List.of(wood, dirt), true, true));
        assertEquals(1, selection.remaining());
        selection.placed();
        assertEquals(dirt, selection.select(List.of(wood, dirt), true, true));
    }
    @Test void fallingMaterialsWorkOnSupportedTowersButNotUnsupportedBridges() {
        var sand = new ScaffoldPolicy.Material("sand", 20, true, false, 0.2);
        assertEquals(sand, ScaffoldPolicy.choose(List.of(sand), true, false));
        assertNull(ScaffoldPolicy.choose(List.of(sand), false, false));
    }
    @Test void flammabilityIsACostAndNeverAHardBan() {
        var wood = new ScaffoldPolicy.Material("oak_planks", 20, false, true, 0.8);
        assertEquals(wood, ScaffoldPolicy.choose(List.of(wood), false, true));
        assertTrue(ScaffoldPolicy.score(wood, false, true) > ScaffoldPolicy.score(wood, false, false));
    }
    @Test void ScarcityAndReplacementCostAffectSelectionDeterministically() {
        var dirt = new ScaffoldPolicy.Material("dirt", 1, false, false, 0.2);
        var cobble = new ScaffoldPolicy.Material("cobblestone", 20, false, false, 0.2);
        assertEquals(cobble, ScaffoldPolicy.choose(List.of(dirt, cobble), true, false));
        assertEquals(cobble, ScaffoldPolicy.choose(List.of(cobble, dirt), true, false));
    }
    @Test void portalRequirementRejectsGravityAndFlammableMaterials() {
        var sand = new ScaffoldPolicy.Material("sand", 64, true, false, 0.2);
        var planks = new ScaffoldPolicy.Material("oak_planks", 64, false, true, 0.2);
        var andesite = new ScaffoldPolicy.Material("andesite", 6, false, false, 0.2);
        assertEquals(andesite, ScaffoldPolicy.choose(
            List.of(sand, planks, andesite),
            ScaffoldRequirement.PORTAL_SAFE,
            true,
            false
        ));
    }
}
