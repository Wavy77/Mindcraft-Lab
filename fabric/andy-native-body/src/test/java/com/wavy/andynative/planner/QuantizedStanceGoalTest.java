package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Optional;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class QuantizedStanceGoalTest {
    @Test
    void projectsOneRecordedModeIntoTheRequiredSupportColumn() {
        BlockPos support = new BlockPos(-405, 63, 219);
        Vec3d recorded = new Vec3d(-405.29979467725417, 64.0, 218.93057829528377);

        QuantizedStanceGoal goal = QuantizedStanceGoal.aboveSupport(
            support,
            recorded,
            0.18,
            true,
            true
        );

        assertEquals(new BlockPos(-405, 64, 219), goal.feet());
        assertEquals(recorded, goal.demonstratedPoint());
        assertEquals(-404.69, goal.navigationPoint().x, 0.0001);
        assertEquals(219.31, goal.navigationPoint().z, 0.0001);
        assertFalse(goal.replayRecordedSneakOnFinalApproach());
    }

    @Test
    void assignsAnEdgePositionToItsAuthoritativeMinecraftSupport() {
        QuantizedStanceGoal goal = QuantizedStanceGoal.aboveSupport(
            new BlockPos(-405, 63, 219),
            new Vec3d(-405.2997, 64.0, 218.9305),
            0.18,
            true,
            true
        );
        BlockPos geometricallyFlooredFeet = new BlockPos(-406, 64, 219);

        assertTrue(goal.hasRequiredDiscreteStance(
            geometricallyFlooredFeet,
            true,
            Optional.of(new BlockPos(-405, 63, 219))
        ));
        assertFalse(goal.hasRequiredDiscreteStance(
            geometricallyFlooredFeet,
            true,
            Optional.of(new BlockPos(-406, 63, 219))
        ));
        assertFalse(goal.hasRequiredDiscreteStance(
            geometricallyFlooredFeet,
            false,
            Optional.of(new BlockPos(-405, 63, 219))
        ));
    }

    @Test
    void preservesRecordingDerivedSneakAsPartOfTheStanceGoal() {
        QuantizedStanceGoal goal = QuantizedStanceGoal.aboveSupport(
            new BlockPos(-405, 63, 219),
            new Vec3d(-405.2997, 64.0, 218.9305),
            0.18,
            true,
            true,
            true
        );

        assertTrue(goal.replayRecordedSneakOnFinalApproach());
    }

    @Test
    void holdsAnAcceptedStanceBySupportAndFeetAfterLeavingTheNavigationRadius() {
        BlockPos support = new BlockPos(158, 64, 111);
        QuantizedStanceGoal goal = QuantizedStanceGoal.aboveSupport(
            support,
            new Vec3d(158.08, 65.0, 111.08),
            0.18,
            true,
            true
        );

        assertTrue(goal.horizontalDistance(158.37, 111.08) > goal.arrivalRadius());
        assertTrue(goal.hasRequiredDiscreteStance(
            support.up(),
            true,
            Optional.of(support)
        ));
    }
    @Test void recordedLedgePreservesExactPoseAndStagesInsideTheStoneSupport() {
        BlockPos support = new BlockPos(1048, 72, 960);
        Vec3d pose = new Vec3d(1049.2981335523582, 73, 960.5773699473864);
        var goal = QuantizedStanceGoal.recordedAboveSupport(support, pose, .18, true, true);
        assertEquals(pose, goal.navigationPoint());
        assertEquals(support.up(), goal.feet());
        assertTrue(goal.needsRecordedEdgeApproach());
        assertEquals(new Vec3d(1048.5, 73, 960.5), goal.stagingGoal().navigationPoint());
        assertTrue(goal.stagingGoal().replayRecordedSneakOnFinalApproach());
        assertFalse(goal.stagingGoal().needsRecordedEdgeApproach());
        assertTrue(goal.hasRequiredDiscreteStance(BlockPos.ofFloored(pose), true, Optional.of(support)));
        assertFalse(goal.hasRequiredDiscreteStance(BlockPos.ofFloored(pose), false, Optional.of(support)));
        assertFalse(goal.hasRequiredDiscreteStance(new BlockPos(1049, 72, 960), false, Optional.empty()));
        assertFalse(goal.hasRequiredDiscreteStance(BlockPos.ofFloored(pose), true, Optional.of(support.east())));
    }

}
