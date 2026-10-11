package com.wavy.andynative.search;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class BlockSearchInferenceTest {
    @Test void fluidReplacingMinedNeighborDoesNotBecomeInferredAir() {
        var ore = candidate(BlockPos.ORIGIN.east(), BlockSearch.Family.ORE, 0.5, 2,
            List.of(), Map.of("air_neighbors", "0", "solid_neighbors", "6"));
        var ranked = BlockSearchInference.afterSuccessfulBreak(BlockSearch.Options.defaults(),
            List.of(ore), BlockPos.ORIGIN, "", pos -> false);
        assertEquals("0", ranked.getFirst().metadata().get("air_neighbors"));
        assertTrue(!ranked.getFirst().reasons().contains("exposed"));
    }
    @Test
    void newlyExposedUpperLogOvertakesRemoteOriginallyExposedLog() {
        BlockSearch.Candidate upper = candidate(
            new BlockPos(-397, 67, 213),
            BlockSearch.Family.LOG,
            0.5756,
            3.0,
            List.of("nearby", "vertical_stack", "connected_cluster"),
            Map.of(
                "air_neighbors", "0",
                "solid_neighbors", "6",
                "knowledge_bias", "0.0000",
                "distance_term", "0.9375",
                "structure_term", "0.4000"
            )
        );
        BlockSearch.Candidate remote = candidate(
            new BlockPos(-416, 64, 213),
            BlockSearch.Family.LOG,
            0.6098,
            19.0,
            List.of("nearby", "surface_like", "exposed", "connected_cluster"),
            Map.of(
                "air_neighbors", "4",
                "solid_neighbors", "2",
                "knowledge_bias", "0.5000",
                "distance_term", "0.6042",
                "structure_term", "0.5170"
            )
        );

        List<BlockSearch.Candidate> result = BlockSearchInference.afterSuccessfulBreak(
            BlockSearch.Options.defaults(),
            List.of(remote, upper),
            new BlockPos(-397, 66, 213)
        );

        BlockSearch.Candidate inferredUpper = result.getFirst();
        assertEquals(upper.coord(), inferredUpper.coord());
        assertEquals("1", inferredUpper.metadata().get("air_neighbors"));
        assertEquals("5", inferredUpper.metadata().get("solid_neighbors"));
        assertTrue(inferredUpper.score() > remote.score());
        assertTrue(inferredUpper.reasons().contains("inferred_air_neighbor_after_break"));
        assertTrue(inferredUpper.reasons().contains("inferred_vertical_continuation"));
        assertTrue(inferredUpper.reasons().contains("lower_trunk"));
        assertEquals(remote, result.get(1));
    }

    @Test
    void keepsStoneBelowPriorWhileAddingExposureFromAdjacentBreak() {
        BlockSearch.Candidate stone = candidate(
            new BlockPos(4, 63, 4),
            BlockSearch.Family.STONE,
            0.52,
            2.0,
            List.of("nearby", "below_player"),
            Map.of(
                "air_neighbors", "0",
                "solid_neighbors", "6",
                "knowledge_bias", "0.6000",
                "distance_term", "0.9500",
                "structure_term", "0.2000"
            )
        );

        BlockSearch.Candidate inferred = BlockSearchInference.afterSuccessfulBreak(
            BlockSearch.Options.defaults(),
            List.of(stone),
            new BlockPos(4, 64, 4)
        ).getFirst();

        assertEquals("0.6000", inferred.metadata().get("knowledge_bias"));
        assertTrue(inferred.reasons().contains("below_player"));
        assertTrue(inferred.reasons().contains("exposed"));
        assertTrue(inferred.score() > stone.score());
    }

    @Test
    void selectedPatchStaysAheadOfAHigherScoringDifferentPatch() {
        BlockSearch.Candidate selectedPatch = candidate(
            new BlockPos(1, 64, 0),
            BlockSearch.Family.STONE,
            0.50,
            2.0,
            List.of("nearby"),
            Map.of("patch_id", "stone-a", "patch_frontier", "true")
        );
        BlockSearch.Candidate otherPatch = candidate(
            new BlockPos(2, 64, 0),
            BlockSearch.Family.STONE,
            0.99,
            1.0,
            List.of("nearby"),
            Map.of("patch_id", "stone-b", "patch_frontier", "true")
        );

        List<BlockSearch.Candidate> ordered = BlockSearchInference.preferPatch(
            List.of(otherPatch, selectedPatch),
            "stone-a"
        );

        assertEquals(selectedPatch, ordered.getFirst());
    }

    private static BlockSearch.Candidate candidate(
        BlockPos coordinate,
        BlockSearch.Family family,
        double score,
        double distance,
        List<String> reasons,
        Map<String, String> metadata
    ) {
        return new BlockSearch.Candidate(
            coordinate,
            family == BlockSearch.Family.LOG ? "oak_log" : "stone",
            family,
            score,
            distance,
            coordinate.getY() - 64,
            reasons,
            4,
            family == BlockSearch.Family.LOG ? "vertical_trace" : "connected_cluster",
            metadata
        );
    }
}
