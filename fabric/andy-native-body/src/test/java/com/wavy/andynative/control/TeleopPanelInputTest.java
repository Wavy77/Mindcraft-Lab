package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class TeleopPanelInputTest {
    @Test
    void manualMovementAndLookOverrideTheSamePanelChannels() {
        var manual = new MotorSnapshot(false, true, false, true, false, false, false, false, false, 3, 7, -4);
        var panel = new MotorSnapshot(true, false, true, false, true, false, false, true, false, 1, 1, 12);
        var result = manual.withPanelInput(panel);
        assertEquals(new MotorSnapshot(false, true, false, true, true, false, false, true, false, 3, 7, -4), result);
        assertEquals(new MotorSnapshot(false, false, false, false, true, false, false, true, false, -1, 0, 0),
            result.extraKeysOver(manual));
    }

    @Test
    void manualUseTakesPriorityOverPanelAttackAndReleasePreservesUserInput() {
        var manual = new MotorSnapshot(false, false, false, true, false, false, false, false, true, -1, 0, 0);
        var panel = new MotorSnapshot(true, false, false, false, false, false, false, true, false, -1, 3, 4);
        var result = manual.withPanelInput(panel);
        assertTrue(result.forward());
        assertTrue(result.right());
        assertTrue(result.use());
        assertFalse(result.attack());
        assertEquals(3, result.mouseDx());
        assertEquals(manual, manual.withPanelInput(MotorSnapshot.NEUTRAL));
    }
}
