package com.wavy.andynative.task;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Pure, deterministic port of the legacy four-source-lava portal pin selection. */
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
        Set<BlockPos> inspected = new HashSet<>();
        List<Candidate> edge = new ArrayList<>();
        List<Candidate> fallback = new ArrayList<>();
        int poolSize = 0;
        for (BlockPos rawSeed : seeds) {
            BlockPos seed = rawSeed.toImmutable();
            if (inspected.contains(seed) || !world.sourceLava(seed) || !world.airLike(seed.up())) continue;
            List<BlockPos> pool = floodFill(world, seed, maxPoolBlocks);
            inspected.addAll(pool);
            poolSize = Math.max(poolSize, pool.size());
            collectCandidates(world, pool, edge, fallback);
        }
        Comparator<Candidate> order = Comparator
            .comparingInt(Candidate::score).reversed()
            .thenComparing(candidate -> candidate.pin().getY())
            .thenComparing(candidate -> candidate.pin().getZ())
            .thenComparing(candidate -> candidate.pin().getX())
            .thenComparingInt(Candidate::rotation);
        edge.sort(order);
        fallback.sort(order);
        Candidate chosen = !edge.isEmpty() ? edge.get(0) : fallback.isEmpty() ? null : fallback.get(0);
        if (chosen == null) return new Selection(false, null, 0, "NO_FOUR_SOURCE_LAVA_LINE", poolSize, false);
        return new Selection(true, chosen.pin(), chosen.rotation(), chosen.reason(), poolSize, chosen.fallback());
    }

    private static List<BlockPos> floodFill(WorldView world, BlockPos start, int maxBlocks) {
        ArrayDeque<BlockPos> queue = new ArrayDeque<>();
        Set<BlockPos> seen = new HashSet<>();
        List<BlockPos> result = new ArrayList<>();
        queue.add(start);
        while (!queue.isEmpty() && result.size() < maxBlocks) {
            BlockPos position = queue.removeFirst().toImmutable();
            if (!seen.add(position) || position.getY() != start.getY() || !world.sourceLava(position)) continue;
            result.add(position);
            for (Direction2 direction : HORIZONTAL) queue.add(position.add(direction.dx(), 0, direction.dz()));
        }
        return result;
    }

    private static void collectCandidates(
        WorldView world,
        List<BlockPos> pool,
        List<Candidate> edge,
        List<Candidate> fallback
    ) {
        Set<BlockPos> lava = new HashSet<>(pool);
        List<BlockPos> sorted = pool.stream()
            .sorted(Comparator.comparingInt(BlockPos::getY).thenComparingInt(BlockPos::getZ).thenComparingInt(BlockPos::getX))
            .toList();
        for (BlockPos start : sorted) {
            for (boolean xAxis : List.of(true, false)) {
                int stepX = xAxis ? 1 : 0;
                int stepZ = xAxis ? 0 : 1;
                if (lava.contains(start.add(-stepX, 0, -stepZ))) continue;
                List<BlockPos> line = new ArrayList<>();
                for (int offset = 0; offset < 4; offset++) {
                    BlockPos position = start.add(stepX * offset, 0, stepZ * offset);
                    if (!lava.contains(position)) break;
                    line.add(position.toImmutable());
                }
                if (line.size() != 4) continue;
                List<Direction2> sides = xAxis
                    ? List.of(direction("-Z"), direction("+Z"))
                    : List.of(direction("-X"), direction("+X"));
                for (Direction2 side : sides) {
                    SideScore score = scoreSide(world, line, side);
                    BlockPos pin = pin(line, rotate90(side));
                    int rotation = rotation(side.name());
                    Candidate candidate = new Candidate(
                        pin,
                        rotation,
                        score.edgeValid() ? score.score() : score.supportScore(),
                        score.edgeValid() ? "edge-source-line" : "source-strip-support-side",
                        !score.edgeValid()
                    );
                    if (score.edgeValid()) edge.add(candidate);
                    else fallback.add(candidate);
                }
            }
        }
    }

    private static SideScore scoreSide(WorldView world, List<BlockPos> line, Direction2 side) {
        int score = 0;
        int supportScore = 0;
        boolean adjacentLava = false;
        int standable = 0;
        for (BlockPos lava : line) {
            BlockPos outside = lava.add(side.dx(), 0, side.dz());
            if (world.sourceLava(outside)) {
                adjacentLava = true;
                score -= 8;
                supportScore -= 4;
            } else if (world.hazard(outside)) {
                score -= 4;
            } else {
                score += 2;
                if (world.solidSupport(outside)) supportScore += 10;
                else supportScore += 2;
            }
            for (int depth = 1; depth <= 3; depth++) {
                BlockPos feet = lava.add(side.dx() * depth, 1, side.dz() * depth);
                if (world.airLike(feet) && world.airLike(feet.up()) && world.solidSupport(feet.down())) {
                    standable++;
                    score += depth == 1 ? 5 : 3;
                    break;
                }
            }
        }
        if (standable == 0) score -= 12;
        return new SideScore(score, supportScore + score, standable > 0 && !adjacentLava);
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

        boolean airLike(BlockPos position);

        boolean solidSupport(BlockPos position);

        boolean hazard(BlockPos position);
    }

    public record Selection(
        boolean found,
        BlockPos pin,
        int rotation,
        String reason,
        int poolSize,
        boolean fallback
    ) {
    }

    private record Direction2(String name, int dx, int dz) {
    }

    private record Candidate(BlockPos pin, int rotation, int score, String reason, boolean fallback) {
    }

    private record SideScore(int score, int supportScore, boolean edgeValid) {
    }
}
