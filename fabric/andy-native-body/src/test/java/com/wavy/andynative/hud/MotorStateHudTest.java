package com.wavy.andynative.hud;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import com.wavy.andynative.control.MotorSource;
import org.junit.jupiter.api.Test;

class MotorStateHudTest {
    @Test
    void anchorsPanelToTopRightWithEightPixelMargin() {
        assertEquals(197, MotorStateHud.originX(320));
        assertEquals(8, MotorStateHud.originX(100));
    }

    @Test
    void eachMotorSourceHasDistinctHudColor() {
        assertNotEquals(MotorStateHud.sourceColor(MotorSource.TELEOP), MotorStateHud.sourceColor(MotorSource.REPLAY));
        assertNotEquals(MotorStateHud.sourceColor(MotorSource.REPLAY), MotorStateHud.sourceColor(MotorSource.AUTONOMOUS));
        assertNotEquals(MotorStateHud.sourceColor(MotorSource.AUTONOMOUS), MotorStateHud.sourceColor(MotorSource.NEUTRAL));
    }
}
