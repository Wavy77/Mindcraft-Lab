package com.wavy.andynative.search;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import net.minecraft.util.math.BlockPos;

/** Stable boundary between native callers and the replaceable block-search layers. */
public interface BlockSearch {
    int DEFAULT_RADIUS = 48;

    CompletableFuture<Result> findCandidates(Target target, Context context, Options options);

    default CompletableFuture<Result> findCandidates(Target target, Context context) {
        return findCandidates(target, context, Options.defaults());
    }

    /** Advances queued searches using their per-tick work budget. Call on the client thread. */
    void tick();

    enum Family {
        BLOCK,
        STONE,
        LOG,
        ORE,
        GRAVEL,
        WATER,
        LAVA
    }

    record Target(String query, Family family, Set<String> acceptedBlockNames) {
        public Target {
            query = normalize(query);
            acceptedBlockNames = Set.copyOf(acceptedBlockNames);
        }

        public static Target of(String query, Set<String> acceptedBlockNames) {
            String normalized = normalize(query);
            Family family;
            if (Set.of("any_log", "any_logs", "log", "logs").contains(normalized)) {
                family = Family.LOG;
            } else if ("water".equals(normalized) || "water_source".equals(normalized)) {
                family = Family.WATER;
            } else if ("lava".equals(normalized)) {
                family = Family.LAVA;
            } else if ("stone".equals(normalized) || "cobblestone".equals(normalized)) {
                family = Family.STONE;
            } else if ("gravel".equals(normalized)) {
                family = Family.GRAVEL;
            } else if (Set.of("ore", "ores", "mineral", "minerals").contains(normalized)
                || normalized.endsWith("_ore")
                || acceptedBlockNames.stream().anyMatch(name -> normalize(name).endsWith("_ore"))) {
                family = Family.ORE;
            } else if (normalized.endsWith("_log") || normalized.endsWith("_wood")
                || normalized.endsWith("_stem") || normalized.endsWith("_hyphae")) {
                family = Family.LOG;
            } else {
                family = Family.BLOCK;
            }
            return new Target(normalized, family, acceptedBlockNames.stream().map(Target::normalize).collect(java.util.stream.Collectors.toSet()));
        }

        boolean matches(Observation observation) {
            return switch (family) {
                case WATER -> "water".equals(observation.fluidName())
                    && (!"water_source".equals(query) || observation.sourceFluid());
                case LAVA -> "lava".equals(observation.fluidName());
                case LOG -> acceptedBlockNames.isEmpty()
                    ? observation.log()
                    : acceptedBlockNames.contains(observation.blockName());
                case ORE -> acceptedBlockNames.isEmpty()
                    ? !observation.oreFamily().isBlank()
                    : acceptedBlockNames.contains(observation.blockName());
                default -> acceptedBlockNames.isEmpty()
                    ? query.equals(observation.blockName())
                    : acceptedBlockNames.contains(observation.blockName());
            };
        }

        private static String normalize(String value) {
            if (value == null) return "";
            String lowered = value.toLowerCase(java.util.Locale.ROOT);
            int separator = lowered.indexOf(':');
            return separator < 0 ? lowered : lowered.substring(separator + 1);
        }
    }

    record Context(WorldView world, BlockPos origin) {
        public Context {
            if (world == null) throw new IllegalArgumentException("world is required");
            if (origin == null) throw new IllegalArgumentException("origin is required");
            origin = origin.toImmutable();
        }
    }

    record Options(
        int radius,
        int limit,
        int scanBudgetPerTick,
        int maxRetainedCandidates,
        Weights weights,
        PriorWeights priorWeights
    ) {
        public Options(int radius, int limit, int scanBudgetPerTick, int maxRetainedCandidates, Weights weights) {
            this(radius, limit, scanBudgetPerTick, maxRetainedCandidates, weights, PriorWeights.defaults());
        }

        public Options {
            if (radius < 1 || radius > 128) throw new IllegalArgumentException("radius must be between 1 and 128");
            if (limit < 1 || limit > 256) throw new IllegalArgumentException("limit must be between 1 and 256");
            if (scanBudgetPerTick < 1) throw new IllegalArgumentException("scan budget must be positive");
            if (maxRetainedCandidates < limit) {
                throw new IllegalArgumentException("retained candidate cap must be at least the result limit");
            }
            if (scanBudgetPerTick > 65_536 || maxRetainedCandidates > 65_536) {
                throw new IllegalArgumentException("scan and retention budgets cannot exceed 65536");
            }
            if (weights == null) throw new IllegalArgumentException("weights are required");
            if (priorWeights == null) throw new IllegalArgumentException("prior weights are required");
        }

        public static Options defaults() {
            return new Options(DEFAULT_RADIUS, 20, 4096, 4096, Weights.defaults(), PriorWeights.defaults());
        }

        public Options withRadius(int value) {
            return new Options(value, limit, scanBudgetPerTick, maxRetainedCandidates, weights, priorWeights);
        }

        public Options withLimit(int value) {
            return new Options(radius, value, scanBudgetPerTick, Math.max(value, maxRetainedCandidates), weights, priorWeights);
        }

        public Options withScanBudgetPerTick(int value) {
            return new Options(radius, limit, value, maxRetainedCandidates, weights, priorWeights);
        }

        public Options withMaxRetainedCandidates(int value) {
            return new Options(radius, limit, scanBudgetPerTick, value, weights, priorWeights);
        }
    }

    /** Centralized V1 scoring terms; callers may replace them without changing the API. */
    record Weights(double distance, double knowledge, double exposure, double structure) {
        public Weights {
            if (distance < 0 || knowledge < 0 || exposure < 0 || structure < 0) {
                throw new IllegalArgumentException("weights cannot be negative");
            }
            double total = distance + knowledge + exposure + structure;
            if (total <= 0.0) throw new IllegalArgumentException("at least one score weight is required");
        }

        public static Weights defaults() {
            return new Weights(0.55, 0.20, 0.10, 0.15);
        }
    }

    /** Centralized hand-written V1 prior table, intentionally replaceable later. */
    record PriorWeights(
        double stoneBelow,
        double logExposed,
        double oreStonePerNeighbor,
        double oreStoneMaximum,
        double oreExposed,
        double gravelExposed,
        double gravelDry,
        double sourceFluid
    ) {
        public PriorWeights {
            if (stoneBelow < 0 || logExposed < 0 || oreStonePerNeighbor < 0 || oreStoneMaximum < 0
                || oreExposed < 0 || gravelExposed < 0 || gravelDry < 0 || sourceFluid < 0) {
                throw new IllegalArgumentException("prior weights cannot be negative");
            }
        }

        public static PriorWeights defaults() {
            return new PriorWeights(0.60, 0.50, 0.11, 0.55, 0.15, 0.30, 0.25, 0.75);
        }
    }

    interface WorldView {
        boolean isLoaded(BlockPos position);

        Observation observe(BlockPos position);

        /** Conservative palette prefilter. False skips a whole section; true still needs exact matching. */
        default boolean mayContain(BlockPos sectionOrigin, Target target) { return true; }
        default boolean sectionSearchAvailable() { return false; }

        /** Adds neighbor metadata only after the cheap identity match succeeds. */
        default Observation enrich(Observation observation) {
            return observation;
        }
    }

    /** Low-cost, generic world metadata captured by Layer 1. */
    record Observation(
        BlockPos position,
        String blockName,
        boolean log,
        String oreFamily,
        String fluidName,
        boolean sourceFluid,
        int fluidLevel,
        int airNeighborCount,
        int solidNeighborCount,
        int stoneNeighborCount,
        int fluidNeighborCount
    ) {
        public Observation {
            position = position.toImmutable();
            blockName = Target.normalize(blockName);
            oreFamily = oreFamily == null ? "" : Target.normalize(oreFamily);
            fluidName = fluidName == null ? "" : Target.normalize(fluidName);
        }

        public boolean exposed() {
            return airNeighborCount > 0;
        }
    }

    record Candidate(
        BlockPos coord,
        String blockName,
        Family family,
        double score,
        double distance,
        int yDifference,
        List<String> reasons,
        int clusterSize,
        String strategy,
        Map<String, String> metadata
    ) {
        public Candidate {
            coord = coord.toImmutable();
            reasons = List.copyOf(reasons);
            metadata = Map.copyOf(metadata);
        }
    }

    /** A connected resource region. Only its bounded frontier is considered for expensive routing. */
    record Patch(
        String id,
        Family family,
        String strategy,
        double score,
        double nearestDistance,
        int size,
        List<BlockPos> members,
        List<BlockPos> frontier,
        Map<String, String> metadata
    ) {
        public Patch {
            members = List.copyOf(members);
            frontier = List.copyOf(frontier);
            metadata = Map.copyOf(metadata);
        }
    }

    record Result(
        String status,
        Target target,
        int radius,
        int rawCount,
        int retainedCount,
        int scannedCount,
        int skippedUnloaded,
        int ticks,
        String strategy,
        List<Candidate> candidates,
        List<Patch> patches,
        List<Candidate> rankedReservoir
    ) {
        public Result(String status, Target target, int radius, int rawCount, int retainedCount,
            int scannedCount, int skippedUnloaded, int ticks, String strategy,
            List<Candidate> candidates, List<Patch> patches) {
            this(status, target, radius, rawCount, retainedCount, scannedCount, skippedUnloaded,
                ticks, strategy, candidates, patches, candidates);
        }
        public Result(
            String status,
            Target target,
            int radius,
            int rawCount,
            int retainedCount,
            int scannedCount,
            int skippedUnloaded,
            int ticks,
            String strategy,
            List<Candidate> candidates
        ) {
            this(
                status, target, radius, rawCount, retainedCount, scannedCount,
                skippedUnloaded, ticks, strategy, candidates, List.of()
            );
        }

        public Result {
            candidates = List.copyOf(candidates);
            patches = List.copyOf(patches);
            rankedReservoir = List.copyOf(rankedReservoir);
        }
    }
}
