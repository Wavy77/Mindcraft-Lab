package com.wavy.andynative.planner;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/** Bounded classical A* over integer player-feet positions. */
public final class VoxelRoutePlanner {
    public static final int DEFAULT_MAX_EXPANDED = 8_192;
    public static final int DEFAULT_HORIZONTAL_RADIUS = 72;
    public static final int DEFAULT_VERTICAL_RADIUS = 40;
    public static final int MAX_SAFE_DROP = 3;

    private static final int[][] CARDINALS = {
        { 1, 0 },
        { -1, 0 },
        { 0, 1 },
        { 0, -1 },
    };
    private static final int[][] DIAGONALS = {
        { 1, 1 },
        { 1, -1 },
        { -1, 1 },
        { -1, -1 },
    };
    private static final double SQRT_TWO = Math.sqrt(2.0);
    /** Slow bridging is deliberately dearer than walking but remains cheaper
     * than entering water in the live terrain cost model. */
    private static final double SLOW_BRIDGE_MOTOR_COST = 2.50;

    private VoxelRoutePlanner() {
    }

    public interface Terrain {
        boolean isPassable(BlockPos pos);

        boolean hasSupport(BlockPos pos);

        /** Zero for air-like cells, finite positive cost for safe breakable cells,
         * and positive infinity for cells the route must not alter. */
        double breakCost(BlockPos pos);

        /** Maximum clear-air drop accepted by this terrain snapshot. The
         * default remains zero-damage vanilla distance; live terrain may raise
         * it when current health can safely pay a bounded damage budget. */
        default int maxDropDistance() {
            return MAX_SAFE_DROP;
        }

        /** True for collision-free water cells the motor may traverse. */
        default boolean isSwimmable(BlockPos pos) {
            return false;
        }

        /** Optional terrain-specific swimming exclusion. Ordinary water,
         * including a two-source-block column, is traversable by default. */
        default boolean isForbiddenSubmerged(BlockPos feet) {
            return false;
        }

        /** Number of ordinary expendable blocks available to scaffold this
         * route. Zero keeps placement transitions disabled. */
        default int availablePlacementBlocks() {
            return 0;
        }

        /** Finite positive cost when this replaceable cell can receive an
         * ordinary support block; infinity when placement is unsafe. */
        default double placementCost(BlockPos pos) {
            return Double.POSITIVE_INFINITY;
        }

        default double placementCost(BlockPos pos, boolean supportedBelow) {
            return placementCost(pos);
        }

        /** Whether this particular search may introduce a sprint-jump edge. */
        default boolean allowSprintJump() {
            return true;
        }

        default boolean allowsTransition(BlockPos from, BlockPos to, Move move) {
            return true;
        }

        /**
         * Price one already validated low-level transition. The default preserves
         * the voxel planner's historical terrain/tool cost. Higher-level planners
         * may wrap Terrain and substitute a deterministic motor-skill cost without
         * duplicating collision, breakability, fluid, or scaffold validation.
         */
        default double transitionCost(
            BlockPos from,
            BlockPos to,
            Move move,
            List<BlockPos> blocksToBreak,
            List<BlockPos> blocksToPlace,
            double defaultCost
        ) {
            return defaultCost;
        }

        /** Admissible remaining-cost estimate for this transition cost profile. */
        default double routeHeuristic(BlockPos from, List<BlockPos> goals) {
            return VoxelRoutePlanner.heuristicToAny(from, goals);
        }

        /** Stable identity used by resumable-query owners to avoid cache mixing. */
        default String routeCostProfile() {
            return "voxel-v1";
        }
    }

    public enum Move {
        START,
        WALK,
        STEP_UP,
        DROP,
        SWIM,
        DIG_HORIZONTAL,
        DIG_UP,
        DIG_DOWN,
        SLOW_BRIDGE,
        SPRINT_JUMP,
        PLACE_UP
    }

    public enum Status {
        SEARCHING,
        FOUND,
        NO_ROUTE,
        SEARCH_LIMIT,
        INVALID_START,
        INVALID_GOAL
    }

    /** Exact ghost target and motor intent. Voxel routes leave this absent. */
    public record Motion(Vec3d position, boolean run, boolean jump, JumpLaunch launch) {
        public Motion(Vec3d position, boolean run, boolean jump) { this(position, run, jump, null); }
    }

    public record JumpLaunch(Vec3d takeoff, float yaw, boolean sprint) {}

    public record RouteStep(
        BlockPos feet,
        Move move,
        List<BlockPos> blocksToBreak,
        List<BlockPos> blocksToPlace,
        Motion motion
    ) {
        public RouteStep(BlockPos feet, Move move, List<BlockPos> breaks, List<BlockPos> places) {
            this(feet, move, breaks, places, null);
        }

        public Vec3d position() {
            return motion == null ? Vec3d.ofBottomCenter(feet) : motion.position();
        }

        public RouteStep {
            feet = feet.toImmutable();
            blocksToBreak = List.copyOf(blocksToBreak);
            blocksToPlace = List.copyOf(blocksToPlace);
        }
    }

    public record Result(Status status, List<RouteStep> steps, int expanded, double cost, String reason) {
        public boolean found() {
            return status == Status.FOUND;
        }
    }

    /** Per-branch terrain edits prevent reusing a mined floor or walking through a placed scaffold. */
    public record Edits(Set<BlockPos> removed, Set<BlockPos> placed) {
        public static final Edits NONE = new Edits(Set.of(), Set.of());
        public Edits {
            removed = Set.copyOf(removed);
            placed = Set.copyOf(placed);
        }
        Edits after(Edge edge) {
            if (edge.breaks().isEmpty() && edge.placements().isEmpty()) return this;
            Set<BlockPos> broken = new HashSet<>(removed);
            Set<BlockPos> built = new HashSet<>(placed);
            broken.addAll(edge.breaks());
            built.removeAll(edge.breaks());
            built.addAll(edge.placements());
            broken.removeAll(edge.placements());
            return new Edits(broken, built);
        }
    }

    /** Infinity means the state cannot interact; a finite nonnegative value is the final interaction cost. */
    public interface InteractionGoal {
        double cost(BlockPos feet, Terrain projectedTerrain, Edits edits);
        double lowerBound(BlockPos feet);
    }

    public static Terrain projected(Terrain terrain, Edits edits) {
        return new ProjectedTerrain(terrain, edits);
    }

    private record ProjectedTerrain(Terrain base, Edits edits) implements Terrain {
        public boolean isPassable(BlockPos pos) {
            return edits.removed().contains(pos) || !edits.placed().contains(pos) && base.isPassable(pos);
        }
        public boolean hasSupport(BlockPos pos) {
            return edits.placed().contains(pos) || !edits.removed().contains(pos) && base.hasSupport(pos);
        }
        public double breakCost(BlockPos pos) {
            if (edits.removed().contains(pos)) return 0.0;
            return edits.placed().contains(pos) ? 4.0 : base.breakCost(pos);
        }
        public boolean isSwimmable(BlockPos pos) {
            return !edits.placed().contains(pos) && !edits.removed().contains(pos) && base.isSwimmable(pos);
        }
        public boolean isForbiddenSubmerged(BlockPos pos) { return base.isForbiddenSubmerged(pos); }
        public int maxDropDistance() { return base.maxDropDistance(); }
        public int availablePlacementBlocks() { return base.availablePlacementBlocks(); }
        public boolean allowsTransition(BlockPos from, BlockPos to, Move move) {
            return base.allowsTransition(from, to, move);
        }
        public double transitionCost(BlockPos from, BlockPos to, Move move,
            List<BlockPos> breaks, List<BlockPos> placements, double defaultCost) {
            return base.transitionCost(from, to, move, breaks, placements, defaultCost);
        }
        public double routeHeuristic(BlockPos from, List<BlockPos> goals) {
            return base.routeHeuristic(from, goals);
        }
        public String routeCostProfile() { return base.routeCostProfile(); }
        public double placementCost(BlockPos pos) {
            return edits.placed().contains(pos) ? Double.POSITIVE_INFINITY : base.placementCost(pos, hasSupport(pos.down()));
        }
        public boolean allowSprintJump() { return base.allowSprintJump(); }
    }

    private record SearchNode(BlockPos pos, int placementsUsed, boolean supportedByPlacement, Edits edits) {
        private SearchNode {
            pos = pos.toImmutable();
        }
    }

    private record Frontier(SearchNode node, double estimatedTotal, double cost) {
    }

    private record Edge(
        BlockPos destination,
        Move move,
        List<BlockPos> breaks,
        List<BlockPos> placements,
        boolean supportedByPlacement,
        double cost
    ) {
    }

    private record Previous(SearchNode node, Move move, List<BlockPos> breaks, List<BlockPos> placements) {
    }

    public static Result findRoute(Terrain terrain, BlockPos requestedStart, BlockPos goal) {
        return findRouteToAny(
            terrain,
            requestedStart,
            List.of(goal),
            DEFAULT_MAX_EXPANDED,
            DEFAULT_HORIZONTAL_RADIUS,
            DEFAULT_VERTICAL_RADIUS
        );
    }

    public static Result findRoute(
        Terrain terrain,
        BlockPos requestedStart,
        BlockPos goal,
        int maxExpanded,
        int horizontalRadius,
        int verticalRadius
    ) {
        return findRouteToAny(
            terrain,
            requestedStart,
            List.of(goal),
            maxExpanded,
            horizontalRadius,
            verticalRadius
        );
    }

    /**
     * Run one A* search toward a region of interchangeable feet positions. This
     * is materially cheaper than restarting A* once per candidate, and is useful
     * for item pickup where several neighboring player hitboxes can collect the
     * same entity.
     */
    public static Result findRouteToAny(
        Terrain terrain,
        BlockPos requestedStart,
        List<BlockPos> requestedGoals
    ) {
        return findRouteToAny(
            terrain,
            requestedStart,
            requestedGoals,
            DEFAULT_MAX_EXPANDED,
            DEFAULT_HORIZONTAL_RADIUS,
            DEFAULT_VERTICAL_RADIUS
        );
    }

    public static Result findRouteToAny(
        Terrain terrain,
        BlockPos requestedStart,
        List<BlockPos> requestedGoals,
        int maxExpanded,
        int horizontalRadius,
        int verticalRadius
    ) {
        return search(terrain, requestedStart, requestedGoals, maxExpanded, horizontalRadius, verticalRadius, null);
    }

    public static Result findInteractionRoute(
        Terrain terrain, BlockPos start, List<BlockPos> targets, InteractionGoal interaction
    ) {
        return search(terrain, start, targets, DEFAULT_MAX_EXPANDED,
            DEFAULT_HORIZONTAL_RADIUS, DEFAULT_VERTICAL_RADIUS, interaction);
    }

    private static Result search(
        Terrain terrain, BlockPos requestedStart, List<BlockPos> requestedGoals,
        int maxExpanded, int horizontalRadius, int verticalRadius, InteractionGoal interaction
    ) {
        SearchSession session = startSearch(terrain, requestedStart, requestedGoals,
            maxExpanded, horizontalRadius, verticalRadius, interaction);
        Result result;
        do { result = session.advance(Integer.MAX_VALUE, Long.MAX_VALUE); }
        while (result.status() == Status.SEARCHING);
        return result;
    }

    /** Resumable search. Only advance() reads terrain; call it on the client thread. */
    public static SearchSession startSearch(
        Terrain terrain, BlockPos start, List<BlockPos> goals, int maxExpanded,
        int horizontalRadius, int verticalRadius, InteractionGoal interaction
    ) {
        return startSearch(terrain, start, goals, maxExpanded, horizontalRadius,
            verticalRadius, interaction, DestinationFilter.Mode.APPLY);
    }

    public static SearchSession startSearch(
        Terrain terrain, BlockPos start, List<BlockPos> goals, int maxExpanded,
        int horizontalRadius, int verticalRadius, InteractionGoal interaction,
        DestinationFilter.Mode destinationFilter
    ) {
        return new SearchSession(terrain, start, goals, maxExpanded,
            horizontalRadius, verticalRadius, interaction,
            java.util.Objects.requireNonNull(destinationFilter));
    }

    public static final class SearchSession {
        private final Terrain terrain;
        private final InteractionGoal interaction;
        private final int maxExpanded, horizontalRadius, verticalRadius;
        private final BlockPos start;
        private final List<BlockPos> goals;
        private final Set<BlockPos> goalSet;
        private final int minimumGoalY, maximumGoalY;
        private final PriorityQueue<Frontier> open = new PriorityQueue<>(Comparator
            .comparingDouble(Frontier::estimatedTotal).thenComparingDouble(Frontier::cost));
        private final Map<SearchNode, Double> costs = new HashMap<>();
        private final Map<SearchNode, Previous> previous = new HashMap<>();
        private final Set<SearchNode> closed = new HashSet<>();
        private final SearchNode startNode;
        private SearchNode bestGoal;
        private double bestTotal = Double.POSITIVE_INFINITY;
        private int expanded;
        private Result finished;

        private SearchSession(Terrain terrain, BlockPos requestedStart, List<BlockPos> requestedGoals,
            int maxExpanded, int horizontalRadius, int verticalRadius, InteractionGoal interaction,
            DestinationFilter.Mode destinationFilter) {
            this.terrain = terrain;
            this.interaction = interaction;
            this.maxExpanded = Math.max(1, maxExpanded);
            this.horizontalRadius = horizontalRadius;
            this.verticalRadius = verticalRadius;
            this.start = normalizeStart(terrain, requestedStart);
            this.goals = requestedGoals == null ? List.of() : requestedGoals.stream()
                .filter(goal -> goal != null).map(BlockPos::toImmutable).distinct()
                .filter(goal -> destinationFilter == DestinationFilter.Mode.SKIP
                    || interaction != null || DestinationFilter.accepts(terrain, goal)).toList();
            this.goalSet = new HashSet<>(goals);
            this.minimumGoalY = goals.stream().mapToInt(BlockPos::getY).min().orElse(requestedStart.getY());
            this.maximumGoalY = goals.stream().mapToInt(BlockPos::getY).max().orElse(requestedStart.getY());
            this.startNode = start == null ? null : new SearchNode(start, 0, false, Edits.NONE);
            if (start == null) {
                finished = failure(Status.INVALID_START, 0, "no standable start near player");
            } else if (goals.isEmpty()) {
                finished = failure(Status.INVALID_GOAL, 0,
                    destinationFilter == DestinationFilter.Mode.SKIP ? "no destination coordinates supplied"
                        : "no goal is standable, swimmable, safely excavatable, or scaffold-reachable");
            } else if (interaction == null && goalSet.contains(start)) {
                finished = new Result(Status.FOUND,
                    List.of(new RouteStep(start, Move.START, List.of(), List.of())), 0, 0.0, "already at goal");
            } else {
                costs.put(startNode, 0.0);
                open.add(new Frontier(startNode, lowerBound(start), 0.0));
            }
        }

        private double lowerBound(BlockPos pos) {
            return interaction == null ? terrain.routeHeuristic(pos, goals) : interaction.lowerBound(pos);
        }

        public int expanded() { return expanded; }

        public Result stopAtBudget() {
            if (finished == null && bestGoal != null) {
                Result incumbent = reconstruct(startNode, bestGoal, previous, expanded, bestTotal);
                finished = new Result(Status.FOUND, incumbent.steps(), expanded, bestTotal,
                    "feasible approach at wall-time limit; optimality unproven");
            }
            if (finished == null) finished = failure(Status.SEARCH_LIMIT, expanded, "planning wall-time budget exhausted");
            return finished;
        }

        public Result advance(int expansionAllowance, long deadlineNanos) {
            if (finished != null) return finished;
            int slice = 0;
            while (!open.isEmpty()) {
                if (slice >= expansionAllowance || System.nanoTime() >= deadlineNanos) {
                    return failure(Status.SEARCHING, expanded, "planning_pending");
                }
                Frontier current = open.poll();
                if (bestGoal != null && current.estimatedTotal() >= bestTotal) {
                    return finished = reconstruct(startNode, bestGoal, previous, expanded, bestTotal);
                }
                if (closed.contains(current.node())) continue;
                closed.add(current.node());
                expanded++;
                slice++;
                Terrain projected = interaction == null ? terrain : new ProjectedTerrain(terrain, current.node().edits());
                if (interaction != null) {
                    double total = current.cost() + interaction.cost(current.node().pos(), projected, current.node().edits());
                    if (total < bestTotal) {
                        bestTotal = total;
                        bestGoal = current.node();
                    }
                } else if (goalSet.contains(current.node().pos())) {
                    return finished = reconstruct(startNode, current.node(), previous, expanded, current.cost());
                }
                if (expanded >= maxExpanded) {
                    if (bestGoal != null) {
                        Result incumbent = reconstruct(startNode, bestGoal, previous, expanded, bestTotal);
                        return finished = new Result(incumbent.status(), incumbent.steps(), expanded, bestTotal,
                            "mining approach found at expansion limit; optimality unproven");
                    }
                    return finished = failure(Status.SEARCH_LIMIT, expanded, "A* expansion limit reached");
                }
                for (Edge edge : edges(projected, current.node())) {
                    if (!terrain.allowsTransition(current.node().pos(), edge.destination(), edge.move())) continue;
                    if (!withinBounds(start, minimumGoalY, maximumGoalY, edge.destination(),
                        horizontalRadius, verticalRadius)) continue;
                    int placementsUsed = current.node().placementsUsed() + edge.placements().size();
                    SearchNode destination = new SearchNode(edge.destination(), placementsUsed,
                        edge.supportedByPlacement(), interaction == null ? Edits.NONE : current.node().edits().after(edge));
                    if (closed.contains(destination)) continue;
                    double transitionCost = terrain.transitionCost(
                        current.node().pos(),
                        edge.destination(),
                        edge.move(),
                        edge.breaks(),
                        edge.placements(),
                        edge.cost()
                    );
                    if (!Double.isFinite(transitionCost) || transitionCost < 0.0) continue;
                    double nextCost = current.cost() + transitionCost;
                    if (nextCost + 1.0e-7 >= costs.getOrDefault(destination, Double.POSITIVE_INFINITY)) continue;
                    costs.put(destination, nextCost);
                    previous.put(destination, new Previous(current.node(), edge.move(), edge.breaks(), edge.placements()));
                    open.add(new Frontier(destination, nextCost + lowerBound(edge.destination()), nextCost));
                }
            }
            return finished = bestGoal == null
                ? failure(Status.NO_ROUTE, expanded, "no route through loaded terrain")
                : reconstruct(startNode, bestGoal, previous, expanded, bestTotal);
        }
    }

    /** Recheck a planned edge against current terrain without changing the search state. */
    static boolean canTraverseUnedited(Terrain terrain, BlockPos from, RouteStep step) {
        return terrain.allowsTransition(from, step.feet(), step.move())
            && edges(terrain, new SearchNode(from, 0, false, Edits.NONE)).stream()
                .anyMatch(edge -> edge.destination().equals(step.feet()) && edge.move() == step.move()
                    && edge.breaks().isEmpty() && edge.placements().isEmpty());
    }

    private static List<Edge> edges(Terrain terrain, SearchNode current) {
        BlockPos from = current.pos();
        List<Edge> result = new ArrayList<>(16);
        boolean swimming = isSwimPosition(terrain, from);
        boolean placementAnchor = terrain.hasSupport(from.down()) || current.supportedByPlacement();
        int remainingPlacements = Math.max(0, terrain.availablePlacementBlocks() - current.placementsUsed());
        // A single-column digdown opens exactly one floor layer. Require a
        // known safe landing underneath; execution observes it before replanning.
        BlockPos below = from.down();
        double downwardBreakCost = terrain.breakCost(below);
        // The current node's body volume may have been excavated by an earlier
        // route edge, although ordinary travel searches still read base terrain.
        if (!swimming && terrain.hasSupport(below)
            && terrain.hasSupport(below.down())
            && !terrain.isPassable(below)
            && Double.isFinite(downwardBreakCost)) {
            result.add(new Edge(below, Move.DIG_DOWN, List.of(below), List.of(),
                false, 1.0 + downwardBreakCost));
        }
        for (int[] direction : CARDINALS) {
            BlockPos horizontal = from.add(direction[0], 0, direction[1]);

            if (isSwimPosition(terrain, horizontal)) {
                result.add(new Edge(horizontal, Move.SWIM, List.of(), List.of(), false, 4.0));
            }

            // Enter a water surface one block below a dry ledge. Previously
            // this topology had no edge at all: the same-level cell is air so
            // it is not swimmable, while DROP rejects the water cell because
            // water is deliberately not ordinary passable terrain. That left
            // Andy stranded on small dry supports beside shallow water even
            // though the water and an excavatable route beyond it were safe.
            BlockPos waterBelow = horizontal.down();
            if (terrain.isPassable(horizontal)
                && terrain.isPassable(horizontal.up())
                && isSwimPosition(terrain, waterBelow)) {
                result.add(new Edge(
                    waterBelow,
                    Move.SWIM,
                    List.of(),
                    List.of(),
                    false,
                    4.25
                ));
            }

            Edge level = bodyEdge(terrain, horizontal, Move.WALK, Move.DIG_HORIZONTAL, 1.0);
            if (level != null) result.add(level);

            if (terrain.allowSprintJump()) {
                for (int distance = 2; distance <= 4; distance++) {
                    Edge sprintJump = sprintJumpEdge(
                        terrain,
                        from,
                        current.supportedByPlacement(),
                        direction[0],
                        direction[1],
                        distance
                    );
                    if (sprintJump != null) result.add(sprintJump);
                }
            }

            BlockPos up = horizontal.up();
            Edge ascending = ascendingEdge(terrain, from, horizontal, up);
            if (ascending != null) result.add(ascending);

            for (int drop = 1; drop <= Math.max(1, terrain.maxDropDistance()); drop++) {
                BlockPos down = horizontal.down(drop);
                if (!clearDropColumn(terrain, horizontal, down)) break;
                if (isStandable(terrain, down)) {
                    result.add(new Edge(
                        down,
                        Move.DROP,
                        List.of(),
                        List.of(),
                        false,
                        1.0 + drop * 0.18
                    ));
                    break;
                }
            }

            BlockPos downDig = horizontal.down();
            Edge descending = descendingEdge(terrain, downDig);
            if (descending != null) result.add(descending);

            BlockPos bridgeSupport = horizontal.down();
            double bridgePlacementCost = terrain.placementCost(bridgeSupport);
            List<BlockPos> bridgeBreaks = new ArrayList<>(2);
            double bridgeBreakCost = 0.0;
            boolean bridgeBodyClearable = true;
            for (BlockPos occupied : List.of(horizontal.up(), horizontal)) {
                if (terrain.isPassable(occupied)) continue;
                double breakCost = terrain.breakCost(occupied);
                if (!Double.isFinite(breakCost)) {
                    bridgeBodyClearable = false;
                    break;
                }
                bridgeBreaks.add(occupied.toImmutable());
                bridgeBreakCost += breakCost;
            }
            if (remainingPlacements > 0
                && placementAnchor
                && bridgeBodyClearable
                && !terrain.hasSupport(bridgeSupport)
                && Double.isFinite(bridgePlacementCost)) {
                result.add(new Edge(
                    horizontal,
                    bridgeBreaks.isEmpty() ? Move.SLOW_BRIDGE : Move.DIG_HORIZONTAL,
                    bridgeBreaks,
                    List.of(bridgeSupport),
                    true,
                    SLOW_BRIDGE_MOTOR_COST + bridgePlacementCost + bridgeBreakCost
                ));
            }
        }

        BlockPos towerDestination = from.up();
        double towerPlacementCost = terrain.placementCost(from, placementAnchor);
        if (remainingPlacements > 0
            && placementAnchor
            && terrain.isPassable(towerDestination)
            && terrain.isPassable(towerDestination.up())
            && Double.isFinite(towerPlacementCost)) {
            result.add(new Edge(
                towerDestination,
                Move.PLACE_UP,
                List.of(),
                List.of(from),
                true,
                1.45 + towerPlacementCost
            ));
        }
        for (int[] direction : DIAGONALS) {
            if (!diagonalCorridorClear(terrain, from, direction[0], direction[1])) continue;
            BlockPos diagonal = from.add(direction[0], 0, direction[1]);
            if (isSwimPosition(terrain, diagonal)) {
                result.add(new Edge(diagonal, Move.SWIM, List.of(), List.of(), false, 4.0 * SQRT_TWO));
            }
            // Diagonal excavation, steps, and drops need a larger swept-volume
            // model. Keep diagonals to ordinary level walking so Andy never
            // clips through touching corners or mines a one-block shortcut.
            if (isStandable(terrain, diagonal)) {
                result.add(new Edge(diagonal, Move.WALK, List.of(), List.of(), false, SQRT_TWO));
            }
        }
        if (swimming) {
            for (BlockPos vertical : List.of(from.up(), from.down())) {
                if (isSwimPosition(terrain, vertical)) {
                    result.add(new Edge(vertical, Move.SWIM, List.of(), List.of(), false, 4.5));
                }
            }
        }
        return result;
    }

    /**
     * Produce a conservative cardinal sprint-jump edge. Two-block jumps can
     * start from rest; three- and four-block jumps require one and two clear
     * runway cells behind the takeoff block respectively. Every occupied cell
     * in the jump corridor is required to be open, and the destination must be
     * a dry standable landing. The edge cost is finite but slightly higher than
     * walking the same distance, so A* uses it for gaps and useful shortcuts,
     * not ordinary flat-ground travel.
     */
    private static Edge sprintJumpEdge(
        Terrain terrain,
        BlockPos from,
        boolean supportedByPlannedPlacement,
        int dx,
        int dz,
        int distance
    ) {
        boolean clearDryTakeoff = terrain.isPassable(from) && terrain.isPassable(from.up());
        if (!clearDryTakeoff
            || (!terrain.hasSupport(from.down()) && !supportedByPlannedPlacement)) {
            return null;
        }
        int runway = Math.max(0, distance - 2);
        for (int step = 1; step <= runway; step++) {
            BlockPos behind = from.add(-dx * step, 0, -dz * step);
            if (!isStandable(terrain, behind)) return null;
        }

        BlockPos destination = from.add(dx * distance, 0, dz * distance);
        if (!isStandable(terrain, destination) || isSwimPosition(terrain, destination)) return null;
        for (int step = 1; step < distance; step++) {
            BlockPos corridor = from.add(dx * step, 0, dz * step);
            if (!terrain.isPassable(corridor)
                || !terrain.isPassable(corridor.up())
                || !terrain.isPassable(corridor.up(2))) {
                return null;
            }
        }
        if (!terrain.isPassable(destination.up(2))) return null;

        double cost = distance + 0.40 + Math.max(0, distance - 2) * 0.30;
        return new Edge(destination, Move.SPRINT_JUMP, List.of(), List.of(), false, cost);
    }

    private static Edge ascendingEdge(
        Terrain terrain,
        BlockPos from,
        BlockPos support,
        BlockPos destination
    ) {
        if (!terrain.hasSupport(support)) return null;
        List<BlockPos> breaks = new ArrayList<>(3);
        double cost = 1.45;
        // Preserve the horizontal support as the stair. Clear the arc over the
        // current head and the two cells occupied after stepping up.
        for (BlockPos occupied : List.of(from.up(2), destination.up(), destination)) {
            if (terrain.isPassable(occupied)) continue;
            double breakCost = terrain.breakCost(occupied);
            if (!Double.isFinite(breakCost)) return null;
            if (!breaks.contains(occupied)) {
                breaks.add(occupied.toImmutable());
                cost += breakCost;
            }
        }
        return new Edge(
            destination,
            breaks.isEmpty() ? Move.STEP_UP : Move.DIG_UP,
            breaks,
            List.of(),
            false,
            cost
        );
    }

    private static Edge descendingEdge(Terrain terrain, BlockPos destination) {
        if (!terrain.hasSupport(destination.down())) return null;
        List<BlockPos> breaks = new ArrayList<>(3);
        double cost = 1.65;
        // A diagonal descent sweeps through both the current-height entry pose
        // and the one-block-lower destination pose. Clear top-down so Andy can
        // see and enter the lower two cells instead of aiming through the upper
        // lip forever.
        for (BlockPos occupied : List.of(destination.up(2), destination.up(), destination)) {
            if (terrain.isPassable(occupied)) continue;
            double breakCost = terrain.breakCost(occupied);
            if (!Double.isFinite(breakCost)) return null;
            breaks.add(occupied.toImmutable());
            cost += breakCost;
        }
        return breaks.isEmpty()
            ? null
            : new Edge(destination, Move.DIG_DOWN, breaks, List.of(), false, cost);
    }

    private static Edge bodyEdge(
        Terrain terrain,
        BlockPos feet,
        Move clearMove,
        Move diggingMove,
        double baseCost
    ) {
        if (!terrain.hasSupport(feet.down())) return null;
        List<BlockPos> breaks = new ArrayList<>(2);
        double cost = baseCost;
        // Clear the destination body volume from head to feet.
        for (BlockPos occupied : List.of(feet.up(), feet)) {
            if (terrain.isPassable(occupied)) continue;
            double breakCost = terrain.breakCost(occupied);
            if (!Double.isFinite(breakCost)) return null;
            breaks.add(occupied.toImmutable());
            cost += breakCost;
        }
        return new Edge(feet, breaks.isEmpty() ? clearMove : diggingMove, breaks, List.of(), false, cost);
    }

    private static boolean clearDropColumn(Terrain terrain, BlockPos top, BlockPos bottom) {
        for (int y = bottom.getY(); y <= top.getY() + 1; y++) {
            if (!terrain.isPassable(new BlockPos(top.getX(), y, top.getZ()))) return false;
        }
        return true;
    }

    private static BlockPos normalizeStart(Terrain terrain, BlockPos requested) {
        if (isStandable(terrain, requested) || isSwimPosition(terrain, requested)) {
            return requested.toImmutable();
        }
        for (int dy : new int[] { -1, 1, -2, 2 }) {
            BlockPos candidate = requested.add(0, dy, 0);
            if (isStandable(terrain, candidate) || isSwimPosition(terrain, candidate)) {
                return candidate.toImmutable();
            }
        }
        return null;
    }

    static boolean isStandable(Terrain terrain, BlockPos feet) {
        return terrain.isPassable(feet)
            && terrain.isPassable(feet.up())
            && terrain.hasSupport(feet.down());
    }

    static boolean isSwimPosition(Terrain terrain, BlockPos feet) {
        return terrain.isSwimmable(feet) && !terrain.isForbiddenSubmerged(feet);
    }

    private static boolean diagonalCorridorClear(
        Terrain terrain,
        BlockPos from,
        int dx,
        int dz
    ) {
        return bodyOpenWithoutDigging(terrain, from.add(dx, 0, 0))
            && bodyOpenWithoutDigging(terrain, from.add(0, 0, dz));
    }

    private static boolean bodyOpenWithoutDigging(Terrain terrain, BlockPos feet) {
        if (isSwimPosition(terrain, feet)) return true;
        boolean feetOpen = terrain.isPassable(feet) || terrain.isSwimmable(feet);
        boolean headOpen = terrain.isPassable(feet.up()) || terrain.isSwimmable(feet.up());
        return feetOpen && headOpen;
    }

    private static boolean withinBounds(
        BlockPos start,
        int minimumGoalY,
        int maximumGoalY,
        BlockPos candidate,
        int horizontalRadius,
        int verticalRadius
    ) {
        int dx = candidate.getX() - start.getX();
        int dz = candidate.getZ() - start.getZ();
        if (dx * dx + dz * dz > horizontalRadius * horizontalRadius) return false;
        int minimumY = Math.min(start.getY(), minimumGoalY) - verticalRadius;
        int maximumY = Math.max(start.getY(), maximumGoalY) + verticalRadius;
        return candidate.getY() >= minimumY && candidate.getY() <= maximumY;
    }

    private static double heuristicToAny(BlockPos from, List<BlockPos> goals) {
        double best = Double.POSITIVE_INFINITY;
        for (BlockPos goal : goals) best = Math.min(best, heuristic(from, goal));
        return Double.isFinite(best) ? best : 0.0;
    }

    private static double heuristic(BlockPos from, BlockPos goal) {
        int dx = Math.abs(from.getX() - goal.getX());
        int dz = Math.abs(from.getZ() - goal.getZ());
        int descent = Math.max(0, from.getY() - goal.getY());
        int diagonal = Math.min(dx, dz);
        int straight = Math.max(dx, dz) - diagonal;
        // Horizontal travel and ascent can share one edge. Do not charge
        // another full vertical step: drops cost only 0.18 per block fallen.
        return diagonal * SQRT_TWO + straight + descent * 0.18;
    }

    /** Commit only through the first edit, then observe before predicting more terrain. */
    public static List<RouteStep> executablePrefix(List<RouteStep> steps) {
        for (int i = 1; i < steps.size(); i++) {
            if (!steps.get(i).blocksToBreak().isEmpty() || !steps.get(i).blocksToPlace().isEmpty()) {
                return List.copyOf(steps.subList(0, i + 1));
            }
        }
        return List.copyOf(steps);
    }

    private static Result reconstruct(
        SearchNode start,
        SearchNode goal,
        Map<SearchNode, Previous> previous,
        int expanded,
        double cost
    ) {
        List<RouteStep> reversed = new ArrayList<>();
        SearchNode cursor = goal;
        while (!cursor.equals(start)) {
            Previous link = previous.get(cursor);
            if (link == null) return failure(Status.NO_ROUTE, expanded, "route reconstruction failed");
            reversed.add(new RouteStep(cursor.pos(), link.move(), link.breaks(), link.placements()));
            cursor = link.node();
        }
        reversed.add(new RouteStep(start.pos(), Move.START, List.of(), List.of()));
        Collections.reverse(reversed);
        return new Result(Status.FOUND, List.copyOf(reversed), expanded, cost, "route found");
    }

    private static Result failure(Status status, int expanded, String reason) {
        return new Result(status, List.of(), expanded, Double.POSITIVE_INFINITY, reason);
    }
}
