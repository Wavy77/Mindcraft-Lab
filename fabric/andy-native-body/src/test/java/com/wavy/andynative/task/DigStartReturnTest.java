package com.wavy.andynative.task;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import net.minecraft.util.math.Vec3d;

class DigStartReturnTest {
    @Test void finalTowerJumpMustLandBeforeSuccess() {
        var check = new DigStartReturn();
        var start = new Vec3d(-436.5, 64, 216.5);
        assertFalse(check.observe(start, new Vec3d(-436.3, 64.176759275, 216.5), false));
        var landing = new Vec3d(-436.3, 64, 216.5);
        assertFalse(check.observe(start, landing, true));
        assertFalse(check.observe(start, landing, true));
        assertTrue(check.observe(start, landing, true));
    }
    @Test void wrongHeightOrLocationCannotPass() {
        var check = new DigStartReturn();
        var start = new Vec3d(0.5, 65, 0.5);
        for (int i = 0; i < 10; i++) {
            assertFalse(check.observe(start, start.add(0, 1, 0), true));
            assertFalse(check.observe(start, start.add(1, 0, 0), true));
        }
    }
}
