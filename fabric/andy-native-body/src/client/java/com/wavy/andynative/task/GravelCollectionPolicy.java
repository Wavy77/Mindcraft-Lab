package com.wavy.andynative.task;

import com.wavy.andynative.search.BlockSearch;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.util.math.BlockPos;

/** Gravel-only planning policy. It deliberately stays outside generic block search. */
public final class GravelCollectionPolicy {
    public static final int PATCHES_PER_PAGE = 10;
    public static final int LOW_YIELD_SESSION_LIMIT = 3;
    public static final int LOW_YIELD_GRAVEL_LIMIT = 2;

    private GravelCollectionPolicy() {
    }

    /** Returns only frontier entrances belonging to one lazy page of ranked patches. */
    public static List<BlockSearch.Candidate> shortlist(
        List<BlockSearch.Candidate> candidates,
        int page
    ) {
        int firstRank = Math.max(0, page) * PATCHES_PER_PAGE + 1;
        int lastRank = firstRank + PATCHES_PER_PAGE - 1;
        return candidates.stream()
            .filter(candidate -> !"false".equals(candidate.metadata().get("patch_frontier")))
            .filter(candidate -> {
                int rank = integer(candidate.metadata(), "patch_rank");
                return rank >= firstRank && rank <= lastRank;
            })
            .toList();
    }

    public static boolean hasNextPage(List<BlockSearch.Candidate> candidates, int page) {
        int lastRank = (Math.max(0, page) + 1) * PATCHES_PER_PAGE;
        return candidates.stream().anyMatch(candidate -> integer(candidate.metadata(), "patch_rank") > lastRank);
    }

    /** Leave enough air for route travel plus a fixed acquisition/collision margin. */
    public static int retreatAirThreshold(double returnDistance) {
        int travelTicks = (int) Math.ceil(Math.max(0.0, returnDistance) * 14.0);
        return Math.clamp(travelTicks + 60, 80, 260);
    }

    /** A door is warranted only after three completed, consistently poor underwater sessions. */
    public static boolean shouldUseDoor(List<Integer> recentYields) {
        if (recentYields.size() < LOW_YIELD_SESSION_LIMIT) return false;
        List<Integer> tail = recentYields.subList(
            recentYields.size() - LOW_YIELD_SESSION_LIMIT,
            recentYields.size()
        );
        return tail.stream().allMatch(value -> value <= LOW_YIELD_GRAVEL_LIMIT);
    }

    /** Selects a supported two-water-block column near the patch centre. */
    public static BlockPos selectDoorStation(WorldView world, List<BlockPos> patch) {
        if (patch.isEmpty()) return null;
        double centerX = patch.stream().mapToInt(BlockPos::getX).average().orElse(0.0);
        double centerY = patch.stream().mapToInt(BlockPos::getY).average().orElse(0.0);
        double centerZ = patch.stream().mapToInt(BlockPos::getZ).average().orElse(0.0);
        Map<BlockPos, Integer> candidates = new LinkedHashMap<>();
        for (BlockPos gravel : patch) {
            for (int dx = -3; dx <= 3; dx++) {
                for (int dy = -2; dy <= 2; dy++) {
                    for (int dz = -3; dz <= 3; dz++) {
                        BlockPos lower = gravel.add(dx, dy, dz);
                        if (!world.water(lower) || !world.water(lower.up())) continue;
                        if (!world.solidSupport(lower.down())) continue;
                        if (world.fallingGravelRisk(lower.up(2))) continue;
                        int visible = 0;
                        for (BlockPos member : patch) {
                            if (squaredDistance(lower, member) <= 36.0) visible++;
                        }
                        candidates.merge(lower.toImmutable(), visible, Math::max);
                    }
                }
            }
        }
        return candidates.entrySet().stream()
            .max(Comparator
                .comparingInt((Map.Entry<BlockPos, Integer> entry) -> entry.getValue())
                .thenComparingDouble(entry -> -centerDistance(entry.getKey(), centerX, centerY, centerZ))
                .thenComparingInt(entry -> -entry.getKey().getY()))
            .map(Map.Entry::getKey)
            .orElse(null);
    }

    private static double centerDistance(BlockPos pos, double x, double y, double z) {
        double dx = pos.getX() - x;
        double dy = pos.getY() - y;
        double dz = pos.getZ() - z;
        return dx * dx + dy * dy + dz * dz;
    }

    private static double squaredDistance(BlockPos left, BlockPos right) {
        return left.getSquaredDistance(right);
    }

    private static int integer(Map<String, String> metadata, String key) {
        try {
            return Integer.parseInt(metadata.getOrDefault(key, "0"));
        } catch (NumberFormatException ignored) {
            return 0;
        }
    }

    public interface WorldView {
        boolean water(BlockPos pos);

        boolean solidSupport(BlockPos pos);

        boolean fallingGravelRisk(BlockPos pos);
    }
}
