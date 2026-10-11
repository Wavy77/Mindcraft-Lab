package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.util.math.Box;
import net.minecraft.util.shape.VoxelShapes;
import org.junit.jupiter.api.Test;

final class NativeTargetingLocalPoseTest {
    @Test void obstructionRayEndsAtTheTargetEvenWhenTheRecordedAimExtendsBeyondIt() {
        Vec3d eye = new Vec3d(0.5, 64.5, 0.5);
        Vec3d recordedAim = new Vec3d(0.5, 64.5, 4.5);
        BlockPos target = new BlockPos(0, 64, 3);
        var end = NativeTargeting.finiteTargetRayEndpoint(eye, recordedAim, target, VoxelShapes.fullCube());
        assertTrue(end.isPresent());
        assertTrue(new Box(new BlockPos(0, 64, 1)).raycast(eye, end.get()).isPresent());
        assertTrue(new Box(new BlockPos(0, 64, 4)).raycast(eye, end.get()).isEmpty());
    }

    @Test void missingOrMissedAttachmentCannotAuthorizeObstructionMining() {
        Vec3d eye = new Vec3d(0.5, 64.5, 0.5);
        BlockPos target = new BlockPos(0, 64, 3);
        assertTrue(NativeTargeting.finiteTargetRayEndpoint(eye, new Vec3d(0.5, 64.5, 4.5),
            target, VoxelShapes.empty()).isEmpty());
        assertTrue(NativeTargeting.finiteTargetRayEndpoint(eye, new Vec3d(4.5, 64.5, 0.5),
            target, VoxelShapes.fullCube()).isEmpty());
    }
    @Test
    void localPoseCandidatesKeepThePlayerBodyInsideTheReachedCell() {
        BlockPos feet = new BlockPos(160, 65, 111);
        List<Vec3d> candidates = NativeTargeting.localPoseCandidates(
            feet,
            new Vec3d(160.076, 65.0, 111.300),
            new Vec3d(160.08, 65.0, 111.08)
        );

        assertEquals(new Vec3d(160.31, 65.0, 111.31), candidates.getFirst());
        assertTrue(candidates.stream().allMatch(position ->
            position.x >= 160.31 && position.x <= 160.69
                && position.z >= 111.31 && position.z <= 111.69));
    }

    @Test
    void recordedPoseMustOverlapItsClaimedSupport() {
        BlockPos support = new BlockPos(160, 65, 111);

        assertTrue(NativeTargeting.recordedPositionCanUseSupport(
            new Vec3d(160.328, 66.0, 111.683), support));
        assertFalse(NativeTargeting.recordedPositionCanUseSupport(
            new Vec3d(158.925, 66.0, 110.628), support));
    }
}
