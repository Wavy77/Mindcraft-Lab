package com.wavy.andynative.task;

import com.wavy.andynative.planner.PlannerPort;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.PriorityQueue;
import java.util.Set;
import java.util.stream.Stream;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.registry.Registries;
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
        return findLogCandidates(client, horizontalRadius, verticalRadius, 1, Set.of())
            .stream().findFirst();
    }

    public static List<InteractionTarget> findLogCandidates(
        MinecraftClient client,
        int horizontalRadius,
        int verticalRadius,
        int limit,
        Set<BlockPos> excluded
    ) {
        if (client.player == null || client.world == null || limit < 1) return List.of();
        BlockPos origin = client.player.getBlockPos();
        int rawLimit = Math.max(128, limit * 16);
        PriorityQueue<ScoredBlock> nearest = candidateQueue(rawLimit);
        for (int dy = -verticalRadius; dy <= verticalRadius; dy++) {
            for (int dx = -horizontalRadius; dx <= horizontalRadius; dx++) {
                for (int dz = -horizontalRadius; dz <= horizontalRadius; dz++) {
                    BlockPos candidate = origin.add(dx, dy, dz);
                    if (excluded.contains(candidate)) continue;
                    if (!client.world.getBlockState(candidate).isIn(BlockTags.LOGS)) continue;
                    // Prefer cutting trunks from their currently lowest log. Breaking a
                    // canopy log can leave the drop resting on lower trunk or leaf blocks,
                    // outside ordinary player pickup range.
                    if (client.world.getBlockState(candidate.down()).isIn(BlockTags.LOGS)) continue;
                    double verticalPenalty = Math.abs(candidate.getY() - client.player.getY()) * 16.0;
                    double score = client.player.squaredDistanceTo(Vec3d.ofCenter(candidate)) + verticalPenalty;
                    offerCandidate(nearest, new ScoredBlock(candidate.toImmutable(), score), rawLimit);
                }
            }
        }
        return resolveCandidates(client, nearest, limit, RaycastContext.FluidHandling.NONE, false);
    }

    public static Optional<InteractionStance> findInteractionStance(MinecraftClient client, BlockPos target) {
        return findInteractionStance(client, target, Vec3d.ofCenter(target));
    }

    public static Optional<InteractionStance> findInteractionStance(
        MinecraftClient client,
        BlockPos raycastTarget,
        Vec3d aimPoint
    ) {
        return findInteractionStance(client, raycastTarget, aimPoint, null);
    }

    public static Optional<InteractionStance> findInteractionStance(
        MinecraftClient client,
        BlockPos raycastTarget,
        Vec3d aimPoint,
        BlockPos forbiddenFeet
    ) {
        return findInteractionStance(
            client,
            raycastTarget,
            aimPoint,
            forbiddenFeet,
            RaycastContext.FluidHandling.NONE
        );
    }

    public static Optional<InteractionStance> findFluidInteractionStance(
        MinecraftClient client,
        BlockPos source,
        Vec3d aimPoint
    ) {
        return findInteractionStance(
            client,
            source,
            aimPoint,
            source,
            RaycastContext.FluidHandling.SOURCE_ONLY
        );
    }

    private static Optional<InteractionStance> findInteractionStance(
        MinecraftClient client,
        BlockPos raycastTarget,
        Vec3d aimPoint,
        BlockPos forbiddenFeet,
        RaycastContext.FluidHandling fluidHandling
    ) {
        if (client.player == null || client.world == null) return Optional.empty();
        return candidateStances(raycastTarget)
            .filter(feet -> forbiddenFeet == null || !feet.equals(forbiddenFeet))
            .filter(feet -> isStandable(client, feet))
            .map(feet -> new InteractionStance(feet.toImmutable(), raycastTarget.toImmutable(), aimPoint))
            .filter(stance -> Vec3d.ofBottomCenter(stance.feet()).add(0.0, client.player.getStandingEyeHeight(), 0.0)
                .distanceTo(stance.aimPoint()) <= MAX_INTERACTION_DISTANCE)
            .filter(stance -> raycastHits(client, stance, fluidHandling))
            .min(Comparator.comparingDouble(stance ->
                client.player.squaredDistanceTo(Vec3d.ofBottomCenter(stance.feet()))
            ));
    }

    public static Optional<InteractionTarget> findNearestSourceFluid(
        MinecraftClient client,
        String requestedFluid,
        int horizontalRadius,
        int verticalRadius
    ) {
        return findSourceFluidCandidates(
            client, requestedFluid, horizontalRadius, verticalRadius, 1, Set.of()
        ).stream().findFirst();
    }

    public static List<InteractionTarget> findSourceFluidCandidates(
        MinecraftClient client,
        String requestedFluid,
        int horizontalRadius,
        int verticalRadius,
        int limit,
        Set<BlockPos> excluded
    ) {
        if (client.player == null || client.world == null || limit < 1) return List.of();
        String fluid = requestedFluid.startsWith("minecraft:")
            ? requestedFluid.substring("minecraft:".length())
            : requestedFluid;
        BlockPos origin = client.player.getBlockPos();
        int rawLimit = Math.max(256, limit * 32);
        PriorityQueue<ScoredBlock> nearest = candidateQueue(rawLimit);
        for (int dy = -verticalRadius; dy <= verticalRadius; dy++) {
            for (int dx = -horizontalRadius; dx <= horizontalRadius; dx++) {
                for (int dz = -horizontalRadius; dz <= horizontalRadius; dz++) {
                    BlockPos candidate = origin.add(dx, dy, dz);
                    if (excluded.contains(candidate)) continue;
                    var fluidState = client.world.getFluidState(candidate);
                    boolean matches = switch (fluid) {
                        case "water" -> fluidState.isIn(FluidTags.WATER);
                        case "lava" -> fluidState.isIn(FluidTags.LAVA);
                        default -> false;
                    };
                    if (!matches || !fluidState.isStill()) continue;
                    double verticalPenalty = Math.abs(candidate.getY() - client.player.getY()) * 16.0;
                    double score = client.player.squaredDistanceTo(Vec3d.ofCenter(candidate)) + verticalPenalty;
                    offerCandidate(nearest, new ScoredBlock(candidate.toImmutable(), score), rawLimit);
                }
            }
        }
        return resolveCandidates(client, nearest, limit, RaycastContext.FluidHandling.SOURCE_ONLY, true);
    }

    /** The ordinary crosshair target ignores fluids. Bucket use performs its own
     * source-fluid raycast, so native bucket input must validate the same ray. */
    public static boolean currentPlayerRaycastHitsSourceFluid(
        MinecraftClient client,
        BlockPos source,
        Vec3d aimPoint
    ) {
        if (client.player == null || client.world == null) return false;
        BlockHitResult hit = client.world.raycast(new RaycastContext(
            client.player.getEyePos(),
            aimPoint,
            RaycastContext.ShapeType.OUTLINE,
            RaycastContext.FluidHandling.SOURCE_ONLY,
            client.player
        ));
        return hit.getType() == HitResult.Type.BLOCK && hit.getBlockPos().equals(source);
    }

    public static Optional<InteractionTarget> findNearestBlock(
        MinecraftClient client,
        Set<String> acceptedBlockPaths,
        int horizontalRadius,
        int verticalRadius
    ) {
        return findBlockCandidates(
            client, acceptedBlockPaths, horizontalRadius, verticalRadius, 1, Set.of()
        ).stream().findFirst();
    }

    public static Optional<InteractionTarget> firstPlannerReachable(
        MinecraftClient client,
        PlannerPort planner,
        List<InteractionTarget> candidates
    ) {
        for (InteractionTarget candidate : candidates) {
            PlannerPort.RouteProbe probe = planner.probe(
                client,
                Vec3d.ofBottomCenter(candidate.stance().feet())
            );
            if (probe.reachable()) return Optional.of(candidate);
        }
        return Optional.empty();
    }

    /** Find a standable, routeable feet position close enough to collect the
     * item entity produced at a block. The mined block itself is not always a
     * valid goal: its head cell may still be solid in a tunnel. */
    public static Optional<BlockPos> findPlannerReachablePickupStance(
        MinecraftClient client,
        PlannerPort planner,
        BlockPos dropBlock
    ) {
        if (client.player == null || client.world == null) return Optional.empty();
        List<BlockPos> candidates = new ArrayList<>();
        for (int dy = -2; dy <= 1; dy++) {
            for (int dx = -1; dx <= 1; dx++) {
                for (int dz = -1; dz <= 1; dz++) {
                    BlockPos feet = dropBlock.add(dx, dy, dz);
                    if (isStandable(client, feet)) candidates.add(feet.toImmutable());
                }
            }
        }
        Vec3d dropCenter = Vec3d.ofCenter(dropBlock);
        candidates.sort(Comparator
            .comparingDouble((BlockPos feet) -> Vec3d.ofBottomCenter(feet).squaredDistanceTo(dropCenter))
            .thenComparingDouble(feet -> client.player.squaredDistanceTo(Vec3d.ofBottomCenter(feet))));
        for (BlockPos feet : candidates) {
            PlannerPort.RouteProbe probe = planner.probe(client, Vec3d.ofBottomCenter(feet));
            if (probe.reachable()) return Optional.of(feet);
        }
        return Optional.empty();
    }

    public static List<InteractionTarget> findBlockCandidates(
        MinecraftClient client,
        Set<String> acceptedBlockPaths,
        int horizontalRadius,
        int verticalRadius,
        int limit,
        Set<BlockPos> excluded
    ) {
        if (client.player == null || client.world == null || acceptedBlockPaths.isEmpty() || limit < 1) {
            return List.of();
        }
        BlockPos origin = client.player.getBlockPos();
        int rawLimit = Math.max(256, limit * 48);
        PriorityQueue<ScoredBlock> nearest = candidateQueue(rawLimit);
        for (int dy = -verticalRadius; dy <= verticalRadius; dy++) {
            for (int dx = -horizontalRadius; dx <= horizontalRadius; dx++) {
                for (int dz = -horizontalRadius; dz <= horizontalRadius; dz++) {
                    BlockPos candidate = origin.add(dx, dy, dz);
                    if (excluded.contains(candidate)) continue;
                    String path = Registries.BLOCK.getId(client.world.getBlockState(candidate).getBlock()).getPath();
                    if (!acceptedBlockPaths.contains(path)) continue;
                    if (!hasExposedFace(client, candidate)) continue;
                    double verticalPenalty = Math.abs(candidate.getY() - client.player.getY()) * 8.0;
                    double score = client.player.squaredDistanceTo(Vec3d.ofCenter(candidate)) + verticalPenalty;
                    offerCandidate(nearest, new ScoredBlock(candidate.toImmutable(), score), rawLimit);
                }
            }
        }
        return resolveCandidates(client, nearest, limit, RaycastContext.FluidHandling.NONE, false);
    }

    private static PriorityQueue<ScoredBlock> candidateQueue(int limit) {
        return new PriorityQueue<>(Math.max(1, limit), Comparator.comparingDouble(ScoredBlock::score).reversed());
    }

    private static void offerCandidate(PriorityQueue<ScoredBlock> queue, ScoredBlock candidate, int limit) {
        if (queue.size() < limit) {
            queue.add(candidate);
        } else if (candidate.score() < queue.peek().score()) {
            queue.poll();
            queue.add(candidate);
        }
    }

    private static List<InteractionTarget> resolveCandidates(
        MinecraftClient client,
        PriorityQueue<ScoredBlock> nearest,
        int limit,
        RaycastContext.FluidHandling fluidHandling,
        boolean forbidTargetFeet
    ) {
        List<ScoredBlock> ordered = new ArrayList<>(nearest);
        ordered.sort(Comparator.comparingDouble(ScoredBlock::score));
        List<InteractionTarget> result = new ArrayList<>(limit);
        Set<BlockPos> seen = new HashSet<>();
        for (ScoredBlock candidate : ordered) {
            if (!seen.add(candidate.pos())) continue;
            Optional<InteractionStance> stance = findInteractionStance(
                client,
                candidate.pos(),
                Vec3d.ofCenter(candidate.pos()),
                forbidTargetFeet ? candidate.pos() : null,
                fluidHandling
            );
            stance.ifPresent(value -> result.add(new InteractionTarget(candidate.pos(), value)));
            if (result.size() >= limit) break;
        }
        return List.copyOf(result);
    }

    private static boolean hasExposedFace(MinecraftClient client, BlockPos pos) {
        for (BlockPos neighbor : List.of(
            pos.up(), pos.down(), pos.north(), pos.south(), pos.east(), pos.west()
        )) {
            BlockState state = client.world.getBlockState(neighbor);
            if (state.getCollisionShape(client.world, neighbor).isEmpty()) return true;
        }
        return false;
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

    private static boolean raycastHits(
        MinecraftClient client,
        InteractionStance stance,
        RaycastContext.FluidHandling fluidHandling
    ) {
        Vec3d eye = Vec3d.ofBottomCenter(stance.feet()).add(0.0, client.player.getStandingEyeHeight(), 0.0);
        BlockHitResult hit = client.world.raycast(new RaycastContext(
            eye,
            stance.aimPoint(),
            RaycastContext.ShapeType.OUTLINE,
            fluidHandling,
            client.player
        ));
        return hit.getType() == HitResult.Type.BLOCK && hit.getBlockPos().equals(stance.raycastTarget());
    }

    public record InteractionTarget(BlockPos block, InteractionStance stance) {
    }

    private record ScoredBlock(BlockPos pos, double score) {
    }

    public record InteractionStance(BlockPos feet, BlockPos raycastTarget, Vec3d aimPoint) {
        public InteractionStance(BlockPos feet, Vec3d aimPoint) {
            this(feet, BlockPos.ofFloored(aimPoint), aimPoint);
        }
    }
}
