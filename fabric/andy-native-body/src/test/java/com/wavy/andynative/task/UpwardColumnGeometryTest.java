package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import java.util.List;
import net.minecraft.util.math.Box;
import org.junit.jupiter.api.Test;

final class UpwardColumnGeometryTest {
    private static Box body(double y) { return new Box(.2, y, .2, .8, y + 1.8, .8); }
    @Test void testsWholeJumpAndPartialCollisionNotJustImmediateHeadroom() {
        var envelope = UpwardColumnGeometry.jumpEnvelope(body(10), 10);
        assertTrue(UpwardColumnGeometry.blocked(envelope, List.of(new Box(0, 13, 0, 1, 14, 1))));
        assertFalse(UpwardColumnGeometry.blocked(envelope, List.of(new Box(0, 13.5, 0, 1, 14, 1))));
        assertFalse(UpwardColumnGeometry.blocked(envelope, List.of(new Box(0, 11, 0, .1, 14, 1))));
        assertFalse(UpwardColumnGeometry.blocked(envelope, List.of(new Box(0, 9, 0, 1, 10, 1))));
    }
    @Test void airborneHeightDoesNotAddAnotherFullJumpAndNewSupportAdvancesEnvelope() {
        var airborne = body(11.1);
        double support = UpwardColumnGeometry.supportSurface(airborne, List.of(new Box(0, 9, 0, 1, 10, 1)));
        assertEquals(10, support);
        assertEquals(13.06, UpwardColumnGeometry.jumpEnvelope(airborne, support).maxY, .0001);
        double placedSupport = UpwardColumnGeometry.supportSurface(airborne,
            List.of(new Box(0, 9, 0, 1, 10, 1), new Box(0, 10, 0, 1, 11, 1)));
        assertEquals(11, placedSupport);
        assertEquals(14.06, UpwardColumnGeometry.jumpEnvelope(airborne, placedSupport).maxY, .0001);
    }
    @Test void handlesSlabSupportAndRejectsSidewaysOrAboveFootShapes() {
        double support = UpwardColumnGeometry.supportSurface(body(10.6), List.of(
            new Box(0, 10, 0, 1, 10.5, 1), new Box(1, 10, 0, 2, 10.6, 1), new Box(0, 12, 0, 1, 13, 1)));
        assertEquals(10.5, support);
        assertFalse(Double.isFinite(UpwardColumnGeometry.supportSurface(body(10), List.of())));
    }
}
