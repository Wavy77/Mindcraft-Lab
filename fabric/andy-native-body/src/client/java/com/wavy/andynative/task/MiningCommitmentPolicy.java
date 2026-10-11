package com.wavy.andynative.task;

import com.wavy.andynative.search.BlockSearch;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import net.minecraft.util.math.BlockPos;

/** Adds the cost of entering and leaving a buried work site to cheap patch ranking. */
final class MiningCommitmentPolicy {
    private static final double COMMITMENT_SCALE = 0.008;
    private static final double DURABILITY_SHORTFALL_BASE = 0.50;
    private static final double DURABILITY_SHORTFALL_SCALE = 0.02;

    private MiningCommitmentPolicy() {}

    static List<BlockSearch.Candidate> rank(
        List<BlockSearch.Candidate> candidates,
        BlockPos serviceAnchor,
        int remainingToolDurability
    ) {
        if (candidates.isEmpty() || serviceAnchor == null) return List.copyOf(candidates);
        List<BlockSearch.Candidate> ranked = new ArrayList<>(candidates.size());
        for (BlockSearch.Candidate candidate : candidates) {
            int depth = Math.max(0, serviceAnchor.getY() - candidate.coord().getY());
            double horizontal = Math.hypot(
                candidate.coord().getX() - serviceAnchor.getX(),
                candidate.coord().getZ() - serviceAnchor.getZ()
            );
            boolean buried = integer(candidate.metadata(), "air_neighbors") <= 0;
            // Exposure describes the target's immediate neighbors, not access
            // from the service anchor. A tiny underground air pocket must not
            // make a deep expedition free. These are deliberately cheap access
            // estimates, not a claim that a route has already been validated.
            int estimatedBreaks = estimatedAccessBreaks(depth, horizontal, buried);
            double returnLiability = estimatedBreaks + depth * 1.5
                + depth * depth * 0.35 + horizontal * 0.25;
            // Include both estimated access excavation and the selected patch.
            // A penalty changes order, never eligibility; access is not free
            // merely because an ore has an air neighbor deep underground.
            int durabilityNeed = estimatedBreaks + Math.max(1, candidate.clusterSize());
            int durabilityShortfall = Math.max(0, durabilityNeed - Math.max(0, remainingToolDurability));
            double penalty = returnLiability * COMMITMENT_SCALE;
            if (durabilityShortfall > 0) {
                penalty += DURABILITY_SHORTFALL_BASE + durabilityShortfall * DURABILITY_SHORTFALL_SCALE;
            }
            Map<String, String> metadata = new LinkedHashMap<>(candidate.metadata());
            metadata.put("base_score", format(candidate.score()));
            metadata.put("excavation_depth", Integer.toString(depth));
            metadata.put("estimated_excavation_breaks", Integer.toString(estimatedBreaks));
            metadata.put("return_liability", format(returnLiability));
            metadata.put("tool_durability_remaining", Integer.toString(Math.max(0, remainingToolDurability)));
            metadata.put("tool_durability_shortfall", Integer.toString(durabilityShortfall));
            metadata.put("commitment_penalty", format(penalty));
            List<String> reasons = new ArrayList<>(candidate.reasons());
            if (depth > 0 || buried) reasons.add("excavation_and_return_cost");
            if (durabilityShortfall > 0) reasons.add("tool_durability_risk");
            ranked.add(new BlockSearch.Candidate(
                candidate.coord(), candidate.blockName(), candidate.family(),
                round(candidate.score() - penalty), candidate.distance(), candidate.yDifference(),
                reasons, candidate.clusterSize(), candidate.strategy(), metadata
            ));
        }
        ranked.sort(Comparator
            .comparingDouble(BlockSearch.Candidate::score).reversed()
            .thenComparingDouble(BlockSearch.Candidate::distance)
            .thenComparing(candidate -> candidate.metadata().getOrDefault("patch_id", ""))
            .thenComparing(candidate -> candidate.coord().toShortString()));
        return List.copyOf(ranked);
    }

    static int estimatedAccessBreaks(int depth, double horizontal, boolean buried) {
        return Math.max(buried ? 1 : 0,
            Math.max(0, depth - 2) * 2 + (buried ? (int) Math.ceil(horizontal * 0.5) : 0));
    }

    private static int integer(Map<String, String> metadata, String key) {
        try {
            return Integer.parseInt(metadata.getOrDefault(key, "0"));
        } catch (NumberFormatException ignored) {
            return 0;
        }
    }

    private static double round(double value) {
        return Math.round(value * 10_000.0) / 10_000.0;
    }

    private static String format(double value) {
        return String.format(Locale.ROOT, "%.4f", value);
    }
}
