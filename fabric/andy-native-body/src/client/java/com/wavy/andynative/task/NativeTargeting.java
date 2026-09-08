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
    private static final Set<String> SAFE_RAY_PLANTS = Set.of(
        "short_grass", "tall_grass", "fern", "large_fern", "dead_bush",
        "vine", "glow_lichen", "snow"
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

    public static Optional<InteractionStance> findInteractionStance(MinecraftClient client, BlockPos target) {
        return findAcquisitionStance(client, target, null, null, null, Set.of());
    }

    /** Gravel mining may use a swimming one-block stance, but only after every
     * breathable stance with a valid first-hit ray has been considered. */
    public static Optional<GravelInteractionApproach> findGravelInteractionApproach(
        MinecraftClient client,
        BlockPos target
    ) {
        if (client.player == null || client.world == null) return Optional.empty();
        List<GravelInteractionApproach> approaches = new ArrayList<>();
        candidateStances(target).forEach(feet -> {
            GravelStanceKind kind;
            Vec3d eye;
            if (isBreathableMiningStance(client, feet)) {
                kind = GravelStanceKind.NON_SUBMERGED;
                eye = stanceEye(client, feet);
            } else if (isSwimmingMiningStance(client, feet)) {
                kind = GravelStanceKind.SUBMERGED_SWIM;
                eye = swimmingStanceEye(feet);
            } else {
                return;
            }
            for (Vec3d aim : acquisitionAimPoints(target, eye, null, null)) {
                if (eye.distanceTo(aim) > interactionDistance(client)) continue;
                if (!raycastHitsRobustly(
                    client,
                    eye,
                    target,
                    aim,
                    RaycastContext.FluidHandling.NONE,
                    null
                )) continue;
                approaches.add(new GravelInteractionApproach(
                    new InteractionStance(feet.toImmutable(), target.toImmutable(), aim),
                    kind,
                    eye.distanceTo(aim)
                ));
                break;
            }
        });
        return approaches.stream().min(Comparator
            .comparing((GravelInteractionApproach value) -> value.kind() == GravelStanceKind.SUBMERGED_SWIM)
            .thenComparingDouble(value -> client.player.squaredDistanceTo(
                Vec3d.ofBottomCenter(value.stance().feet())
            ))
            .thenComparingDouble(GravelInteractionApproach::rayDistance));
    }

    /** Reuses the gravel rules when replay must reacquire a preselected wet viewpoint. */
    public static Optional<InteractionStance> findGravelInteractionStance(
        MinecraftClient client,
        BlockPos target,
        BlockPos preferredFeet,
        Set<BlockPos> excludedFeet
    ) {
        return findWaterCapableInteractionStance(
            client,
            target,
            preferredFeet,
            null,
            null,
            excludedFeet
        );
    }

    public static Optional<InteractionStance> findWaterCapableInteractionStance(
        MinecraftClient client,
        BlockPos target,
        BlockPos preferredFeet,
        Vec3d preferredAim,
        Direction expectedFace,
        Set<BlockPos> excludedFeet
    ) {
        Optional<GravelInteractionApproach> preferred = findGravelInteractionApproachAt(
            client,
            target,
            preferredFeet,
            preferredAim,
            expectedFace
        );
        if (preferred.isPresent() && !excludedFeet.contains(preferredFeet)) {
            return preferred.map(GravelInteractionApproach::stance);
        }
        return candidateStances(target)
            .filter(feet -> !excludedFeet.contains(feet))
            .map(feet -> findGravelInteractionApproachAt(
                client,
                target,
                feet,
                preferredAim,
                expectedFace
            ).orElse(null))
            .filter(java.util.Objects::nonNull)
            .sorted(Comparator
                .comparing((GravelInteractionApproach value) -> value.kind() == GravelStanceKind.SUBMERGED_SWIM)
                .thenComparingDouble(value -> client.player.squaredDistanceTo(
                    Vec3d.ofBottomCenter(value.stance().feet())
                )))
            .map(GravelInteractionApproach::stance)
            .findFirst();
    }

    private static Optional<GravelInteractionApproach> findGravelInteractionApproachAt(
        MinecraftClient client,
        BlockPos target,
        BlockPos feet
    ) {
        return findGravelInteractionApproachAt(client, target, feet, null, null);
    }

    private static Optional<GravelInteractionApproach> findGravelInteractionApproachAt(
        MinecraftClient client,
        BlockPos target,
        BlockPos feet,
        Vec3d preferredAim,
        Direction expectedFace
    ) {
        if (client.player == null || client.world == null || feet == null) return Optional.empty();
        GravelStanceKind kind;
        Vec3d eye;
        if (isBreathableMiningStance(client, feet)) {
            kind = GravelStanceKind.NON_SUBMERGED;
            eye = stanceEye(client, feet);
        } else if (isSwimmingMiningStance(client, feet)) {
            kind = GravelStanceKind.SUBMERGED_SWIM;
            eye = swimmingStanceEye(feet);
        } else {
            return Optional.empty();
        }
        for (Vec3d aim : acquisitionAimPoints(target, eye, preferredAim, expectedFace)) {
            if (eye.distanceTo(aim) > interactionDistance(client)) continue;
            if (raycastHitsRobustly(
                client,
                eye,
                target,
                aim,
                RaycastContext.FluidHandling.NONE,
                expectedFace
            )) {
                return Optional.of(new GravelInteractionApproach(
                    new InteractionStance(feet.toImmutable(), target.toImmutable(), aim),
                    kind,
                    eye.distanceTo(aim)
                ));
            }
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
        return candidates.stream()
            .filter(feet -> !preserved.contains(feet) && !preserved.contains(feet.up()))
            .map(feet -> {
                PlannerPort.RouteProbe probe = planner.probePreserving(
                    client,
                    Vec3d.ofBottomCenter(feet),
                    preserved
                );
                InteractionStance stance = new InteractionStance(
                    feet.toImmutable(),
                    target.toImmutable(),
                    Vec3d.ofCenter(target)
                );
                return new ExcavationApproach(stance, probe, preserved);
            })
            .filter(value -> value.probe().reachable())
            .min(Comparator
                .comparingDouble((ExcavationApproach value) -> value.probe().cost())
                .thenComparingInt(value -> value.probe().expanded())
                .thenComparingDouble(value -> client.player.squaredDistanceTo(
                    Vec3d.ofBottomCenter(value.stance().feet())
                )));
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
     * before synthesizing a new viewpoint. Rotated portal logs preserve this
     * position, so replay should preserve the demonstrated interaction geometry
     * whenever the recorded feet voxel is still safe and its ray is still valid. */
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
        Direction expectedFace,
        Vec3d recordedPlayerPos,
        BlockPos recordedSupport,
        BlockPos forbiddenFeet,
        Set<BlockPos> excludedFeet,
        InteractionRayPolicy rayPolicy
    ) {
        if (client.player == null || client.world == null || recordedPlayerPos == null) {
            return Optional.empty();
        }
        BlockPos feet = recordedFeet(recordedPlayerPos, recordedSupport);
        if ((forbiddenFeet != null && feet.equals(forbiddenFeet))
            || excludedFeet.contains(feet)
            || !isStandable(client, feet)) {
            return Optional.empty();
        }
        Vec3d eye = recordedPlayerPos.add(0.0, client.player.getStandingEyeHeight(), 0.0);
        Direction aimFace = rayPolicy == InteractionRayPolicy.SOURCE_FLUID ? null : expectedFace;
        for (Vec3d candidateAim : acquisitionAimPoints(
            raycastTarget,
            eye,
            preferredAimPoint,
            aimFace
        )) {
            if (eye.distanceTo(candidateAim) > interactionDistance(client)) continue;
            if (raycastHitsRobustly(
                client,
                eye,
                raycastTarget,
                candidateAim,
                rayPolicy.fluidHandling(),
                expectedFace
            )) {
                return Optional.of(new InteractionStance(
                    feet.toImmutable(),
                    raycastTarget.toImmutable(),
                    candidateAim
                ));
            }
        }
        return Optional.empty();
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

    /** Returns the first currently aimed block that may safely be removed to
     * expose {@code target}. This deliberately excludes utility blocks, block
     * entities, fluids, unbreakable blocks, and tool-required blocks for which
     * Andy has no suitable tool. */
    public static Optional<BlockPos> currentSafeInteractionObstruction(
        MinecraftClient client,
        BlockPos target,
        Vec3d intendedAim
    ) {
        if (client.player == null || client.world == null || target == null) return Optional.empty();
        if (client.crosshairTarget instanceof BlockHitResult hit
            && !hit.getBlockPos().equals(target)) {
            BlockPos obstruction = hit.getBlockPos();
            BlockState state = client.world.getBlockState(obstruction);
            if (isSafeNaturalRayBlock(client, obstruction, state)) {
                return Optional.of(obstruction.toImmutable());
            }
        }
        List<BlockPos> sampled = safeRayObstructions(
            client,
            client.player.getEyePos(),
            intendedAim,
            target
        );
        return sampled == null || sampled.isEmpty()
            ? Optional.empty()
            : Optional.of(sampled.getFirst());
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
                    List<BlockPos> blockers = safeRayObstructions(client, eye, aim, target);
                    if (blockers == null) continue;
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

    /** Retains several local source/viewpoint combinations for joint route and
     * ray evaluation. No source is rejected because its first viewpoint fails. */
    public static List<WaterApproach> findWaterInteractionApproaches(
        MinecraftClient client,
        BlockPos source,
        int limit
    ) {
        if (client.player == null || client.world == null || source == null || limit < 1) return List.of();
        int horizontalRadius = stanceHorizontalRadius(interactionDistance(client));
        LinkedHashSet<BlockPos> feetPositions = new LinkedHashSet<>();
        feetPositions.add(client.player.getBlockPos().toImmutable());
        waterCandidateStances(source, horizontalRadius)
            .filter(feet -> isWaterNavigableStance(client, feet))
            .sorted(Comparator.comparingDouble(feet ->
                client.player.squaredDistanceTo(Vec3d.ofBottomCenter(feet))))
            .limit(96)
            .forEach(feet -> feetPositions.add(feet.toImmutable()));
        List<WaterApproach> approaches = new ArrayList<>();
        for (BlockPos feet : feetPositions) {
            Vec3d eye = feet.equals(client.player.getBlockPos())
                ? client.player.getEyePos()
                : stanceEye(client, feet);
            WaterApproach bestAtFeet = null;
            for (Vec3d aim : acquisitionAimPoints(source, eye, Vec3d.ofCenter(source), null)) {
                double rayDistance = eye.distanceTo(aim);
                if (rayDistance > interactionDistance(client)) continue;
                List<BlockPos> blockers = safeRayObstructions(client, eye, aim, source);
                if (blockers == null) continue;
                if (blockers.isEmpty() && !raycastDirectionHitsSourceFluid(
                    client,
                    eye,
                    aim,
                    source
                )) continue;
                WaterApproach candidate = new WaterApproach(
                    new InteractionStance(feet, source, aim),
                    blockers,
                    rayDistance,
                    client.world.getFluidState(feet).isIn(FluidTags.WATER)
                );
                if (bestAtFeet == null || compareWaterApproaches(candidate, bestAtFeet) < 0) {
                    bestAtFeet = candidate;
                }
            }
            if (bestAtFeet != null) approaches.add(bestAtFeet);
        }
        approaches.sort(Comparator
            .comparing((WaterApproach value) -> value.wet())
            .thenComparingInt(value -> value.blockers().size())
            .thenComparingDouble(value -> client.player.squaredDistanceTo(
                Vec3d.ofBottomCenter(value.stance().feet())))
            .thenComparingDouble(WaterApproach::rayDistance));
        return List.copyOf(approaches.subList(0, Math.min(limit, approaches.size())));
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
                    if (!isWaterNavigableStance(client, feet)) continue;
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

    private static boolean isWaterNavigableStance(MinecraftClient client, BlockPos feet) {
        BlockState feetState = client.world.getBlockState(feet);
        BlockState headState = client.world.getBlockState(feet.up());
        if (!feetState.getCollisionShape(client.world, feet).isEmpty()
            || !headState.getCollisionShape(client.world, feet.up()).isEmpty()) return false;
        var feetFluid = client.world.getFluidState(feet);
        return feetFluid.isIn(FluidTags.WATER) || isStandable(client, feet);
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

    private static int compareWaterApproaches(WaterApproach left, WaterApproach right) {
        int blockers = Integer.compare(left.blockers().size(), right.blockers().size());
        if (blockers != 0) return blockers;
        return Double.compare(left.rayDistance(), right.rayDistance());
    }

    private static Stream<BlockPos> waterCandidateStances(BlockPos target, int horizontalRadius) {
        Stream.Builder<BlockPos> candidates = Stream.builder();
        for (int dy = -4; dy <= 2; dy++) {
            for (int dx = -horizontalRadius; dx <= horizontalRadius; dx++) {
                for (int dz = -horizontalRadius; dz <= horizontalRadius; dz++) {
                    if (dx == 0 && dz == 0) continue;
                    candidates.add(target.add(dx, dy, dz));
                }
            }
        }
        return candidates.build();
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
        boolean natural = SAFE_RAY_PLANTS.contains(path)
            || state.isIn(BlockTags.PICKAXE_MINEABLE)
            || state.isIn(BlockTags.SHOVEL_MINEABLE)
            || state.isIn(BlockTags.AXE_MINEABLE)
            || state.isIn(BlockTags.LOGS)
            || state.isIn(BlockTags.LEAVES);
        if (!natural) return false;
        if (!state.isToolRequired()) return true;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            var stack = client.player.getInventory().getStack(slot);
            if (!stack.isEmpty() && stack.isSuitableFor(state)) return true;
        }
        return false;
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
        List<BlockPos> candidates = new ArrayList<>();
        for (BlockPos feet : pickupCandidateFeet(origin, horizontalRadius, maximumDown, maximumUp)) {
            if (itemWithinPickupReach(dropPosition, feet) && (recovery || isStandable(client, feet))) {
                candidates.add(feet);
            }
        }
        candidates.sort(Comparator
            .comparingDouble((BlockPos feet) -> Vec3d.ofBottomCenter(feet).squaredDistanceTo(dropPosition))
            .thenComparingDouble(feet -> client.player.squaredDistanceTo(Vec3d.ofBottomCenter(feet))));
        return planner.findReachableGoal(client, candidates);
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

    private static Vec3d stanceEye(MinecraftClient client, BlockPos feet) {
        return Vec3d.ofBottomCenter(feet).add(0.0, client.player.getStandingEyeHeight(), 0.0);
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

    public enum GravelStanceKind {
        NON_SUBMERGED,
        SUBMERGED_SWIM
    }

    public record GravelInteractionApproach(
        InteractionStance stance,
        GravelStanceKind kind,
        double rayDistance
    ) {
        public boolean submerged() {
            return kind == GravelStanceKind.SUBMERGED_SWIM;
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
