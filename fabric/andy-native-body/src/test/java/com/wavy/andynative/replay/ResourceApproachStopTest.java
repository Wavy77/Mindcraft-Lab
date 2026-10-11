package com.wavy.andynative.replay;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.task.NativeCommandPrograms;
import com.wavy.andynative.task.ResourceApproachTarget;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class ResourceApproachStopTest {
    @Test void readyStanceCompletesAtomicallyWithoutAnyAttackOrResidualMovement() {
        var target = new BlockPos(1, 64, 0);
        var program = new ResourceApproachTarget(target, "iron_ore", "getto")
            .approachProgram(NativeCommandPrograms.breakBlock(target, "test"));
        var replay = new MotorProgramReplay(); var bus = new MotorIntentBus();
        replay.load(program); replay.start(bus);
        var action = program.getAsJsonArray("actions").get(0).getAsJsonObject();
        assertFalse(replay.completeApproachIfReady(action, true, false, bus));
        assertEquals("running", replay.status().get("state").getAsString());
        long now = System.nanoTime();
        var oldIntent = new MotorSnapshot(true, false, false, false, false, false, false, true, false, -1, 0, 0);
        bus.submit(MotorSource.AUTONOMOUS, oldIntent, now);
        bus.submit(MotorSource.REPLAY, oldIntent, now);
        assertTrue(replay.completeApproachIfReady(action, true, true, bus));
        var resolved = bus.drain(now + 1);
        assertEquals(MotorSnapshot.NEUTRAL, resolved.snapshot());
        assertEquals("succeeded", replay.status().get("state").getAsString());
        assertEquals("ready_to_mine", replay.status().get("reason").getAsString());
    }

    @Test void normalMiningAndPlacementDoNotUseTheStopGate() {
        var target = new BlockPos(1, 64, 0);
        var normal = NativeCommandPrograms.breakBlock(target, "normal collection");
        var action = normal.getAsJsonArray("actions").get(0).getAsJsonObject();
        var bus = new MotorIntentBus(); var replay = new MotorProgramReplay();
        replay.load(normal); replay.start(bus);
        assertFalse(replay.completeApproachIfReady(action, true, true, bus));
        assertEquals("running", replay.status().get("state").getAsString());
        action.getAsJsonObject("fields").addProperty("stop_before_attack", true);
        assertFalse(replay.completeApproachIfReady(action, false, true, bus));
    }
}
