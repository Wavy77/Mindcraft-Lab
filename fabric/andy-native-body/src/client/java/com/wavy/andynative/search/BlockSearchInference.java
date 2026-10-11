package com.wavy.andynative.search;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import net.minecraft.util.math.BlockPos;

/** Cheap post-break updates to cached ranking facts; no world scan is performed. */
public final class BlockSearchInference {
    private BlockSearchInference() {
    }

    public static List<BlockSearch.Candidate> afterSuccessfulBreak(
        BlockSearch.Options options,
        List<BlockSearch.Candidate> candidates,
        BlockPos broken
    ) {
        return afterSuccessfulBreak(options, candidates, broken, "");
    }

    public static List<BlockSearch.Candidate> afterSuccessfulBreak(
        BlockSearch.Options options,
        List<BlockSearch.Candidate> candidates,
        BlockPos broken,
        String preferredPatchId
    ) {
        return afterSuccessfulBreak(options, candidates, broken, preferredPatchId, null);
    }

    public static List<BlockSearch.Candidate> afterSuccessfulBreak(
        BlockSearch.Options options, List<BlockSearch.Candidate> candidates, BlockPos broken,
        String preferredPatchId, java.util.function.Predicate<BlockPos> observedAir
    ) {
        List<BlockSearch.Candidate> inferred = new ArrayList<>();
        for (BlockSearch.Candidate candidate : candidates) {
            if (candidate.coord().equals(broken)) continue;
            if (manhattan(candidate.coord(), broken) != 1) {
                inferred.add(candidate);
                continue;
            }

            Map<String, String> metadata = new LinkedHashMap<>(candidate.metadata());
            int oldAir = integer(metadata, "air_neighbors");
            int oldSolid = integer(metadata, "solid_neighbors");
            int air = observedAir == null ? oldAir + 1 : (int) java.util.Arrays.stream(
                net.minecraft.util.math.Direction.values()).filter(direction -> observedAir.test(candidate.coord().offset(direction))).count();
            metadata.put("air_neighbors", Integer.toString(Math.min(6, air)));
            metadata.put("solid_neighbors", Integer.toString(Math.max(0, oldSolid - 1)));
            metadata.put("patch_frontier", "true");
            metadata.put("frontier_rank", "0");

            LinkedHashSet<String> reasons = new LinkedHashSet<>(candidate.reasons());
            reasons.add(observedAir == null ? "inferred_air_neighbor_after_break" : "observed_neighbors_after_break");
            if (air > 0) reasons.add("exposed");
            else reasons.remove("exposed");
            if (candidate.family() == BlockSearch.Family.LOG
                && candidate.coord().getX() == broken.getX()
                && candidate.coord().getZ() == broken.getZ()
                && candidate.coord().getY() == broken.getY() + 1) {
                reasons.add("inferred_vertical_continuation");
                reasons.add("lower_trunk");
            }
            double knowledgeBias = decimal(metadata, "knowledge_bias");
            if (oldAir == 0 && air > 0) {
                switch (candidate.family()) {
                    case LOG -> {
                        knowledgeBias = Math.max(knowledgeBias, options.priorWeights().logExposed());
                        reasons.add("surface_like");
                    }
                    case ORE -> knowledgeBias = Math.min(
                        1.0,
                        knowledgeBias + options.priorWeights().oreExposed()
                    );
                    case GRAVEL -> {
                        knowledgeBias = Math.min(
                            1.0,
                            knowledgeBias + options.priorWeights().gravelExposed()
                        );
                        reasons.add("surface_like");
                    }
                    default -> {
                    }
                }
            }
            metadata.put("knowledge_bias", format(knowledgeBias));
            double score = score(options, metadata, air > 0);
            inferred.add(new BlockSearch.Candidate(
                candidate.coord(),
                candidate.blockName(),
                candidate.family(),
                round(score),
                candidate.distance(),
                candidate.yDifference(),
                List.copyOf(reasons),
                candidate.clusterSize(),
                candidate.strategy(),
                metadata
            ));
        }
        inferred.sort(candidateOrder(preferredPatchId));
        return List.copyOf(inferred);
    }

    /** Keeps work inside a selected patch while it still has inferred or original frontier blocks. */
    public static List<BlockSearch.Candidate> preferPatch(
        List<BlockSearch.Candidate> candidates,
        String preferredPatchId
    ) {
        if (preferredPatchId == null || preferredPatchId.isBlank()) return List.copyOf(candidates);
        List<BlockSearch.Candidate> ordered = new ArrayList<>(candidates);
        ordered.sort(candidateOrder(preferredPatchId));
        return List.copyOf(ordered);
    }

    private static Comparator<BlockSearch.Candidate> candidateOrder(String preferredPatchId) {
        return Comparator
            .comparing(
                (BlockSearch.Candidate candidate) -> inPatch(candidate, preferredPatchId),
                Comparator.reverseOrder()
            )
            .thenComparing(BlockSearchInference::isFrontier, Comparator.reverseOrder())
            .thenComparing(Comparator.comparingDouble(BlockSearch.Candidate::score).reversed())
            .thenComparingDouble(BlockSearch.Candidate::distance)
            .thenComparingInt(candidate -> candidate.coord().getX())
            .thenComparingInt(candidate -> candidate.coord().getY())
            .thenComparingInt(candidate -> candidate.coord().getZ());
    }

    private static boolean inPatch(BlockSearch.Candidate candidate, String preferredPatchId) {
        return preferredPatchId != null
            && !preferredPatchId.isBlank()
            && preferredPatchId.equals(candidate.metadata().get("patch_id"));
    }

    private static boolean isFrontier(BlockSearch.Candidate candidate) {
        return !"false".equals(candidate.metadata().get("patch_frontier"));
    }

    private static double score(
        BlockSearch.Options options,
        Map<String, String> metadata,
        boolean exposed
    ) {
        BlockSearch.Weights weights = options.weights();
        double total = weights.distance() + weights.knowledge() + weights.exposure() + weights.structure();
        return (
            weights.distance() * decimal(metadata, "distance_term")
                + weights.knowledge() * decimal(metadata, "knowledge_bias")
                + weights.exposure() * (exposed ? 1.0 : 0.0)
                + weights.structure() * decimal(metadata, "structure_term")
        ) / total;
    }

    private static int manhattan(BlockPos left, BlockPos right) {
        return Math.abs(left.getX() - right.getX())
            + Math.abs(left.getY() - right.getY())
            + Math.abs(left.getZ() - right.getZ());
    }

    private static int integer(Map<String, String> metadata, String key) {
        try {
            return Integer.parseInt(metadata.getOrDefault(key, "0"));
        } catch (NumberFormatException ignored) {
            return 0;
        }
    }

    private static double decimal(Map<String, String> metadata, String key) {
        try {
            return Double.parseDouble(metadata.getOrDefault(key, "0"));
        } catch (NumberFormatException ignored) {
            return 0.0;
        }
    }

    private static double round(double value) {
        return Math.round(value * 10_000.0) / 10_000.0;
    }

    private static String format(double value) {
        return String.format(Locale.ROOT, "%.4f", value);
    }
}
