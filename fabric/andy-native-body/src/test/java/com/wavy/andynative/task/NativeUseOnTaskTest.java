package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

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
}
