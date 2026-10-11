package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;

final class UpwardPrimitiveFunctionsTest {
    @Test void digUpCentersThenHoldsAttackAndCompletesAtEnd() {
        var execution = DigUpFunction.digUp(64, 67).begin();
        var aligning = execution.tick(new DigUpFunction.Observation(63, false, true, 2, 1, 2));
        assertTrue(aligning.forward()); assertFalse(aligning.attack());
        assertTrue(execution.tick(new DigUpFunction.Observation(63, true, false, 2, 0, 0)).attack());
        var complete = execution.tick(new DigUpFunction.Observation(67, false, false, 4, 0, 0));
        assertTrue(complete.completed()); assertFalse(complete.attack()); assertEquals(3, execution.result());
    }

    @Test void digUpSignalStopsAndReturnsObservedRise() {
        AtomicBoolean held = new AtomicBoolean(true);
        var execution = DigUpFunction.digUpWhile(held::get).begin();
        assertTrue(execution.tick(new DigUpFunction.Observation(10, true, false, -1, 0, 0)).attack());
        held.set(false);
        assertTrue(execution.tick(new DigUpFunction.Observation(12, false, false, -1, 0, 0)).completed());
        assertEquals(2, execution.result());
    }

    @Test void towerMotorIsWorldBlindAndPreservesSelection() {
        var execution = TowerUpFunction.towerUp(5, 7).begin();
        var active = execution.tick(new TowerUpFunction.Observation(4, true, false, 0, 0));
        assertTrue(active.jump()); assertTrue(active.use());
        var complete = execution.tick(new TowerUpFunction.Observation(7, false, false, 0, 0));
        assertTrue(complete.completed()); assertFalse(complete.jump()); assertFalse(complete.use());
        assertEquals(2, execution.result());
    }

    @Test void upwardBoundsRejectDescendingIntervalsAndAlreadyReachedIsNoOp() {
        assertThrows(IllegalArgumentException.class, () -> DigUpFunction.digUp(10, 9).cost());
        assertThrows(IllegalArgumentException.class, () -> TowerUpFunction.towerUp(10, 9).cost());
        assertTrue(DigUpFunction.digUp(5, 8).begin()
            .tick(new DigUpFunction.Observation(8, true, false, -1, 0, 0)).completed());
        assertTrue(TowerUpFunction.towerUp(5, 8).begin()
            .tick(new TowerUpFunction.Observation(9, true, false, 0, 0)).completed());
    }
}
