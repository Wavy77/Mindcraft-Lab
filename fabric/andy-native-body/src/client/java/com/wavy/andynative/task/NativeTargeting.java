package com.wavy.andynative.task;

import com.wavy.andynative.planner.PlannerPort;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.PriorityQueue;
import java.util.Set;
import java.util.stream.Stream;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.fluid.FlowableFluid;
import net.minecraft.fluid.FluidState;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.registry.Registries;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.RaycastContext;

public final class NativeTargeting {
    private static final double FALLBACK_INTERACTION_DISTANCE = 4.5;
    private static final int MAX_UPSTREAM_TRACE_NODES = 8_192;
    private static final int MAX_VISIBLE_WATER_RAYCASTS = 96;
    private static final int MAX_VISIBLE_WATER_LEADS = 16;
    private static final int DEFAULT_UPSTREAM_TRACE_BUDGET = 128;
    private static final Set<String> INTERACTION_PROTECTED = Set.of(
        "bedrock", "barrier", "chest", "trapped_chest", "barrel",
        "crafting_table", "furnace", "blast_furnace", "smoker", "anvil",
        "enchanting_table", "brewing_stand", "respawn_anchor", "nether_portal",
        "end_portal", "end_portal_frame"
    );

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

    /** Starter-shaft fallback: use the actual downward viewpoint, not a side route. */
    public static Optional<InteractionTarget> findStarterSupportStone(MinecraftClient client) {
        if (client.player == null || client.world == null || !client.player.isOnGround()) return Optional.empty();
        BlockPos support = client.player.getBlockPos().down();
        BlockPos landing = support.down();
        BlockState stone = client.world.getBlockState(support);
        BlockState below = client.world.getBlockState(landing);
        if (!safeStarterSupportStone(Registries.BLOCK.getId(stone.getBlock()).getPath(),
            !stone.getFluidState().isEmpty(), !below.getCollisionShape(client.world, landing).isEmpty(),
            !below.getFluidState().isEmpty())) return Optional.empty();
        Vec3d position = new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ());
        Vec3d aim = new Vec3d(position.x, support.getY() + 0.99, position.z);
        return findRecordedAcquisitionStance(client, support, aim, Direction.UP,
            position, support, null, Set.of())
            .map(stance -> new InteractionTarget(support.toImmutable(), stance));
    }

    static boolean safeStarterSupportStone(String material, boolean targetFluid, boolean landingSolid, boolean landingFluid) {
        return "stone".equals(material) && !targetFluid && landingSolid && !landingFluid;
    }

    public static Optional<InteractionStance> findInteractionStance(MinecraftClient client, BlockPos target) {
        return findAcquisitionStance(client, target, null, null, null, Set.of());
    }

    /** Shared gravel/fluid interaction geometry. Resource-specific code
     * supplies only the ray contract; body fit, swimming, reach and candidate
     * stance generation stay identical. */
    public static List<ResourceInteractionApproach> findResourceInteractionApproaches(
        MinecraftClient client,
        BlockPos target,
        int limit,
        InteractionRayPolicy rayPolicy
    ) {
        return findResourceInteractionApproaches(
            client, target, limit, rayPolicy, null, null);
    }

    private static List<ResourceInteractionApproach> findResourceInteractionApproaches(
        MinecraftClient client,
        BlockPos target,
        int limit,
        InteractionRayPolicy rayPolicy,
        Vec3d preferredAim,
        Direction expectedFace
    ) {
        if (client.player == null || client.world == null || target == null || limit < 1) return List.of();
        LinkedHashSet<BlockPos> feetPositions = new LinkedHashSet<>();
        feetPositions.add(client.player.getBlockPos().toImmutable());
        candidateStances(target).forEach(feet -> feetPositions.add(feet.toImmutable()));
        List<ResourceInteractionApproach> approaches = feetPositions.stream()
            .map(feet -> findResourceInteractionApproachAt(
                client, target, feet, preferredAim, expectedFace, rayPolicy).orElse(null))
            .filter(java.util.Objects::nonNull)
            .sorted(Comparator
                .comparingInt((ResourceInteractionApproach value) -> value.blockers().size())
                .thenComparingDouble(value -> client.player.squaredDistanceTo(
                    Vec3d.ofBottomCenter(value.stance().feet())))
                .thenComparingDouble(ResourceInteractionApproach::rayDistance))
            .limit(limit)
            .toList();
        return List.copyOf(approaches);
    }

    /** Gravel retains its safety preference while consuming the shared stance
     * candidates. The generator itself does not reject or demote wet stances. */
    public static Optional<ResourceInteractionApproach> findGravelInteractionApproach(
        MinecraftClient client,
        BlockPos target
    ) {
        return findResourceInteractionApproaches(client, target, 96, InteractionRayPolicy.BLOCK)
            .stream().min(Comparator
                .comparing(ResourceInteractionApproach::submerged)
                .thenComparingDouble(value -> client.player.squaredDistanceTo(
                    Vec3d.ofBottomCenter(value.stance().feet())))
                .thenComparingDouble(ResourceInteractionApproach::rayDistance));
    }

    /** Reuses the gravel rules when replay must reacquire a preselected wet viewpoint. */
    public static Optional<InteractionStance> findGravelInteractionStance(
        MinecraftClient client,
        BlockPos target,
        BlockPos preferredFeet,
        Set<BlockPos> excludedFeet
    ) {
        return findResourceInteractionStance(
            client,
            target,
            preferredFeet,
            null,
            null,
            excludedFeet
        );
    }

    public static Optional<InteractionStance> findResourceInteractionStance(
        MinecraftClient client,
        BlockPos target,
        BlockPos preferredFeet,
        Vec3d preferredAim,
        Direction expectedFace,
        Set<BlockPos> excludedFeet
    ) {
        Optional<ResourceInteractionApproach> preferred = findResourceInteractionApproachAt(
            client,
            target,
            preferredFeet,
            preferredAim,
            expectedFace,
            InteractionRayPolicy.BLOCK
        );
        if (preferred.isPresent() && !excludedFeet.contains(preferredFeet)) {
            return preferred.map(ResourceInteractionApproach::stance);
        }
        return findResourceInteractionApproaches(
            client, target, 96, InteractionRayPolicy.BLOCK, preferredAim, expectedFace)
            .stream()
            .filter(value -> !excludedFeet.contains(value.stance().feet()))
            .sorted(Comparator
                .comparing(ResourceInteractionApproach::submerged)
                .thenComparingDouble(value -> client.player.squaredDistanceTo(
                    Vec3d.ofBottomCenter(value.stance().feet())
                )))
            .map(ResourceInteractionApproach::stance)
            .findFirst();
    }

    private static Optional<ResourceInteractionApproach> findResourceInteractionApproachAt(
        MinecraftClient client,
        BlockPos target,
        BlockPos feet,
        Vec3d preferredAim,
        Direction expectedFace,
        InteractionRayPolicy rayPolicy
    ) {
        if (client.player == null || client.world == null || feet == null) return Optional.empty();
        ResourceStanceKind kind;
        Vec3d eye;
        if (isBreathableMiningStance(client, feet)) {
            kind = ResourceStanceKind.NON_SUBMERGED;
            eye = feet.equals(client.player.getBlockPos()) ? client.player.getEyePos() : stanceEye(client, feet);
        } else if (isSwimmingMiningStance(client, feet)) {
            kind = ResourceStanceKind.SUBMERGED_SWIM;
            eye = feet.equals(client.player.getBlockPos()) ? client.player.getEyePos() : swimmingStanceEye(feet);
        } else {
            return Optional.empty();
        }
        for (Vec3d aim : acquisitionAimPoints(target, eye, preferredAim, expectedFace)) {
            if (eye.distanceTo(aim) > interactionDistance(client)) continue;
            List<BlockPos> blockers = List.of();
            boolean validRay;
            if (rayPolicy == InteractionRayPolicy.SOURCE_FLUID) {
                blockers = safeRayObstructions(client, eye, aim, target);
                if (blockers == null) continue;
                validRay = !blockers.isEmpty()
                    || raycastDirectionHitsSourceFluid(client, eye, aim, target);
            } else {
                validRay = raycastHitsRobustly(client, eye, target, aim,
                    rayPolicy.fluidHandling(), expectedFace);
            }
            if (!validRay) continue;
            return Optional.of(new ResourceInteractionApproach(
                new InteractionStance(feet.toImmutable(), target.toImmutable(), aim),
                blockers,
                kind,
                eye.distanceTo(aim)
            ));
        }
        return Optional.empty();
    }

    /** Finds a nearby dry, supported, roomy column to remember before a dive. */
    public static Optional<BlockPos> findBreathingAnchor(MinecraftClient client, int radius) {
        if (client.player == null || client.world == null) return Optional.empty();
        BlockPos origin = BlockPos.ofFloored(
            client.player.getX(),
            client.player.getY(),
            client.player.getZ()
        );
        if (!client.player.isSubmergedInWater() && isBreathableMiningStance(client, origin)) {
            return Optional.of(origin.toImmutable());
        }
        List<BlockPos> candidates = new ArrayList<>();
        for (int dy = -radius; dy <= radius; dy++) {
            for (int dx = -radius; dx <= radius; dx++) {
                for (int dz = -radius; dz <= radius; dz++) {
                    BlockPos feet = origin.add(dx, dy, dz);
                    if (!isStandable(client, feet)) continue;
                    boolean roomy = true;
                    for (int up = 0; up < 4; up++) {
                        if (!client.world.getBlockState(feet.up(up)).isAir()) {
                            roomy = false;
                            break;
                        }
                    }
                    if (roomy) candidates.add(feet.toImmutable());
                }
            }
        }
        return candidates.stream().min(Comparator
            .comparingDouble((BlockPos pos) -> client.player.squaredDistanceTo(Vec3d.ofBottomCenter(pos)))
            .thenComparingInt(BlockPos::getY));
    }

    /** Finds the cheapest dig-capable adjacent body position for a target that
     * has no visible interaction stance yet. The valuable target set is made
     * unbreakable to the route so excavation exposes the selected block rather
     * than consuming it as tunnel material. */
    public static Optional<ExcavationApproach> findExcavationApproach(
        MinecraftClient client,
        PlannerPort planner,
        BlockPos target,
        Set<BlockPos> preservedTargets
    ) {
        if (client.player == null || client.world == null) return Optional.empty();
        List<BlockPos> candidates = new ArrayList<>();
        for (int dy : new int[] { 0, -1 }) {
            for (int distance : new int[] { 1, 2 }) {
                candidates.add(target.add(distance, dy, 0));
                candidates.add(target.add(-distance, dy, 0));
                candidates.add(target.add(0, dy, distance));
                candidates.add(target.add(0, dy, -distance));
            }
        }
        Set<BlockPos> preserved = new HashSet<>(preservedTargets);
        preserved.add(target.toImmutable());
        List<BlockPos> viableFeet = candidates.stream()
            .filter(feet -> !preserved.contains(feet) && !preserved.contains(feet.up()))
            .map(BlockPos::toImmutable)
            .distinct()
            .toList();
        Optional<BlockPos> selected = planner.findReachableGoalPreserving(
            client,
            viableFeet,
            preserved
        );
        if (selected.isEmpty()) return Optional.empty();
        BlockPos feet = selected.get();
        PlannerPort.RouteProbe probe = planner.probePreserving(
            client,
            Vec3d.ofBottomCenter(feet),
            preserved
        );
        if (!probe.reachable()) return Optional.empty();
        InteractionStance stance = new InteractionStance(
            feet,
            target.toImmutable(),
            Vec3d.ofCenter(target)
        );
        return Optional.of(new ExcavationApproach(stance, probe, Set.copyOf(preserved)));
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
        return findAcquisitionStance(
            client,
            raycastTarget,
            aimPoint,
            null,
            forbiddenFeet,
            Set.of(),
            fluidHandling
        );
    }

    /** Last-mile interaction search. Candidate viewpoints are independent from
     * block ranking and A*: this layer only proves robust first-hit visibility
     * and interaction range for a target coordinate. */
    public static Optional<InteractionStance> findAcquisitionStance(
        MinecraftClient client,
        BlockPos raycastTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace,
        BlockPos forbiddenFeet,
        Set<BlockPos> excludedFeet
    ) {
        return findAcquisitionStance(
            client,
            raycastTarget,
            preferredAimPoint,
            expectedFace,
            forbiddenFeet,
            excludedFeet,
            RaycastContext.FluidHandling.NONE
        );
    }

    public static Optional<InteractionStance> findAcquisitionStance(
        MinecraftClient client,
        BlockPos raycastTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace,
        BlockPos forbiddenFeet,
        Set<BlockPos> excludedFeet,
        InteractionRayPolicy rayPolicy
    ) {
        return findAcquisitionStance(
            client,
            raycastTarget,
            preferredAimPoint,
            expectedFace,
            forbiddenFeet,
            excludedFeet,
            rayPolicy.fluidHandling()
        );
    }

    /** Uses the demonstrated sub-block player position from an ACTION line
     * before synthesizing a new viewpoint. A missing support or safe natural
     * obstruction may be realized by the shared route/edit executor. */
    public static Optional<InteractionStance> findRecordedAcquisitionStance(
        MinecraftClient client,
        BlockPos raycastTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace,
        Vec3d recordedPlayerPos,
        BlockPos recordedSupport,
        BlockPos forbiddenFeet,
        Set<BlockPos> excludedFeet
    ) {
        return findRecordedAcquisitionStance(
            client,
            raycastTarget,
            preferredAimPoint,
            preferredAimPoint,
            expectedFace,
            recordedPlayerPos,
            recordedSupport,
            forbiddenFeet,
            excludedFeet,
            InteractionRayPolicy.BLOCK
        );
    }

    public static Optional<InteractionStance> findRecordedAcquisitionStance(
        MinecraftClient client,
        BlockPos raycastTarget,
        Vec3d preferredAimPoint,
        Vec3d geometricAimPoint,
        Direction expectedFace,
        Vec3d recordedPlayerPos,
        BlockPos recordedSupport,
        BlockPos forbiddenFeet,
        Set<BlockPos> excludedFeet,
        InteractionRayPolicy rayPolicy
    ) {
        return findRecordedAcquisitionStance(client,raycastTarget,preferredAimPoint,geometricAimPoint,
            expectedFace,recordedPlayerPos,recordedSupport,forbiddenFeet,excludedFeet,rayPolicy,
            client.player != null && client.player.isSneaking());
    }

    public static Optional<InteractionStance> findRecordedAcquisitionStance(
        MinecraftClient client, BlockPos raycastTarget, Vec3d preferredAimPoint, Vec3d geometricAimPoint,
        Direction expectedFace, Vec3d recordedPlayerPos, BlockPos recordedSupport, BlockPos forbiddenFeet,
        Set<BlockPos> excludedFeet, InteractionRayPolicy rayPolicy, boolean sneaking
    ) {
        if (client.player == null || client.world == null || recordedPlayerPos == null) {
            return Optional.empty();
        }
        var resolvedSupport = RecordedPoseSupport.resolve(new RecordedPoseSupport.Field() {
            public boolean known(BlockPos p) { return !client.world.isOutOfHeightLimit(p) && client.world.isChunkLoaded(p); }
            public boolean fluid(BlockPos p) { return !client.world.getFluidState(p).isEmpty(); }
            public List<Box> collision(BlockPos p) {
                return client.world.getBlockState(p).getCollisionShape(client.world, p).getBoundingBoxes()
                    .stream().map(box -> box.offset(p)).toList();
            }
        }, recordedPlayerPos, recordedSupport);
        if (resolvedSupport.isEmpty()) return Optional.empty();
        recordedSupport = resolvedSupport.get();
        BlockPos feet = recordedFeet(recordedPlayerPos, recordedSupport);
        if ((forbiddenFeet != null && feet.equals(forbiddenFeet))
            || excludedFeet.contains(feet)
            || !recordedPositionCanUseSupport(recordedPlayerPos, recordedSupport)
            || !isConstructibleRecordedStance(client, feet)) {
            return Optional.empty();
        }
        Vec3d eye = recordedPlayerPos.add(0.0, client.player.getEyeHeight(sneaking
            ? net.minecraft.entity.EntityPose.CROUCHING : net.minecraft.entity.EntityPose.STANDING), 0.0);
        Direction aimFace = rayPolicy == InteractionRayPolicy.SOURCE_FLUID ? null : expectedFace;
        LinkedHashSet<Vec3d> candidateAims = new LinkedHashSet<>(acquisitionAimPoints(
            raycastTarget, eye, preferredAimPoint, aimFace));
        candidateAims.addAll(acquisitionAimPoints(
            raycastTarget, eye, geometricAimPoint, aimFace));
        for (Vec3d candidateAim : candidateAims) {
            if (eye.distanceTo(candidateAim) > interactionDistance(client)) continue;
            boolean visible = raycastHitsRobustly(
                client,
                eye,
                raycastTarget,
                candidateAim,
                rayPolicy.fluidHandling(),
                expectedFace
            );
            var endpoint = finiteTargetRayEndpoint(eye, candidateAim, raycastTarget,
                client.world.getBlockState(raycastTarget).getOutlineShape(client.world, raycastTarget));
            List<BlockPos> safeBlockers = visible || !rayPolicy.permitsObstructionClearing()
                || endpoint.isEmpty() ? List.of()
                : safeRayObstructions(client, eye, endpoint.get(), raycastTarget);
            if (visible || safeBlockers != null && !safeBlockers.isEmpty()) {
                return Optional.of(new InteractionStance(
                    feet.toImmutable(),
                    raycastTarget.toImmutable(),
                    candidateAim
                ));
            }
        }
        return Optional.empty();
    }

    /** The recorded center must physically overlap the top face of its claimed support. */
    static boolean recordedPositionCanUseSupport(Vec3d position, BlockPos support) {
        if (position == null || support == null) return true;
        double halfWidth = 0.30;
        return position.x + halfWidth > support.getX()
            && position.x - halfWidth < support.getX() + 1.0
            && position.z + halfWidth > support.getZ()
            && position.z - halfWidth < support.getZ() + 1.0
            && Math.abs(position.y - (support.getY() + 1.0)) <= 0.25;
    }

    private static boolean isConstructibleRecordedStance(MinecraftClient client, BlockPos feet) {
        for (BlockPos occupied : List.of(feet, feet.up())) {
            BlockState state = client.world.getBlockState(occupied);
            if (!state.getFluidState().isEmpty()) return false;
            if (!state.getCollisionShape(client.world, occupied).isEmpty()
                && !isSafeNaturalRayBlock(client, occupied, state)) return false;
        }
        BlockPos support = feet.down();
        BlockState supportState = client.world.getBlockState(support);
        if (!supportState.getFluidState().isEmpty()) return false;
        return !supportState.getCollisionShape(client.world, support).isEmpty()
            || supportState.isReplaceable();
    }

    static BlockPos recordedFeet(Vec3d recordedPlayerPos, BlockPos recordedSupport) {
        return recordedSupport == null
            ? BlockPos.ofFloored(recordedPlayerPos)
            : recordedSupport.up();
    }

    private static Optional<InteractionStance> findAcquisitionStance(
        MinecraftClient client,
        BlockPos raycastTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace,
        BlockPos forbiddenFeet,
        Set<BlockPos> excludedFeet,
        RaycastContext.FluidHandling fluidHandling
    ) {
        if (client.player == null || client.world == null) return Optional.empty();
        List<BlockPos> feetCandidates = candidateStances(raycastTarget)
            .filter(feet -> forbiddenFeet == null || !feet.equals(forbiddenFeet))
            .filter(feet -> !excludedFeet.contains(feet))
            .filter(feet -> isStandable(client, feet))
            .sorted(Comparator.comparingDouble(feet ->
                client.player.squaredDistanceTo(Vec3d.ofBottomCenter(feet))
            ))
            .toList();
        for (BlockPos feet : feetCandidates) {
            Vec3d eye = stanceEye(client, feet);
            Direction aimFace = fluidHandling == RaycastContext.FluidHandling.SOURCE_ONLY
                ? null
                : expectedFace;
            List<Vec3d> aimPoints = acquisitionAimPoints(
                raycastTarget,
                eye,
                preferredAimPoint,
                aimFace
            );
            for (Vec3d candidateAim : aimPoints) {
                InteractionStance stance = new InteractionStance(
                    feet.toImmutable(),
                    raycastTarget.toImmutable(),
                    candidateAim
                );
                if (eye.distanceTo(candidateAim) > interactionDistance(client)) continue;
                if (raycastHitsRobustly(client, stance, fluidHandling, expectedFace)) {
                    return Optional.of(stance);
                }
            }
        }
        return Optional.empty();
    }

    /** Tries aim-only acquisition from Andy's actual eye before asking him to
     * move to another viewpoint. */
    public static Optional<Vec3d> findVisibleAimPointFromCurrentEye(
        MinecraftClient client,
        BlockPos raycastTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace
    ) {
        return findVisibleAimPointFromCurrentEye(
            client,
            raycastTarget,
            preferredAimPoint,
            expectedFace,
            InteractionRayPolicy.BLOCK
        );
    }

    public static Optional<Vec3d> findVisibleAimPointFromCurrentEye(
        MinecraftClient client,
        BlockPos raycastTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace,
        InteractionRayPolicy rayPolicy
    ) {
        if (client.player == null || client.world == null) return Optional.empty();
        Vec3d eye = client.player.getEyePos();
        Direction aimFace = rayPolicy == InteractionRayPolicy.SOURCE_FLUID ? null : expectedFace;
        for (Vec3d candidateAim : acquisitionAimPoints(
            raycastTarget,
            eye,
            preferredAimPoint,
            aimFace
        )) {
            if (eye.distanceTo(candidateAim) > interactionDistance(client)) continue;
            if (raycastHits(
                client,
                eye,
                candidateAim,
                raycastTarget,
                rayPolicy.fluidHandling(),
                expectedFace
            )) {
                return Optional.of(candidateAim);
            }
        }
        return Optional.empty();
    }

    static DigDownUntilStoneish.Cell obstructionCell(MinecraftClient client, BlockPos pos) {
        BlockState state = client.world.getBlockState(pos);
        return new DigDownUntilStoneish.Cell(Registries.BLOCK.getId(state.getBlock()).getPath(),
            !state.getFluidState().isEmpty(), !state.getCollisionShape(client.world, pos).isEmpty(),
            state.getHardness(client.world, pos) >= 0.0F);
    }

    /** A short ray ending at the resource, never a block behind it under the crosshair. */
    public record PlantObstruction(BlockPos position, Vec3d aim) {}

    static Optional<BlockPos> findClearablePlantFromCurrentEye(MinecraftClient client, BlockPos target) {
        return findClearablePlantAimFromCurrentEye(client, target).map(PlantObstruction::position);
    }

    public static Optional<PlantObstruction> findClearablePlantAimFromCurrentEye(MinecraftClient client, BlockPos target) {
        Vec3d eye = client.player.getEyePos();
        for (Vec3d aim : acquisitionAimPoints(target, eye, Vec3d.ofCenter(target), null)) {
            if (eye.distanceTo(aim) > interactionDistance(client)) continue;
            BlockHitResult hit = client.world.raycast(new RaycastContext(eye, aim,
                RaycastContext.ShapeType.OUTLINE, RaycastContext.FluidHandling.NONE, client.player));
            if (hit.getType() == HitResult.Type.BLOCK && !hit.getBlockPos().equals(target)
                && DigDownUntilStoneish.isClearablePlant(obstructionCell(client, hit.getBlockPos()))) {
                return Optional.of(new PlantObstruction(hit.getBlockPos().toImmutable(), aim));
            }
        }
        return Optional.empty();
    }

    static boolean canMineResourceBlock(MinecraftClient client, BlockPos pos) {
        BlockState state = client.world.getBlockState(pos);
        if (!state.getFluidState().isEmpty() || state.getHardness(client.world, pos) < 0.0F) return false;
        if (!state.isToolRequired()) return true;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            var stack = client.player.getInventory().getStack(slot);
            if (!stack.isEmpty() && stack.isSuitableFor(state)) return true;
        }
        return false;
    }

    /**
     * Finds a collision-free sub-block pose inside an already reached feet
     * cell. This is the local feedback layer between A* cell arrival and the
     * interaction: it never chooses another cell and never edits terrain.
     */
    public static Optional<LocalInteractionPose> findLocalInteractionPose(
        MinecraftClient client,
        BlockPos feet,
        BlockPos raycastTarget,
        Vec3d preferredAimPoint,
        Direction expectedFace,
        InteractionRayPolicy rayPolicy,
        Vec3d preferredPosition
    ) {
        if (client.player == null || client.world == null || feet == null) return Optional.empty();
        Vec3d current = new Vec3d(
            client.player.getX(), client.player.getY(), client.player.getZ());
        Direction aimFace = rayPolicy == InteractionRayPolicy.SOURCE_FLUID ? null : expectedFace;
        LocalInteractionPose best = null;
        double bestScore = Double.POSITIVE_INFINITY;
        for (Vec3d position : localPoseCandidates(feet, current, preferredPosition)) {
            if (!isCollisionFreePlayerPose(client, position)) continue;
            Vec3d eye = position.add(0.0, interactionEyeHeight(client), 0.0);
            for (Vec3d aim : acquisitionAimPoints(
                raycastTarget,
                eye,
                preferredAimPoint,
                aimFace
            )) {
                if (eye.distanceTo(aim) > interactionDistance(client)) continue;
                if (!raycastHits(
                    client,
                    eye,
                    aim,
                    raycastTarget,
                    rayPolicy.fluidHandling(),
                    expectedFace
                )) continue;
                double score = position.squaredDistanceTo(current);
                if (preferredPosition != null) {
                    score += 0.05 * position.squaredDistanceTo(preferredPosition);
                }
                if (score < bestScore) {
                    bestScore = score;
                    best = new LocalInteractionPose(position, aim);
                }
            }
        }
        return Optional.ofNullable(best);
    }

    static List<Vec3d> localPoseCandidates(
        BlockPos feet,
        Vec3d current,
        Vec3d preferredPosition
    ) {
        // 0.31 is the standing player's half-width plus a collision epsilon.
        double lowX = feet.getX() + 0.31;
        double highX = feet.getX() + 0.69;
        double lowZ = feet.getZ() + 0.31;
        double highZ = feet.getZ() + 0.69;
        double[] offsets = { 0.31, 0.39, 0.50, 0.61, 0.69 };
        LinkedHashSet<Vec3d> result = new LinkedHashSet<>();
        if (current != null) result.add(new Vec3d(
            Math.max(lowX, Math.min(highX, current.x)),
            feet.getY(),
            Math.max(lowZ, Math.min(highZ, current.z))
        ));
        if (preferredPosition != null) result.add(new Vec3d(
            Math.max(lowX, Math.min(highX, preferredPosition.x)),
            feet.getY(),
            Math.max(lowZ, Math.min(highZ, preferredPosition.z))
        ));
        for (double xOffset : offsets) {
            for (double zOffset : offsets) {
                result.add(new Vec3d(
                    feet.getX() + xOffset,
                    feet.getY(),
                    feet.getZ() + zOffset
                ));
            }
        }
        return List.copyOf(result);
    }

    private static boolean isCollisionFreePlayerPose(MinecraftClient client, Vec3d position) {
        Vec3d current = new Vec3d(
            client.player.getX(), client.player.getY(), client.player.getZ());
        Box candidate = client.player.getBoundingBox().offset(
            position.x - current.x,
            position.y - current.y,
            position.z - current.z
        );
        return client.world.isSpaceEmpty(client.player, candidate);
    }

    /** Returns the first currently aimed block that may safely be removed to
     * expose {@code target}. This deliberately excludes utility blocks, block
     * entities, fluids, unbreakable blocks, and tool-required blocks for which
     * Andy has no suitable tool. */
    public static Optional<BlockPos> currentSafeInteractionObstruction(
        MinecraftClient client,
        BlockPos target,
        Vec3d intendedAim
    ) {
        return currentSafeInteractionObstruction(client, target, intendedAim, Set.of());
    }

    public static Optional<BlockPos> currentSafeInteractionObstruction(
        MinecraftClient client, BlockPos target, Vec3d intendedAim, Set<BlockPos> protectedBlocks
    ) {
        if (client.player == null || client.world == null || target == null) return Optional.empty();
        // Prove the intended target has a surface on this ray. A missing
        // attachment cannot be repaired by mining the terrain beyond it.
        BlockState targetState = client.world.getBlockState(target);
        Vec3d eye = client.player.getEyePos();
        var endpoint = finiteTargetRayEndpoint(eye, intendedAim, target,
            targetState.getOutlineShape(client.world, target));
        if (endpoint.isEmpty()) return Optional.empty();
        HitResult ray = client.world.raycast(new RaycastContext(eye, endpoint.get(),
            RaycastContext.ShapeType.OUTLINE, RaycastContext.FluidHandling.NONE, client.player));
        if (!(ray instanceof BlockHitResult hit) || ray.getType() != HitResult.Type.BLOCK
            || hit.getBlockPos().equals(target)) return Optional.empty();
        BlockPos obstruction = hit.getBlockPos();
        if (protectedBlocks.contains(obstruction) || obstruction.equals(client.player.getBlockPos().down()))
            return Optional.empty();
        // Automatic replay recovery must not open the wall of a fluid pool.
        for (Direction direction : Direction.values())
            if (!client.world.getBlockState(obstruction.offset(direction)).getFluidState().isEmpty())
                return Optional.empty();
        return isSafeNaturalRayBlock(client, obstruction, client.world.getBlockState(obstruction))
            ? Optional.of(obstruction.toImmutable()) : Optional.empty();
    }

    static Optional<Vec3d> finiteTargetRayEndpoint(Vec3d eye, Vec3d aim, BlockPos target,
        net.minecraft.util.shape.VoxelShape targetShape) {
        if (aim == null || targetShape.isEmpty()) return Optional.empty();
        BlockHitResult surface = targetShape.raycast(eye, aim, target);
        return surface == null ? Optional.empty() : Optional.of(surface.getPos()
            .add(aim.subtract(eye).normalize().multiply(0.001)));
    }

    public static boolean isPlacementSupport(MinecraftClient client, BlockPos block) {
        if (!client.world.isChunkLoaded(block)) return false;
        BlockState state = client.world.getBlockState(block);
        return !state.isReplaceable() && state.getFluidState().isEmpty()
            && !state.getOutlineShape(client.world, block).isEmpty();
    }

    /** Finds a nearby stance whose target ray is either already clear or is
     * blocked only by terrain the generic interaction recovery may remove. */
    public static Optional<InteractionStance> findSafelyClearableAcquisitionStance(
        MinecraftClient client,
        BlockPos target,
        Vec3d preferredAimPoint,
        Direction expectedFace,
        BlockPos forbiddenFeet,
        Set<BlockPos> excludedFeet
    ) {
        if (client.player == null || client.world == null) return Optional.empty();
        if (client.world.getBlockState(target).getOutlineShape(client.world, target).isEmpty())
            return Optional.empty();
        List<WaterInteractionApproach> approaches = new ArrayList<>();
        candidateStances(target)
            .filter(feet -> forbiddenFeet == null || !feet.equals(forbiddenFeet))
            .filter(feet -> !excludedFeet.contains(feet))
            .filter(feet -> isStandable(client, feet))
            .forEach(feet -> {
                Vec3d eye = stanceEye(client, feet);
                for (Vec3d aim : acquisitionAimPoints(target, eye, preferredAimPoint, expectedFace)) {
                    double rayDistance = eye.distanceTo(aim);
                    if (rayDistance > interactionDistance(client)) continue;
                    var endpoint = finiteTargetRayEndpoint(eye, aim, target,
                        client.world.getBlockState(target).getOutlineShape(client.world, target));
                    if (endpoint.isEmpty()) continue;
                    List<BlockPos> blockers = safeRayObstructions(client, eye, endpoint.get(), target);
                    if (blockers == null) continue;
                    // An empty segment with no target hit is a missing/wrong
                    // click surface, not a safely clearable viewpoint.
                    if (blockers.isEmpty() && !raycastHitsRobustly(client, eye, target,
                        aim, RaycastContext.FluidHandling.NONE, expectedFace)) continue;
                    approaches.add(new WaterInteractionApproach(
                        new InteractionStance(feet.toImmutable(), target.toImmutable(), aim),
                        blockers,
                        rayDistance
                    ));
                }
            });
        return approaches.stream()
            .min(Comparator
                .comparingInt((WaterInteractionApproach value) -> value.blockers().size())
                .thenComparingDouble(value -> client.player.squaredDistanceTo(
                    Vec3d.ofBottomCenter(value.stance().feet())))
                .thenComparingDouble(WaterInteractionApproach::rayDistance))
            .map(WaterInteractionApproach::stance);
    }

    /** Source-fluid variant used to rank water Andy can use immediately from
     * his current position, provided his feet/head are not both in source water. */
    public static Optional<Vec3d> findVisibleSourceFluidAimPointFromCurrentEye(
        MinecraftClient client,
        BlockPos source
    ) {
        if (client.player == null || client.world == null) return Optional.empty();
        Vec3d eye = client.player.getEyePos();
        for (Vec3d candidateAim : acquisitionAimPoints(source, eye, Vec3d.ofCenter(source), null)) {
            if (eye.distanceTo(candidateAim) > interactionDistance(client)) continue;
            if (raycastHits(
                client,
                eye,
                candidateAim,
                source,
                RaycastContext.FluidHandling.SOURCE_ONLY,
                null
            )) {
                return Optional.of(candidateAim);
            }
        }
        return Optional.empty();
    }

    /**
     * Bounded, visibility-first water perception. Block-state filtering is
     * cheap; exact rays are spent only on nearby exposed water boundaries.
     * This deliberately does not enumerate hidden source blocks.
     */
    public static WaterObservation observeVisibleWater(
        MinecraftClient client,
        int horizontalRadius,
        int verticalRadius
    ) {
        if (client.player == null || client.world == null) {
            return new WaterObservation(List.of(), 0, 0);
        }
        BlockPos origin = client.player.getBlockPos();
        PriorityQueue<ScoredBlock> exposed = candidateQueue(MAX_VISIBLE_WATER_RAYCASTS * 3);
        int scanned = 0;
        int exposedWater = 0;
        for (int dy = -verticalRadius; dy <= verticalRadius; dy++) {
            for (int dx = -horizontalRadius; dx <= horizontalRadius; dx++) {
                for (int dz = -horizontalRadius; dz <= horizontalRadius; dz++) {
                    if (dx * dx + dz * dz > horizontalRadius * horizontalRadius) continue;
                    scanned++;
                    BlockPos pos = origin.add(dx, dy, dz);
                    FluidState fluid = client.world.getFluidState(pos);
                    if (!fluid.isIn(FluidTags.WATER) || !hasExposedWaterFace(client, pos)) continue;
                    exposedWater++;
                    double score = client.player.squaredDistanceTo(Vec3d.ofCenter(pos))
                        + Math.abs(dy) * 2.0;
                    offerCandidate(
                        exposed,
                        new ScoredBlock(pos.toImmutable(), score),
                        MAX_VISIBLE_WATER_RAYCASTS * 3
                    );
                }
            }
        }
        List<ScoredBlock> ordered = new ArrayList<>(exposed);
        ordered.sort(Comparator.comparingDouble(ScoredBlock::score));
        List<VisibleWaterLead> leads = new ArrayList<>();
        int raycasts = 0;
        double observationDistance = Math.max(8.0, horizontalRadius + 0.75);
        for (ScoredBlock candidate : ordered) {
            if (raycasts >= MAX_VISIBLE_WATER_RAYCASTS || leads.size() >= MAX_VISIBLE_WATER_LEADS) break;
            raycasts++;
            Optional<Vec3d> aim = findVisibleFluidAimPointFromCurrentEye(
                client,
                candidate.pos(),
                observationDistance,
                RaycastContext.FluidHandling.ANY
            );
            if (aim.isEmpty()) continue;
            FluidState state = client.world.getFluidState(candidate.pos());
            leads.add(new VisibleWaterLead(
                candidate.pos(),
                state.isStill(),
                state.getLevel(),
                isFalling(state),
                aim.get(),
                client.player.getEyePos().distanceTo(aim.get())
            ));
        }
        leads.sort(Comparator
            .comparing((VisibleWaterLead lead) -> !lead.source())
            .thenComparingDouble(VisibleWaterLead::distance));
        return new WaterObservation(List.copyOf(leads), scanned, exposedWater);
    }

    /**
     * Follows only plausible feeder edges: upward from falling water, toward a
     * fuller fluid level, against the local flow vector, or across a bounded
     * equal-level bend. It is intentionally not a connected-water flood fill.
     */
    public static UpstreamWaterTrace traceUpstreamFromVisibleFlow(
        MinecraftClient client,
        BlockPos seed
    ) {
        if (client.player == null || client.world == null || seed == null) {
            return new UpstreamWaterTrace(seed, List.of(), List.of(), 0, "BODY_NOT_IN_WORLD");
        }
        FluidState seedState = client.world.getFluidState(seed);
        if (!seedState.isIn(FluidTags.WATER)) {
            return new UpstreamWaterTrace(seed, List.of(), List.of(), 0, "SEED_NOT_WATER");
        }
        ArrayDeque<BlockPos> open = new ArrayDeque<>();
        Map<BlockPos, BlockPos> parent = new HashMap<>();
        Map<BlockPos, Integer> depth = new HashMap<>();
        Set<BlockPos> visited = new HashSet<>();
        List<BlockPos> sources = new ArrayList<>();
        BlockPos best = seed.toImmutable();
        double bestProgress = upstreamProgress(seedState, 0, 0);
        open.add(seed.toImmutable());
        visited.add(seed.toImmutable());
        depth.put(seed.toImmutable(), 0);
        int expanded = 0;
        while (!open.isEmpty() && expanded < DEFAULT_UPSTREAM_TRACE_BUDGET) {
            BlockPos current = open.removeFirst();
            FluidState currentState = client.world.getFluidState(current);
            int currentDepth = depth.getOrDefault(current, 0);
            expanded++;
            if (currentState.isStill()) {
                sources.add(current.toImmutable());
                if (sources.size() >= 4) break;
                continue;
            }
            Vec3d velocity = currentState.getVelocity(client.world, current);
            List<UpstreamNeighbor> neighbors = new ArrayList<>();
            for (Direction direction : List.of(
                Direction.UP,
                Direction.NORTH,
                Direction.SOUTH,
                Direction.EAST,
                Direction.WEST
            )) {
                BlockPos next = current.offset(direction);
                if (visited.contains(next)) continue;
                FluidState nextState = client.world.getFluidState(next);
                if (!nextState.isIn(FluidTags.WATER)) continue;
                Vec3d delta = new Vec3d(
                    direction.getOffsetX(), direction.getOffsetY(), direction.getOffsetZ()
                );
                double againstFlow = -velocity.dotProduct(delta);
                double transition = upstreamTransitionScore(
                    currentState.getLevel(),
                    isFalling(currentState),
                    nextState.getLevel(),
                    isFalling(nextState),
                    direction.getOffsetY(),
                    againstFlow,
                    nextState.isStill()
                );
                if (!Double.isFinite(transition)) continue;
                neighbors.add(new UpstreamNeighbor(next.toImmutable(), transition));
            }
            neighbors.sort(Comparator.comparingDouble(UpstreamNeighbor::score).reversed());
            for (UpstreamNeighbor neighbor : neighbors) {
                if (!visited.add(neighbor.pos())) continue;
                parent.put(neighbor.pos(), current);
                int nextDepth = currentDepth + 1;
                depth.put(neighbor.pos(), nextDepth);
                FluidState state = client.world.getFluidState(neighbor.pos());
                double progress = upstreamProgress(state, nextDepth, neighbor.score());
                if (progress > bestProgress) {
                    best = neighbor.pos();
                    bestProgress = progress;
                }
                open.addLast(neighbor.pos());
            }
        }
        BlockPos endpoint = sources.isEmpty() ? best : sources.getFirst();
        List<BlockPos> breadcrumbs = reconstructTrace(seed, endpoint, parent);
        String result = !sources.isEmpty()
            ? "SOURCE_TRACED"
            : expanded >= DEFAULT_UPSTREAM_TRACE_BUDGET ? "TRACE_BUDGET_REACHED" : "UPSTREAM_FRONTIER";
        return new UpstreamWaterTrace(
            seed.toImmutable(),
            breadcrumbs,
            List.copyOf(sources),
            expanded,
            result
        );
    }

    /** Fluid pickup consumes the same stance candidates as iron and gravel;
     * only its source-fluid ray contract and safe obstruction list differ. */
    public static List<WaterApproach> findWaterInteractionApproaches(
        MinecraftClient client,
        BlockPos source,
        int limit
    ) {
        return findResourceInteractionApproaches(
            client, source, limit, InteractionRayPolicy.SOURCE_FLUID).stream()
            .map(value -> new WaterApproach(
                value.stance(), value.blockers(), value.rayDistance(),
                client.world.getFluidState(value.stance().feet()).isIn(FluidTags.WATER)))
            .toList();
    }

    /** Short-range positions used only to obtain a better observation. They do
     * not need to prove final source interaction yet. */
    public static List<BlockPos> findWaterObservationPosts(
        MinecraftClient client,
        BlockPos focus,
        int limit
    ) {
        if (client.player == null || client.world == null || focus == null || limit < 1) return List.of();
        List<BlockPos> posts = new ArrayList<>();
        for (int dy = -3; dy <= 2; dy++) {
            for (int dx = -4; dx <= 4; dx++) {
                for (int dz = -4; dz <= 4; dz++) {
                    BlockPos feet = focus.add(dx, dy, dz);
                    if (!isResourceNavigableStance(client, feet)) continue;
                    posts.add(feet.toImmutable());
                }
            }
        }
        posts.sort(Comparator
            .comparing((BlockPos feet) -> client.world.getFluidState(feet).isIn(FluidTags.WATER))
            .thenComparingDouble(feet -> feet.getSquaredDistance(focus))
            .thenComparingDouble(feet -> client.player.squaredDistanceTo(Vec3d.ofBottomCenter(feet))));
        return List.copyOf(posts.subList(0, Math.min(limit, posts.size())));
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
        return findSourceFluidCandidatesDetailed(
            client,
            requestedFluid,
            horizontalRadius,
            verticalRadius,
            limit,
            excluded
        ).candidates();
    }

    /** Runs the ordinary source-fluid search while retaining a diagnostic
     * outcome for every matching fluid cell. The diagnostics do not widen or
     * otherwise alter candidate selection. */
    public static SourceFluidSearchResult findSourceFluidCandidatesDetailed(
        MinecraftClient client,
        String requestedFluid,
        int horizontalRadius,
        int verticalRadius,
        int limit,
        Set<BlockPos> excluded
    ) {
        if (client.player == null || client.world == null || limit < 1) {
            return new SourceFluidSearchResult(List.of(), List.of(), 0, 0, 0, 0, Map.of());
        }
        String fluid = requestedFluid.startsWith("minecraft:")
            ? requestedFluid.substring("minecraft:".length())
            : requestedFluid;
        BlockPos origin = client.player.getBlockPos();
        int rawLimit = Math.max(256, limit * 32);
        PriorityQueue<ScoredBlock> nearest = candidateQueue(rawLimit);
        Map<BlockPos, Integer> sourceTraceSteps = new LinkedHashMap<>();
        List<BlockPos> flowingSeeds = new ArrayList<>();
        int scannedBlocks = 0;
        int matchingFluidBlocks = 0;
        for (int dy = -verticalRadius; dy <= verticalRadius; dy++) {
            for (int dx = -horizontalRadius; dx <= horizontalRadius; dx++) {
                for (int dz = -horizontalRadius; dz <= horizontalRadius; dz++) {
                    scannedBlocks++;
                    BlockPos candidate = origin.add(dx, dy, dz);
                    if (excluded.contains(candidate)) continue;
                    var fluidState = client.world.getFluidState(candidate);
                    boolean matches = switch (fluid) {
                        case "water" -> fluidState.isIn(FluidTags.WATER);
                        case "lava" -> fluidState.isIn(FluidTags.LAVA);
                        default -> false;
                    };
                    if (!matches) continue;
                    matchingFluidBlocks++;
                    if (fluidState.isStill()) {
                        sourceTraceSteps.put(candidate.toImmutable(), 0);
                    } else {
                        flowingSeeds.add(candidate.toImmutable());
                    }
                }
            }
        }

        if ("water".equals(fluid) && !flowingSeeds.isEmpty()) {
            traceConnectedWaterSources(
                client,
                origin,
                flowingSeeds,
                horizontalRadius * 2,
                verticalRadius * 2,
                sourceTraceSteps
            );
        }
        List<ScoredFluid> observedFluid = new ArrayList<>();
        for (Map.Entry<BlockPos, Integer> source : sourceTraceSteps.entrySet()) {
            BlockPos candidate = source.getKey();
            double verticalPenalty = Math.abs(candidate.getY() - client.player.getY()) * 16.0;
            double score = client.player.squaredDistanceTo(Vec3d.ofCenter(candidate))
                + verticalPenalty
                + source.getValue() * 0.35;
            observedFluid.add(new ScoredFluid(candidate, score, source.getValue()));
            offerCandidate(nearest, new ScoredBlock(candidate, score), rawLimit);
        }

        List<ScoredBlock> ordered = new ArrayList<>(nearest);
        ordered.sort(Comparator.comparingDouble(ScoredBlock::score));
        Set<BlockPos> rawRetained = new HashSet<>();
        Map<BlockPos, FluidCandidateEvaluation> evaluated = new HashMap<>();
        Map<BlockPos, FluidCandidateDetails> details = new HashMap<>();
        List<InteractionTarget> result = new ArrayList<>(limit);
        for (ScoredBlock candidate : ordered) {
            rawRetained.add(candidate.pos());
            if (result.size() >= limit) {
                evaluated.put(candidate.pos(), new FluidCandidateEvaluation(
                    candidate.pos(), candidate.score(), true,
                    "NOT_EVALUATED_AFTER_INTERACTION_LIMIT", null
                ));
                continue;
            }
            Optional<WaterInteractionApproach> approach = "water".equals(fluid)
                ? findWaterInteractionApproach(client, candidate.pos())
                : findInteractionStance(
                    client,
                    candidate.pos(),
                    Vec3d.ofCenter(candidate.pos()),
                    candidate.pos(),
                    RaycastContext.FluidHandling.SOURCE_ONLY
                ).map(value -> new WaterInteractionApproach(value, List.of(),
                    stanceEye(client, value.feet()).distanceTo(value.aimPoint())));
            if (approach.isEmpty()) {
                evaluated.put(candidate.pos(), new FluidCandidateEvaluation(
                    candidate.pos(), candidate.score(), true,
                    "REJECTED_NO_NON_SUBMERGED_SAFE_RAYCAST_STANCE", null
                ));
                continue;
            }
            WaterInteractionApproach accepted = approach.get();
            InteractionStance acceptedStance = accepted.stance();
            result.add(new InteractionTarget(candidate.pos(), acceptedStance));
            details.put(candidate.pos(), new FluidCandidateDetails(
                sourceTraceSteps.getOrDefault(candidate.pos(), 0),
                accepted.blockers(),
                accepted.rayDistance()
            ));
            evaluated.put(candidate.pos(), new FluidCandidateEvaluation(
                candidate.pos(), candidate.score(), true,
                "INTERACTION_STANCE_ACCEPTED", acceptedStance.feet()
            ));
        }

        List<FluidCandidateEvaluation> evaluations = observedFluid.stream()
            .sorted(Comparator
                .comparingDouble(ScoredFluid::score)
                .thenComparingInt(value -> value.pos().getX())
                .thenComparingInt(value -> value.pos().getY())
                .thenComparingInt(value -> value.pos().getZ()))
            .map(value -> {
                FluidCandidateEvaluation outcome = evaluated.get(value.pos());
                if (outcome != null) return outcome;
                return new FluidCandidateEvaluation(
                    value.pos(), value.score(), true,
                    rawRetained.contains(value.pos())
                        ? "NOT_EVALUATED_AFTER_INTERACTION_LIMIT"
                        : "REJECTED_RAW_RANK_LIMIT",
                    null
                );
            })
            .toList();
        return new SourceFluidSearchResult(
            List.copyOf(result),
            evaluations,
            scannedBlocks,
            matchingFluidBlocks,
            observedFluid.size(),
            nearest.size(),
            Map.copyOf(details)
        );
    }

    /** The ordinary crosshair target ignores fluids. Bucket use performs its own
     * source-fluid raycast, so native bucket input must validate the same ray. */
    public static boolean currentPlayerRaycastHitsSourceFluid(
        MinecraftClient client,
        BlockPos source
    ) {
        return currentPlayerRaycastMatches(
            client,
            source,
            null,
            InteractionRayPolicy.SOURCE_FLUID
        );
    }

    /** Returns the collectable source fluid currently under Andy's real camera ray. */
    public static Optional<VisibleSourceFluid> currentPlayerVisibleSourceFluid(
        MinecraftClient client,
        String fluidType
    ) {
        if (client.player == null || client.world == null) return Optional.empty();
        Vec3d eye = client.player.getEyePos();
        Vec3d rayEnd = eye.add(
            client.player.getRotationVec(1.0F).multiply(interactionDistance(client))
        );
        BlockHitResult hit = client.world.raycast(new RaycastContext(
            eye,
            rayEnd,
            RaycastContext.ShapeType.OUTLINE,
            RaycastContext.FluidHandling.SOURCE_ONLY,
            client.player
        ));
        if (hit.getType() != HitResult.Type.BLOCK) return Optional.empty();
        BlockPos source = hit.getBlockPos();
        FluidState fluid = client.world.getFluidState(source);
        boolean matches = "water".equals(fluidType)
            ? fluid.isIn(FluidTags.WATER)
            : "lava".equals(fluidType) && fluid.isIn(FluidTags.LAVA);
        if (!matches || !fluid.isStill()) return Optional.empty();
        return Optional.of(new VisibleSourceFluid(source.toImmutable(), hit.getPos()));
    }

    public record VisibleSourceFluid(BlockPos source, Vec3d hitPosition) {
    }

    /** Validates the actual current camera ray using the symbolic action's
     * geometry contract. Block actions retain the vanilla crosshair result;
     * bucket pickup gets a fresh source-fluid ray through visible water/lava. */
    public static boolean currentPlayerRaycastMatches(
        MinecraftClient client,
        BlockPos target,
        Direction expectedFace,
        InteractionRayPolicy rayPolicy
    ) {
        if (client.player == null || client.world == null) return false;
        if (rayPolicy == InteractionRayPolicy.BLOCK) {
            return client.crosshairTarget instanceof BlockHitResult hit
                && hit.getBlockPos().equals(target)
                && (expectedFace == null || hit.getSide() == expectedFace);
        }
        Vec3d eye = client.player.getEyePos();
        Vec3d rayEnd = eye.add(
            client.player.getRotationVec(1.0F).multiply(interactionDistance(client))
        );
        return raycastHits(
            client,
            eye,
            rayEnd,
            target,
            rayPolicy.fluidHandling(),
            expectedFace
        );
    }

    private static boolean raycastDirectionHitsSourceFluid(
        MinecraftClient client,
        Vec3d eye,
        Vec3d directionPoint,
        BlockPos source
    ) {
        Vec3d rayEnd = extendedRayEnd(eye, directionPoint, interactionDistance(client));
        if (rayEnd == null) return false;
        return raycastHits(
            client,
            eye,
            rayEnd,
            source,
            RaycastContext.FluidHandling.SOURCE_ONLY,
            null
        );
    }

    static Vec3d extendedRayEnd(Vec3d eye, Vec3d directionPoint, double interactionRange) {
        Vec3d direction = directionPoint.subtract(eye);
        if (direction.lengthSquared() < 1.0E-10 || interactionRange <= 0.0) return null;
        return eye.add(direction.normalize().multiply(interactionRange));
    }

    private static Optional<WaterInteractionApproach> findWaterInteractionApproach(
        MinecraftClient client,
        BlockPos source
    ) {
        return findWaterInteractionApproaches(client, source, 1).stream()
            .findFirst()
            .map(value -> new WaterInteractionApproach(
                value.stance(), value.blockers(), value.rayDistance()
            ));
    }

    private static Optional<Vec3d> findVisibleFluidAimPointFromCurrentEye(
        MinecraftClient client,
        BlockPos fluid,
        double maximumDistance,
        RaycastContext.FluidHandling handling
    ) {
        Vec3d eye = client.player.getEyePos();
        for (Vec3d aim : acquisitionAimPoints(fluid, eye, Vec3d.ofCenter(fluid), null)) {
            if (eye.distanceTo(aim) > maximumDistance) continue;
            if (raycastHits(client, eye, aim, fluid, handling, null)) return Optional.of(aim);
        }
        return Optional.empty();
    }

    private static boolean hasExposedWaterFace(MinecraftClient client, BlockPos water) {
        for (Direction direction : Direction.values()) {
            BlockPos neighbor = water.offset(direction);
            if (client.world.getFluidState(neighbor).isIn(FluidTags.WATER)) continue;
            if (client.world.getBlockState(neighbor).getCollisionShape(client.world, neighbor).isEmpty()) {
                return true;
            }
        }
        return false;
    }

    private static boolean isFalling(FluidState state) {
        return state.contains(FlowableFluid.FALLING) && state.get(FlowableFluid.FALLING);
    }

    static double upstreamTransitionScore(
        int currentLevel,
        boolean currentFalling,
        int nextLevel,
        boolean nextFalling,
        int verticalDelta,
        double againstFlow,
        boolean nextSource
    ) {
        if (verticalDelta < 0) return Double.NEGATIVE_INFINITY;
        if (nextSource) return 10_000.0;
        boolean upwardFalling = currentFalling && verticalDelta > 0;
        boolean fuller = nextLevel > currentLevel;
        boolean equalLevelBend = nextLevel == currentLevel && (againstFlow > 0.02 || verticalDelta > 0);
        if (!upwardFalling && !fuller && !equalLevelBend) return Double.NEGATIVE_INFINITY;
        double score = (nextLevel - currentLevel) * 12.0 + againstFlow * 20.0;
        if (upwardFalling) score += 80.0;
        if (!nextFalling) score += 2.0;
        return score;
    }

    static int stanceHorizontalRadius(double interactionRange) {
        return Math.max(3, (int) Math.ceil(interactionRange));
    }

    private static double upstreamProgress(FluidState state, int depth, double transitionScore) {
        return (state.isStill() ? 10_000.0 : 0.0)
            + state.getLevel() * 100.0
            + (isFalling(state) ? 30.0 : 0.0)
            + transitionScore
            + depth * 0.01;
    }

    private static List<BlockPos> reconstructTrace(
        BlockPos seed,
        BlockPos endpoint,
        Map<BlockPos, BlockPos> parent
    ) {
        List<BlockPos> reversed = new ArrayList<>();
        BlockPos cursor = endpoint;
        reversed.add(cursor.toImmutable());
        while (!cursor.equals(seed)) {
            cursor = parent.get(cursor);
            if (cursor == null) return List.of(seed.toImmutable());
            reversed.add(cursor.toImmutable());
        }
        java.util.Collections.reverse(reversed);
        return List.copyOf(reversed);
    }

    private static double interactionDistance(MinecraftClient client) {
        if (client.player == null) return FALLBACK_INTERACTION_DISTANCE;
        return Math.max(1.0, client.player.getBlockInteractionRange());
    }

    /** Null means at least one ray obstruction is not safe natural terrain. */
    private static List<BlockPos> safeRayObstructions(
        MinecraftClient client,
        Vec3d eye,
        Vec3d aim,
        BlockPos source
    ) {
        LinkedHashSet<BlockPos> blockers = new LinkedHashSet<>();
        double distance = eye.distanceTo(aim);
        int samples = Math.max(1, (int) Math.ceil(distance / 0.08));
        for (int index = 1; index < samples; index++) {
            double t = index / (double) samples;
            Vec3d point = eye.lerp(aim, t);
            BlockPos pos = BlockPos.ofFloored(point);
            if (pos.equals(source)) break;
            BlockState state = client.world.getBlockState(pos);
            if (state.getOutlineShape(client.world, pos).isEmpty()) continue;
            if (!isSafeNaturalRayBlock(client, pos, state)) return null;
            blockers.add(pos.toImmutable());
        }
        return List.copyOf(blockers);
    }

    private static boolean isSafeNaturalRayBlock(
        MinecraftClient client,
        BlockPos pos,
        BlockState state
    ) {
        String path = Registries.BLOCK.getId(state.getBlock()).getPath();
        if (INTERACTION_PROTECTED.contains(path)
            || client.world.getBlockEntity(pos) != null
            || !state.getFluidState().isEmpty()
            || state.getHardness(client.world, pos) < 0.0F) return false;
        boolean natural = DigDownUntilStoneish.isClearablePlant(obstructionCell(client, pos))
            || "snow".equals(path)
            || state.isIn(BlockTags.PICKAXE_MINEABLE)
            || state.isIn(BlockTags.SHOVEL_MINEABLE)
            || state.isIn(BlockTags.AXE_MINEABLE)
            || state.isIn(BlockTags.LOGS)
            || state.isIn(BlockTags.LEAVES);
        return natural && canMineResourceBlock(client, pos);
    }

    /** Shared conservative breakability used by local task estimators. */
    public static boolean isSafeNaturalBreakable(MinecraftClient client, BlockPos pos) {
        if (client == null || client.player == null || client.world == null || pos == null) return false;
        BlockState state = client.world.getBlockState(pos);
        return !state.isAir() && isSafeNaturalRayBlock(client, pos, state);
    }

    private static void traceConnectedWaterSources(
        MinecraftClient client,
        BlockPos origin,
        List<BlockPos> flowingSeeds,
        int horizontalRadius,
        int verticalRadius,
        Map<BlockPos, Integer> sourceTraceSteps
    ) {
        ArrayDeque<TraceNode> open = new ArrayDeque<>();
        Set<BlockPos> visited = new HashSet<>();
        flowingSeeds.stream()
            .sorted(Comparator.comparingDouble(pos ->
                client.player.squaredDistanceTo(Vec3d.ofCenter(pos))))
            .limit(256)
            .forEach(pos -> {
                if (visited.add(pos)) open.addLast(new TraceNode(pos, 0));
            });
        int expanded = 0;
        List<Direction> directions = List.of(
            Direction.UP,
            Direction.NORTH,
            Direction.SOUTH,
            Direction.EAST,
            Direction.WEST,
            Direction.DOWN
        );
        while (!open.isEmpty() && expanded < MAX_UPSTREAM_TRACE_NODES) {
            TraceNode current = open.removeFirst();
            expanded++;
            for (Direction direction : directions) {
                BlockPos next = current.pos().offset(direction);
                int dx = next.getX() - origin.getX();
                int dz = next.getZ() - origin.getZ();
                if (dx * dx + dz * dz > horizontalRadius * horizontalRadius) continue;
                if (Math.abs(next.getY() - origin.getY()) > verticalRadius) continue;
                if (!client.world.isChunkLoaded(next.getX() >> 4, next.getZ() >> 4)) continue;
                var fluid = client.world.getFluidState(next);
                if (!fluid.isIn(FluidTags.WATER)) continue;
                int steps = current.steps() + 1;
                if (fluid.isStill()) {
                    sourceTraceSteps.merge(next.toImmutable(), steps, Math::min);
                    continue;
                }
                if (visited.add(next.toImmutable())) open.addLast(new TraceNode(next.toImmutable(), steps));
            }
        }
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
        // These are interchangeable interaction viewpoints, not independent
        // route searches. One search shares its frontier across all goals.
        Optional<BlockPos> feet = planner.findReachableGoal(client,
            candidates.stream().map(candidate -> candidate.stance().feet()).distinct().toList());
        return feet.flatMap(selected -> candidates.stream()
            .filter(candidate -> candidate.stance().feet().equals(selected)).findFirst());
    }

    /** Find a standable, routeable feet position close enough to collect the
     * item entity produced at a block. The mined block itself is not always a
     * valid goal: its head cell may still be solid in a tunnel. */
    public static Optional<BlockPos> findPlannerReachablePickupStance(
        MinecraftClient client,
        PlannerPort planner,
        BlockPos dropBlock
    ) {
        return findPlannerReachablePickupStance(
            client,
            planner,
            Vec3d.ofCenter(dropBlock),
            dropBlock,
            1,
            2,
            1,
            false
        );
    }

    /** Route to the current server-synchronized item-entity position. Items can
     * fall several blocks below the block that produced them, so this search is
     * intentionally centered on the live entity rather than the old block. */
    public static Optional<BlockPos> findPlannerReachablePickupStance(
        MinecraftClient client,
        PlannerPort planner,
        Vec3d dropPosition
    ) {
        return findPlannerReachablePickupStance(client, planner, dropPosition, false);
    }

    /** A widened recovery search used only after the ordinary pickup route has
     * failed to collect the live item for a few seconds. Route probes may
     * include safe block excavation, but the final stance must still intersect
     * the item's actual pickup neighborhood. */
    public static Optional<BlockPos> findPlannerReachablePickupStance(
        MinecraftClient client,
        PlannerPort planner,
        Vec3d dropPosition,
        boolean recovery
    ) {
        BlockPos origin = BlockPos.ofFloored(dropPosition);
        return recovery
            ? findPlannerReachablePickupStance(client, planner, dropPosition, origin, 4, 12, 4, true)
            : findPlannerReachablePickupStance(client, planner, dropPosition, origin, 2, 6, 2, false);
    }

    /** Terrain-only fallback for a drop whose item entity has not appeared or
     * merged into another stack. It follows gravity downward from the original
     * block and still requires A* to prove the collection stance. */
    public static Optional<BlockPos> findPlannerReachableFallenDropStance(
        MinecraftClient client,
        PlannerPort planner,
        BlockPos originalBlock,
        int maximumFall
    ) {
        return findPlannerReachablePickupStance(
            client,
            planner,
            Vec3d.ofCenter(originalBlock),
            originalBlock,
            2,
            Math.max(2, maximumFall),
            1,
            false
        );
    }

    private static Optional<BlockPos> findPlannerReachablePickupStance(
        MinecraftClient client,
        PlannerPort planner,
        Vec3d dropPosition,
        BlockPos origin,
        int horizontalRadius,
        int maximumDown,
        int maximumUp,
        boolean recovery
    ) {
        if (client.player == null || client.world == null) return Optional.empty();
        BlockPos itemVoxel = BlockPos.ofFloored(dropPosition);
        List<BlockPos> candidates = new ArrayList<>();
        for (BlockPos feet : pickupCandidateFeet(origin, horizontalRadius, maximumDown, maximumUp)) {
            if (!itemWithinPickupReach(dropPosition, feet)) continue;
            if (isStandable(client, feet)
                || client.world.getFluidState(feet).isIn(FluidTags.WATER)
                    && client.world.getBlockState(feet).getCollisionShape(client.world, feet).isEmpty()
                    && dropPosition.y <= feet.getY() + 1.0
                || recovery && isClearablePickupStance(client, feet, itemVoxel)) {
                candidates.add(feet);
            }
        }
        candidates.sort(Comparator
            .comparingDouble((BlockPos feet) -> Vec3d.ofBottomCenter(feet).squaredDistanceTo(dropPosition))
            .thenComparingDouble(feet -> client.player.squaredDistanceTo(Vec3d.ofBottomCenter(feet))));
        // The item voxel must remain intact even if A* excavates an adjacent
        // head/feet cell. Keep the same protection when executing the route.
        return planner.findReachableGoalPreserving(client, candidates, Set.of(itemVoxel));
    }

    static boolean itemWithinPickupReach(Vec3d itemPosition, BlockPos playerFeet) {
        Vec3d center = Vec3d.ofBottomCenter(playerFeet);
        Box playerBox = new Box(
            center.x - 0.30,
            center.y,
            center.z - 0.30,
            center.x + 0.30,
            center.y + 1.80,
            center.z + 0.30
        );
        return playerBox.expand(1.0, 0.5, 1.0).contains(itemPosition);
    }

    private static boolean isClearablePickupStance(MinecraftClient client, BlockPos feet, BlockPos itemVoxel) {
        if (!client.world.isChunkLoaded(feet) || !client.world.isChunkLoaded(feet.up())
            || !client.world.isChunkLoaded(feet.down())) return false;
        BlockState ground = client.world.getBlockState(feet.down());
        BlockState body = client.world.getBlockState(feet);
        BlockState head = client.world.getBlockState(feet.up());
        boolean supported = ground.getFluidState().isEmpty()
            && !ground.getCollisionShape(client.world, feet.down()).isEmpty();
        boolean dry = body.getFluidState().isEmpty() && head.getFluidState().isEmpty();
        boolean bodyBlocked = !body.getCollisionShape(client.world, feet).isEmpty();
        boolean headBlocked = !head.getCollisionShape(client.world, feet.up()).isEmpty();
        return pickupRecoveryEndpointAllowed(
            supported, dry, bodyBlocked, headBlocked,
            (bodyBlocked && feet.equals(itemVoxel)) || (headBlocked && feet.up().equals(itemVoxel))
        );
    }

    static boolean pickupRecoveryEndpointAllowed(
        boolean supported, boolean dry, boolean bodyBlocked, boolean headBlocked, boolean wouldBreakItemVoxel
    ) {
        // A* decides whether the one or two obstructions are actually safe to
        // break. The goal filter checks only endpoint invariants that digging
        // cannot fix: dry solid support and preservation of the live item cell.
        return supported && dry && !wouldBreakItemVoxel && (bodyBlocked || headBlocked);
    }

    static List<BlockPos> pickupCandidateFeet(
        BlockPos origin,
        int horizontalRadius,
        int maximumDown,
        int maximumUp
    ) {
        List<BlockPos> result = new ArrayList<>();
        for (int dy = -maximumDown; dy <= maximumUp; dy++) {
            for (int dx = -horizontalRadius; dx <= horizontalRadius; dx++) {
                for (int dz = -horizontalRadius; dz <= horizontalRadius; dz++) {
                    result.add(origin.add(dx, dy, dz).toImmutable());
                }
            }
        }
        return List.copyOf(result);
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
            if (stance.isEmpty() && fluidHandling == RaycastContext.FluidHandling.NONE) {
                stance = findSafelyClearableAcquisitionStance(
                    client,
                    candidate.pos(),
                    Vec3d.ofCenter(candidate.pos()),
                    null,
                    forbidTargetFeet ? candidate.pos() : null,
                    Set.of()
                );
            }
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

    static Stream<BlockPos> candidateStances(BlockPos target) {
        Stream.Builder<BlockPos> candidates = Stream.builder();
        // A placement into target.up() clicks the supporting block at target.
        // The demonstrated player feet can therefore be two blocks above the
        // raycast target (support Y + 2), as in portal Action 1.
        for (int dy = -4; dy <= 2; dy++) {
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

    private static boolean isBreathableMiningStance(MinecraftClient client, BlockPos feet) {
        BlockState feetState = client.world.getBlockState(feet);
        BlockState headState = client.world.getBlockState(feet.up());
        BlockPos groundPos = feet.down();
        BlockState groundState = client.world.getBlockState(groundPos);
        boolean submerged = feetState.getFluidState().isIn(FluidTags.WATER)
            && headState.getFluidState().isIn(FluidTags.WATER);
        return !submerged
            && feetState.getCollisionShape(client.world, feet).isEmpty()
            && headState.getCollisionShape(client.world, feet.up()).isEmpty()
            && !headState.getFluidState().isIn(FluidTags.LAVA)
            && !groundState.getCollisionShape(client.world, groundPos).isEmpty();
    }

    private static boolean isSwimmingMiningStance(MinecraftClient client, BlockPos feet) {
        BlockState feetState = client.world.getBlockState(feet);
        BlockPos groundPos = feet.down();
        BlockState groundState = client.world.getBlockState(groundPos);
        return feetState.getCollisionShape(client.world, feet).isEmpty()
            && feetState.getFluidState().isIn(FluidTags.WATER)
            && !groundState.getCollisionShape(client.world, groundPos).isEmpty();
    }

    private static boolean isResourceNavigableStance(MinecraftClient client, BlockPos feet) {
        return isBreathableMiningStance(client, feet) || isSwimmingMiningStance(client, feet);
    }

    /** Match the pose used by interaction execution, including crouched edge placement. */
    public static double interactionEyeHeight(MinecraftClient client) {
        return client.player.getEyeHeight(client.player.isSneaking() || client.player.getPose() == net.minecraft.entity.EntityPose.CROUCHING
            ? net.minecraft.entity.EntityPose.CROUCHING : net.minecraft.entity.EntityPose.STANDING);
    }

    private static Vec3d stanceEye(MinecraftClient client, BlockPos feet) {
        return Vec3d.ofBottomCenter(feet).add(0.0, interactionEyeHeight(client), 0.0);
    }

    private static Vec3d swimmingStanceEye(BlockPos feet) {
        // A swimming player's eyes sit inside the lower voxel. Using this
        // conservative height prevents planning a ray that only works while standing.
        return Vec3d.ofBottomCenter(feet).add(0.0, 0.40, 0.0);
    }

    private static List<Vec3d> acquisitionAimPoints(
        BlockPos target,
        Vec3d eye,
        Vec3d preferredAimPoint,
        Direction expectedFace
    ) {
        LinkedHashSet<Vec3d> points = new LinkedHashSet<>();
        if (preferredAimPoint != null) points.add(preferredAimPoint);
        if (expectedFace == null) points.add(Vec3d.ofCenter(target));
        List<Direction> faces = expectedFace == null
            ? new ArrayList<>(List.of(Direction.values()))
            : new ArrayList<>(List.of(expectedFace));
        faces.sort(Comparator.comparingDouble(face -> facePoint(target, face, 0.0, 0.0).squaredDistanceTo(eye)));
        for (Direction face : faces) {
            points.add(facePoint(target, face, 0.0, 0.0));
            points.add(facePoint(target, face, 0.22, 0.0));
            points.add(facePoint(target, face, -0.22, 0.0));
            points.add(facePoint(target, face, 0.0, 0.22));
            points.add(facePoint(target, face, 0.0, -0.22));
        }
        return List.copyOf(points);
    }

    private static Vec3d facePoint(BlockPos target, Direction face, double tangentA, double tangentB) {
        Vec3d center = Vec3d.ofCenter(target).add(
            face.getOffsetX() * 0.499,
            face.getOffsetY() * 0.499,
            face.getOffsetZ() * 0.499
        );
        return switch (face.getAxis()) {
            case X -> center.add(0.0, tangentA, tangentB);
            case Y -> center.add(tangentA, 0.0, tangentB);
            case Z -> center.add(tangentA, tangentB, 0.0);
        };
    }

    private static boolean raycastHitsRobustly(
        MinecraftClient client,
        InteractionStance stance,
        RaycastContext.FluidHandling fluidHandling,
        Direction expectedFace
    ) {
        return raycastHitsRobustly(
            client,
            stanceEye(client, stance.feet()),
            stance.raycastTarget(),
            stance.aimPoint(),
            fluidHandling,
            expectedFace
        );
    }

    private static boolean raycastHitsRobustly(
        MinecraftClient client,
        Vec3d centerEye,
        BlockPos raycastTarget,
        Vec3d aimPoint,
        RaycastContext.FluidHandling fluidHandling,
        Direction expectedFace
    ) {
        double[][] offsets = {
            { 0.0, 0.0 },
            { 0.14, 0.0 },
            { -0.14, 0.0 },
            { 0.0, 0.14 },
            { 0.0, -0.14 },
        };
        int matches = 0;
        for (int index = 0; index < offsets.length; index++) {
            Vec3d eye = centerEye.add(offsets[index][0], 0.0, offsets[index][1]);
            boolean hit = raycastHits(
                client,
                eye,
                aimPoint,
                raycastTarget,
                fluidHandling,
                expectedFace
            );
            if (index == 0 && !hit) return false;
            if (hit) matches++;
        }
        return matches >= 4;
    }

    private static boolean raycastHits(
        MinecraftClient client,
        Vec3d eye,
        Vec3d aimPoint,
        BlockPos target,
        RaycastContext.FluidHandling fluidHandling,
        Direction expectedFace
    ) {
        BlockHitResult hit = client.world.raycast(new RaycastContext(
            eye,
            aimPoint,
            RaycastContext.ShapeType.OUTLINE,
            fluidHandling,
            client.player
        ));
        return hit.getType() == HitResult.Type.BLOCK
            && hit.getBlockPos().equals(target)
            && (expectedFace == null || hit.getSide() == expectedFace);
    }

    public record InteractionTarget(BlockPos block, InteractionStance stance) {
    }

    public record SourceFluidSearchResult(
        List<InteractionTarget> candidates,
        List<FluidCandidateEvaluation> evaluations,
        int scannedBlocks,
        int matchingFluidBlocks,
        int sourceBlocks,
        int rawRetained,
        Map<BlockPos, FluidCandidateDetails> details
    ) {
    }

    public record FluidCandidateDetails(
        int upstreamTraceSteps,
        List<BlockPos> rayObstructions,
        double rayDistance
    ) {
        public FluidCandidateDetails {
            rayObstructions = List.copyOf(rayObstructions);
        }
    }

    public record FluidCandidateEvaluation(
        BlockPos coord,
        double score,
        boolean source,
        String outcome,
        BlockPos stanceFeet
    ) {
    }

    private record ScoredBlock(BlockPos pos, double score) {
    }

    private record ScoredFluid(BlockPos pos, double score, int traceSteps) {
    }

    private record TraceNode(BlockPos pos, int steps) {
    }

    private record UpstreamNeighbor(BlockPos pos, double score) {
    }

    public record VisibleWaterLead(
        BlockPos pos,
        boolean source,
        int level,
        boolean falling,
        Vec3d aimPoint,
        double distance
    ) {
    }

    public record WaterObservation(List<VisibleWaterLead> leads, int scannedBlocks, int exposedWaterBlocks) {
        public WaterObservation {
            leads = List.copyOf(leads);
        }
    }

    public record UpstreamWaterTrace(
        BlockPos seed,
        List<BlockPos> breadcrumbs,
        List<BlockPos> sources,
        int expanded,
        String result
    ) {
        public UpstreamWaterTrace {
            breadcrumbs = List.copyOf(breadcrumbs);
            sources = List.copyOf(sources);
        }

        public BlockPos frontier() {
            return breadcrumbs.isEmpty() ? seed : breadcrumbs.getLast();
        }
    }

    public record WaterApproach(
        InteractionStance stance,
        List<BlockPos> blockers,
        double rayDistance,
        boolean wet
    ) {
        public WaterApproach {
            blockers = List.copyOf(blockers);
        }
    }

    private record WaterInteractionApproach(
        InteractionStance stance,
        List<BlockPos> blockers,
        double rayDistance
    ) {
        private WaterInteractionApproach {
            blockers = List.copyOf(blockers);
        }
    }

    public record InteractionStance(BlockPos feet, BlockPos raycastTarget, Vec3d aimPoint) {
        public InteractionStance(BlockPos feet, Vec3d aimPoint) {
            this(feet, BlockPos.ofFloored(aimPoint), aimPoint);
        }
    }

    public record LocalInteractionPose(Vec3d position, Vec3d aimPoint) {
    }

    public enum ResourceStanceKind {
        NON_SUBMERGED,
        SUBMERGED_SWIM
    }

    public record ResourceInteractionApproach(
        InteractionStance stance,
        List<BlockPos> blockers,
        ResourceStanceKind kind,
        double rayDistance
    ) {
        public ResourceInteractionApproach {
            blockers = List.copyOf(blockers);
        }

        public boolean submerged() {
            return kind == ResourceStanceKind.SUBMERGED_SWIM;
        }
    }

    public record ExcavationApproach(
        InteractionStance stance,
        PlannerPort.RouteProbe probe,
        Set<BlockPos> preservedTargets
    ) {
        public ExcavationApproach {
            preservedTargets = Set.copyOf(preservedTargets);
        }
    }
}
