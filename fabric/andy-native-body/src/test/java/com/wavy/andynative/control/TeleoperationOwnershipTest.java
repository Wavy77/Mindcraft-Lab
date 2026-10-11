package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

final class TeleoperationOwnershipTest {
    @Test
    void localControlPreemptsRemoteAndRejectsRemoteReacquisition() {
        TeleoperationOwnership ownership = new TeleoperationOwnership();

        assertTrue(ownership.acquireRemote());
        assertEquals(TeleoperationOwnership.Owner.REMOTE_OPERATOR, ownership.acquireLocal());
        assertTrue(ownership.isLocal());
        assertFalse(ownership.acquireRemote());
        assertFalse(ownership.releaseRemote());
        assertTrue(ownership.releaseLocal());
        assertEquals(TeleoperationOwnership.Owner.NONE, ownership.owner());
    }

    @Test
    void onlyTheCurrentOwnerCanReleaseControl() {
        TeleoperationOwnership ownership = new TeleoperationOwnership();

        ownership.acquireRemote();
        assertFalse(ownership.releaseLocal());
        assertTrue(ownership.isRemote());
        assertTrue(ownership.releaseRemote());
        assertFalse(ownership.isActive());
    }
}
