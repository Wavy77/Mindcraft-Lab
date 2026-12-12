package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.control.*;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;

final class TreeApproachClearanceTest {
    private static final Box BODY=new Box(.2,64,.2,.8,65.8,.8);
    @Test void forwardBodyBlockadeNeedsAVisibleRayAndDoesNotSelectFloorOrRemoteFoliage() {
        var leaf=new BlockPos(0,65,1);
        assertEquals(leaf,TreeApproachClearance.forwardBlockade(BODY,0,leaf::equals,p->true).orElseThrow());
        assertTrue(TreeApproachClearance.forwardBlockade(BODY,0,leaf::equals,p->false).isEmpty());
        for(var outside:java.util.List.of(new BlockPos(0,63,0),new BlockPos(0,65,-1),new BlockPos(0,65,3)))
            assertTrue(TreeApproachClearance.forwardBlockade(BODY,0,outside::equals,p->true).isEmpty(),outside.toString());
        var west=new BlockPos(-1,65,0);
        assertEquals(west,TreeApproachClearance.forwardBlockade(BODY,90,west::equals,p->true).orElseThrow());
    }
    @Test void clearingCanOwnInputsWhileReplayIsPausedAndReplayCanResume() {
        var bus=new MotorIntentBus();long now=System.nanoTime();bus.setReplayActive(true);
        var mining=new MotorSnapshot(false,false,false,false,false,false,false,true,false,-1,0,0);
        bus.submit(MotorSource.REPLAY,mining,now);
        assertEquals(MotorSource.REPLAY,bus.drain(now).source());
        bus.clearIntent(MotorSource.REPLAY);bus.clearIntent(MotorSource.AUTONOMOUS);
        bus.submit(MotorSource.AUTONOMOUS,mining,now+1);
        assertEquals(MotorSource.AUTONOMOUS,bus.drain(now+1).source());
        bus.clearIntent(MotorSource.AUTONOMOUS);bus.submit(MotorSource.REPLAY,mining,now+2);
        assertEquals(MotorSource.REPLAY,bus.drain(now+2).source());
    }
}
