package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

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
}
