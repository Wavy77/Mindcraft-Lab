package com.wavy.andynative.conceptpath;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import net.minecraft.util.math.BlockPos;

/** Tens of goal-relative probes; never a voxel neighbor expansion or an X-then-Z path. */
public final class ConceptNodeGenerator {
    public static final int MAX_PROBES = 40;
    public record Node(ConceptProbe.Sample sample, int region, String reason) {
        public BlockPos position() { return sample.position(); }
    }
    public record Generated(List<Node> nodes, List<ConceptRegionBuilder.Region> regions) {}
    private ConceptNodeGenerator() {}

    public static Generated generate(ConceptWorld world, BlockPos start, BlockPos goal) {
        LinkedHashSet<BlockPos> proposed = new LinkedHashSet<>();
        proposed.add(start); proposed.add(goal);
        BlockPos aboveStart = world.surface(start.getX(), start.getZ());
        BlockPos aboveGoal = world.surface(goal.getX(), goal.getZ());
        add(proposed, aboveStart); add(proposed, aboveGoal);
        proposed.add(new BlockPos(goal.getX(), start.getY(), goal.getZ()));
        proposed.add(new BlockPos(start.getX(), goal.getY(), start.getZ()));
        // Include the target bearing as well as a sparse radial set, at arbitrary headings.
        double bearing = Math.atan2(goal.getZ() - start.getZ(), goal.getX() - start.getX());
        for (BlockPos anchor : List.of(start, goal)) {
            BlockPos top = world.surface(anchor.getX(), anchor.getZ());
            if (top == null) continue;
            int rise = top.getY() - anchor.getY();
            if (rise <= 0 || rise > ConceptPathPlanner.VERTICAL_RADIUS) continue;
            for (int i = -1; i < 8; i++) {
                double angle = i < 0 ? bearing : i * Math.PI / 4;
                double cx = Math.cos(angle), cz = Math.sin(angle), scale = rise / Math.max(Math.abs(cx), Math.abs(cz));
                int x = anchor.getX() + (int) Math.round(scale * cx);
                int z = anchor.getZ() + (int) Math.round(scale * cz);
                BlockPos exit = world.surface(x, z);
                if (exit != null && exit.getY() - anchor.getY() <= Math.max(Math.abs(x - anchor.getX()), Math.abs(z - anchor.getZ())))
                    add(proposed, exit);
            }
        }
        // Sparse samples toward the goal can expose a concept boundary without making each block a node.
        for (int i = 1; i < 8; i++) {
            double t = i / 8.0;
            BlockPos p = new BlockPos((int) Math.round(start.getX() + t * (goal.getX() - start.getX())),
                (int) Math.round(start.getY() + t * (goal.getY() - start.getY())),
                (int) Math.round(start.getZ() + t * (goal.getZ() - start.getZ())));
            add(proposed, p); add(proposed, world.surface(p.getX(), p.getZ()));
        }
        List<ConceptProbe.Sample> samples = proposed.stream()
            .filter(p -> ConceptPathPlanner.within(start, p)).limit(MAX_PROBES)
            .map(p -> ConceptProbe.at(world, p)).filter(s -> s.confidence() >= .6).toList();
        var regions = ConceptRegionBuilder.group(samples);
        List<Node> nodes = new ArrayList<>();
        for (var sample : samples) {
            int region = regions.stream().filter(r -> r.samples().contains(sample)).findFirst().orElseThrow().id();
            String reason = sample.position().equals(start) ? "start" : sample.position().equals(goal) ? "goal"
                : sample.dominant() == ConceptProbe.Dominant.TRANSITION ? "concept boundary" : "candidate skill endpoint";
            nodes.add(new Node(sample, region, reason));
        }
        return new Generated(List.copyOf(nodes), regions);
    }
    private static void add(LinkedHashSet<BlockPos> positions, BlockPos p) { if (p != null) positions.add(p.toImmutable()); }
}
