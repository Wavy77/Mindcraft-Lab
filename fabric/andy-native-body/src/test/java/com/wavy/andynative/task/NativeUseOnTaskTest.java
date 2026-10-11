package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.wavy.andynative.search.BlockSearch;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class NativeUseOnTaskTest {
    @Test
    void mapsBucketAndSourceFluidToFilledBucket() {
        assertEquals("water_bucket", NativeUseOnTask.expectedResultItem("bucket", "water"));
        assertEquals("lava_bucket", NativeUseOnTask.expectedResultItem("minecraft:bucket", "minecraft:lava"));
    }

    @Test
    void rejectsNonNativeUseOnCombinations() {
        assertThrows(
            IllegalArgumentException.class,
            () -> NativeUseOnTask.expectedResultItem("stick", "water")
        );
        assertThrows(
            IllegalArgumentException.class,
            () -> NativeUseOnTask.expectedResultItem("bucket", "stone")
        );
    }

    @Test
    void acceptsAnyPositiveBucketPickupEvidence() {
        assertTrue(BucketPickupEvidence.evaluate(
            true, "water", 0, 1, "bucket", "bucket", "water"
        ).contains("inventory_delta"));
        assertTrue(BucketPickupEvidence.evaluate(
            true, "water", 0, 0, "bucket", "water_bucket", "water"
        ).contains("held_item_transition"));
        assertTrue(BucketPickupEvidence.evaluate(
            true, "water", 0, 0, "bucket", "bucket", ""
        ).contains("source_removed"));
    }

    @Test
    void ignoresUnrelatedRemainingEmptyBuckets() {
        String evidence = BucketPickupEvidence.evaluate(
            true, "lava", 2, 3, "bucket", "lava_bucket", ""
        );

        assertFalse(evidence.isBlank());
    }

    @Test
    void worldWaterShortlistKeepsMultipleRegionsAndOnlySourceCells() {
        var query = BlockSearch.Target.of("water_source", Set.of());
        var candidates = List.of(
            water(1, "pool-a", true), water(2, "pool-a", true),
            water(3, "pool-a", true), water(4, "pool-b", true),
            water(5, "pool-c", false));
        var result = new BlockSearch.Result("found", query, 48, 5, 5, 5, 0, 1,
            "fluid_region", candidates, List.of(), candidates);

        assertEquals(List.of(new BlockPos(1, 64, 0), new BlockPos(2, 64, 0),
            new BlockPos(4, 64, 0)), NativeUseOnTask.selectWorldWaterSources(result));
    }

    private static BlockSearch.Candidate water(int x, String region, boolean source) {
        return new BlockSearch.Candidate(new BlockPos(x, 64, 0), "water",
            BlockSearch.Family.WATER, 0.8, x, 0,
            source ? List.of("source_like") : List.of("flowing"), 1,
            "fluid_region", Map.of("patch_id", region));
    }
}
