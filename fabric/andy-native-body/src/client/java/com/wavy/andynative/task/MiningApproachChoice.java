package com.wavy.andynative.task;

import com.wavy.andynative.planner.PlannerPort;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import net.minecraft.util.math.BlockPos;

/** Comparable, bounded actions for reaching one ore patch. */
final class MiningApproachChoice {
    enum Kind { EXPOSED, UPPER_ENTRY, TUNNEL }

    record Option(String patchId, BlockPos ore, Kind kind, BlockPos entry,
        PlannerPort.PatchAccess access, PlannerPort.MiningApproach miningApproach,
        double cost, int predictedBreaks, int breakBudget, int expectedYield) {
        double costPerOre() { return cost / Math.max(1, expectedYield); }
    }

    private static final double DESCENT_STEP_COST = 1.65 + 3.0 * 6.0;
    private static final int TOOL_RESERVE = 4;
    static final int MAX_APPROACH_BREAKS = 48;

    private MiningApproachChoice() {}

    static Optional<Option> upperEntry(String patchId, BlockPos ore,
        PlannerPort.PatchAccess access, int availableDurability, int expectedYield) {
        if (access == null || !access.route().found()
            || access.feet().getY() < ore.getY() + 2
            || Math.max(Math.abs(access.feet().getX() - ore.getX()),
                Math.abs(access.feet().getZ() - ore.getZ())) > 2) return Optional.empty();
        int descent = Math.max(0, access.feet().getY() - ore.getY() - 1);
        if (descent > 16) return Optional.empty();
        int routeBreaks = access.route().steps().stream()
            .mapToInt(step -> step.blocksToBreak().size()).sum();
        int predictedBreaks = routeBreaks + descent * 3;
        if (predictedBreaks > MAX_APPROACH_BREAKS) return Optional.empty();
        if (predictedBreaks + Math.max(1, expectedYield) + TOOL_RESERVE > availableDurability) {
            return Optional.empty();
        }
        int travel = Math.max(0, access.route().steps().size() - 1);
        double cost = access.route().cost() + descent * DESCENT_STEP_COST + travel + descent;
        return Optional.of(new Option(patchId, ore, Kind.UPPER_ENTRY, access.feet(),
            access, null, cost, predictedBreaks,
            breakBudget(predictedBreaks, availableDurability, expectedYield), expectedYield));
    }

    static Optional<Option> tunnel(String patchId, BlockPos ore,
        PlannerPort.TunnelEstimate estimate, int availableDurability, int expectedYield) {
        if (estimate == null || !Double.isFinite(estimate.cost())) return Optional.empty();
        if (estimate.breaks() > MAX_APPROACH_BREAKS) return Optional.empty();
        if (estimate.breaks() + Math.max(1, expectedYield) + TOOL_RESERVE > availableDurability) {
            return Optional.empty();
        }
        return Optional.of(new Option(patchId, ore, Kind.TUNNEL, null, null, null,
            estimate.cost(), estimate.breaks(),
            breakBudget(estimate.breaks(), availableDurability, expectedYield), expectedYield));
    }

    static Option exposed(String patchId, BlockPos ore,
        PlannerPort.MiningApproach approach, int expectedYield) {
        int breaks = approach.route().steps().stream()
            .mapToInt(step -> step.blocksToBreak().size()).sum();
        return new Option(patchId, ore, Kind.EXPOSED, approach.feet(), null, approach,
            approach.route().cost(), breaks, Integer.MAX_VALUE, expectedYield);
    }

    static Optional<Option> cheapest(List<Option> options) {
        return options.stream().min(Comparator.comparingDouble(Option::costPerOre)
            .thenComparingDouble(Option::cost)
            .thenComparing(option -> option.patchId()));
    }

    static int breakBudget(int predictedBreaks, int availableDurability, int expectedYield) {
        int remaining = Math.max(0, availableDurability - Math.max(1, expectedYield) - TOOL_RESERVE);
        return Math.min(Math.min(MAX_APPROACH_BREAKS, remaining),
            predictedBreaks + Math.max(4, predictedBreaks / 3));
    }
}
