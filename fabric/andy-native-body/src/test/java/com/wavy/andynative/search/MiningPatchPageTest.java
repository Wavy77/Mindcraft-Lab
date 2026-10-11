package com.wavy.andynative.search;

import static org.junit.jupiter.api.Assertions.*;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class MiningPatchPageTest {
    @Test void tenDistinctPatchesPerPageForBothIronAndGravel() {
        for (var family : List.of(BlockSearch.Family.ORE, BlockSearch.Family.GRAVEL)) {
            var candidates = new ArrayList<BlockSearch.Candidate>();
            for (int patch = 0; patch < 25; patch++) {
                for (int member = 0; member < 3; member++) {
                    candidates.add(new BlockSearch.Candidate(new BlockPos(patch * 4, 64, member),
                        family == BlockSearch.Family.ORE ? "iron_ore" : "gravel", family, 1, patch, 0,
                        List.of(), 3, "test", Map.of("patch_id", "p" + patch,
                            "patch_frontier", member < 2 ? "true" : "false")));
                }
            }
            assertEquals(20, MiningPatchPage.select(candidates, 0).size());
            assertEquals("p10", MiningPatchPage.select(candidates, 1).getFirst().metadata().get("patch_id"));
            assertEquals(10, MiningPatchPage.select(candidates, 2).size());
            assertTrue(MiningPatchPage.hasNext(candidates, 1));
            assertFalse(MiningPatchPage.hasNext(candidates, 2));
        }
    }

    @Test void routingSelectionReturnsExactlyOneScoredPatch() {
        var candidates = new ArrayList<BlockSearch.Candidate>();
        for (int patch = 0; patch < 3; patch++) {
            for (int member = 0; member < 4; member++) {
                candidates.add(new BlockSearch.Candidate(new BlockPos(patch, 64, member), "iron_ore",
                    BlockSearch.Family.ORE, 1, patch, 0, List.of(), 4, "test",
                    Map.of("patch_id", "p" + patch, "patch_frontier", "true")));
            }
        }
        var selected = MiningPatchPage.nextPatch(candidates, Set.of());
        assertEquals(4, selected.size());
        assertTrue(selected.stream().allMatch(candidate -> "p0".equals(candidate.metadata().get("patch_id"))));
        var second = MiningPatchPage.nextPatch(candidates, Set.of("p0"));
        assertTrue(second.stream().allMatch(candidate -> "p1".equals(candidate.metadata().get("patch_id"))));
    }
}
