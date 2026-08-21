package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

final class NativeCommandProgramsTest {
    @Test
    void mapsInventoryItemsToPlacedWorldBlocks() {
        assertEquals("crafting_table", NativeCommandPrograms.placedBlockForItem("minecraft:crafting_table"));
        assertEquals("redstone_wire", NativeCommandPrograms.placedBlockForItem("redstone"));
        assertEquals("water", NativeCommandPrograms.placedBlockForItem("water_bucket"));
    }
}
