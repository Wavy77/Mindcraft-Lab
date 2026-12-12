package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.*;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class BridgeFunctionTest {
    @Test void backwardKeyMovesTowardEveryCardinalDestination() {
        BlockPos from=new BlockPos(10,64,20);
        for(int[] direction:new int[][] {{1,0},{-1,0},{0,1},{0,-1}}) {
            var bound=BridgeFunction.bridge(from,from.add(direction[0]*3,0,direction[1]*3));
            double yaw=Math.toRadians(bound.yaw());
            assertEquals(direction[0],Math.sin(yaw),1e-9);
            assertEquals(direction[1],-Math.cos(yaw),1e-9);
            assertEquals(1.95,bound.cost(),1e-9);
            var motor=bound.begin();
            var held=motor.tick(new BridgeFunction.Observation(true,false,2,3,4));
            assertTrue(held.backward()); assertTrue(held.sneak()); assertTrue(held.use());
            assertEquals(2,held.slot());
            var align=motor.tick(new BridgeFunction.Observation(false,false,2,3,4));
            assertFalse(align.backward()); assertTrue(align.sneak()); assertTrue(align.use());
            var done=motor.tick(new BridgeFunction.Observation(true,true,2,3,4));
            assertTrue(done.completed()); assertFalse(done.backward()); assertFalse(done.use()); assertFalse(done.sneak());
        }
    }
    @Test void v1RejectsDiagonalVerticalZeroLengthAndUnboundedSegments() {
        var start=new BlockPos(0,64,0);
        for(BlockPos end:new BlockPos[] {start,start.up(),start.add(1,0,1),start.east(33)})
            assertThrows(IllegalArgumentException.class,()->BridgeFunction.bridge(start,end));
    }
    @Test void cancellationReleasesHeldInputs() {
        var motor=BridgeFunction.bridge(new BlockPos(0,64,0),new BlockPos(3,64,0)).begin();
        motor.cancel(); var held=motor.tick(new BridgeFunction.Observation(true,false,2,0,0));
        assertFalse(held.backward()); assertFalse(held.sneak()); assertFalse(held.use());
    }
}
