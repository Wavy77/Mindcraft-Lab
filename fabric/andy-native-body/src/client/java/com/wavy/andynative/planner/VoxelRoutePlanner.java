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

    private VoxelRoutePlanner() {
    }

    public interface Terrain {
        boolean isPassable(BlockPos pos);

        boolean hasSupport(BlockPos pos);

        /** Zero for air-like cells, finite positive cost for safe breakable cells,
         * and positive infinity for cells the route must not alter. */
        double breakCost(BlockPos pos);
    }

    public enum Move {
        START,
        WALK,
        STEP_UP,
        DROP,
        DIG_HORIZONTAL,
        DIG_UP,
        DIG_DOWN
    }

    public enum Status {
        FOUND,
        NO_ROUTE,
        SEARCH_LIMIT,
        INVALID_START,
        INVALID_GOAL
    }

    public record RouteStep(BlockPos feet, Move move, List<BlockPos> blocksToBreak) {
        public RouteStep {
            feet = feet.toImmutable();
            blocksToBreak = List.copyOf(blocksToBreak);
        }
    }

    public record Result(Status status, List<RouteStep> steps, int expanded, double cost, String reason) {
        public boolean found() {
            return status == Status.FOUND;
        }
    }

    private record Frontier(BlockPos pos, double estimatedTotal, double cost) {
    }

    private record Edge(BlockPos destination, Move move, List<BlockPos> breaks, double cost) {
    }

    private record Previous(BlockPos pos, Move move, List<BlockPos> breaks) {
    }

    public static Result findRoute(Terrain terrain, BlockPos requestedStart, BlockPos goal) {
        return findRoute(
            terrain,
            requestedStart,
            goal,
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
        BlockPos start = normalizeStart(terrain, requestedStart);
        if (start == null) {
            return failure(Status.INVALID_START, 0, "no standable start near player");
        }
        if (!isStandable(terrain, goal)) {
            return failure(Status.INVALID_GOAL, 0, "goal is not standable");
        }
        if (start.equals(goal)) {
            return new Result(
                Status.FOUND,
                List.of(new RouteStep(start, Move.START, List.of())),
                0,
                0.0,
                "already at goal"
            );
        }

        PriorityQueue<Frontier> open = new PriorityQueue<>(Comparator
            .comparingDouble(Frontier::estimatedTotal)
            .thenComparingDouble(Frontier::cost));
        Map<BlockPos, Double> costs = new HashMap<>();
        Map<BlockPos, Previous> previous = new HashMap<>();
        Set<BlockPos> closed = new HashSet<>();
        costs.put(start, 0.0);
        open.add(new Frontier(start, heuristic(start, goal), 0.0));
        int expanded = 0;

        while (!open.isEmpty()) {
            Frontier current = open.poll();
            if (closed.contains(current.pos())) continue;
            closed.add(current.pos());
            expanded++;
            if (current.pos().equals(goal)) {
                return reconstruct(start, goal, previous, expanded, current.cost());
            }
            if (expanded >= maxExpanded) {
                return failure(Status.SEARCH_LIMIT, expanded, "A* expansion limit reached");
            }
            for (Edge edge : edges(terrain, current.pos())) {
                if (!withinBounds(start, goal, edge.destination(), horizontalRadius, verticalRadius)) continue;
                if (closed.contains(edge.destination())) continue;
                double nextCost = current.cost() + edge.cost();
                if (nextCost + 1.0e-7 >= costs.getOrDefault(edge.destination(), Double.POSITIVE_INFINITY)) continue;
                costs.put(edge.destination(), nextCost);
                previous.put(
                    edge.destination(),
                    new Previous(current.pos(), edge.move(), edge.breaks())
                );
                open.add(new Frontier(
                    edge.destination(),
                    nextCost + heuristic(edge.destination(), goal),
                    nextCost
                ));
            }
        }
        return failure(Status.NO_ROUTE, expanded, "no route through loaded terrain");
    }

    private static List<Edge> edges(Terrain terrain, BlockPos from) {
        List<Edge> result = new ArrayList<>(12);
        for (int[] direction : CARDINALS) {
            BlockPos horizontal = from.add(direction[0], 0, direction[1]);

            Edge level = bodyEdge(terrain, horizontal, Move.WALK, Move.DIG_HORIZONTAL, 1.0);
            if (level != null) result.add(level);

            BlockPos up = horizontal.up();
            Edge ascending = ascendingEdge(terrain, from, horizontal, up);
            if (ascending != null) result.add(ascending);

            for (int drop = 1; drop <= MAX_SAFE_DROP; drop++) {
                BlockPos down = horizontal.down(drop);
                if (!clearDropColumn(terrain, horizontal, down)) break;
                if (isStandable(terrain, down)) {
                    result.add(new Edge(down, Move.DROP, List.of(), 1.0 + drop * 0.18));
                    break;
                }
            }

            BlockPos downDig = horizontal.down();
            Edge descending = bodyEdge(terrain, downDig, Move.WALK, Move.DIG_DOWN, 1.65);
            if (descending != null && descending.move() == Move.DIG_DOWN) result.add(descending);
        }
        return result;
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
            cost
        );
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
        // Clear head space first. On descending tunnel steps the upper block
        // otherwise occludes the lower block from the player's eye raycast.
        for (BlockPos occupied : List.of(feet.up(), feet)) {
            if (terrain.isPassable(occupied)) continue;
            double breakCost = terrain.breakCost(occupied);
            if (!Double.isFinite(breakCost)) return null;
            breaks.add(occupied.toImmutable());
            cost += breakCost;
        }
        return new Edge(feet, breaks.isEmpty() ? clearMove : diggingMove, breaks, cost);
    }

    private static boolean clearDropColumn(Terrain terrain, BlockPos top, BlockPos bottom) {
        for (int y = bottom.getY(); y <= top.getY() + 1; y++) {
            if (!terrain.isPassable(new BlockPos(top.getX(), y, top.getZ()))) return false;
        }
        return true;
    }

    private static BlockPos normalizeStart(Terrain terrain, BlockPos requested) {
        if (isStandable(terrain, requested)) return requested.toImmutable();
        for (int dy : new int[] { -1, 1, -2, 2 }) {
            BlockPos candidate = requested.add(0, dy, 0);
            if (isStandable(terrain, candidate)) return candidate.toImmutable();
        }
        return null;
    }

    private static boolean isStandable(Terrain terrain, BlockPos feet) {
        return terrain.isPassable(feet)
            && terrain.isPassable(feet.up())
            && terrain.hasSupport(feet.down());
    }

    private static boolean withinBounds(
        BlockPos start,
        BlockPos goal,
        BlockPos candidate,
        int horizontalRadius,
        int verticalRadius
    ) {
        int dx = candidate.getX() - start.getX();
        int dz = candidate.getZ() - start.getZ();
        if (dx * dx + dz * dz > horizontalRadius * horizontalRadius) return false;
        int minimumY = Math.min(start.getY(), goal.getY()) - verticalRadius;
        int maximumY = Math.max(start.getY(), goal.getY()) + verticalRadius;
        return candidate.getY() >= minimumY && candidate.getY() <= maximumY;
    }

    private static double heuristic(BlockPos from, BlockPos goal) {
        int dx = Math.abs(from.getX() - goal.getX());
        int dz = Math.abs(from.getZ() - goal.getZ());
        int dy = Math.abs(from.getY() - goal.getY());
        return dx + dz + dy * 1.15;
    }

    private static Result reconstruct(
        BlockPos start,
        BlockPos goal,
        Map<BlockPos, Previous> previous,
        int expanded,
        double cost
    ) {
        List<RouteStep> reversed = new ArrayList<>();
        BlockPos cursor = goal;
        while (!cursor.equals(start)) {
            Previous link = previous.get(cursor);
            if (link == null) return failure(Status.NO_ROUTE, expanded, "route reconstruction failed");
            reversed.add(new RouteStep(cursor, link.move(), link.breaks()));
            cursor = link.pos();
        }
        reversed.add(new RouteStep(start, Move.START, List.of()));
        Collections.reverse(reversed);
        return new Result(Status.FOUND, List.copyOf(reversed), expanded, cost, "route found");
    }

    private static Result failure(Status status, int expanded, String reason) {
        return new Result(status, List.of(), expanded, Double.POSITIVE_INFINITY, reason);
    }
}
