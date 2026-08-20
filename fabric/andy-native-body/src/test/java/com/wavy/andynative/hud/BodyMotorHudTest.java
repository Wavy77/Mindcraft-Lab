package com.wavy.andynative.hud;

import static org.junit.jupiter.api.Assertions.assertNotEquals;

import com.wavy.andynative.control.MotorSource;
import org.junit.jupiter.api.Test;

class BodyMotorHudTest {
    @Test
    void eachMotorSourceHasDistinctHudColor() {
        assertNotEquals(BodyMotorHud.sourceColor(MotorSource.TELEOP), BodyMotorHud.sourceColor(MotorSource.REPLAY));
        assertNotEquals(BodyMotorHud.sourceColor(MotorSource.REPLAY), BodyMotorHud.sourceColor(MotorSource.AUTONOMOUS));
        assertNotEquals(BodyMotorHud.sourceColor(MotorSource.AUTONOMOUS), BodyMotorHud.sourceColor(MotorSource.NEUTRAL));
    }
}
