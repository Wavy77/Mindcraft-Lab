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

/** Bounded classical A* over integer player-feet positions. */
public final class VoxelRoutePlanner {
    public static final int DEFAULT_MAX_EXPANDED = 30_000;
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

        /** Whether this particular search may introduce a sprint-jump edge. */
        default boolean allowSprintJump() {
            return true;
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
        FOUND,
        NO_ROUTE,
        SEARCH_LIMIT,
        INVALID_START,
        INVALID_GOAL
    }

    public record RouteStep(
        BlockPos feet,
        Move move,
        List<BlockPos> blocksToBreak,
        List<BlockPos> blocksToPlace
    ) {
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

    private record SearchNode(BlockPos pos, int placementsUsed, boolean supportedByPlacement) {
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
        BlockPos start = normalizeStart(terrain, requestedStart);
        if (start == null) {
            return failure(Status.INVALID_START, 0, "no standable start near player");
        }
        List<BlockPos> goals = requestedGoals == null
            ? List.of()
            : requestedGoals.stream()
                .filter(goal -> goal != null)
                .map(BlockPos::toImmutable)
                .distinct()
                .filter(goal -> isStandable(terrain, goal)
                    || isSwimPosition(terrain, goal)
                    || isExcavatableGoal(terrain, goal)
                    || isPlaceableGoal(terrain, goal))
                .toList();
        if (goals.isEmpty()) {
            return failure(
                Status.INVALID_GOAL,
                0,
                "no goal is standable, swimmable, safely excavatable, or scaffold-reachable"
            );
        }
        Set<BlockPos> goalSet = new HashSet<>(goals);
        int minimumGoalY = goals.stream().mapToInt(BlockPos::getY).min().orElse(start.getY());
        int maximumGoalY = goals.stream().mapToInt(BlockPos::getY).max().orElse(start.getY());
        if (goalSet.contains(start)) {
            return new Result(
                Status.FOUND,
                List.of(new RouteStep(start, Move.START, List.of(), List.of())),
                0,
                0.0,
                "already at goal"
            );
        }

        PriorityQueue<Frontier> open = new PriorityQueue<>(Comparator
            .comparingDouble(Frontier::estimatedTotal)
            .thenComparingDouble(Frontier::cost));
        Map<SearchNode, Double> costs = new HashMap<>();
        Map<SearchNode, Previous> previous = new HashMap<>();
        Set<SearchNode> closed = new HashSet<>();
        SearchNode startNode = new SearchNode(start, 0, false);
        costs.put(startNode, 0.0);
        open.add(new Frontier(startNode, heuristicToAny(start, goals), 0.0));
        int expanded = 0;

        while (!open.isEmpty()) {
            Frontier current = open.poll();
            if (closed.contains(current.node())) continue;
            closed.add(current.node());
            expanded++;
            if (goalSet.contains(current.node().pos())) {
                return reconstruct(startNode, current.node(), previous, expanded, current.cost());
            }
            if (expanded >= maxExpanded) {
                return failure(Status.SEARCH_LIMIT, expanded, "A* expansion limit reached");
            }
            for (Edge edge : edges(terrain, current.node())) {
                if (!withinBounds(
                    start,
                    minimumGoalY,
                    maximumGoalY,
                    edge.destination(),
                    horizontalRadius,
                    verticalRadius
                )) continue;
                int placementsUsed = current.node().placementsUsed() + edge.placements().size();
                SearchNode destination = new SearchNode(
                    edge.destination(),
                    placementsUsed,
                    edge.supportedByPlacement()
                );
                if (closed.contains(destination)) continue;
                double nextCost = current.cost() + edge.cost();
                if (nextCost + 1.0e-7 >= costs.getOrDefault(destination, Double.POSITIVE_INFINITY)) continue;
                costs.put(destination, nextCost);
                previous.put(
                    destination,
                    new Previous(current.node(), edge.move(), edge.breaks(), edge.placements())
                );
                open.add(new Frontier(
                    destination,
                    nextCost + heuristicToAny(edge.destination(), goals),
                    nextCost
                ));
            }
        }
        return failure(Status.NO_ROUTE, expanded, "no route through loaded terrain");
    }

    private static List<Edge> edges(Terrain terrain, SearchNode current) {
        BlockPos from = current.pos();
        List<Edge> result = new ArrayList<>(16);
        boolean swimming = isSwimPosition(terrain, from);
        boolean placementAnchor = terrain.hasSupport(from.down()) || current.supportedByPlacement();
        int remainingPlacements = Math.max(0, terrain.availablePlacementBlocks() - current.placementsUsed());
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
            if (remainingPlacements > 0
                && placementAnchor
                && terrain.isPassable(horizontal)
                && terrain.isPassable(horizontal.up())
                && !terrain.hasSupport(bridgeSupport)
                && Double.isFinite(bridgePlacementCost)) {
                result.add(new Edge(
                    horizontal,
                    Move.SLOW_BRIDGE,
                    List.of(),
                    List.of(bridgeSupport),
                    true,
                    SLOW_BRIDGE_MOTOR_COST + bridgePlacementCost
                ));
            }
        }

        BlockPos towerDestination = from.up();
        double towerPlacementCost = terrain.placementCost(from);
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

    private static boolean isStandable(Terrain terrain, BlockPos feet) {
        return terrain.isPassable(feet)
            && terrain.isPassable(feet.up())
            && terrain.hasSupport(feet.down());
    }

    private static boolean isSwimPosition(Terrain terrain, BlockPos feet) {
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

    private static boolean isExcavatableGoal(Terrain terrain, BlockPos feet) {
        if (!terrain.hasSupport(feet.down())) return false;
        for (BlockPos occupied : List.of(feet, feet.up())) {
            if (!terrain.isPassable(occupied) && !Double.isFinite(terrain.breakCost(occupied))) {
                return false;
            }
        }
        return true;
    }

    private static boolean isPlaceableGoal(Terrain terrain, BlockPos feet) {
        return terrain.availablePlacementBlocks() > 0
            && terrain.isPassable(feet)
            && terrain.isPassable(feet.up())
            && Double.isFinite(terrain.placementCost(feet.down()));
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
        int dy = Math.abs(from.getY() - goal.getY());
        int diagonal = Math.min(dx, dz);
        int straight = Math.max(dx, dz) - diagonal;
        return diagonal * SQRT_TWO + straight + dy * 1.15;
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
