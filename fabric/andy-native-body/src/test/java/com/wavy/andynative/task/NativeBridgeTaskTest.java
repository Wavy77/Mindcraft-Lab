package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import net.minecraft.util.math.*;
import net.minecraft.util.hit.BlockHitResult;
import org.junit.jupiter.api.Test;

final class NativeBridgeTaskTest {
    @Test void edgeOverhangDoesNotSkipTheUnplacedFirstSupport() {
        for(double progress:new double[]{0,.49,.51,.79,.8,.99}) assertEquals(1,NativeBridgeTask.nextStep(progress,4));
        assertEquals(2,NativeBridgeTask.nextStep(1.01,4));
        assertEquals(4,NativeBridgeTask.nextStep(5,4));
    }
    @Test void rightClickOnlyTargetsThePlannedOutwardFace() {
        BlockPos support=new BlockPos(5,63,5);
        for(Direction direction:new Direction[]{Direction.EAST,Direction.WEST,Direction.NORTH,Direction.SOUTH}) {
            int dx=direction.getOffsetX(),dz=direction.getOffsetZ();
            BlockPos clicked=support.add(-dx,0,-dz);
            assertTrue(NativeBridgeTask.placementRayMatches(new BlockHitResult(Vec3d.ofCenter(clicked),direction,clicked,false),support,dx,dz));
            assertFalse(NativeBridgeTask.placementRayMatches(new BlockHitResult(Vec3d.ofCenter(clicked),Direction.UP,clicked,false),support,dx,dz));
            assertFalse(NativeBridgeTask.placementRayMatches(new BlockHitResult(Vec3d.ofCenter(support),direction,support,false),support,dx,dz));
        }
    }
}
