package com.wavy.andynative.planner;

import java.util.Optional;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;

/**
 * A symbolic standing requirement compiled into both a discrete A* terminal
 * node and a continuous motor target. The selected demonstration remains the
 * preferred mode, but it is projected into the required support column rather
 * than averaged with another recording.
 */
public record QuantizedStanceGoal(
    BlockPos feet,
    BlockPos requiredSupport,
    Vec3d demonstratedPoint,
    Vec3d navigationPoint,
    double arrivalRadius,
    boolean requireOnGround,
    boolean forbidSprintJump,
    boolean replayRecordedSneakOnFinalApproach
) {
    // A standing player is 0.6 blocks wide. Keep the requested center far
    // enough inside the selected support column that a solid neighbor cannot
    // make the nominal sub-block goal physically impossible.
    private static final double COLUMN_INTERIOR_MARGIN = 0.31;

    public QuantizedStanceGoal {
        feet = feet.toImmutable();
        requiredSupport = requiredSupport.toImmutable();
        if (feet.getY() != requiredSupport.getY() + 1) {
            throw new IllegalArgumentException("stance feet must be one block above its support");
        }
        if (!Double.isFinite(arrivalRadius) || arrivalRadius <= 0.0) {
            throw new IllegalArgumentException("stance arrival radius must be positive");
        }
    }

    public static QuantizedStanceGoal aboveSupport(
        BlockPos support,
        Vec3d demonstratedPoint,
        double arrivalRadius,
        boolean requireOnGround,
        boolean forbidSprintJump
    ) {
        return aboveSupport(
            support,
            demonstratedPoint,
            arrivalRadius,
            requireOnGround,
            forbidSprintJump,
            false
        );
    }

    public static QuantizedStanceGoal aboveSupport(
        BlockPos support,
        Vec3d demonstratedPoint,
        double arrivalRadius,
        boolean requireOnGround,
        boolean forbidSprintJump,
        boolean replayRecordedSneakOnFinalApproach
    ) {
        BlockPos feet = support.up();
        Vec3d preferred = demonstratedPoint == null
            ? Vec3d.ofBottomCenter(feet)
            : demonstratedPoint;
        Vec3d projected = new Vec3d(
            MathHelper.clamp(
                preferred.x,
                support.getX() + COLUMN_INTERIOR_MARGIN,
                support.getX() + 1.0 - COLUMN_INTERIOR_MARGIN
            ),
            feet.getY(),
            MathHelper.clamp(
                preferred.z,
                support.getZ() + COLUMN_INTERIOR_MARGIN,
                support.getZ() + 1.0 - COLUMN_INTERIOR_MARGIN
            )
        );
        return new QuantizedStanceGoal(
            feet,
            support,
            preferred,
            projected,
            arrivalRadius,
            requireOnGround,
            forbidSprintJump,
            replayRecordedSneakOnFinalApproach
        );
    }

    public boolean hasRequiredDiscreteStance(MinecraftClient client) {
        if (client.player == null) return false;
        BlockPos geometricFeet = BlockPos.ofFloored(
            client.player.getX(),
            client.player.getY() + 0.01,
            client.player.getZ()
        );
        return hasRequiredDiscreteStance(
            geometricFeet,
            client.player.isOnGround(),
            client.player.supportingBlockPos
        );
    }
    /** Recorded sneaking may deliberately put the body center beyond its supporting block. */
    public static QuantizedStanceGoal recordedAboveSupport(BlockPos support, Vec3d position,
        double radius, boolean requireOnGround, boolean forbidSprintJump) {
        return new QuantizedStanceGoal(support.up(), support, position, position, radius,
            requireOnGround, forbidSprintJump, true);
    }
    public boolean needsRecordedEdgeApproach() {
        return replayRecordedSneakOnFinalApproach && (navigationPoint.x - .30 < requiredSupport.getX()
            || navigationPoint.x + .30 > requiredSupport.getX() + 1
            || navigationPoint.z - .30 < requiredSupport.getZ()
            || navigationPoint.z + .30 > requiredSupport.getZ() + 1);
    }
    /** Travel first to the support's interior; the replay adapter owns the final sneaking alignment. */
    public QuantizedStanceGoal stagingGoal() {
        return needsRecordedEdgeApproach() ? aboveSupport(requiredSupport, Vec3d.ofBottomCenter(feet),
            arrivalRadius, requireOnGround, forbidSprintJump, true) : this;
    }

    boolean hasRequiredDiscreteStance(
        BlockPos geometricFeet,
        boolean onGround,
        Optional<BlockPos> actualSupport
    ) {
        if (requireOnGround && !onGround) return false;
        if (actualSupport.isEmpty() || !actualSupport.get().equals(requiredSupport)) return false;
        BlockPos supportQuantizedFeet = new BlockPos(
            actualSupport.get().getX(),
            geometricFeet.getY(),
            actualSupport.get().getZ()
        );
        return supportQuantizedFeet.equals(feet);
    }

    public boolean isSatisfied(MinecraftClient client) {
        if (client.player == null || !hasRequiredDiscreteStance(client)) return false;
        return horizontalDistance(client.player.getX(), client.player.getZ()) <= arrivalRadius;
    }

    public double horizontalDistance(double x, double z) {
        return Math.hypot(navigationPoint.x - x, navigationPoint.z - z);
    }
}
