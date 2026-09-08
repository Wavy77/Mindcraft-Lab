package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class SprintJumpSkillFollowerTest {
    @Test
    void backsUpRunsJumpsAndAcceptsServerConfirmedLanding() {
        SprintJumpSkillFollower follower = new SprintJumpSkillFollower();
        BlockPos takeoff = new BlockPos(0, 64, 0);
        BlockPos destination = new BlockPos(4, 64, 0);
        follower.begin(takeoff, destination, 64.0);

        SprintJumpSkillFollower.Decision backing = tick(
            follower, takeoff, 0.50, 64.0, 0.50, 0.0, true, true
        );
        assertTrue(backing.backward());
        assertTrue(backing.sneak());

        SprintJumpSkillFollower.Decision runwayReady = tick(
            follower, new BlockPos(0, 64, 0), 0.13, 64.0, 0.50, 0.0, true, true
        );
        assertFalse(runwayReady.forward());

        assertTrue(tick(
            follower, takeoff, 0.40, 64.0, 0.50, 0.0, true, true
        ).forward());
        SprintJumpSkillFollower.Decision jump = tick(
            follower, takeoff, 0.72, 64.0, 0.50, 0.0, true, true
        );
        assertTrue(jump.forward());
        assertTrue(jump.sprint());
        assertTrue(jump.jump());

        SprintJumpSkillFollower.Decision airborne = tick(
            follower, new BlockPos(1, 64, 0), 1.30, 64.35, 0.50, 0.30, false, true
        );
        assertTrue(airborne.forward());
        assertTrue(airborne.sprint());

        SprintJumpSkillFollower.Decision landed = tick(
            follower, destination, 4.30, 64.0, 0.50, 0.0, true, true
        );
        assertTrue(landed.succeeded());
    }

    @Test
    void reportsLandingShortSoThePlannerCanReplan() {
        SprintJumpSkillFollower follower = new SprintJumpSkillFollower();
        BlockPos takeoff = new BlockPos(0, 64, 0);
        follower.begin(takeoff, new BlockPos(2, 64, 0), 64.0);
        tick(follower, takeoff, 0.50, 64.0, 0.50, 0.0, true, true);
        tick(follower, takeoff, 0.72, 64.0, 0.50, 0.0, true, true);
        tick(follower, takeoff, 0.90, 64.25, 0.50, 0.25, false, true);
        SprintJumpSkillFollower.Decision shortLanding = tick(
            follower, new BlockPos(1, 64, 0), 1.20, 64.0, 0.50, 0.0, true, true
        );
        assertTrue(shortLanding.failed());
    }

    private static SprintJumpSkillFollower.Decision tick(
        SprintJumpSkillFollower follower,
        BlockPos feet,
        double x,
        double y,
        double z,
        double velocityY,
        boolean onGround,
        boolean aimReady
    ) {
        return follower.tick(new SprintJumpSkillFollower.Observation(
            feet, x, y, z, velocityY, onGround, aimReady
        ));
    }
}
