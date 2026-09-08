package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.wavy.andynative.search.BlockSearch;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class GravelCollectionPolicyTest {
    @Test
    void exposesOnlyTenRankedPatchesPerLazyPage() {
        List<BlockSearch.Candidate> candidates = new ArrayList<>();
        for (int rank = 1; rank <= 24; rank++) {
            candidates.add(candidate(rank, true));
            candidates.add(candidate(rank, false));
        }
        assertEquals(10, GravelCollectionPolicy.shortlist(candidates, 0).size());
        assertEquals(10, GravelCollectionPolicy.shortlist(candidates, 1).size());
        assertEquals(4, GravelCollectionPolicy.shortlist(candidates, 2).size());
        assertTrue(GravelCollectionPolicy.hasNextPage(candidates, 0));
        assertFalse(GravelCollectionPolicy.hasNextPage(candidates, 2));
    }

    @Test
    void escalatesOnlyAfterThreeLowYieldSessions() {
        assertFalse(GravelCollectionPolicy.shouldUseDoor(List.of(1, 2)));
        assertTrue(GravelCollectionPolicy.shouldUseDoor(List.of(1, 2, 1)));
        assertFalse(GravelCollectionPolicy.shouldUseDoor(List.of(1, 3, 1)));
        assertTrue(GravelCollectionPolicy.shouldUseDoor(List.of(4, 2, 1, 0)));
    }

    @Test
    void doorStationRequiresSupportedTwoWaterColumnAndAvoidsFallingGravel() {
        Set<BlockPos> water = new HashSet<>();
        Set<BlockPos> support = new HashSet<>();
        BlockPos unsafe = new BlockPos(0, 10, 0);
        BlockPos safe = new BlockPos(2, 10, 0);
        for (BlockPos lower : List.of(unsafe, safe)) {
            water.add(lower);
            water.add(lower.up());
            support.add(lower.down());
        }
        GravelCollectionPolicy.WorldView world = new GravelCollectionPolicy.WorldView() {
            @Override public boolean water(BlockPos pos) { return water.contains(pos); }
            @Override public boolean solidSupport(BlockPos pos) { return support.contains(pos); }
            @Override public boolean fallingGravelRisk(BlockPos pos) { return pos.equals(unsafe.up(2)); }
        };
        assertEquals(safe, GravelCollectionPolicy.selectDoorStation(
            world,
            List.of(new BlockPos(0, 10, 1), new BlockPos(1, 10, 1))
        ));
    }

    @Test
    void retreatBudgetIsDistanceAwareAndBounded() {
        assertEquals(80, GravelCollectionPolicy.retreatAirThreshold(0));
        assertEquals(130, GravelCollectionPolicy.retreatAirThreshold(5));
        assertEquals(260, GravelCollectionPolicy.retreatAirThreshold(100));
    }

    private static BlockSearch.Candidate candidate(int patchRank, boolean frontier) {
        return new BlockSearch.Candidate(
            new BlockPos(patchRank, 0, 0),
            "minecraft:gravel",
            BlockSearch.Family.GRAVEL,
            1.0,
            patchRank,
            0,
            List.of(),
            1,
            "gravel_patch",
            Map.of(
                "patch_id", "patch-" + patchRank,
                "patch_rank", Integer.toString(patchRank),
                "patch_frontier", Boolean.toString(frontier)
            )
        );
    }
}
