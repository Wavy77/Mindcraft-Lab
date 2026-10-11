package com.wavy.andynative.task;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/**
 * Pure four-source-lava geometry scan. Candidate generation deliberately does
 * not require the final standing column to exist: native A* decides whether it
 * can excavate and/or place that stance.
 */
public final class PortalAnchorSelector {
    private static final List<Direction2> HORIZONTAL = List.of(
        new Direction2("-X", -1, 0),
        new Direction2("+X", 1, 0),
        new Direction2("-Z", 0, -1),
        new Direction2("+Z", 0, 1)
    );

    private PortalAnchorSelector() {
    }

    public static Selection select(WorldView world, List<BlockPos> seeds, int maxPoolBlocks) {
        Scan scan = scan(world, seeds, maxPoolBlocks);
        Candidate chosen = scan.selectionCandidates().isEmpty()
            ? null : scan.selectionCandidates().getFirst();
        if (chosen == null) {
            return new Selection(false, null, null, 0,
                "NO_FOUR_SOURCE_LAVA_LINE", scan.poolSize(), false, false, -1,
                scan.geometricWindows());
        }
        return selection(chosen, scan.poolSize(), scan.geometricWindows());
    }

    public static Scan scan(WorldView world, List<BlockPos> seeds, int maxPoolBlocks) {
        Set<BlockPos> inspected = new HashSet<>();
        List<Candidate> candidates = new ArrayList<>();
        int poolSize = 0;
        int geometricWindows = 0;
        for (BlockPos rawSeed : seeds) {
            BlockPos seed = rawSeed.toImmutable();
            if (inspected.contains(seed) || !world.sourceLava(seed)) continue;
            List<BlockPos> pool = floodFill(world, seed, maxPoolBlocks);
            inspected.addAll(pool);
            poolSize = Math.max(poolSize, pool.size());
            geometricWindows += collectCandidates(world, pool, candidates);
        }
        candidates.sort(Comparator
            // Surface strips are a distinct first pass. A lower source layer
            // under another lava layer must never win merely because it has a
            // solid block beside it.
            .comparing(Candidate::surface).reversed()
            .thenComparingInt(Candidate::edgeDepth)
            .thenComparing(Comparator.comparingInt(
                (Candidate candidate) -> candidate.pin().getY()).reversed())
            // Once layer and edge depth are equal, prefer a stance that needs
            // less construction. This cannot pull a buried strip ahead of a
            // surface strip.
            .thenComparing(Candidate::supportRequired)
            .thenComparing(Candidate::clearanceRequired)
            .thenComparing(candidate -> candidate.pin().getZ())
            .thenComparing(candidate -> candidate.pin().getX())
            .thenComparingInt(Candidate::rotation));
        return new Scan(candidates, poolSize, geometricWindows);
    }

    public static Selection selection(Candidate chosen, int poolSize, int geometricWindows) {
        String reason = chosen.edgeDepth() == 0
            ? chosen.supportRequired() || chosen.clearanceRequired()
                ? "complete-edge-source-line-needs-local-staging"
                : "complete-edge-source-line"
            : "four-source-line-inside-pool-needs-local-staging";
        return new Selection(
            true,
            chosen.pin(),
            chosen.support(),
            chosen.rotation(),
            reason,
            poolSize,
            chosen.supportRequired(),
            chosen.clearanceRequired(),
            chosen.edgeDepth(),
            geometricWindows
        );
    }

    private static List<BlockPos> floodFill(WorldView world, BlockPos start, int maxBlocks) {
        // Reuse the exact same measurement primitive as the observational stream.
        return com.wavy.andynative.perception.LavaPatchMeasurement.measure(
            new com.wavy.andynative.perception.LavaPatchMeasurement.Field() {
                public boolean known(BlockPos p) { return true; }
                public boolean sourceLava(BlockPos p) { return world.sourceLava(p); }
            }, start, maxBlocks).blocks();
    }

    private static int collectCandidates(
        WorldView world,
        List<BlockPos> pool,
        List<Candidate> candidates
    ) {
        Set<BlockPos> lava = new HashSet<>(pool);
        Set<String> emitted = new HashSet<>();
        int geometricWindows = 0;
        List<BlockPos> sorted = pool.stream()
            .sorted(Comparator.comparingInt(BlockPos::getY).thenComparingInt(BlockPos::getZ).thenComparingInt(BlockPos::getX))
            .toList();
        for (BlockPos start : sorted) {
            for (boolean xAxis : List.of(true, false)) {
                int stepX = xAxis ? 1 : 0;
                int stepZ = xAxis ? 0 : 1;
                List<BlockPos> line = new ArrayList<>();
                for (int offset = 0; offset < 4; offset++) {
                    BlockPos position = start.add(stepX * offset, 0, stepZ * offset);
                    if (!lava.contains(position)) break;
                    line.add(position.toImmutable());
                }
                if (line.size() != 4) continue;
                geometricWindows++;
                boolean surface = line.stream().noneMatch(position -> world.lava(position.up()));
                List<Direction2> sides = xAxis
                    ? List.of(direction("-Z"), direction("+Z"))
                    : List.of(direction("-X"), direction("+X"));
                for (Direction2 side : sides) {
                    BlockPos pin = pin(line, rotate90(side));
                    BlockPos support = pin.add(side.dx(), 0, side.dz()).toImmutable();
                    int edgeDepth = (int) line.stream()
                        .map(position -> position.add(side.dx(), 0, side.dz()))
                        .filter(lava::contains)
                        .count();
                    int rotation = rotation(side.name());
                    Candidate candidate = new Candidate(
                        pin,
                        support,
                        rotation,
                        edgeDepth,
                        surface,
                        !world.solidSupport(support),
                        !world.airLike(support.up()) || !world.airLike(support.up(2)),
                        line
                    );
                    String key = support.asLong() + ":" + rotation;
                    if (emitted.add(key)) candidates.add(candidate);
                }
            }
        }
        return geometricWindows;
    }

    private static BlockPos pin(List<BlockPos> line, Direction2 helper) {
        return line.stream()
            .sorted(Comparator.comparingInt(position -> position.getX() * helper.dx() + position.getZ() * helper.dz()))
            .toList()
            .get(2)
            .toImmutable();
    }

    private static Direction2 rotate90(Direction2 direction) {
        return switch (direction.name()) {
            case "-X" -> direction("-Z");
            case "-Z" -> direction("+X");
            case "+X" -> direction("+Z");
            case "+Z" -> direction("-X");
            default -> throw new IllegalArgumentException("unknown direction " + direction.name());
        };
    }

    private static int rotation(String direction) {
        return switch (direction) {
            case "-X" -> 0;
            case "-Z" -> 90;
            case "+X" -> 180;
            case "+Z" -> 270;
            default -> throw new IllegalArgumentException("unknown direction " + direction);
        };
    }

    private static Direction2 direction(String name) {
        return HORIZONTAL.stream().filter(direction -> direction.name().equals(name)).findFirst().orElseThrow();
    }

    public interface WorldView {
        boolean sourceLava(BlockPos position);

        /** Any lava, including flowing lava, used only to determine whether a
         * source strip is covered by another lava layer. */
        default boolean lava(BlockPos position) {
            return sourceLava(position);
        }

        boolean airLike(BlockPos position);

        boolean solidSupport(BlockPos position);

        boolean hazard(BlockPos position);
    }

    public record Selection(
        boolean found,
        BlockPos pin,
        BlockPos support,
        int rotation,
        String reason,
        int poolSize,
        boolean supportRequired,
        boolean clearanceRequired,
        int edgeDepth,
        int geometricWindows
    ) {
    }

    public record Scan(List<Candidate> candidates, int poolSize, int geometricWindows) {
        public Scan {
            candidates = List.copyOf(candidates);
        }

        /** Surface is pass one. Buried strips are exposed only when pass one
         * found no four-source strip at all. */
        public List<Candidate> selectionCandidates() {
            List<Candidate> surface = candidates.stream().filter(Candidate::surface).toList();
            return surface.isEmpty() ? candidates : surface;
        }

        public int surfaceCandidateSides() {
            return (int) candidates.stream().filter(Candidate::surface).count();
        }
    }

    private record Direction2(String name, int dx, int dz) {
    }

    public record Candidate(
        BlockPos pin,
        BlockPos support,
        int rotation,
        int edgeDepth,
        boolean surface,
        boolean supportRequired,
        boolean clearanceRequired,
        List<BlockPos> lavaStrip
    ) {
        public Candidate {
            pin = pin.toImmutable();
            support = support.toImmutable();
            lavaStrip = lavaStrip.stream().map(BlockPos::toImmutable).toList();
        }

        public BlockPos feet() {
            return support.up();
        }
    }
}
