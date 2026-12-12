package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.control.MotorSnapshot;
import org.junit.jupiter.api.Test;

final class RunMotorTest {
    @Test void continuouslyHoldsOnlyForwardSprintAndJump() {
        var motor = new RunMotor();
        var expected = new MotorSnapshot(
            true, false, false, false, true, true, false, false, false, -1, 0, 0);
        for (int tick = 0; tick < 100; tick++) assertEquals(expected, motor.tick());
    }

    @Test void releaseStopsAllThreeKeysAndStaysReleased() {
        var motor = new RunMotor();
        motor.tick();
        assertEquals(MotorSnapshot.NEUTRAL, motor.release());
        for (int tick = 0; tick < 10; tick++) assertEquals(MotorSnapshot.NEUTRAL, motor.tick());
        assertEquals(MotorSnapshot.NEUTRAL, motor.release());
    }
}
