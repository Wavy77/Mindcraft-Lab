package com.wavy.andynative.task;

import com.wavy.andynative.planner.PrimitivePathPlanner;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/**
 * Cheap first-pass resource planning. Each candidate is a broad RUN endpoint
 * followed by at most one categorical local action. Voxel A* is deliberately
 * left to the selected broad endpoint and to one adjacent local step at a
 * time; this class never expands the full underground volume.
 */
final class ResourceApproachPlanner {
    private static final int INTERACTION_TAXICAB_ALLOWANCE = 3;

    private ResourceApproachPlanner() {}

    enum Mode {
        DIRECT,
        UPPER_ENTRY
    }

    record Candidate<P>(
        String key,
        BlockPos target,
        BlockPos marker,
        Mode mode,
        PrimitivePathPlanner.Skill localSkill,
        int localUnits,
        P payload,
        long estimatedCostTenths
    ) {
        Candidate {
            if (key == null || key.isBlank()) throw new IllegalArgumentException("key is required");
            target = Objects.requireNonNull(target, "target").toImmutable();
            marker = Objects.requireNonNull(marker, "marker").toImmutable();
            mode = Objects.requireNonNull(mode, "mode");
            if ((localSkill == null) != (localUnits == 0)) {
                throw new IllegalArgumentException("local skill and units must either both be absent or present");
            }
            if (localUnits < 0) throw new IllegalArgumentException("local units cannot be negative");
        }

        boolean requiresLocalWork() {
            return localSkill != null;
        }
    }

    record LocalMacro(PrimitivePathPlanner.Skill skill, int units) {
        LocalMacro {
            skill = Objects.requireNonNull(skill, "skill");
            if (units <= 0) throw new IllegalArgumentException("units must be positive");
        }

        long costTenths() {
            return Math.multiplyExact((long) skill.unitCostTenths(), units);
        }
    }

    static <P> Candidate<P> direct(
        String key,
        BlockPos start,
        BlockPos target,
        BlockPos stance,
        P payload
    ) {
        return new Candidate<>(key, target, stance, Mode.DIRECT, null, 0, payload,
            PrimitivePathPlanner.estimateTravelCostTenths(start, stance));
    }

    static <P> Candidate<P> upperEntry(
        String key,
        BlockPos start,
        BlockPos target,
        BlockPos marker,
        P payload
    ) {
        LocalMacro local = localMacro(marker, target);
        long estimate = Math.addExact(
            estimateSurfaceRunCostTenths(start, marker),
            local.costTenths()
        );
        return new Candidate<>(key, target, marker, Mode.UPPER_ENTRY,
            local.skill(), local.units(), payload, estimate);
    }

    static long estimateSurfaceRunCostTenths(BlockPos start, BlockPos marker) {
        long distance = Math.abs((long) start.getX() - marker.getX())
            + Math.abs((long) start.getY() - marker.getY())
            + Math.abs((long) start.getZ() - marker.getZ());
        return Math.multiplyExact(distance, PrimitivePathPlanner.Skill.RUN.unitCostTenths());
    }

    static LocalMacro localMacro(BlockPos marker, BlockPos target) {
        int dx = target.getX() - marker.getX();
        int dy = target.getY() - marker.getY();
        int dz = target.getZ() - marker.getZ();
        int horizontal = Math.abs(dx) + Math.abs(dz);
        int taxicab = horizontal + Math.abs(dy);
        int units = Math.max(1, taxicab - INTERACTION_TAXICAB_ALLOWANCE);
        PrimitivePathPlanner.Skill skill;
        if (dy < 0) {
            skill = horizontal == 0
                ? PrimitivePathPlanner.Skill.DIG_DOWN
                : PrimitivePathPlanner.Skill.DIG_STAIR_DOWN;
        } else if (dy > 0) {
            skill = horizontal == 0
                ? PrimitivePathPlanner.Skill.DIG_UP
                : PrimitivePathPlanner.Skill.DIG_STAIR_UP;
        } else if (dx != 0 && dz != 0) {
            skill = PrimitivePathPlanner.Skill.DIG_45_SIDE;
        } else {
            skill = PrimitivePathPlanner.Skill.DIG_SIDE;
        }
        return new LocalMacro(skill, units);
    }

    static <P> List<Candidate<P>> rank(Collection<Candidate<P>> candidates, int limit) {
        return rank(candidates, limit, Candidate::estimatedCostTenths);
    }

    static <P> List<Candidate<P>> rank(Collection<Candidate<P>> candidates, int limit,
        java.util.function.ToLongFunction<Candidate<P>> score) {
        if (candidates == null || candidates.isEmpty() || limit <= 0) return List.of();
        Set<String> keys = new HashSet<>();
        List<Candidate<P>> ranked = new ArrayList<>();
        for (Candidate<P> candidate : candidates) {
            if (!keys.add(candidate.key())) continue;
            ranked.add(candidate);
        }
        ranked.sort(Comparator
            .comparingLong(score)
            .thenComparing(candidate -> candidate.mode() == Mode.DIRECT ? 0 : 1)
            .thenComparingInt(candidate -> candidate.marker().getX())
            .thenComparingInt(candidate -> candidate.marker().getY())
            .thenComparingInt(candidate -> candidate.marker().getZ())
            .thenComparing(Candidate::key));
        return List.copyOf(ranked.subList(0, Math.min(limit, ranked.size())));
    }
}
