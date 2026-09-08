package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class SlowBridgeSkillFollowerTest {
    @Test
    void sneaksToEdgeVerifiesPlacementThenSneaksOntoNewBlock() {
        SlowBridgeSkillFollower follower = new SlowBridgeSkillFollower();
        BlockPos takeoff = new BlockPos(0, 64, 0);
        BlockPos destination = new BlockPos(1, 64, 0);
        follower.begin(takeoff, destination);

        SlowBridgeSkillFollower.Decision approach = tick(
            follower, false, takeoff, 0.50, 0.50, true
        );
        assertTrue(approach.forward());
        assertTrue(approach.sneak());
        assertEquals(SlowBridgeSkillFollower.AimMode.FORWARD, follower.aimMode());

        SlowBridgeSkillFollower.Decision align = tick(
            follower, false, destination, 1.06, 0.50, false
        );
        assertFalse(align.forward());
        assertEquals(SlowBridgeSkillFollower.AimMode.SUPPORT_FACE, follower.aimMode());

        SlowBridgeSkillFollower.Decision use = tick(
            follower, false, destination, 1.06, 0.50, true
        );
        assertTrue(use.use());

        SlowBridgeSkillFollower.Decision advance = tick(
            follower, true, destination, 1.06, 0.50, true
        );
        assertTrue(advance.forward());
        assertTrue(advance.sneak());
        assertEquals(SlowBridgeSkillFollower.AimMode.FORWARD, follower.aimMode());

        SlowBridgeSkillFollower.Decision success = tick(
            follower, true, destination, 1.35, 0.50, true
        );
        assertTrue(success.succeeded());
    }

    @Test
    void releasesUseBetweenPlacementRetries() {
        SlowBridgeSkillFollower follower = new SlowBridgeSkillFollower();
        BlockPos takeoff = new BlockPos(0, 64, 0);
        follower.begin(takeoff, new BlockPos(0, 64, 1));
        BlockPos destination = new BlockPos(0, 64, 1);
        tick(follower, false, destination, 0.50, 1.06, false);
        assertTrue(tick(follower, false, destination, 0.50, 1.06, true).use());

        assertFalse(tick(follower, false, destination, 0.50, 1.06, true).use());
        assertFalse(tick(follower, false, destination, 0.50, 1.06, true).use());
        assertFalse(tick(follower, false, destination, 0.50, 1.06, true).use());
        assertFalse(tick(follower, false, destination, 0.50, 1.06, true).use());
    }

    private static SlowBridgeSkillFollower.Decision tick(
        SlowBridgeSkillFollower follower,
        boolean placed,
        BlockPos feet,
        double x,
        double z,
        boolean aimReady
    ) {
        return follower.tick(new SlowBridgeSkillFollower.Observation(
            placed, feet, x, z, aimReady
        ));
    }
}
