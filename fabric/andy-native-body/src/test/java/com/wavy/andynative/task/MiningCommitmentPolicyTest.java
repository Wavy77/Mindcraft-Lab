package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.search.BlockSearch;
import java.util.List;
import java.util.Map;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class MiningCommitmentPolicyTest {
    @Test void shallowVeinBeatsSlightlyHigherBaseScoreDeepVein() {
        var deep = candidate("deep", 0.60, new BlockPos(0, 40, 0), 2);
        var shallow = candidate("shallow", 0.53, new BlockPos(8, 61, 0), 4);
        var ranked = MiningCommitmentPolicy.rank(
            List.of(deep, shallow), new BlockPos(0, 65, 0), 120);
        assertEquals("shallow", ranked.getFirst().metadata().get("patch_id"));
        assertTrue(ranked.stream().allMatch(candidate -> candidate.metadata().containsKey("return_liability")));
    }

    @Test void deepVeinRemainsEligibleWhenItIsTheOnlyChoice() {
        var deep = candidate("deep", 0.60, new BlockPos(0, 30, 0), 2);
        var ranked = MiningCommitmentPolicy.rank(List.of(deep), new BlockPos(0, 65, 0), 2);
        assertEquals(1, ranked.size());
        assertTrue(ranked.getFirst().reasons().contains("tool_durability_risk"));
        assertTrue(Double.parseDouble(ranked.getFirst().metadata().get("commitment_penalty")) > 0);
    }

    @Test void undergroundExposureDoesNotWaiveAccessAndReturnCost() {
        var exposed = new BlockSearch.Candidate(new BlockPos(0, 30, 0), "iron_ore",
            BlockSearch.Family.ORE, 0.60, 35.0, -35, List.of("visible"), 4,
            "mineral_vein", Map.of("patch_id", "exposed", "air_neighbors", "2"));
        var ranked = MiningCommitmentPolicy.rank(List.of(exposed), new BlockPos(0, 65, 0), 0);
        assertTrue(ranked.getFirst().score() < 0.60);
        assertEquals("66", ranked.getFirst().metadata().get("estimated_excavation_breaks"));
        assertTrue(Integer.parseInt(ranked.getFirst().metadata().get("tool_durability_shortfall")) > 0);
    }

    private static BlockSearch.Candidate candidate(String patch, double score, BlockPos coord, int size) {
        return new BlockSearch.Candidate(coord, "iron_ore", BlockSearch.Family.ORE, score,
            Math.sqrt(coord.getSquaredDistance(new BlockPos(0, 65, 0))), coord.getY() - 65,
            List.of("nearby"), size, "mineral_vein",
            Map.of("patch_id", patch, "patch_frontier", "true", "air_neighbors", "0"));
    }
}
