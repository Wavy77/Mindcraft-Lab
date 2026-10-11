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

        default boolean openWater(BlockPos pos) { return false; }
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
        Search search = new Search(world, origin, horizontalRadius, verticalRadius, limit, false);
        while (!search.advance(Integer.MAX_VALUE, Long.MAX_VALUE)) { }
        return search.candidates();
    }

    /** Incremental loaded-terrain scan; small usable pockets are a fallback, not a ban. */
    public static final class Search {
        private final WorldView world;
        private final BlockPos origin;
        private final int radius, vertical, limit, width;
        private final boolean allowSmall;
        private final List<Candidate> quality = new ArrayList<>(), fallback = new ArrayList<>();
        private int cursor;

        public Search(WorldView world, BlockPos origin, int radius, int vertical, int limit, boolean allowSmall) {
            this.world = world;
            this.origin = origin.toImmutable();
            this.radius = Math.max(1, radius);
            this.vertical = Math.max(1, vertical);
            this.limit = Math.max(1, limit);
            this.width = this.radius * 2 + 1;
            this.allowSmall = allowSmall;
        }

        public boolean advance(int allowance, long deadline) {
            int total = width * width * (vertical * 2 + 1);
            for (int visited = 0; cursor < total && visited < allowance && System.nanoTime() < deadline; visited++) {
                int index = cursor++;
                // Start at current height, then above/below; do not scan the
                // deepest floor first while breath is already running out.
                int dx = centeredOffset(index / width % width);
                int dz = centeredOffset(index % width);
                int dy = centeredOffset(index / (width * width));
                if (dx * dx + dz * dz > radius * radius) continue;
                BlockPos feet = origin.add(dx, dy, dz);
                boolean surface = allowSmall && world.loaded(feet) && world.loaded(feet.up(2))
                    && world.openWater(feet) && world.air(feet.up()) && world.air(feet.up(2));
                if (surface) {
                    double distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
                    fallback.add(new Candidate(feet, 2, 2, distance, distance + 0.5));
                    fallback.sort(Comparator.comparingDouble(Candidate::score));
                    if (fallback.size() > limit) fallback.removeLast();
                    continue;
                }
                if (!world.loaded(feet) || !world.loaded(feet.up())
                    || !world.air(feet) || !world.air(feet.up()) || !world.solidSupport(feet.down())) continue;
                boolean tall = qualityColumn(world, feet);
                int connected = connectedAir(world, feet, CONNECTED_AIR_SCORE_CAP);
                boolean good = tall && connected >= REQUIRED_CONNECTED_AIR;
                if (!good && !allowSmall) continue;
                double distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
                Candidate candidate = new Candidate(feet, tall ? 4 : 2, connected, distance,
                    distance + Math.max(0, dy) * 0.08 - connected * 0.01);
                List<Candidate> bucket = good ? quality : fallback;
                bucket.add(candidate);
                bucket.sort(Comparator.comparingDouble(Candidate::score)
                    .thenComparing(candidateValue -> candidateValue.feet().toShortString()));
                if (bucket.size() > limit) bucket.removeLast();
            }
            return cursor >= total;
        }

        public List<Candidate> candidates() {
            List<Candidate> result = new ArrayList<>(quality);
            // Keep fallback pockets available if a preferred pocket is unreachable.
            result.addAll(fallback);
            return List.copyOf(result);
        }

        private static int centeredOffset(int index) {
            return index == 0 ? 0 : (index % 2 == 1 ? (index + 1) / 2 : -index / 2);
        }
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
