package com.wavy.andynative.planner;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.util.math.BlockPos;

/** Local walking evidence for a macro edge; never searches excavation combinations. */
final class MacroRunEvaluator {
    static final int MAX_PER_QUERY = 512, MAX_TOTAL_EXPANDED = 2048;
    private final MacroNodeGenerator.World world;
    private final Map<Key, List<MacroPlan.Step>> cache = new HashMap<>();
    private int expanded;
    private long searchNanos;
    private boolean budgetLimited;
    private record Key(BlockPos from, BlockPos to) {}

    MacroRunEvaluator(MacroNodeGenerator.World world) { this.world = world; }
    boolean budgetLimited() { return budgetLimited; }

    List<MacroPlan.Step> evaluate(BlockPos from, BlockPos to) {
        Key key = new Key(from, to);
        if (cache.containsKey(key)) return cache.get(key);
        List<MacroPlan.Step> result = search(from, to);
        cache.put(key, result);
        return result;
    }

    private List<MacroPlan.Step> search(BlockPos from, BlockPos to) {
        if (from.getY() != to.getY() || from.equals(to)) return null;
        VoxelRoutePlanner.Terrain terrain = new VoxelRoutePlanner.Terrain() {
            public boolean isPassable(BlockPos p) { return world.known(p) && world.passable(p); }
            public boolean hasSupport(BlockPos p) { return world.known(p) && world.walkingSupport(p); }
            public double breakCost(BlockPos p) { return Double.POSITIVE_INFINITY; }
            public boolean allowSprintJump() { return false; }
            public boolean allowsTransition(BlockPos a, BlockPos b, VoxelRoutePlanner.Move move) {
                return move == VoxelRoutePlanner.Move.WALK && a.getY() == b.getY();
            }
        };
        if (!terrain.isPassable(from) || !terrain.isPassable(from.up()) || !terrain.hasSupport(from.down())
            || !terrain.isPassable(to) || !terrain.isPassable(to.up()) || !terrain.hasSupport(to.down())) return null;
        if (WalkCorridor.clear(terrain, from, to)) return edge(from, to, List.of(from, to), "direct_walk");
        int allowance = Math.min(MAX_PER_QUERY, MAX_TOTAL_EXPANDED - expanded);
        if (allowance <= 0 || searchNanos >= 30_000_000L) { budgetLimited = true; return null; }
        long started = System.nanoTime();
        // Reuse original A* only inside this RUN edge: no digging, placement, swimming or height changes.
        int radius = Math.min(144, (int) Math.ceil(Math.hypot(to.getX() - from.getX(), to.getZ() - from.getZ())) + 8);
        var session = VoxelRoutePlanner.startSearch(terrain, from, List.of(to), allowance, radius, 0, null);
        var result = session.advance(allowance, started + Math.min(5_000_000L, 30_000_000L - searchNanos));
        searchNanos += System.nanoTime() - started;
        expanded += result.expanded();
        // SEARCHING and SEARCH_LIMIT mean unavailable evidence within this preview budget,
        // not proof that the transition is impossible. Geometric skill alternatives remain eligible.
        if (!result.found()) {
            if (result.status() == VoxelRoutePlanner.Status.SEARCHING || result.status() == VoxelRoutePlanner.Status.SEARCH_LIMIT) budgetLimited = true;
            return null;
        }
        var refined = WalkRouteRefiner.refine(terrain, result);
        return edge(from, to, refined.steps().stream().map(VoxelRoutePlanner.RouteStep::feet).toList(), "local_astar");
    }

    private List<MacroPlan.Step> edge(BlockPos from, BlockPos to, List<BlockPos> route, String evaluator) {
        double distance = 0;
        for (int i = 1; i < route.size(); i++) distance += Math.hypot(route.get(i).getX() - route.get(i - 1).getX(),
            route.get(i).getZ() - route.get(i - 1).getZ());
        String material = world.material(from.down());
        for (BlockPos p : route) if (!world.material(p.down()).equals(material)) { material = "mixed"; break; }
        return List.of(new MacroPlan.Step(MacroPlan.Skill.RUN, from, to, distance, material,
            "skill endpoint", route, evaluator));
    }
}
