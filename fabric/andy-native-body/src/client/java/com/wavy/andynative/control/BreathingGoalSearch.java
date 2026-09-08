package com.wavy.andynative.control;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/**
 * Finds dry, standable air pockets that are large enough to be useful escape
 * destinations. This is deliberately world-agnostic so the quality and ranking
 * policy can be tested without a running Minecraft client.
 */
public final class BreathingGoalSearch {
    public static final int REQUIRED_VERTICAL_AIR = 4;
    public static final int REQUIRED_CONNECTED_AIR = 6;
    private static final int CONNECTED_AIR_SCORE_CAP = 24;
    private static final int[][] NEIGHBORS = {
        { 1, 0, 0 }, { -1, 0, 0 }, { 0, 1, 0 },
        { 0, -1, 0 }, { 0, 0, 1 }, { 0, 0, -1 }
    };

    private BreathingGoalSearch() {
    }

    public interface WorldView {
        boolean loaded(BlockPos pos);

        boolean air(BlockPos pos);

        boolean solidSupport(BlockPos pos);
    }

    public record Candidate(
        BlockPos feet,
        int verticalAir,
        int connectedAir,
        double directDistance,
        double score
    ) {
        public Candidate {
            feet = feet.toImmutable();
        }
    }

    public static List<Candidate> find(
        WorldView world,
        BlockPos origin,
        int horizontalRadius,
        int verticalRadius,
        int limit
    ) {
        List<Candidate> candidates = new ArrayList<>();
        int minimumY = origin.getY() - Math.max(1, verticalRadius);
        int maximumY = origin.getY() + Math.max(1, verticalRadius);
        int radius = Math.max(1, horizontalRadius);

        for (int y = minimumY; y <= maximumY; y++) {
            for (int x = origin.getX() - radius; x <= origin.getX() + radius; x++) {
                for (int z = origin.getZ() - radius; z <= origin.getZ() + radius; z++) {
                    int dx = x - origin.getX();
                    int dz = z - origin.getZ();
                    if (dx * dx + dz * dz > radius * radius) continue;
                    BlockPos feet = new BlockPos(x, y, z);
                    if (!qualityColumn(world, feet) || !world.solidSupport(feet.down())) continue;
                    int connected = connectedAir(world, feet, CONNECTED_AIR_SCORE_CAP);
                    if (connected < REQUIRED_CONNECTED_AIR) continue;
                    double distance = Math.sqrt(dx * dx + (double) (y - origin.getY()) * (y - origin.getY()) + dz * dz);
                    // Route cost makes the final choice. This score keeps the
                    // diagnostic shortlist nearest-first while mildly preferring
                    // roomier pockets and avoiding gratuitous vertical travel.
                    double score = distance
                        + Math.max(0, y - origin.getY()) * 0.08
                        - Math.min(connected, CONNECTED_AIR_SCORE_CAP) * 0.01;
                    candidates.add(new Candidate(
                        feet,
                        REQUIRED_VERTICAL_AIR,
                        connected,
                        distance,
                        score
                    ));
                }
            }
        }

        candidates.sort(Comparator
            .comparingDouble(Candidate::score)
            .thenComparingDouble(Candidate::directDistance)
            .thenComparingInt(candidate -> candidate.feet().getX())
            .thenComparingInt(candidate -> candidate.feet().getY())
            .thenComparingInt(candidate -> candidate.feet().getZ()));
        if (candidates.size() <= limit) return List.copyOf(candidates);
        return List.copyOf(candidates.subList(0, Math.max(1, limit)));
    }

    private static boolean qualityColumn(WorldView world, BlockPos feet) {
        for (int dy = 0; dy < REQUIRED_VERTICAL_AIR; dy++) {
            BlockPos cell = feet.up(dy);
            if (!world.loaded(cell) || !world.air(cell)) return false;
        }
        return true;
    }

    private static int connectedAir(WorldView world, BlockPos start, int cap) {
        ArrayDeque<BlockPos> open = new ArrayDeque<>();
        Set<BlockPos> visited = new HashSet<>();
        open.add(start.toImmutable());
        visited.add(start.toImmutable());
        int count = 0;
        while (!open.isEmpty() && count < cap) {
            BlockPos current = open.removeFirst();
            if (!world.loaded(current) || !world.air(current)) continue;
            count++;
            for (int[] offset : NEIGHBORS) {
                BlockPos next = current.add(offset[0], offset[1], offset[2]).toImmutable();
                if (visited.add(next)) open.addLast(next);
            }
        }
        return count;
    }
}
