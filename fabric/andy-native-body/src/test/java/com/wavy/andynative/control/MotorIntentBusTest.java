package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

final class MotorIntentBusTest {
    @Test
    void teleopPreemptsReplayAndAutonomous() {
        MotorIntentBus bus = new MotorIntentBus();
        long now = 10_000L;
        bus.submit(MotorSource.AUTONOMOUS, state(true, false), now);
        bus.setReplayActive(true);
        bus.submit(MotorSource.REPLAY, state(false, true), now);
        bus.setTeleopActive(true);
        bus.submit(MotorSource.TELEOP, state(true, true), now);

        MotorIntentBus.ResolvedIntent resolved = bus.drain(now);
        assertEquals(MotorSource.TELEOP, resolved.source());
        assertEquals(state(true, true), resolved.snapshot());
    }

    @Test
    void staleTeleopFailsNeutralInsteadOfFallingThrough() {
        MotorIntentBus bus = new MotorIntentBus();
        long now = 10_000L;
        bus.submit(MotorSource.AUTONOMOUS, state(true, false), now);
        bus.setTeleopActive(true);
        bus.submit(MotorSource.TELEOP, state(false, true), now);

        MotorIntentBus.ResolvedIntent resolved = bus.drain(now + MotorIntentBus.LIVE_INPUT_TIMEOUT_NANOS + 1);
        assertEquals(MotorSource.NEUTRAL, resolved.source());
        assertFalse(resolved.snapshot().forward());
        assertFalse(resolved.snapshot().jump());
        assertFalse(bus.isTeleopActive());
    }

    @Test
    void leavingTeleopReturnsToFreshAutonomousIntent() {
        MotorIntentBus bus = new MotorIntentBus();
        long now = 10_000L;
        bus.submit(MotorSource.AUTONOMOUS, state(true, false), now);
        bus.setTeleopActive(true);
        bus.submit(MotorSource.TELEOP, state(false, true), now);
        bus.release(MotorSource.TELEOP);

        MotorIntentBus.ResolvedIntent resolved = bus.drain(now);
        assertEquals(MotorSource.AUTONOMOUS, resolved.source());
        assertEquals(state(true, false), resolved.snapshot());
    }

    @Test
    void safetyPreemptsReplayButStillYieldsToTeleop() {
        MotorIntentBus bus = new MotorIntentBus();
        long now = 10_000L;
        bus.setReplayActive(true);
        bus.submit(MotorSource.REPLAY, state(false, true), now);
        bus.submit(MotorSource.SAFETY, state(true, false), now);

        assertEquals(MotorSource.SAFETY, bus.drain(now).source());

        bus.setTeleopActive(true);
        bus.submit(MotorSource.TELEOP, state(false, true), now);
        assertEquals(MotorSource.TELEOP, bus.drain(now).source());
    }

    @Test
    void mouseDeltaIsDrainedOnce() {
        MotorIntentBus bus = new MotorIntentBus();
        long now = 10_000L;
        bus.submit(MotorSource.AUTONOMOUS, state(true, false), now);
        bus.addMouseDelta(MotorSource.AUTONOMOUS, 3.0, -2.0, now);

        assertEquals(3.0, bus.drain(now).snapshot().mouseDx());
        assertEquals(0.0, bus.drain(now).snapshot().mouseDx());
    }

    @Test
    void stateRefreshDoesNotDiscardQueuedMouseDelta() {
        MotorIntentBus bus = new MotorIntentBus();
        long now = 50L;
        bus.setTeleopActive(true);
        bus.addMouseDelta(MotorSource.TELEOP, 12.5, -7.0, now);
        bus.submit(MotorSource.TELEOP, state(true, false), now + 1);

        MotorIntentBus.ResolvedIntent resolved = bus.drain(now + 2);
        assertTrue(resolved.snapshot().forward());
        assertEquals(12.5, resolved.snapshot().mouseDx());
        assertEquals(-7.0, resolved.snapshot().mouseDy());
    }

    private static MotorSnapshot state(boolean forward, boolean jump) {
        return new MotorSnapshot(
            forward, false, false, false, jump, false, false, false, false, -1, 0.0, 0.0
        );
    }
}
