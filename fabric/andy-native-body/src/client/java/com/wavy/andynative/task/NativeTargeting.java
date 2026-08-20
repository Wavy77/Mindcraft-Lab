package com.wavy.andynative.task;

import java.util.Comparator;
import java.util.Optional;
import java.util.stream.Stream;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.RaycastContext;

public final class NativeTargeting {
    private static final double MAX_INTERACTION_DISTANCE = 4.25;

    private NativeTargeting() {
    }

    public static Optional<InteractionTarget> findNearestLog(
        MinecraftClient client,
        int horizontalRadius,
        int verticalRadius
    ) {
        if (client.player == null || client.world == null) return Optional.empty();
        BlockPos origin = client.player.getBlockPos();
        InteractionTarget best = null;
        double bestScore = Double.POSITIVE_INFINITY;
        for (int dy = -verticalRadius; dy <= verticalRadius; dy++) {
            for (int dx = -horizontalRadius; dx <= horizontalRadius; dx++) {
                for (int dz = -horizontalRadius; dz <= horizontalRadius; dz++) {
                    BlockPos candidate = origin.add(dx, dy, dz);
                    if (!client.world.getBlockState(candidate).isIn(BlockTags.LOGS)) continue;
                    // Prefer cutting trunks from their currently lowest log. Breaking a
                    // canopy log can leave the drop resting on lower trunk or leaf blocks,
                    // outside ordinary player pickup range.
                    if (client.world.getBlockState(candidate.down()).isIn(BlockTags.LOGS)) continue;
                    Optional<InteractionStance> stance = findInteractionStance(client, candidate);
                    if (stance.isEmpty()) continue;
                    double verticalPenalty = Math.abs(candidate.getY() - client.player.getY()) * 16.0;
                    double score = client.player.squaredDistanceTo(Vec3d.ofCenter(candidate)) + verticalPenalty;
                    if (score < bestScore) {
                        bestScore = score;
                        best = new InteractionTarget(candidate.toImmutable(), stance.get());
                    }
                }
            }
        }
        return Optional.ofNullable(best);
    }

    public static Optional<InteractionStance> findInteractionStance(MinecraftClient client, BlockPos target) {
        if (client.player == null || client.world == null) return Optional.empty();
        Vec3d aimPoint = Vec3d.ofCenter(target);
        return candidateStances(target)
            .filter(feet -> isStandable(client, feet))
            .map(feet -> new InteractionStance(feet.toImmutable(), aimPoint))
            .filter(stance -> Vec3d.ofBottomCenter(stance.feet()).add(0.0, client.player.getStandingEyeHeight(), 0.0)
                .distanceTo(stance.aimPoint()) <= MAX_INTERACTION_DISTANCE)
            .filter(stance -> raycastHits(client, stance))
            .min(Comparator.comparingDouble(stance ->
                client.player.squaredDistanceTo(Vec3d.ofBottomCenter(stance.feet()))
            ));
    }

    private static Stream<BlockPos> candidateStances(BlockPos target) {
        Stream.Builder<BlockPos> candidates = Stream.builder();
        for (int dy = -3; dy <= 1; dy++) {
            for (int dx = -3; dx <= 3; dx++) {
                for (int dz = -3; dz <= 3; dz++) {
                    if (dx == 0 && dz == 0) continue;
                    if (Math.max(Math.abs(dx), Math.abs(dz)) > 3) continue;
                    candidates.add(target.add(dx, dy, dz));
                }
            }
        }
        return candidates.build();
    }

    private static boolean isStandable(MinecraftClient client, BlockPos feet) {
        BlockState feetState = client.world.getBlockState(feet);
        BlockState headState = client.world.getBlockState(feet.up());
        BlockPos groundPos = feet.down();
        BlockState groundState = client.world.getBlockState(groundPos);
        return feetState.getCollisionShape(client.world, feet).isEmpty()
            && headState.getCollisionShape(client.world, feet.up()).isEmpty()
            && feetState.getFluidState().isEmpty()
            && headState.getFluidState().isEmpty()
            && !groundState.getCollisionShape(client.world, groundPos).isEmpty();
    }

    private static boolean raycastHits(MinecraftClient client, InteractionStance stance) {
        Vec3d eye = Vec3d.ofBottomCenter(stance.feet()).add(0.0, client.player.getStandingEyeHeight(), 0.0);
        BlockHitResult hit = client.world.raycast(new RaycastContext(
            eye,
            stance.aimPoint(),
            RaycastContext.ShapeType.OUTLINE,
            RaycastContext.FluidHandling.NONE,
            client.player
        ));
        return hit.getType() == HitResult.Type.BLOCK && hit.getBlockPos().equals(stance.targetFromAim());
    }

    public record InteractionTarget(BlockPos block, InteractionStance stance) {
    }

    public record InteractionStance(BlockPos feet, Vec3d aimPoint) {
        private BlockPos targetFromAim() {
            return BlockPos.ofFloored(aimPoint);
        }
    }
}
