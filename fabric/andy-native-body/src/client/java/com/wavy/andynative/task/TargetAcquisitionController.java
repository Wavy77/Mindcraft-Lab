package com.wavy.andynative.task;

import java.util.LinkedHashSet;
import java.util.Optional;
import java.util.Set;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;

/** Owns the last-mile state between route arrival and world interaction. */
public final class TargetAcquisitionController {
    static final int OCCLUDED_ALIGNMENT_TICKS_BEFORE_REPOSITION = 8;

    private final Set<BlockPos> rejectedFeet = new LinkedHashSet<>();
    private BlockPos target;
    private int occludedAlignedTicks;
    private int viewpointAttempts;

    public void reset() {
        rejectedFeet.clear();
        target = null;
        occludedAlignedTicks = 0;
        viewpointAttempts = 0;
    }

    public Optional<NativeTargeting.InteractionStance> acquireViewpoint(
        MinecraftClient client,
        BlockPos nextTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace,
        BlockPos forbiddenFeet
    ) {
        return acquireViewpoint(
            client,
            nextTarget,
            preferredAimPoint,
            expectedFace,
            forbiddenFeet,
            InteractionRayPolicy.BLOCK
        );
    }

    public Optional<NativeTargeting.InteractionStance> acquireViewpoint(
        MinecraftClient client,
        BlockPos nextTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace,
        BlockPos forbiddenFeet,
        InteractionRayPolicy rayPolicy
    ) {
        ensureTarget(nextTarget);
        Optional<NativeTargeting.InteractionStance> result = NativeTargeting.findAcquisitionStance(
            client,
            nextTarget,
            preferredAimPoint,
            expectedFace,
            forbiddenFeet,
            rejectedFeet,
            rayPolicy
        );
        if (result.isEmpty() && rayPolicy.permitsObstructionClearing()) {
            result = NativeTargeting.findSafelyClearableAcquisitionStance(
                client,
                nextTarget,
                preferredAimPoint,
                expectedFace,
                forbiddenFeet,
                rejectedFeet
            );
        }
        if (result.isPresent()) viewpointAttempts++;
        occludedAlignedTicks = 0;
        return result;
    }

    public Optional<NativeTargeting.InteractionStance> acquireGravelViewpoint(
        MinecraftClient client,
        BlockPos nextTarget,
        BlockPos preferredFeet,
        Vec3d preferredAimPoint,
        Direction expectedFace
    ) {
        ensureTarget(nextTarget);
        Optional<NativeTargeting.InteractionStance> result = NativeTargeting.findResourceInteractionStance(
            client,
            nextTarget,
            preferredFeet,
            preferredAimPoint,
            expectedFace,
            rejectedFeet
        );
        if (result.isPresent()) viewpointAttempts++;
        occludedAlignedTicks = 0;
        return result;
    }

    public Optional<NativeTargeting.InteractionStance> acquireRecordedViewpoint(
        MinecraftClient client,
        BlockPos nextTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace,
        Vec3d recordedPlayerPos,
        BlockPos recordedSupport,
        BlockPos forbiddenFeet
    ) {
        return acquireRecordedViewpoint(
            client,
            nextTarget,
            preferredAimPoint,
            preferredAimPoint,
            expectedFace,
            recordedPlayerPos,
            recordedSupport,
            forbiddenFeet,
            InteractionRayPolicy.BLOCK
        );
    }

    public Optional<NativeTargeting.InteractionStance> acquireRecordedViewpoint(
        MinecraftClient client,
        BlockPos nextTarget,
        Vec3d preferredAimPoint,
        Vec3d geometricAimPoint,
        Direction expectedFace,
        Vec3d recordedPlayerPos,
        BlockPos recordedSupport,
        BlockPos forbiddenFeet,
        InteractionRayPolicy rayPolicy
    ) {
        return acquireRecordedViewpoint(client,nextTarget,preferredAimPoint,geometricAimPoint,expectedFace,
            recordedPlayerPos,recordedSupport,forbiddenFeet,rayPolicy,
            client.player != null && client.player.isSneaking());
    }

    public Optional<NativeTargeting.InteractionStance> acquireRecordedViewpoint(
        MinecraftClient client, BlockPos nextTarget, Vec3d preferredAimPoint, Vec3d geometricAimPoint,
        Direction expectedFace, Vec3d recordedPlayerPos, BlockPos recordedSupport, BlockPos forbiddenFeet,
        InteractionRayPolicy rayPolicy, boolean sneaking
    ) {
        ensureTarget(nextTarget);
        Optional<NativeTargeting.InteractionStance> result =
            NativeTargeting.findRecordedAcquisitionStance(
                client,
                nextTarget,
                preferredAimPoint,
                geometricAimPoint,
                expectedFace,
                recordedPlayerPos,
                recordedSupport,
                forbiddenFeet,
                rejectedFeet,
                rayPolicy,
                sneaking
            );
        if (result.isPresent()) viewpointAttempts++;
        occludedAlignedTicks = 0;
        return result;
    }

    public Optional<Vec3d> acquireAimFromCurrentEye(
        MinecraftClient client,
        BlockPos nextTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace
    ) {
        return acquireAimFromCurrentEye(
            client,
            nextTarget,
            preferredAimPoint,
            expectedFace,
            InteractionRayPolicy.BLOCK
        );
    }

    public Optional<Vec3d> acquireAimFromCurrentEye(
        MinecraftClient client,
        BlockPos nextTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace,
        InteractionRayPolicy rayPolicy
    ) {
        ensureTarget(nextTarget);
        return NativeTargeting.findVisibleAimPointFromCurrentEye(
            client,
            nextTarget,
            preferredAimPoint,
            expectedFace,
            rayPolicy
        );
    }

    public boolean shouldReposition(boolean angularlyAligned, boolean raycastMatches) {
        if (raycastMatches || !angularlyAligned) {
            occludedAlignedTicks = 0;
            return false;
        }
        occludedAlignedTicks++;
        return occludedAlignedTicks >= OCCLUDED_ALIGNMENT_TICKS_BEFORE_REPOSITION;
    }

    public void rejectViewpoint(BlockPos feet) {
        if (feet != null) rejectedFeet.add(feet.toImmutable());
        occludedAlignedTicks = 0;
    }

    /** Placement failures are scoped to one attachment face, not every face of its block. */
    public void useRejectedViewpoints(BlockPos nextTarget, Set<BlockPos> feet) {
        ensureTarget(nextTarget);
        rejectedFeet.clear();
        rejectedFeet.addAll(feet);
        occludedAlignedTicks = 0;
    }

    public int viewpointAttempts() {
        return viewpointAttempts;
    }

    public int rejectedViewpoints() {
        return rejectedFeet.size();
    }

    private void ensureTarget(BlockPos nextTarget) {
        if (target != null && target.equals(nextTarget)) return;
        rejectedFeet.clear();
        target = nextTarget.toImmutable();
        occludedAlignedTicks = 0;
        viewpointAttempts = 0;
    }
}
