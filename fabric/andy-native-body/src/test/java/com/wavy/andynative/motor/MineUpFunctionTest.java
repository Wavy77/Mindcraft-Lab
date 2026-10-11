package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.control.TowerToDig;
import com.wavy.andynative.control.TowerToDig.Phase;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;

final class MineUpFunctionTest {
    private static MineUpFunction.Observation observation(int y, boolean reachable, boolean blocked) {
        return new MineUpFunction.Observation(new TowerToDig.Perception(true, true, reachable, blocked),
            new DigUpFunction.Observation(y, reachable, false, 2, 0, 0),
            new TowerUpFunction.Observation(y, true, false, 0, 0), y);
    }
    private static void exclusive(MineUpFunction.Decision d) {
        assertFalse(d.attack() && (d.jump() || d.use()));
    }
    @Test void repeatedBatchesRecreateChildrenAndNeverOverlapInputs() {
        var execution = MineUpFunction.mineUp(10, 20).begin();
        for (int batch = 0; batch < 4; batch++) {
            for (int slowTick = 0; slowTick < 50; slowTick++) {
                var d = execution.tick(observation(10 + batch, true, slowTick < 10));
                assertTrue(d.attack()); assertEquals(Phase.DIG, d.phase()); exclusive(d);
            }
            exclusive(execution.tick(observation(10 + batch, false, false)));
            var tower = execution.tick(observation(10 + batch, false, false));
            assertTrue(tower.jump()); assertTrue(tower.use()); exclusive(tower);
            var stillTower = execution.tick(observation(11 + batch, true, false));
            assertEquals(Phase.TOWER, stillTower.phase()); assertTrue(stillTower.use()); exclusive(stillTower);
            var digAgain = execution.tick(observation(11 + batch, true, true));
            assertTrue(digAgain.attack()); exclusive(digAgain);
        }
        var complete = execution.tick(observation(20, true, true));
        assertTrue(complete.completed()); assertFalse(complete.attack()); assertFalse(complete.use());
        assertFalse(complete.jump()); assertEquals(10, execution.result());
    }
    @Test void signalSampledOncePerTickAndReleaseTerminatesEitherPhase() {
        for (boolean towerPhase : new boolean[] { false, true }) {
            AtomicBoolean held = new AtomicBoolean(true); AtomicInteger samples = new AtomicInteger();
            var execution = MineUpFunction.mineUpWhile(() -> { samples.incrementAndGet(); return held.get(); }).begin();
            execution.tick(observation(5, !towerPhase, false));
            execution.tick(observation(5, !towerPhase, false));
            assertEquals(2, samples.get()); held.set(false);
            var stopped = execution.tick(observation(7, true, false));
            assertTrue(stopped.completed()); assertFalse(stopped.attack()); assertFalse(stopped.jump()); assertFalse(stopped.use());
            assertEquals(2, execution.result()); assertEquals(3, samples.get());
            execution.tick(observation(8, true, false)); assertEquals(3, samples.get());
        }
    }
    @Test void pausesReleaseInputsAndResumeWithFreshExecutions() {
        var execution = MineUpFunction.mineUp(1, 5).begin();
        assertTrue(execution.tick(observation(1, true, true)).attack());
        var invalid = new MineUpFunction.Observation(new TowerToDig.Perception(false, true, false, false),
            new DigUpFunction.Observation(1, true, false, 2, 0, 0),
            new TowerUpFunction.Observation(1, true, false, 0, 0), 1);
        var wait = execution.tick(invalid); assertEquals(Phase.WAIT, wait.phase()); assertFalse(wait.attack());
        assertTrue(execution.tick(observation(1, true, true)).attack());
        var cancelled = execution.cancel(); assertFalse(cancelled.attack()); assertFalse(cancelled.use());
        assertFalse(execution.tick(observation(1, true, true)).attack());
    }
    @Test void usesConfirmedSupportNotAirborneFeetForCompletion() {
        var execution = MineUpFunction.mineUp(10, 11).begin();
        var airborne = new MineUpFunction.Observation(new TowerToDig.Perception(true, true, false, false),
            new DigUpFunction.Observation(11, false, false, -1, 0, 0),
            new TowerUpFunction.Observation(11, true, false, 0, 0), 10);
        assertFalse(execution.tick(airborne).completed());
        assertFalse(execution.tick(airborne).completed());
        assertTrue(execution.tick(observation(11, false, false)).completed());
    }
    @Test void deferredArgumentsCachedMismatchToleratedAndAlreadyReachedNoOp() {
        AtomicInteger calls = new AtomicInteger();
        Supplier<?> start = () -> { calls.incrementAndGet(); return (Supplier<Integer>) () -> 10; };
        var definition = MineUpFunction.mineUp(start, 15);
        assertEquals(5, definition.cost()); assertEquals(5, definition.cost()); assertEquals(1, calls.get());
        assertTrue(definition.begin().tick(observation(9, true, true)).attack());
        var noop = definition.begin().tick(observation(15, true, true));
        assertTrue(noop.completed()); assertFalse(noop.attack()); assertFalse(noop.jump());
        assertTrue(MineUpFunction.mineUp(5, 5).begin().tick(observation(5, false, false)).completed());
        assertThrows(IllegalArgumentException.class, () -> MineUpFunction.mineUp(5, 4).bind());
        assertThrows(ArithmeticException.class, () -> MineUpFunction.mineUp(Integer.MIN_VALUE, Integer.MAX_VALUE).bind());
    }
}
