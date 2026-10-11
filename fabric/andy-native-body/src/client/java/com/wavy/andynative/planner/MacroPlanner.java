package com.wavy.andynative.planner;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
import net.minecraft.util.math.BlockPos;

/** Bounded macro search; original A* may evaluate a local walking connection. */
public final class MacroPlanner {
    public static final int HORIZONTAL_RADIUS = 96, VERTICAL_RADIUS = 48;
    public static final int MAX_EXPANDED = 64, MAX_OBSERVATIONS = 16000;
    private MacroPlanner() {}
    private record State(BlockPos feet, List<MacroPlan.Step> steps, double cost) {}
    private record Key(BlockPos feet, int steps) {}

    public static MacroPlan plan(MacroNodeGenerator.World world, BlockPos start, BlockPos target) {
        ObservedWorld observed = new ObservedWorld(world);
        MacroRunEvaluator runs = new MacroRunEvaluator(observed);
        int expanded = 0;
        if (!within(start, target)) return failure(start, target, "target outside preview bounds (96 horizontal, 48 vertical)", 0, 0);
        try {
            if (!observed.known(start) || !observed.known(target))
                return failure(start, target, "start or target is outside loaded terrain", 0, observed.count);
            if (!observed.passable(start) || !observed.passable(start.up()) || !observed.support(start.down()))
                return failure(start, target, "start must be a dry supported feet cell", 0, observed.count);
            PriorityQueue<State> open = new PriorityQueue<>(Comparator.comparingDouble(State::cost));
            Map<Key, Double> best = new HashMap<>();
            open.add(new State(start, List.of(), 0));
            best.put(new Key(start, 0), 0.0);
            while (!open.isEmpty() && expanded < MAX_EXPANDED) {
                State state = open.poll();
                if (state.cost() > best.getOrDefault(new Key(state.feet(), state.steps().size()), Double.POSITIVE_INFINITY)) continue;
                expanded++;
                if (state.feet().equals(target)) {
                    // Material boundaries are preferred when the five-node allowance permits them.
                    return new MacroPlan(decorate(state.steps()), start, target, "", expanded, observed.count);
                }
                for (BlockPos to : MacroNodeGenerator.candidates(observed, state.feet(), target)) {
                    if (!within(start, to)) continue;
                    List<List<MacroPlan.Step>> alternatives = new ArrayList<>();
                    List<MacroPlan.Step> walking = runs.evaluate(state.feet(), to);
                    if (walking != null) alternatives.add(walking);
                    for (boolean xFirst : new boolean[]{true, false}) {
                        List<MacroPlan.Step> geometry = MacroNodeGenerator.estimate(observed, state.feet(), to, xFirst);
                        if (geometry != null) {
                            List<MacroPlan.Step> evaluated = new ArrayList<>();
                            boolean valid = true;
                            for (var step : geometry) {
                                if (step.skill() != MacroPlan.Skill.RUN) evaluated.add(step);
                                else {
                                    var local = runs.evaluate(step.from(), step.to());
                                    if (local == null) { valid = false; break; }
                                    evaluated.addAll(local);
                                }
                            }
                            if (valid) alternatives.add(evaluated);
                        }
                    }
                    for (List<MacroPlan.Step> edge : alternatives) {
                        if (edge == null || edge.isEmpty()) continue;
                        List<MacroPlan.Step> steps = new ArrayList<>(state.steps());
                        steps.addAll(edge);
                        steps = fit(steps);
                        if (steps.size() >= MacroPlan.MAX_NODES) continue;
                        double cost = steps.stream().mapToDouble(MacroPlan.Step::cost).sum();
                        Key key = new Key(to, steps.size());
                        if (cost + 1.0e-7 >= best.getOrDefault(key, Double.POSITIVE_INFINITY)) continue;
                        best.put(key, cost);
                        open.add(new State(to, List.copyOf(steps), cost));
                    }
                }
            }
            return failure(start, target, "no verified preview within five nodes and 64 macro states"
                + (runs.budgetLimited() ? "; local walking search reached its budget (not proof of no route)" : ""), expanded, observed.count);
        } catch (ObservationLimit exhausted) {
            return failure(start, target, "terrain observation budget exhausted", expanded, observed.count);
        }
    }

    private static List<MacroPlan.Step> decorate(List<MacroPlan.Step> steps) {
        List<MacroPlan.Step> result = new ArrayList<>();
        for (int i = 0; i < steps.size(); i++) {
            var s = steps.get(i);
            String boundary = s.boundary();
            if (i + 1 < steps.size() && boundary.equals("skill endpoint")) {
                var next = steps.get(i + 1);
                boundary = s.skill() != next.skill() ? "motor " + s.skill() + " -> " + next.skill()
                    : !s.material().equals(next.material()) ? "material " + s.material() + " -> " + next.material()
                    : "heading change";
            }
            result.add(new MacroPlan.Step(s.skill(), s.from(), s.to(), s.units(), s.material(), boundary,
                s.localRoute(), s.routeEvaluator()));
        }
        return List.copyOf(result);
    }
    private static List<MacroPlan.Step> fit(List<MacroPlan.Step> input) {
        List<MacroPlan.Step> result = new ArrayList<>(input);
        // Never erase motor/heading changes to meet the cap. Only material splits are optional.
        while (result.size() >= MacroPlan.MAX_NODES) {
            int merge = -1;
            for (int i = 0; i + 1 < result.size(); i++) {
                if (result.get(i).boundary().startsWith("material ")
                    && result.get(i).skill() == result.get(i + 1).skill()) { merge = i; break; }
            }
            if (merge < 0) break;
            var a = result.get(merge); var b = result.get(merge + 1);
            List<BlockPos> local = new ArrayList<>(a.localRoute());
            if (!b.localRoute().isEmpty()) {
                if (local.isEmpty()) local.addAll(b.localRoute());
                else local.addAll(b.localRoute().subList(1, b.localRoute().size()));
            }
            result.set(merge, new MacroPlan.Step(a.skill(), a.from(), b.to(), a.units() + b.units(),
                "mixed", b.boundary(), local, local.isEmpty() ? "geometry" : "composed_walk"));
            result.remove(merge + 1);
        }
        return result;
    }
    private static boolean within(BlockPos start, BlockPos p) {
        return Math.abs((long) p.getX() - start.getX()) <= HORIZONTAL_RADIUS
            && Math.abs((long) p.getZ() - start.getZ()) <= HORIZONTAL_RADIUS
            && Math.abs((long) p.getY() - start.getY()) <= VERTICAL_RADIUS;
    }
    private static MacroPlan failure(BlockPos start, BlockPos goal, String reason, int expanded, int observations) {
        return new MacroPlan(List.of(), start, goal, reason, expanded, observations);
    }

    private static final class ObservationLimit extends RuntimeException {}
    private static final class ObservedWorld implements MacroNodeGenerator.World {
        private final MacroNodeGenerator.World world;
        private final Map<BlockPos, Boolean> known = new HashMap<>(), passable = new HashMap<>(), support = new HashMap<>(), breakable = new HashMap<>();
        private final Map<BlockPos, String> material = new HashMap<>();
        private final Map<BlockPos, Boolean> walkingSupport = new HashMap<>();
        private final Map<String, BlockPos> surfaces = new HashMap<>();
        int count;
        ObservedWorld(MacroNodeGenerator.World world) { this.world = world; }
        private void charge() { if (++count > MAX_OBSERVATIONS) throw new ObservationLimit(); }
        public boolean known(BlockPos p) { return known.computeIfAbsent(p.toImmutable(), k -> { charge(); return world.known(k); }); }
        public boolean passable(BlockPos p) { return known(p) && passable.computeIfAbsent(p.toImmutable(), k -> { charge(); return world.passable(k); }); }
        public boolean support(BlockPos p) { return known(p) && support.computeIfAbsent(p.toImmutable(), k -> { charge(); return world.support(k); }); }
        public boolean walkingSupport(BlockPos p) { return known(p) && walkingSupport.computeIfAbsent(p.toImmutable(), k -> { charge(); return world.walkingSupport(k); }); }
        public boolean breakable(BlockPos p) { return known(p) && breakable.computeIfAbsent(p.toImmutable(), k -> { charge(); return world.breakable(k); }); }
        public String material(BlockPos p) { return material.computeIfAbsent(p.toImmutable(), k -> { charge(); return world.material(k); }); }
        public BlockPos surface(int x, int z) {
            String key = x + "," + z;
            if (!surfaces.containsKey(key)) { charge(); surfaces.put(key, world.surface(x, z)); }
            return surfaces.get(key);
        }
        public int maxDropDistance() { return world.maxDropDistance(); }
    }
}
