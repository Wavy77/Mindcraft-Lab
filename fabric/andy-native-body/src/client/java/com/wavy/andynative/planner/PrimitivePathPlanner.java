package com.wavy.andynative.planner;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/**
 * Pure hierarchical planning helpers for describing a voxel route as a small
 * sequence of learned motor patterns. This class does not execute movement and
 * deliberately leaves {@link VoxelRoutePlanner.Move} unchanged. The complete
 * low-level route remains attached to every action so execution can continue
 * to use the existing, observed-world-safe motor planner.
 */
public final class PrimitivePathPlanner {
    public static final String COST_PROFILE = "primitive-muscle-v1";

    private PrimitivePathPlanner() {
    }

    /**
     * V1 motor memories and their deterministic price in tenths of one cost
     * unit. One unit is one repetition of the natural-language contract.
     */
    public enum Skill {
        DIG_UP(20,
            "Excavate one upward-facing section in the current horizontal column; "
                + "the attached micro-route must name every block removed and any legal elevation change."),
        DIG_DOWN(10,
            "Excavate one single-column downward section to a verified landing; one unit opens one new layer."),
        DIG_DOWN_2X1(20,
            "Excavate one layer of a two-column descent while retaining the neighboring column as the inspected safety column."),
        DIG_SIDE(20,
            "Excavate one cardinal two-block-high body section and advance into its verified feet cell."),
        DIG_STAIR_UP(40,
            "Excavate one forward-and-up stair section, preserve its step support, and advance to the higher feet cell."),
        DIG_STAIR_DOWN(40,
            "Excavate one forward-and-down stair section, including upper-lip, head, and feet clearance, then advance downward."),
        DIG_45_SIDE(40,
            "Excavate one diagonal level section, including both corner clearances and the destination body volume, then advance."),
        PLACE(5,
            "Place one block at an exact target from a preselected legal stance and support face carried by the endpoint or source route."),
        RUN(1,
            "Follow one edge of an already validated dry, collision-free micro-route without changing terrain; its explicit cells preserve turns, steps, and one-block safe descents.");

        private final int unitCostTenths;
        private final String description;

        Skill(int unitCostTenths, String description) {
            this.unitCostTenths = unitCostTenths;
            this.description = description;
        }

        public int unitCostTenths() {
            return unitCostTenths;
        }

        public String description() {
            return description;
        }

        public boolean isDigging() {
            return this != PLACE && this != RUN;
        }
    }

    public enum TaskType {
        /** Reach the endpoint stance; no endpoint interaction is implied. */
        TRAVEL,
        /** Reach the supplied stance and perform its exact terminal PLACE interaction. */
        PLACE,
        /** Reach the supplied stance and perform its direction-specific terminal digging interaction. */
        BREAK
    }

    /**
     * One candidate stance. {@code payload} is intentionally generic so a
     * caller can carry the exact target, clicked face, aim point, item, or any
     * other interaction contract through selection without regenerating it.
     */
    public record Endpoint<P>(
        String key,
        BlockPos feet,
        Skill terminalSkill,
        int terminalUnits,
        P payload
    ) {
        public Endpoint {
            if (key == null || key.isBlank()) throw new IllegalArgumentException("endpoint key must not be blank");
            feet = Objects.requireNonNull(feet, "feet").toImmutable();
            if (terminalSkill == null && terminalUnits != 0) {
                throw new IllegalArgumentException("an endpoint without a terminal skill must have zero terminal units");
            }
            if (terminalSkill != null && terminalUnits <= 0) {
                throw new IllegalArgumentException("a terminal skill must have at least one unit");
            }
        }

        public static <P> Endpoint<P> travel(String key, BlockPos feet, P payload) {
            return new Endpoint<>(key, feet, null, 0, payload);
        }

        public static <P> Endpoint<P> place(String key, BlockPos feet, int blocks, P payload) {
            return new Endpoint<>(key, feet, Skill.PLACE, blocks, payload);
        }

        public static <P> Endpoint<P> breakFrom(
            String key,
            BlockPos feet,
            Skill directedDigSkill,
            int units,
            P payload
        ) {
            if (directedDigSkill == null || !directedDigSkill.isDigging()) {
                throw new IllegalArgumentException("a break endpoint requires a digging skill");
            }
            return new Endpoint<>(key, feet, directedDigSkill, units, payload);
        }
    }

    public record RankedEndpoint<P>(Endpoint<P> endpoint, long estimatedCostTenths, int rank) {
    }

    /** A caller-provided route from the current position to one endpoint stance. */
    public record RouteOption<P>(Endpoint<P> endpoint, VoxelRoutePlanner.Result route) {
        public RouteOption {
            Objects.requireNonNull(endpoint, "endpoint");
            Objects.requireNonNull(route, "route");
        }
    }

    /**
     * One macro action. Source steps are retained for execution/debugging;
     * terminal actions have no source steps because they belong to Endpoint.
     */
    public record Action(
        Skill skill,
        BlockPos start,
        BlockPos end,
        int units,
        boolean terminal,
        List<VoxelRoutePlanner.RouteStep> sourceSteps
    ) {
        public Action {
            skill = Objects.requireNonNull(skill, "skill");
            start = Objects.requireNonNull(start, "start").toImmutable();
            end = Objects.requireNonNull(end, "end").toImmutable();
            if (units <= 0) throw new IllegalArgumentException("action units must be positive");
            sourceSteps = sourceSteps == null ? List.of() : List.copyOf(sourceSteps);
            if (terminal && !sourceSteps.isEmpty()) {
                throw new IllegalArgumentException("terminal endpoint actions cannot claim route steps");
            }
        }

        public long costTenths() {
            return Math.multiplyExact((long) skill.unitCostTenths(), units);
        }
    }

    public record Compilation(boolean supported, List<Action> actions, long scoreTenths, String reason) {
        public Compilation {
            actions = actions == null ? List.of() : List.copyOf(actions);
            reason = reason == null ? "" : reason;
        }

        static Compilation unsupported(String reason) {
            return new Compilation(false, List.of(), Long.MAX_VALUE, reason);
        }
    }

    public record Plan<P>(
        TaskType task,
        Endpoint<P> endpoint,
        List<Action> actions,
        long estimatedCostTenths,
        long scoreTenths,
        VoxelRoutePlanner.Result route
    ) {
        public Plan {
            task = Objects.requireNonNull(task, "task");
            endpoint = Objects.requireNonNull(endpoint, "endpoint");
            actions = List.copyOf(actions);
            route = Objects.requireNonNull(route, "route");
        }
    }

    /**
     * Opt one voxel search into the V1 muscle-memory prices. Collision,
     * support, breakability, and scaffold feasibility still come from the
     * supplied terrain. Legacy searches keep their existing prices because
     * the wrapper is only applied by an explicit caller.
     *
     * <p>The wrapper uses only the unavoidable horizontal RUN distance as its
     * heuristic. Vertical distance stays out because a drop may cross several
     * layers in one edge. SWIM and SPRINT_JUMP are excluded because V1 has no
     * matching motor memory.</p>
     */
    public static VoxelRoutePlanner.Terrain primitiveCostTerrain(
        VoxelRoutePlanner.Terrain terrain
    ) {
        return new PrimitiveCostTerrain(Objects.requireNonNull(terrain, "terrain"));
    }

    private record PrimitiveCostTerrain(
        VoxelRoutePlanner.Terrain base
    ) implements VoxelRoutePlanner.Terrain {
        @Override public boolean isPassable(BlockPos pos) { return base.isPassable(pos); }
        @Override public boolean hasSupport(BlockPos pos) { return base.hasSupport(pos); }
        @Override public double breakCost(BlockPos pos) { return base.breakCost(pos); }
        @Override public int maxDropDistance() { return base.maxDropDistance(); }

        /** V1 cannot execute a swim edge, so do not generate one. */
        @Override public boolean isSwimmable(BlockPos pos) { return false; }
        @Override public boolean isForbiddenSubmerged(BlockPos feet) {
            return base.isForbiddenSubmerged(feet);
        }
        @Override public int availablePlacementBlocks() { return base.availablePlacementBlocks(); }
        @Override public double placementCost(BlockPos pos) { return base.placementCost(pos); }
        @Override public double placementCost(BlockPos pos, boolean supportedBelow) {
            return base.placementCost(pos, supportedBelow);
        }

        /** V1 cannot execute a sprint-jump edge, so do not generate one. */
        @Override public boolean allowSprintJump() { return false; }

        @Override
        public boolean allowsTransition(BlockPos from, BlockPos to, VoxelRoutePlanner.Move move) {
            return move != VoxelRoutePlanner.Move.SWIM
                && move != VoxelRoutePlanner.Move.SPRINT_JUMP
                && base.allowsTransition(from, to, move);
        }

        @Override
        public double transitionCost(
            BlockPos from,
            BlockPos to,
            VoxelRoutePlanner.Move move,
            List<BlockPos> blocksToBreak,
            List<BlockPos> blocksToPlace,
            double ignoredDefaultCost
        ) {
            OptionalLong tenths = primitiveTransitionCostTenths(
                from, to, move, blocksToBreak, blocksToPlace
            );
            return tenths.isPresent() ? tenths.getAsLong() / 10.0 : Double.POSITIVE_INFINITY;
        }

        @Override
        public double routeHeuristic(BlockPos from, List<BlockPos> goals) {
            return horizontalRunHeuristic(from, goals);
        }

        @Override
        public String routeCostProfile() {
            return COST_PROFILE + ":" + base.routeCostProfile();
        }
    }

    /**
     * Rank a bounded candidate set with a deliberately simple estimate:
     * horizontal travel and small surface relief at RUN cost, larger vertical
     * gaps at the corresponding excavation cost, plus the terminal action.
     * The estimate only orders candidates; it is not used as an A* heuristic.
     */
    public static <P> List<RankedEndpoint<P>> rankCandidates(
        TaskType task,
        BlockPos start,
        Collection<Endpoint<P>> endpoints,
        int topK
    ) {
        Objects.requireNonNull(task, "task");
        Objects.requireNonNull(start, "start");
        Objects.requireNonNull(endpoints, "endpoints");
        if (topK <= 0) return List.of();

        Set<String> keys = new HashSet<>();
        List<Endpoint<P>> candidates = new ArrayList<>();
        for (Endpoint<P> endpoint : endpoints) {
            validateEndpoint(task, endpoint);
            if (!keys.add(endpoint.key())) {
                throw new IllegalArgumentException("duplicate endpoint key: " + endpoint.key());
            }
            candidates.add(endpoint);
        }
        candidates.sort(Comparator
            .comparingLong((Endpoint<P> endpoint) -> estimate(start, endpoint))
            .thenComparingInt(endpoint -> endpoint.feet().getX())
            .thenComparingInt(endpoint -> endpoint.feet().getY())
            .thenComparingInt(endpoint -> endpoint.feet().getZ())
            .thenComparing(Endpoint::key));

        List<RankedEndpoint<P>> ranked = new ArrayList<>(Math.min(topK, candidates.size()));
        for (int index = 0; index < candidates.size() && index < topK; index++) {
            Endpoint<P> endpoint = candidates.get(index);
            ranked.add(new RankedEndpoint<>(endpoint, estimate(start, endpoint), index));
        }
        return List.copyOf(ranked);
    }

    /**
     * Compare caller-provided routes for the deterministic top-K candidates.
     * Unreachable, unfinished, and unsupported routes are skipped, allowing a
     * lower-ranked candidate to succeed. Actual macro score, not the estimate,
     * selects the winner.
     */
    public static <P> Optional<Plan<P>> chooseBest(
        TaskType task,
        BlockPos start,
        Collection<RouteOption<P>> options,
        int topK
    ) {
        Objects.requireNonNull(options, "options");
        Map<String, RouteOption<P>> byKey = new HashMap<>();
        for (RouteOption<P> option : options) {
            RouteOption<P> previous = byKey.put(option.endpoint().key(), option);
            if (previous != null) {
                throw new IllegalArgumentException("duplicate route option key: " + option.endpoint().key());
            }
        }

        List<RankedEndpoint<P>> ranked = rankCandidates(
            task,
            start,
            options.stream().map(RouteOption::endpoint).toList(),
            topK
        );
        Plan<P> best = null;
        for (RankedEndpoint<P> candidate : ranked) {
            RouteOption<P> option = byKey.get(candidate.endpoint().key());
            if (option == null || !option.route().found()) continue;
            Compilation compiled = compile(option.route().steps());
            if (!compiled.supported()) continue;

            List<Action> actions = new ArrayList<>(compiled.actions());
            Endpoint<P> endpoint = candidate.endpoint();
            if (endpoint.terminalSkill() != null) {
                actions.add(new Action(
                    endpoint.terminalSkill(),
                    endpoint.feet(),
                    endpoint.feet(),
                    endpoint.terminalUnits(),
                    true,
                    List.of()
                ));
            }
            long score = score(actions);
            Plan<P> plan = new Plan<>(task, endpoint, actions,
                candidate.estimatedCostTenths(), score, option.route());
            if (best == null || score < best.scoreTenths()) best = plan;
        }
        return Optional.ofNullable(best);
    }

    /** Compile low-level route steps into supported V1 motor memories. */
    public static Compilation compile(List<VoxelRoutePlanner.RouteStep> steps) {
        if (steps == null || steps.isEmpty()) return Compilation.unsupported("route has no steps");
        List<Action> actions = new ArrayList<>();
        BlockPos cursor = steps.getFirst().feet();
        for (int index = 0; index < steps.size(); index++) {
            VoxelRoutePlanner.RouteStep step = steps.get(index);
            if (step.move() == VoxelRoutePlanner.Move.START) {
                if (index != 0) return Compilation.unsupported("START appears after the first route step");
                cursor = step.feet();
                continue;
            }
            if (step.move() == VoxelRoutePlanner.Move.SWIM
                || step.move() == VoxelRoutePlanner.Move.SPRINT_JUMP) {
                return Compilation.unsupported("unsupported V1 movement: " + step.move());
            }
            if (!step.blocksToPlace().isEmpty()) {
                return Compilation.unsupported(
                    "route scaffolding is outside V1 terminal placement: " + step.move());
            }

            Skill primary = classify(cursor, step);
            if (primary == null) {
                return Compilation.unsupported("unsupported or inconsistent route step: " + step.move());
            }
            int primaryUnits = workUnits(
                primary, cursor, step.feet(), step.blocksToPlace());
            append(actions, new Action(primary, cursor, step.feet(), primaryUnits,
                false, List.of(step)));

            cursor = step.feet();
        }
        return new Compilation(true, actions, score(actions), "compiled");
    }

    /**
     * Price one validated voxel transition with the same rules used by the
     * macro compiler. A negative result means V1 has no muscle memory for the
     * transition, so the A* edge must not be expanded under this profile.
     */
    public static long transitionCostTenths(
        BlockPos from,
        BlockPos to,
        VoxelRoutePlanner.Move move,
        List<BlockPos> blocksToBreak,
        List<BlockPos> blocksToPlace
    ) {
        Objects.requireNonNull(from, "from");
        Objects.requireNonNull(to, "to");
        Objects.requireNonNull(move, "move");
        return primitiveTransitionCostTenths(
            from, to, move, blocksToBreak, blocksToPlace).orElse(-1L);
    }

    public static long score(Collection<Action> actions) {
        long total = 0L;
        for (Action action : actions) total = Math.addExact(total, action.costTenths());
        return total;
    }

    public static long estimateTravelCostTenths(BlockPos start, BlockPos finish) {
        long horizontal = Math.abs((long) start.getX() - finish.getX())
            + Math.abs((long) start.getZ() - finish.getZ());
        long vertical = Math.abs((long) start.getY() - finish.getY());
        // Two layers may be ordinary surface relief. A larger unexplained Y
        // gap is excavation work and must not be priced as cheap running.
        long surfaceRelief = Math.min(2L, vertical);
        long excavation = Math.max(0L, vertical - surfaceRelief);
        Skill verticalSkill = finish.getY() < start.getY() ? Skill.DIG_DOWN : Skill.DIG_STAIR_UP;
        return Math.addExact(
            Math.multiplyExact(horizontal + surfaceRelief, Skill.RUN.unitCostTenths()),
            Math.multiplyExact(excavation, verticalSkill.unitCostTenths())
        );
    }

    public static double horizontalRunHeuristic(BlockPos from, Collection<BlockPos> goals) {
        if (goals == null || goals.isEmpty()) return 0.0;
        long bestHorizontal = Long.MAX_VALUE;
        for (BlockPos goal : goals) {
            long horizontal = Math.abs((long) from.getX() - goal.getX())
                + Math.abs((long) from.getZ() - goal.getZ());
            bestHorizontal = Math.min(bestHorizontal, horizontal);
        }
        // Every supported primitive transition advances by at most one
        // horizontal voxel and costs at least one RUN unit. Ignoring Y keeps
        // this admissible for multi-layer drops.
        return bestHorizontal * Skill.RUN.unitCostTenths() / 10.0;
    }

    private static long estimate(BlockPos start, Endpoint<?> endpoint) {
        long terminal = endpoint.terminalSkill() == null ? 0L
            : Math.multiplyExact((long) endpoint.terminalSkill().unitCostTenths(), endpoint.terminalUnits());
        return Math.addExact(estimateTravelCostTenths(start, endpoint.feet()), terminal);
    }

    private static void validateEndpoint(TaskType task, Endpoint<?> endpoint) {
        Objects.requireNonNull(endpoint, "endpoint");
        switch (task) {
            case TRAVEL -> {
                if (endpoint.terminalSkill() != null) {
                    throw new IllegalArgumentException("TRAVEL endpoint must not contain a terminal interaction");
                }
            }
            case PLACE -> {
                if (endpoint.terminalSkill() != Skill.PLACE) {
                    throw new IllegalArgumentException("PLACE endpoint requires terminal PLACE");
                }
            }
            case BREAK -> {
                if (endpoint.terminalSkill() == null || !endpoint.terminalSkill().isDigging()) {
                    throw new IllegalArgumentException("BREAK endpoint requires a directed digging skill");
                }
            }
        }
    }

    private static Skill classify(BlockPos from, VoxelRoutePlanner.RouteStep step) {
        int dx = step.feet().getX() - from.getX();
        int dy = step.feet().getY() - from.getY();
        int dz = step.feet().getZ() - from.getZ();
        int horizontalAxes = (dx == 0 ? 0 : 1) + (dz == 0 ? 0 : 1);
        return switch (step.move()) {
            case WALK, STEP_UP ->
                step.blocksToBreak().isEmpty() && step.blocksToPlace().isEmpty() ? Skill.RUN : null;
            case DROP -> dy == -1
                && step.blocksToBreak().isEmpty()
                && step.blocksToPlace().isEmpty() ? Skill.RUN : null;
            case DIG_HORIZONTAL -> {
                if (step.blocksToBreak().isEmpty()) yield null;
                yield horizontalAxes == 2 ? Skill.DIG_45_SIDE : Skill.DIG_SIDE;
            }
            case DIG_UP -> {
                if (step.blocksToBreak().isEmpty()) yield null;
                yield dy > 0 && horizontalAxes > 0 ? Skill.DIG_STAIR_UP : Skill.DIG_UP;
            }
            case DIG_DOWN -> {
                if (step.blocksToBreak().isEmpty()) yield null;
                if (distinctHorizontalColumns(step.blocksToBreak()) >= 2) yield Skill.DIG_DOWN_2X1;
                yield dy < 0 && horizontalAxes > 0 ? Skill.DIG_STAIR_DOWN : Skill.DIG_DOWN;
            }
            case START, SWIM, SPRINT_JUMP, SLOW_BRIDGE, PLACE_UP -> null;
        };
    }

    /** The one-edge equivalent of {@link #compile(List)} in integer tenths. */
    private static OptionalLong primitiveTransitionCostTenths(
        BlockPos from,
        BlockPos to,
        VoxelRoutePlanner.Move move,
        List<BlockPos> blocksToBreak,
        List<BlockPos> blocksToPlace
    ) {
        List<BlockPos> breaks = blocksToBreak == null ? List.of() : blocksToBreak;
        List<BlockPos> placements = blocksToPlace == null ? List.of() : blocksToPlace;
        if (!placements.isEmpty()) return OptionalLong.empty();
        Skill primary = classify(from, new VoxelRoutePlanner.RouteStep(to, move, breaks, placements));
        if (primary == null) return OptionalLong.empty();
        int primaryUnits = workUnits(primary, from, to, placements);
        return OptionalLong.of(
            Math.multiplyExact((long) primary.unitCostTenths(), primaryUnits));
    }

    private static int workUnits(
        Skill skill,
        BlockPos from,
        BlockPos to,
        List<BlockPos> placements
    ) {
        if (skill == Skill.PLACE) return Math.max(1, placements.size());
        if (skill != Skill.RUN) return 1;
        return Math.max(1, Math.max(
            Math.abs(to.getX() - from.getX()),
            Math.max(
                Math.abs(to.getY() - from.getY()),
                Math.abs(to.getZ() - from.getZ())
            )
        ));
    }

    private static int distinctHorizontalColumns(List<BlockPos> blocks) {
        Set<Long> columns = new HashSet<>();
        for (BlockPos block : blocks) {
            columns.add(((long) block.getX() << 32) ^ (block.getZ() & 0xffffffffL));
        }
        return columns.size();
    }

    private static void append(List<Action> actions, Action next) {
        if (actions.isEmpty()) {
            actions.add(next);
            return;
        }
        Action previous = actions.getLast();
        if (!previous.terminal()
            && !next.terminal()
            && previous.skill() == next.skill()
            && previous.end().equals(next.start())) {
            List<VoxelRoutePlanner.RouteStep> source = new ArrayList<>(previous.sourceSteps());
            source.addAll(next.sourceSteps());
            actions.set(actions.size() - 1, new Action(
                previous.skill(),
                previous.start(),
                next.end(),
                Math.addExact(previous.units(), next.units()),
                false,
                source
            ));
            return;
        }
        actions.add(next);
    }
}
