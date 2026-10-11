package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

final class DigDownSignalGateTest {
    @Test
    void remoteSignalExpiresWithoutHeartbeat() {
        var gate = new DigDownSignalGate(750L);

        gate.acceptRemote(true, 1_000L);

        assertTrue(gate.active(1_750L));
        assertFalse(gate.active(1_751L));
    }

    @Test
    void releaseClearsRemoteSignalImmediately() {
        var gate = new DigDownSignalGate(750L);
        gate.acceptRemote(true, 1_000L);

        gate.acceptRemote(false, 1_100L);

        assertFalse(gate.active(1_100L));
    }

    @Test
    void localHeldLevelDoesNotDependOnRemoteLease() {
        var gate = new DigDownSignalGate(750L);
        gate.setLocal(true);
        gate.acceptRemote(true, 1_000L);

        assertTrue(gate.active(10_000L));
        gate.setLocal(false);
        assertFalse(gate.active(10_000L));
    }
}
