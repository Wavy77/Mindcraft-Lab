package com.wavy.andynative.conceptpath;

import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Isolated V1 beam search over sparse concept/skill endpoints. Never invokes voxel A*. */
public final class ConceptPathPlanner {
    public static final int MAX_EDGES = 5, MAX_SUCCESSORS = 8, BEAM_WIDTH = 6, MAX_EXPANDED = 64;
    public static final int MAX_EDGE_CHECKS = 512, MAX_OBSERVATIONS = 40_000;
    public static final int HORIZONTAL_RADIUS = 96, VERTICAL_RADIUS = 48;
    private ConceptPathPlanner() {}
    private record State(List<ConceptNodeGenerator.Node> nodes, List<ConceptPlan.Edge> edges,
        Set<BlockPos> removed, double cost) {
        ConceptNodeGenerator.Node last() { return nodes.getLast(); }
    }
    private record Pair(BlockPos a, BlockPos b) {}

    public static ConceptPlan plan(ConceptWorld world, BlockPos start, BlockPos goal) {
        return plan(world, start, goal, Long.MAX_VALUE);
    }
    /** Real BODY requests also bound wall time; deterministic fixtures use the observation/graph budgets. */
    public static ConceptPlan plan(ConceptWorld world, BlockPos start, BlockPos goal, long deadlineNanos) {
        return plan(world, start, goal, deadlineNanos, null);
    }
    public static ConceptPlan plan(ConceptWorld world, BlockPos start, BlockPos goal, long deadlineNanos,
        com.wavy.andynative.record.ConceptSearchJournal journal) {
        var trace = new ReplayTrace(journal);
        Observed observed = new Observed(world, deadlineNanos);
        ConceptNodeGenerator.Generated generated = new ConceptNodeGenerator.Generated(List.of(), List.of());
        int expanded = 0, checks = 0;
        State winner = null;
        String limited = "";
        try {
            if (!within(start, goal)) return unavailable("target outside V1 bounds (96 horizontal, 48 vertical)", generated, 0, 0, observed.count);
            if (!observed.known(start) || !observed.known(goal)) return unavailable("start or goal is outside loaded terrain", generated, 0, 0, observed.count);
            if (!observed.dry(start) || !observed.dry(start.up()) || !observed.passable(start)
                || !observed.passable(start.up()) || !observed.support(start.down()))
                return unavailable("start must be a dry supported stance", generated, 0, 0, observed.count);
            generated = ConceptNodeGenerator.generate(observed, start, goal);
            var root = generated.nodes().stream().filter(n -> n.position().equals(start)).findFirst().orElse(null);
            if (root == null || generated.nodes().stream().noneMatch(n -> n.position().equals(goal)))
                return unavailable("insufficient concept coverage at start or goal", generated, 0, 0, observed.count);
            List<State> beam = List.of(new State(List.of(root), List.of(), Set.of(), 0));
            trace.event("route_assessed", beam.getFirst(), null, "source");
            Map<Pair, List<ConceptPlan.Edge>> cached = new HashMap<>();
            for (int depth = 0; depth <= MAX_EDGES && !beam.isEmpty(); depth++) {
                List<State> next = new ArrayList<>();
                for (State state : beam) {
                    observed.checkDeadline();
                    if (++expanded > MAX_EXPANDED) throw new Limit("macro state budget reached");
                    if (state.last().position().equals(goal)) {
                        if (winner == null || state.cost() < winner.cost()) winner = state;
                        trace.event("route_selected", state, null, "goal candidate");
                        continue;
                    }
                    if (depth == MAX_EDGES || winner != null && score(state, goal) >= winner.cost()) continue;
                    List<State> successors = new ArrayList<>();
                    for (var destination : generated.nodes()) {
                        if (state.nodes().stream().anyMatch(n -> n.position().equals(destination.position()))) continue;
                        Pair pair = new Pair(state.last().position(), destination.position());
                        List<ConceptPlan.Edge> edges = cached.get(pair);
                        if (edges == null) {
                            if (++checks > MAX_EDGE_CHECKS) throw new Limit("skill edge budget reached");
                            edges = SkillEdgeGenerator.connect(observed, state.last(), destination);
                            cached.put(pair, edges);
                        }
                        for (var edge : edges) {
                            // Previous digging cannot remove a floor this skill still needs.
                            // Digging beneath a checkpoint already left behind is allowed.
                            if (edge.requiredSupports().stream().anyMatch(state.removed()::contains)) continue;
                            Set<BlockPos> removed = new HashSet<>(state.removed()); removed.addAll(edge.breaks());
                            List<ConceptNodeGenerator.Node> nodes = new ArrayList<>(state.nodes()); nodes.add(destination);
                            List<ConceptPlan.Edge> path = new ArrayList<>(state.edges()); path.add(edge);
                            State successor = new State(List.copyOf(nodes), List.copyOf(path), Set.copyOf(removed), state.cost() + edge.cost());
                            trace.event("route_assessed", successor, state, "hypothetical concept/skill assessment");
                            if (destination.position().equals(goal)) {
                                if (winner == null || successor.cost() < winner.cost()) winner = successor;
                                trace.event(successor == winner ? "route_selected" : "route_rejected", successor, state, "goal cost comparison");
                            } else successors.add(successor);
                        }
                    }
                    var retained = diverse(successors, MAX_SUCCESSORS, goal);
                    for (var candidate : successors) if (!retained.contains(candidate)) trace.event("route_pruned", candidate, state, "successor budget");
                    next.addAll(retained);
                }
                beam = diverse(next, BEAM_WIDTH, goal);
                for (var candidate : next) if (!beam.contains(candidate)) trace.event("route_pruned", candidate, null, "beam budget");
            }
        } catch (Limit exhausted) { limited = exhausted.getMessage(); }
        if (winner != null) trace.event("route_finalized", winner, null, limited.isEmpty() ? "selected preview" : limited);
        if (winner != null) return new ConceptPlan(winner.nodes(), winner.edges(), "", generated.nodes().size(),
            generated.regions().size(), Math.min(expanded, MAX_EXPANDED), Math.min(checks, MAX_EDGE_CHECKS), observed.count, limited);
        return unavailable(limited.isEmpty() ? "no plan in the sparse V1 graph within five skills (not proof of no route)"
            : limited + " (not proof of no route)", generated, Math.min(expanded, MAX_EXPANDED), Math.min(checks, MAX_EDGE_CHECKS), observed.count);
    }
    private static double score(State state, BlockPos goal) {
        BlockPos p = state.last().position();
        return state.cost() + .1 * Math.hypot(goal.getX() - p.getX(), goal.getZ() - p.getZ())
            + 2 * Math.abs(goal.getY() - p.getY());
    }
    private static final class ReplayTrace {
        private final com.wavy.andynative.record.ConceptSearchJournal journal;
        private final java.util.IdentityHashMap<State, Long> ids = new java.util.IdentityHashMap<>();
        private final java.util.IdentityHashMap<State, Long> parents = new java.util.IdentityHashMap<>();
        ReplayTrace(com.wavy.andynative.record.ConceptSearchJournal journal) { this.journal = journal; }
        void event(String type, State state, State parent, String why) {
            if (journal == null) return;
            long id = ids.computeIfAbsent(state, key -> (long) ids.size() + 1);
            if (parent != null) parents.put(state, ids.getOrDefault(parent, 0L));
            JsonObject data = ConceptPlan.coord(state.last().position());
            data.addProperty("id", id); data.addProperty("parent", parents.getOrDefault(state, 0L));
            data.addProperty("reason", why); data.addProperty("prefix_cost", state.cost());
            JsonObject assessment = new JsonObject(), concepts = new JsonObject();
            for (String name : List.of("SURFACE", "CAVE")) {
                JsonObject value = new JsonObject(); value.addProperty("activation", name.equals("SURFACE") ? state.last().sample().surface() : state.last().sample().cave());
                value.addProperty("reason", "hypothetical endpoint evidence"); concepts.add(name, value);
            }
            assessment.add("concepts", concepts); data.add("assessment", assessment);
            if (!state.edges().isEmpty()) {
                var edge = state.edges().getLast(); data.addProperty("skill", edge.skill().name());
                data.addProperty("command", edge.command()); data.add("from", ConceptPlan.coord(edge.from())); data.add("to", ConceptPlan.coord(edge.to()));
            }
            journal.event(type, 0, data);
        }
    }
    private static List<State> diverse(List<State> candidates, int limit, BlockPos goal) {
        candidates.sort(Comparator.<State>comparingDouble(s -> score(s, goal))
            .thenComparingDouble(s -> s.last().position().getSquaredDistance(goal)));
        // Apply diversity both before the successor cap and before the beam cap.
        List<State> selected = new ArrayList<>(); Set<ConceptProbe.Dominant> concepts = new HashSet<>();
        for (State candidate : candidates) if (concepts.add(candidate.last().sample().dominant())) selected.add(candidate);
        for (State candidate : candidates) {
            if (selected.size() >= limit) break;
            if (!selected.contains(candidate)) selected.add(candidate);
        }
        return List.copyOf(selected);
    }
    static boolean within(BlockPos start, BlockPos p) {
        return Math.abs((long) start.getX() - p.getX()) <= HORIZONTAL_RADIUS
            && Math.abs((long) start.getZ() - p.getZ()) <= HORIZONTAL_RADIUS
            && Math.abs((long) start.getY() - p.getY()) <= VERTICAL_RADIUS;
    }
    private static ConceptPlan unavailable(String why, ConceptNodeGenerator.Generated generated, int expanded, int checks, int observations) {
        return new ConceptPlan(List.of(), List.of(), why, generated.nodes().size(), generated.regions().size(), expanded, checks, observations, "");
    }
    private static final class Limit extends RuntimeException { Limit(String message) { super(message); } }
    private static final class Observed implements ConceptWorld {
        final ConceptWorld world; final long deadline;
        final Map<BlockPos, Boolean> known = new HashMap<>(), passable = new HashMap<>(), supports = new HashMap<>(), dry = new HashMap<>();
        final Map<BlockPos, Double> costs = new HashMap<>(); final Map<BlockPos, JsonObject> features = new HashMap<>();
        final Map<String, BlockPos> surfaces = new HashMap<>(); int count;
        Observed(ConceptWorld world, long deadline) { this.world = world; this.deadline = deadline; }
        void checkDeadline() { if (System.nanoTime() > deadline) throw new Limit("preview wall-time budget reached"); }
        void charge(int units) {
            checkDeadline(); if (count + units > MAX_OBSERVATIONS) throw new Limit("terrain observation budget reached"); count += units;
        }
        public boolean known(BlockPos p) { return known.computeIfAbsent(p.toImmutable(), k -> { charge(1); return world.known(k); }); }
        public boolean passable(BlockPos p) { return known(p) && passable.computeIfAbsent(p.toImmutable(), k -> { charge(1); return world.passable(k); }); }
        public boolean support(BlockPos p) { return known(p) && supports.computeIfAbsent(p.toImmutable(), k -> { charge(1); return world.support(k); }); }
        public boolean dry(BlockPos p) { return known(p) && dry.computeIfAbsent(p.toImmutable(), k -> { charge(1); return world.dry(k); }); }
        public double breakCost(BlockPos p) { return known(p) ? costs.computeIfAbsent(p.toImmutable(), k -> { charge(1); return world.breakCost(k); }) : Double.POSITIVE_INFINITY; }
        public BlockPos surface(int x, int z) {
            String key = x + "," + z;
            if (!surfaces.containsKey(key)) { charge(1); surfaces.put(key, world.surface(x, z)); }
            return surfaces.get(key);
        }
        public JsonObject features(BlockPos p) {
            return features.computeIfAbsent(p.toImmutable(), k -> { charge(96); return world.features(k).deepCopy(); });
        }
    }
}
