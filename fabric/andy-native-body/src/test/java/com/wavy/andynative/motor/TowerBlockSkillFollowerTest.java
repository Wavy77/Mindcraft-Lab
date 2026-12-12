package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class TowerBlockSkillFollowerTest {
    @Test
    void learnsToWaitLongerWhenThePlayerStillIntersectsThePlacementCell() {
        TowerTimingMemory memory = new TowerTimingMemory(null);
        TowerBlockSkillFollower follower = new TowerBlockSkillFollower(memory);
        follower.begin(new BlockPos(0, 64, 0), 64.0);

        assertTrue(tick(follower, false, true, 64.0, 0.0, false, true).jump());
        assertFalse(tick(follower, false, false, 64.10, 0.42, false, true).use());
        assertFalse(tick(follower, false, false, 64.40, 0.34, false, true).use());
        assertFalse(tick(follower, false, false, 64.70, 0.25, false, true).use());
        TowerBlockSkillFollower.Decision early = tick(
            follower, false, false, 64.95, 0.16, false, true
        );
        assertEquals("early_feedback_increased_delay", early.detail());
        assertEquals(5, memory.preferredUseDelayTicks());

        TowerBlockSkillFollower.Decision use = tick(
            follower, false, false, 65.08, 0.08, true, true
        );
        assertTrue(use.jump());
        assertTrue(use.sneak());
        assertTrue(use.use());

        TowerBlockSkillFollower.Decision success = tick(
            follower, true, false, 65.12, 0.02, true, true
        );
        assertTrue(success.succeeded());
        assertEquals(5, memory.preferredUseDelayTicks());
        assertEquals(1, memory.status().get("successes").getAsInt());
    }

    @Test
    void retriesEarlierAfterPassingTheJumpApexWithoutPlacement() {
        TowerTimingMemory memory = new TowerTimingMemory(null);
        TowerBlockSkillFollower follower = new TowerBlockSkillFollower(memory);
        follower.begin(new BlockPos(0, 64, 0), 64.0);

        tick(follower, false, true, 64.0, 0.0, false, true);
        tick(follower, false, false, 64.10, 0.42, false, true);
        tick(follower, false, false, 64.45, 0.32, false, true);
        tick(follower, false, false, 64.75, 0.18, false, true);
        TowerBlockSkillFollower.Decision late = tick(
            follower, false, false, 64.90, -0.02, false, true
        );

        assertEquals("apex_passed_decreased_delay", late.detail());
        assertEquals(3, memory.preferredUseDelayTicks());
        TowerBlockSkillFollower.Decision landed = tick(
            follower, false, true, 64.0, 0.0, false, true
        );
        assertEquals("retrying_with_learned_timing", landed.detail());
        assertFalse(landed.jump());
        assertEquals(3, follower.status().get("attempt_delay_ticks").getAsInt());
    }

    @Test void missingRayDoesNotStartJumpOrTeachFalseTimingAndFallingDoesNotRestartAscent() {
        var memory = new TowerTimingMemory(null); var follower = new TowerBlockSkillFollower(memory);
        follower.begin(new BlockPos(0,64,0), 64);
        assertFalse(tick(follower, false, true, 64, 0, false, false).jump());
        tick(follower, false, true, 64, 0, false, true);
        tick(follower, false, false, 64.5, .3, false, false);
        int delay = memory.preferredUseDelayTicks();
        tick(follower, false, false, 65.1, -.1, true, false);
        tick(follower, false, false, 65.0, -.2, true, false);
        assertEquals("waiting_landing", follower.status().get("phase").getAsString());
        assertEquals(delay, memory.preferredUseDelayTicks());
    }

    private static TowerBlockSkillFollower.Decision tick(
        TowerBlockSkillFollower follower,
        boolean placed,
        boolean onGround,
        double y,
        double velocityY,
        boolean playerClear,
        boolean aimReady
    ) {
        return follower.tick(new TowerBlockSkillFollower.Observation(
            placed,
            onGround,
            y,
            velocityY,
            playerClear,
            aimReady
        ));
    }
}
