package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.wavy.andynative.control.MotorSource;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import org.junit.jupiter.api.Test;

final class NativeDigDownTaskTest {
    private static final BlockPos COLUMN = new BlockPos(977, 71, 1230);

    @Test void plannedColumnUsesExistingMotorAndProtectsLandingResource() {
        NativeDigDownTask task = new NativeDigDownTask();
        Set<BlockPos> breaks = Set.of(COLUMN.down(), COLUMN.down(2), COLUMN.down(3));
        task.startPlannedColumn(COLUMN, COLUMN.down(3), MotorSource.AUTONOMOUS, breaks);
        assertEquals(3, task.status().get("cost").getAsInt());
        assertEquals(68, task.status().get("end_y").getAsInt());
        assertFalse(NativeDigDownTask.plannedAttackAllowed(COLUMN.down(4), breaks));
        assertTrue(NativeDigDownTask.plannedAttackAllowed(COLUMN, breaks,
            new DigDownUntilStoneish.Cell("short_grass", false, false, true)));
        assertThrows(IllegalArgumentException.class, () -> task.startPlannedColumn(
            COLUMN, COLUMN.down(3), MotorSource.AUTONOMOUS, Set.of(COLUMN.down(4))));
        assertThrows(IllegalArgumentException.class, () -> task.startPlannedColumn(
            COLUMN, COLUMN.down(3), MotorSource.AUTONOMOUS, Set.of(COLUMN.down().east())));
    }

    @Test void plannedCallBindsExactColumnAndOneLayerAndCancels() {
        NativeDigDownTask task = new NativeDigDownTask();
        task.startPlanned(COLUMN, COLUMN.down(), MotorSource.AUTONOMOUS);
        var status = task.status();
        assertEquals(71, status.get("start_y").getAsInt());
        assertEquals(70, status.get("end_y").getAsInt());
        assertEquals(1, status.get("cost").getAsInt());
        assertEquals(977, status.get("target_x").getAsInt());
        assertEquals(1230, status.get("target_z").getAsInt());
        task.cancel("route_reset");
        assertEquals("cancelled", task.status().get("state").getAsString());
        assertThrows(IllegalArgumentException.class,
            () -> task.startPlanned(COLUMN, COLUMN.down().east(), MotorSource.AUTONOMOUS));
        assertThrows(IllegalArgumentException.class,
            () -> task.startPlanned(COLUMN, COLUMN.down(2), MotorSource.AUTONOMOUS));
    }

    @Test void plannedAttackCannotMineLandingSupportOrOtherColumns() {
        Set<BlockPos> breaks = Set.of(COLUMN.down());
        assertTrue(NativeDigDownTask.plannedAttackAllowed(COLUMN.down(), breaks));
        assertFalse(NativeDigDownTask.plannedAttackAllowed(COLUMN.down(2), breaks));
        assertFalse(NativeDigDownTask.plannedAttackAllowed(COLUMN.down().east(), breaks));
        assertFalse(NativeDigDownTask.plannedAttackAllowed(null, breaks));
        assertTrue(NativeDigDownTask.plannedAttackAllowed(COLUMN.down(2), null));
    }

    @Test void plannedDigClearsTheObservedFernThenMinesItsOriginalFloor() {
        BlockPos from = new BlockPos(973, 70, 1246);
        Set<BlockPos> breaks = Set.of(from.down());
        var execution = com.wavy.andynative.motor.DigDownFunction.digdown(70, 69).begin();
        var fern = new DigDownUntilStoneish.Cell("minecraft:fern", false, false, true);
        boolean ready = NativeDigDownTask.plannedAttackAllowed(from, breaks, fern);
        assertTrue(ready);
        assertTrue(execution.tick(new com.wavy.andynative.motor.DigDownFunction.Observation(
            70, ready, false, -1, 0, 0)).attack());
        assertTrue(NativeDigDownTask.plannedAttackAllowed(from.down(), breaks,
            new DigDownUntilStoneish.Cell("grass_block", false, true, true)));
        assertFalse(NativeDigDownTask.plannedAttackAllowed(from.down(2), breaks,
            new DigDownUntilStoneish.Cell("dirt", false, true, true)));
        assertEquals(Set.of(from.down()), breaks);
        assertEquals(1, execution.declaredCost().orElseThrow());
    }

    @Test void plannedDigUsesTheOriginalPlantListAndRejectsOtherTerrain() {
        Set<BlockPos> breaks = Set.of(COLUMN.down());
        for (String plant : java.util.List.of("short_grass", "tall_grass", "fern", "large_fern", "vine", "glow_lichen")) {
            var cell = new DigDownUntilStoneish.Cell(plant, false, false, true);
            assertTrue(NativeDigDownTask.plannedAttackAllowed(COLUMN, breaks, cell));
            assertFalse(NativeDigDownTask.plannedAttackAllowed(COLUMN.east(), breaks, cell));
        }
        assertFalse(NativeDigDownTask.plannedAttackAllowed(COLUMN, breaks,
            new DigDownUntilStoneish.Cell("vine", true, false, true)));
        assertFalse(NativeDigDownTask.plannedAttackAllowed(COLUMN, breaks,
            new DigDownUntilStoneish.Cell("stone", false, true, true)));
    }

    @Test
    void acceptsPlayerBoundingBoxWithClearanceInsideShaftColumn() {
        assertTrue(NativeDigDownTask.bodyInsideColumn(
            playerBox(977.5, 1230.5),
            COLUMN
        ));
    }

    @Test
    void rejectsLatestRunPoseThatOverlappedNeighboringSupport() {
        assertFalse(NativeDigDownTask.bodyInsideColumn(
            playerBox(977.5586905328274, 1230.8599914654399),
            COLUMN
        ));
    }

    @Test
    void rejectsBoundingBoxTooCloseToAnyColumnEdge() {
        assertFalse(NativeDigDownTask.bodyInsideColumn(playerBox(977.19, 1230.5), COLUMN));
        assertFalse(NativeDigDownTask.bodyInsideColumn(playerBox(977.81, 1230.5), COLUMN));
        assertFalse(NativeDigDownTask.bodyInsideColumn(playerBox(977.5, 1230.19), COLUMN));
        assertFalse(NativeDigDownTask.bodyInsideColumn(playerBox(977.5, 1230.81), COLUMN));
    }

    private static Box playerBox(double centerX, double centerZ) {
        return new Box(
            centerX - 0.3, 72.0, centerZ - 0.3,
            centerX + 0.3, 73.8, centerZ + 0.3
        );
    }
}
