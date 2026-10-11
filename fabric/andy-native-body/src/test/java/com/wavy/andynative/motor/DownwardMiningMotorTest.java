package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

final class DownwardMiningMotorTest {
    @Test
    void muscleCentersThenLatchesAttackWithoutOwningTermination() {
        var motor = new DownwardMiningMotor();

        var centering = motor.tick(observation(false, true, 1));
        assertTrue(centering.forward());
        assertFalse(centering.attack());
        assertEquals(DownwardMiningMotor.Phase.ALIGNING, motor.phase());

        var digging = motor.tick(observation(true, false, 1));
        assertFalse(digging.forward());
        assertTrue(digging.attack());
        assertTrue(motor.attackLatched());

        var falling = motor.tick(observation(false, false, 4));
        assertTrue(falling.attack());
        assertEquals(4, falling.hotbarSlot());
        assertEquals("realigning_while_attack_held", falling.detail());

        var released = motor.release();
        assertFalse(released.forward());
        assertFalse(released.attack());
        assertEquals(DownwardMiningMotor.Phase.RELEASED, motor.phase());
    }

    private static DownwardMiningMotor.Observation observation(
        boolean aligned,
        boolean moveTowardCenter,
        int slot
    ) {
        return new DownwardMiningMotor.Observation(
            aligned,
            moveTowardCenter,
            slot,
            1.25,
            -2.5
        );
    }
}
