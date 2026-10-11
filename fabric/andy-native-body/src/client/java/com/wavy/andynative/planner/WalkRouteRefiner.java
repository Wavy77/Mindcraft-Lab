package com.wavy.andynative.planner;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import net.minecraft.util.math.BlockPos;

/** Any-angle execution waypoints for proven dry walking; grid A* stays unchanged. */
public final class WalkRouteRefiner {
    private static final int MAX_CHECKS = 128;
    private WalkRouteRefiner() {}

    public static Optional<VoxelRoutePlanner.Result> direct(VoxelRoutePlanner.Terrain terrain,
        BlockPos from, BlockPos to, double actualStartX, double actualStartZ) {
        if (!WalkCorridor.clear(terrain, from, to) || !WalkCorridor.clear(terrain, actualStartX, actualStartZ,
            from.getY(), to.getX() + 0.5, to.getZ() + 0.5)) return Optional.empty();
        var start = new VoxelRoutePlanner.RouteStep(from, VoxelRoutePlanner.Move.START, List.of(), List.of());
        var steps = from.equals(to) ? List.of(start) : List.of(start,
            new VoxelRoutePlanner.RouteStep(to, VoxelRoutePlanner.Move.WALK, List.of(), List.of()));
        return Optional.of(new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND, steps, 0,
            distance(from, to), "verified direct walking corridor"));
    }

    public static VoxelRoutePlanner.Result refine(VoxelRoutePlanner.Terrain terrain, VoxelRoutePlanner.Result result) {
        if (result.steps().isEmpty()) return result;
        BlockPos start = result.steps().getFirst().feet();
        return refine(terrain, result, start.getX() + 0.5, start.getZ() + 0.5);
    }

    public static VoxelRoutePlanner.Result refine(VoxelRoutePlanner.Terrain terrain,
        VoxelRoutePlanner.Result result, double actualStartX, double actualStartZ) {
        if (!result.found() || result.steps().size() < 3) return result;
        var original = result.steps();
        List<VoxelRoutePlanner.RouteStep> route = new ArrayList<>();
        route.add(original.getFirst());
        int checks = 0, index = 1;
        double savedCost = 0;
        boolean edited = false;
        while (index < original.size()) {
            var next = original.get(index);
            if (!next.blocksToBreak().isEmpty() || !next.blocksToPlace().isEmpty()) edited = true;
            if (edited || !plainWalk(next) || next.feet().getY() != route.getLast().feet().getY()) {
                route.add(next); index++; continue;
            }
            int end = index;
            while (end + 1 < original.size() && plainWalk(original.get(end + 1))
                && original.get(end + 1).feet().getY() == next.feet().getY()) end++;
            BlockPos from = route.getLast().feet();
            int chosen = index;
            for (int candidate = end; candidate > index && checks < MAX_CHECKS; candidate--) {
                checks++;
                BlockPos to = original.get(candidate).feet();
                if (!WalkCorridor.clear(terrain, from, to)) continue;
                if (route.size() == 1 && !WalkCorridor.clear(terrain, actualStartX, actualStartZ,
                    from.getY(), to.getX() + 0.5, to.getZ() + 0.5)) continue;
                chosen = candidate; break;
            }
            if (chosen > index) {
                double oldLength = 0;
                for (int i = index; i <= chosen; i++) oldLength += distance(original.get(i - 1).feet(), original.get(i).feet());
                savedCost += oldLength - distance(from, original.get(chosen).feet());
            }
            route.add(original.get(chosen));
            index = chosen + 1;
        }
        return new VoxelRoutePlanner.Result(result.status(), List.copyOf(route), result.expanded(),
            Math.max(0, result.cost() - savedCost), result.reason());
    }

    private static boolean plainWalk(VoxelRoutePlanner.RouteStep step) {
        return step.move() == VoxelRoutePlanner.Move.WALK && step.blocksToBreak().isEmpty() && step.blocksToPlace().isEmpty();
    }
    private static double distance(BlockPos a, BlockPos b) {
        return Math.hypot((double) a.getX() - b.getX(), (double) a.getZ() - b.getZ());
    }
}
