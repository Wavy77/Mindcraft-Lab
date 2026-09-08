package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class NativeTargetingWaterPolicyTest {
    @Test
    void stanceRadiusUsesTheLiveInteractionRangeInsteadOfTheOldThreeBlockBox() {
        assertEquals(5, NativeTargeting.stanceHorizontalRadius(4.5));
        assertEquals(3, NativeTargeting.stanceHorizontalRadius(2.75));
    }

    @Test
    void upstreamPolicyMovesTowardFullerWaterAndNeverDownstream() {
        assertTrue(Double.isFinite(NativeTargeting.upstreamTransitionScore(
            6, false, 7, false, 0, 0.0, false
        )));
        assertTrue(!Double.isFinite(NativeTargeting.upstreamTransitionScore(
            7, false, 6, false, 0, 0.0, false
        )));
    }

    @Test
    void upstreamPolicyHandlesFallingColumnsBendsAndSources() {
        assertTrue(Double.isFinite(NativeTargeting.upstreamTransitionScore(
            8, true, 8, true, 1, 0.0, false
        )));
        assertTrue(Double.isFinite(NativeTargeting.upstreamTransitionScore(
            7, false, 7, false, 0, 0.25, false
        )));
        assertTrue(Double.isFinite(NativeTargeting.upstreamTransitionScore(
            1, false, 1, false, 0, 0.0, true
        )));
        assertTrue(!Double.isFinite(NativeTargeting.upstreamTransitionScore(
            8, true, 8, true, -1, 1.0, false
        )));
    }

    @Test
    void bucketRayContinuesPastTheVisualAimPointToFullInteractionRange() {
        Vec3d eye = new Vec3d(-421.499712, 37.620000, 231.510059);
        Vec3d upperFaceAim = new Vec3d(-421.500000, 35.999000, 232.280000);

        Vec3d rayEnd = NativeTargeting.extendedRayEnd(eye, upperFaceAim, 4.5);

        assertEquals(4.5, eye.distanceTo(rayEnd), 1.0E-9);
        assertTrue(rayEnd.y < upperFaceAim.y);
        assertTrue(rayEnd.z > upperFaceAim.z);
        assertEquals(
            (upperFaceAim.y - eye.y) / (upperFaceAim.z - eye.z),
            (rayEnd.y - eye.y) / (rayEnd.z - eye.z),
            1.0E-9
        );
    }

    @Test
    void bucketRayRejectsAZeroLengthDirection() {
        Vec3d eye = new Vec3d(1.0, 2.0, 3.0);
        assertNull(NativeTargeting.extendedRayEnd(eye, eye, 4.5));
    }
}
