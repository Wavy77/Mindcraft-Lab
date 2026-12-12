package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class TargetAcquisitionControllerTest {
    @Test void failedFeetAreScopedToTheCurrentAttachmentInsteadOfBlacklistingItsOtherFaces() {
        var acquisition=new TargetAcquisitionController();
        BlockPos attachment=new BlockPos(1048,72,959), failed=new BlockPos(1048,74,960);
        acquisition.useRejectedViewpoints(attachment,java.util.Set.of(failed));
        assertEquals(1,acquisition.rejectedViewpoints());
        acquisition.useRejectedViewpoints(attachment,java.util.Set.of()); // another face on the same block
        assertEquals(0,acquisition.rejectedViewpoints());
    }
    @Test
    void repositionsOnlyAfterPersistentAlignedOcclusion() {
        TargetAcquisitionController acquisition = new TargetAcquisitionController();
        for (int tick = 1; tick < TargetAcquisitionController.OCCLUDED_ALIGNMENT_TICKS_BEFORE_REPOSITION; tick++) {
            assertFalse(acquisition.shouldReposition(true, false));
        }
        assertTrue(acquisition.shouldReposition(true, false));
    }

    @Test
    void alignmentProgressOrValidRaycastResetsOcclusionCounter() {
        TargetAcquisitionController acquisition = new TargetAcquisitionController();
        for (int tick = 0; tick < 6; tick++) assertFalse(acquisition.shouldReposition(true, false));
        assertFalse(acquisition.shouldReposition(false, false));
        for (int tick = 0; tick < 6; tick++) assertFalse(acquisition.shouldReposition(true, false));
        assertFalse(acquisition.shouldReposition(true, true));
        assertFalse(acquisition.shouldReposition(true, false));
    }

    @Test
    void generatedViewpointsIncludePortalFeetTwoBlocksAboveClickedSupport() {
        BlockPos clickedSupport = new BlockPos(-406, 62, 220);
        BlockPos recordedFeet = new BlockPos(-405, 64, 219);
        assertTrue(NativeTargeting.candidateStances(clickedSupport).anyMatch(recordedFeet::equals));
    }

    @Test
    void recordedSupportOverridesGeometricFloorAtABlockBoundary() {
        Vec3d recordedPosition = new Vec3d(-405.2997, 64.0, 218.9305);
        BlockPos recordedSupport = new BlockPos(-405, 63, 219);

        assertEquals(
            new BlockPos(-405, 64, 219),
            NativeTargeting.recordedFeet(recordedPosition, recordedSupport)
        );
        assertEquals(
            new BlockPos(-406, 64, 218),
            NativeTargeting.recordedFeet(recordedPosition, null)
        );
    }
}
