package com.wavy.andynative.concept;

import java.util.Comparator;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/**
 * Pure semantic boundary for the starter-pack stone worksite. It deliberately
 * knows nothing about A*: callers provide a bounded local observation and this
 * class explains whether it contains useful exposed stone or a viable probe.
 */
public final class StarterStoneConcept {
    private static final Set<String> OVERBURDEN = Set.of(
        "grass_block", "dirt", "coarse_dirt", "rooted_dirt", "podzol",
        "mycelium", "mud", "clay", "sand", "red_sand", "gravel",
        "snow", "snow_block"
    );
    private static final Set<String> GEOLOGY_CUES = Set.of(
        "andesite", "granite", "diorite", "tuff", "calcite",
        "coal_ore", "copper_ore", "iron_ore"
    );

    private StarterStoneConcept() {
    }

    public enum Status {
        SATISFIED,
        UNSATISFIED,
        UNKNOWN
    }

    public enum Situation {
        AT_WORKSITE,
        STONE_VISIBLE,
        GEOLOGY_CUE_VISIBLE,
        SURFACE_OVERBURDEN,
        UNSAFE_COLUMN,
        INSUFFICIENT_OBSERVATION
    }

    public enum MaterialRole {
        STONE,
        OVERBURDEN,
        GEOLOGY_CUE,
        HAZARD,
        OTHER
    }

    public record Observation(
        BlockPos position,
        String block,
        boolean exposed,
        boolean fluid,
        boolean safeToBreak
    ) {
        public Observation {
            position = position.toImmutable();
            block = normalize(block);
        }
    }

    public record Assessment(
        Status status,
        Situation situation,
        List<BlockPos> stoneTargets,
        BlockPos probeTarget,
        List<String> evidence,
        List<String> blockers
    ) {
        public Assessment {
            stoneTargets = List.copyOf(stoneTargets);
            evidence = List.copyOf(evidence);
            blockers = List.copyOf(blockers);
        }
    }

    /**
     * A target is "reached" only when the BODY has separately grounded a
     * current interaction stance for it. Merely seeing stone is not success.
     */
    public static Assessment assess(
        BlockPos feet,
        List<Observation> observations,
        Set<BlockPos> reachedTargets
    ) {
        List<Observation> exposedStone = observations.stream()
            .filter(value -> role(value.block(), value.fluid()) == MaterialRole.STONE)
            .filter(Observation::exposed)
            .sorted(Comparator
                .comparingDouble((Observation value) -> squaredDistance(feet, value.position()))
                .thenComparingInt(value -> value.position().getY()))
            .toList();
        List<BlockPos> stoneTargets = exposedStone.stream()
            .map(Observation::position)
            .toList();
        for (BlockPos target : stoneTargets) {
            if (reachedTargets.contains(target)) {
                return new Assessment(
                    Status.SATISFIED,
                    Situation.AT_WORKSITE,
                    stoneTargets,
                    null,
                    List.of("actual exposed stone has a grounded current working stance"),
                    List.of()
                );
            }
        }
        if (!stoneTargets.isEmpty()) {
            return new Assessment(
                Status.UNSATISFIED,
                Situation.STONE_VISIBLE,
                stoneTargets,
                null,
                List.of("actual stone is exposed inside the bounded local field"),
                List.of("no grounded current working stance yet")
            );
        }

        BlockPos belowFeet = feet.down();
        Observation below = observations.stream()
            .filter(value -> value.position().equals(belowFeet))
            .findFirst()
            .orElse(null);
        if (below == null) {
            return new Assessment(
                Status.UNKNOWN,
                Situation.INSUFFICIENT_OBSERVATION,
                List.of(),
                null,
                List.of(),
                List.of("support-column observation is missing")
            );
        }
        MaterialRole belowRole = role(below.block(), below.fluid());
        if (!below.safeToBreak() || belowRole == MaterialRole.HAZARD) {
            return new Assessment(
                Status.UNSATISFIED,
                Situation.UNSAFE_COLUMN,
                List.of(),
                null,
                List.of("current support column was evaluated"),
                List.of("the next support block is unsafe to excavate")
            );
        }
        if (belowRole == MaterialRole.OVERBURDEN) {
            return new Assessment(
                Status.UNSATISFIED,
                Situation.SURFACE_OVERBURDEN,
                List.of(),
                belowFeet,
                List.of("ordinary surface overburden is above the expected stone-bearing region"),
                List.of()
            );
        }
        if (belowRole == MaterialRole.GEOLOGY_CUE) {
            return new Assessment(
                Status.UNSATISFIED,
                Situation.GEOLOGY_CUE_VISIBLE,
                List.of(),
                belowFeet,
                List.of("a base-stone inclusion indicates the local stone-bearing region"),
                List.of("actual stone has not yet been exposed")
            );
        }
        return new Assessment(
            Status.UNKNOWN,
            Situation.INSUFFICIENT_OBSERVATION,
            List.of(),
            null,
            List.of("no actual exposed stone exists in the bounded local field"),
            List.of("the support material has no starter-stone policy")
        );
    }

    public static MaterialRole role(String identifier, boolean fluid) {
        String block = normalize(identifier);
        if (fluid || "water".equals(block) || "lava".equals(block)) return MaterialRole.HAZARD;
        if ("stone".equals(block)) return MaterialRole.STONE;
        if (OVERBURDEN.contains(block)) return MaterialRole.OVERBURDEN;
        if (GEOLOGY_CUES.contains(block)
            || (block.endsWith("_ore") && !block.startsWith("deepslate_"))) {
            return MaterialRole.GEOLOGY_CUE;
        }
        return MaterialRole.OTHER;
    }

    public static boolean isProbeMaterial(String identifier, boolean fluid) {
        MaterialRole role = role(identifier, fluid);
        return role == MaterialRole.OVERBURDEN || role == MaterialRole.GEOLOGY_CUE;
    }

    private static String normalize(String identifier) {
        String value = identifier == null ? "" : identifier;
        int separator = value.indexOf(':');
        return separator < 0 ? value : value.substring(separator + 1);
    }

    private static double squaredDistance(BlockPos left, BlockPos right) {
        double dx = left.getX() - right.getX();
        double dy = left.getY() - right.getY();
        double dz = left.getZ() - right.getZ();
        return dx * dx + dy * dy + dz * dz;
    }
}
