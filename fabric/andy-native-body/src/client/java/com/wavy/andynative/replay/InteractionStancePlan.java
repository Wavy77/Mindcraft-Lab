package com.wavy.andynative.replay;

import com.wavy.andynative.planner.QuantizedStanceGoal;
import com.wavy.andynative.task.NativeTargeting;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/**
 * A fully owned interaction candidate. Candidate selection is source specific;
 * route execution is shared only after the candidate has been compiled here.
 */
record InteractionStancePlan(
    Source source,
    NativeTargeting.InteractionStance stance,
    Vec3d navigationPoint,
    BlockPos requiredSupport,
    String episode,
    boolean replayRecordedSneak
) {
    enum Source {
        LIVE_CURRENT_EYE("live_current_eye"),
        RECORDED("motor_episode_prior"),
        WATER_CAPABLE("water_capable"),
        GENERATED("generated"),
        MINING_ASTAR("mining_astar"),
        LIVE_SOURCE_PLANNER("live_source_planner");

        private final String protocolName;

        Source(String protocolName) {
            this.protocolName = protocolName;
        }

        String protocolName() {
            return protocolName;
        }
    }

    InteractionStancePlan {
        if (source == null || stance == null || navigationPoint == null || requiredSupport == null) {
            throw new IllegalArgumentException("interaction stance plan fields must be present");
        }
        requiredSupport = requiredSupport.toImmutable();
        episode = episode == null ? "" : episode;
    }

    static InteractionStancePlan recorded(
        NativeTargeting.InteractionStance stance,
        Vec3d recordedPosition,
        BlockPos recordedSupport,
        String episode,
        boolean replayRecordedSneak
    ) {
        BlockPos support = recordedSupport == null ? stance.feet().down() : recordedSupport;
        return new InteractionStancePlan(
            Source.RECORDED,
            stance,
            recordedPosition,
            support,
            episode,
            replayRecordedSneak
        );
    }

    static InteractionStancePlan generated(
        Source source,
        NativeTargeting.InteractionStance stance
    ) {
        if (source == Source.RECORDED) {
            throw new IllegalArgumentException("recorded candidates require the recorded factory");
        }
        return new InteractionStancePlan(
            source,
            stance,
            Vec3d.ofBottomCenter(stance.feet()),
            stance.feet().down(),
            "",
            false
        );
    }

    static InteractionStancePlan current(
        Source source,
        NativeTargeting.InteractionStance stance,
        Vec3d currentPosition
    ) {
        if (source == Source.RECORDED) {
            throw new IllegalArgumentException("recorded candidates require the recorded factory");
        }
        return new InteractionStancePlan(
            source,
            stance,
            currentPosition,
            stance.feet().down(),
            "",
            false
        );
    }

    QuantizedStanceGoal quantizedGoal(
        double arrivalRadius,
        boolean requireOnGround,
        boolean forbidSprintJump
    ) {
        if (source == Source.RECORDED && replayRecordedSneak)
            return QuantizedStanceGoal.recordedAboveSupport(requiredSupport, navigationPoint,
                arrivalRadius, requireOnGround, forbidSprintJump);
        return QuantizedStanceGoal.aboveSupport(
            requiredSupport,
            navigationPoint,
            arrivalRadius,
            requireOnGround,
            forbidSprintJump,
            source == Source.RECORDED && replayRecordedSneak
        );
    }
}
