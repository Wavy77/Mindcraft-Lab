package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.motor.TowerRhythmMotor.Rhythm;
import org.junit.jupiter.api.Test;

final class TowerRhythmMotorTest {
    @Test void emitsOrderedNonoverlappingPulsesWithReleaseGapsAcrossCycles() {
        var rhythm = new Rhythm(2, 3, 2, 4); var motor = new TowerRhythmMotor(rhythm);
        for (int cycle = 0; cycle < 3; cycle++) {
            for (int tick = 0; tick < rhythm.periodTicks(); tick++) {
                var d = motor.tick();
                assertEquals(tick < 2, d.jump()); assertEquals(tick >= 5 && tick < 7, d.use());
                assertFalse(d.jump() && d.use()); assertEquals(tick == 10, d.cycleCompleted());
            }
        }
    }
    @Test void timingChangesRequireCycleBoundaryAndReleaseIsTerminal() {
        var motor = new TowerRhythmMotor(new Rhythm(1, 1, 1, 1));
        assertTrue(motor.tick().jump());
        assertThrows(IllegalStateException.class, () -> motor.setRhythm(new Rhythm(2, 2, 2, 2)));
        motor.resetCycle(); motor.setRhythm(new Rhythm(2, 2, 2, 2));
        assertTrue(motor.tick().jump()); motor.release();
        for (int tick = 0; tick < 20; tick++) { assertFalse(motor.tick().jump()); assertFalse(motor.tick().use()); }
        assertThrows(IllegalArgumentException.class, () -> new Rhythm(0, 1, 1, 1));
        assertThrows(IllegalArgumentException.class, () -> new Rhythm(1, 1, 7, 1));
    }
}
