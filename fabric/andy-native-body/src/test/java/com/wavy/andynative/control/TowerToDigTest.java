package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.control.TowerToDig.Phase;
import org.junit.jupiter.api.Test;

final class TowerToDigTest {
    private static TowerToDig.Perception seen(boolean reachable, boolean blocked) {
        return new TowerToDig.Perception(true, true, reachable, blocked);
    }
    @Test void minesAllReachableBlocksEvenAfterJumpBecomesPossible() {
        var selector = new TowerToDig();
        assertEquals(Phase.DIG, selector.tick(seen(true, true)).phase());
        for (int tick = 0; tick < 200; tick++) {
            assertEquals(Phase.DIG, selector.tick(seen(true, false)).phase());
        }
        assertEquals(Phase.DIG, selector.tick(seen(false, false)).phase());
        assertEquals(Phase.TOWER, selector.tick(seen(false, false)).phase());
    }
    @Test void towersPastReachableBlocksUntilJumpWouldHitHead() {
        var selector = new TowerToDig();
        selector.tick(seen(false, false)); selector.tick(seen(false, false));
        for (int tick = 0; tick < 100; tick++) {
            assertEquals(Phase.TOWER, selector.tick(seen(true, false)).phase());
        }
        var switchBack = selector.tick(seen(true, true));
        assertEquals(Phase.DIG, switchBack.phase()); assertTrue(switchBack.switched());
    }
    @Test void unknownPerceptionAndAlignmentDoNotCountAsExhaustedReach() {
        var selector = new TowerToDig();
        selector.tick(seen(false, false));
        assertEquals(Phase.WAIT, selector.tick(new TowerToDig.Perception(false, true, false, false)).phase());
        assertEquals(Phase.DIG, selector.tick(seen(false, false)).phase());
        assertEquals(Phase.WAIT, selector.tick(new TowerToDig.Perception(true, false, false, false)).phase());
        assertEquals(Phase.DIG, selector.tick(seen(false, false)).phase());
        assertEquals(Phase.DIG, selector.tick(seen(true, false)).phase());
        assertEquals(Phase.DIG, selector.tick(seen(false, false)).phase());
    }
    @Test void waitsWithoutFailureForBlockedButUnreachableGeometryAndRetainsTowerPhase() {
        var selector = new TowerToDig();
        assertEquals(Phase.WAIT, selector.tick(seen(false, true)).phase());
        selector.tick(seen(false, false)); selector.tick(seen(false, false));
        assertEquals(Phase.WAIT, selector.tick(new TowerToDig.Perception(false, true, false, false)).phase());
        assertEquals(Phase.TOWER, selector.tick(seen(true, false)).phase());
    }
}
