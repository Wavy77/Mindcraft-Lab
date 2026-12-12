package com.wavy.andynative.search;

import com.wavy.andynative.search.BlockSearch.Candidate;
import com.wavy.andynative.search.BlockSearch.Context;
import com.wavy.andynative.search.BlockSearch.Family;
import com.wavy.andynative.search.BlockSearch.Observation;
import com.wavy.andynative.search.BlockSearch.Options;
import com.wavy.andynative.search.BlockSearch.Patch;
import com.wavy.andynative.search.BlockSearch.PriorWeights;
import com.wavy.andynative.search.BlockSearch.Result;
import com.wavy.andynative.search.BlockSearch.Target;
import com.wavy.andynative.search.BlockSearch.Weights;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.Queue;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Package-private implementation of generation, soft priors, and structural strategies. */
final class BlockSearchEngine {
    private static final int MAX_STONE_PATCH_MEMBERS = 32;
    private static final int MAX_PATCH_FRONTIER_CANDIDATES = 6;
    private static final List<BlockPos> NEIGHBORS = List.of(
        new BlockPos(1, 0, 0), new BlockPos(-1, 0, 0),
        new BlockPos(0, 1, 0), new BlockPos(0, -1, 0),
        new BlockPos(0, 0, 1), new BlockPos(0, 0, -1)
    );

    private BlockSearchEngine() {
    }

    static final class Job {
        private final Target target;
        private final Context context;
        private final Options options;
        private final int side;
        private final int totalPositions;
        private final PriorityQueue<RawCandidate> retained;
        private int cursor;
        private int rawCount;
        private int scannedCount;
        private int skippedUnloaded;
        private int ticks;
        private List<RawCandidate> enrichmentCandidates;
        private int enrichmentCursor;
        private BlockPos pinned;
        private SectionSearchCursor sections;
        private net.minecraft.util.math.BlockBox regionalBounds;
        private boolean regional;
        private long deadline;

        Job(Target target, Context context, Options options) {
            this.target = target;
            this.context = context;
            this.options = options;
            this.side = options.radius() * 2 + 1;
            this.totalPositions = side * side * side;
            if(context.world().sectionSearchAvailable())sections=new SectionSearchCursor(context,target,
                new net.minecraft.util.math.BlockBox(context.origin().getX()-options.radius(),context.origin().getY()-options.radius(),context.origin().getZ()-options.radius(),
                    context.origin().getX()+options.radius(),context.origin().getY()+options.radius(),context.origin().getZ()+options.radius()),options.radius(),true);
            this.retained = new PriorityQueue<>(
                options.maxRetainedCandidates(),
                RAW_ORDER.reversed()
            );
        }

        /** Known resource entry; reuse enrichment, priors, patching and ranking. */
        Job(Target target, Context context, Options options, BlockPos pinned) {
            this(target, context, options);
            this.pinned = pinned.toImmutable();
        }

        Job(Target target,Context context,Options options,net.minecraft.util.math.BlockBox bounds) {
            this(target,context,options);regional=true;regionalBounds=bounds;
            sections=new SectionSearchCursor(context,target,bounds,options.radius(),false);
        }
        Result step() { return step(Long.MAX_VALUE); }
        Result step(long deadline) {
            this.deadline=deadline;ticks++;
            if(sections!=null&&cursor<totalPositions&&pinned==null) {
                int before=sections.positionsExamined;int[] budget={options.scanBudgetPerTick()};
                while(budget[0]>0&&System.nanoTime()<deadline&&!sections.done()) {
                    var observation=sections.next(deadline,budget);
                    if(observation!=null) {
                        if(regional){pinned=observation.position();break;}
                        retain(observation);
                    }
                }
                scannedCount+=sections.positionsExamined-before;
                if(pinned==null) {
                    if(!sections.done())return null;
                    cursor=totalPositions;
                }
                if(pinned!=null || !retained.isEmpty())return null;
            }
            if (pinned != null && cursor == 0) {
                // Only discovery is replaced. Keep connected patch context for the
                // ordinary resource approach policy, with a bounded member count.
                java.util.ArrayDeque<BlockPos> queue = new java.util.ArrayDeque<>();
                Set<BlockPos> visited = new HashSet<>();
                queue.add(pinned);
                while (!queue.isEmpty() && retained.size() < Math.min(128, options.maxRetainedCandidates())) {
                    BlockPos p = queue.removeFirst();
                    if (!visited.add(p) || regionalBounds!=null&&!regionalBounds.contains(p) || !context.world().isLoaded(p)) continue;
                    scannedCount++;
                    Observation observation = context.world().observe(p);
                    if (observation == null || !target.matches(observation)) continue;
                    rawCount++;
                    retained.add(new RawCandidate(observation, squaredDistance(context.origin(), p)));
                    for (BlockPos d : NEIGHBORS) queue.addLast(p.add(d));
                }
                cursor = totalPositions;
                return null;
            }
            int considered = 0;
            int radius = options.radius();
            long radiusSquared = (long) radius * radius;
            while (cursor < totalPositions && considered < options.scanBudgetPerTick() && System.nanoTime()<deadline) {
                int index = cursor++;
                int dx = index % side - radius;
                int dz = (index / side) % side - radius;
                int dy = index / (side * side) - radius;
                if ((long) dx * dx + (long) dy * dy + (long) dz * dz > radiusSquared) continue;
                considered++;
                BlockPos position = context.origin().add(dx, dy, dz);
                if (!context.world().isLoaded(position)) {
                    skippedUnloaded++;
                    continue;
                }
                scannedCount++;
                Observation observation = context.world().observe(position);
                if (observation == null || !target.matches(observation)) continue;
                retain(observation);
            }
            if (cursor < totalPositions) return null;
            // Do not stack metadata work onto the final generation tick.
            if (considered > 0) return null;
            if (enrichmentCandidates == null) {
                enrichmentCandidates = new ArrayList<>(retained);
                enrichmentCandidates.sort(RAW_ORDER);
            }
            int enrichmentBudget = Math.max(1, options.scanBudgetPerTick() / 7);
            int enriched = 0;
            while (enrichmentCursor < enrichmentCandidates.size() && enriched++ < enrichmentBudget && System.nanoTime()<deadline) {
                RawCandidate raw = enrichmentCandidates.get(enrichmentCursor);
                Observation observation = context.world().enrich(raw.observation());
                enrichmentCandidates.set(
                    enrichmentCursor++,
                    new RawCandidate(observation, raw.squaredDistance())
                );
            }
            return enrichmentCursor >= enrichmentCandidates.size() ? rank() : null;
        }

        private void retain(Observation observation) {
            rawCount++;var raw=new RawCandidate(observation,squaredDistance(context.origin(),observation.position()));
            if(retained.size()<options.maxRetainedCandidates())retained.add(raw);
            else if(RAW_ORDER.compare(raw,retained.peek())<0){retained.poll();retained.add(raw);}
        }
        com.google.gson.JsonObject statistics(){var o=new com.google.gson.JsonObject();o.addProperty("scanned_blocks",scannedCount);o.addProperty("ticks",ticks);
            if(sections!=null){o.addProperty("sections_skipped",sections.sectionsSkipped);o.addProperty("sections_visited",sections.sectionIndex);o.addProperty("sections_total",sections.sections.size());}
            return o;}
        private Result rank() {
            List<RawCandidate> raw = enrichmentCandidates == null ? List.of() : enrichmentCandidates;
            List<PreliminaryCandidate> biased = KnowledgePriors.apply(target, context.origin(), options, raw);
            StructuralResult structural = StructuralStrategies.apply(target, context.origin(), biased);
            RankedPatches patchRanking = rankPatches(score(target, options, structural));
            List<Candidate> ranked = patchRanking.candidates();
            if (ranked.size() > options.limit()) ranked = ranked.subList(0, options.limit());
            return new Result(
                ranked.isEmpty() ? "not_found_local" : "found",
                target,
                options.radius(),
                rawCount,
                raw.size(),
                scannedCount,
                skippedUnloaded,
                ticks,
                structural.strategy(),
                ranked,
                patchRanking.patches(),
                patchRanking.candidates()
            );
        }
    }

    private static RankedPatches rankPatches(List<Candidate> candidates) {
        if (candidates.isEmpty()) return new RankedPatches(List.of(), List.of());
        Map<String, List<Candidate>> grouped = new LinkedHashMap<>();
        for (Candidate candidate : candidates) {
            String id = candidate.metadata().getOrDefault(
                "patch_id",
                patchId(candidate.strategy(), candidate.coord())
            );
            grouped.computeIfAbsent(id, ignored -> new ArrayList<>()).add(candidate);
        }

        List<PatchWork> work = new ArrayList<>();
        for (Map.Entry<String, List<Candidate>> entry : grouped.entrySet()) {
            List<Candidate> members = new ArrayList<>(entry.getValue());
            members.sort(CANDIDATE_ORDER);
            Set<BlockPos> positions = new HashSet<>();
            for (Candidate member : members) positions.add(member.coord());

            List<Candidate> boundary = new ArrayList<>();
            int exposedCount = 0;
            for (Candidate member : members) {
                boolean exposed = integer(member.metadata(), "air_neighbors") > 0;
                if (exposed) exposedCount++;
                int patchNeighbors = 0;
                for (BlockPos direction : NEIGHBORS) {
                    if (positions.contains(member.coord().add(direction))) patchNeighbors++;
                }
                if (exposed || patchNeighbors < NEIGHBORS.size()) boundary.add(member);
            }
            boundary.sort(Comparator
                .comparing((Candidate candidate) -> integer(candidate.metadata(), "air_neighbors") > 0).reversed()
                .thenComparing(CANDIDATE_ORDER));
            List<Candidate> frontier = List.copyOf(
                boundary.subList(0, Math.min(MAX_PATCH_FRONTIER_CANDIDATES, boundary.size()))
            );
            double yieldTerm = clamp(Math.log(members.size() + 1.0) / Math.log(MAX_STONE_PATCH_MEMBERS + 1.0));
            double patchScore = round(clamp(members.getFirst().score() + 0.04 * yieldTerm));
            Map<String, String> metadata = new LinkedHashMap<>();
            metadata.put("exposed_members", Integer.toString(exposedCount));
            metadata.put("boundary_members", Integer.toString(boundary.size()));
            metadata.put("route_frontier_members", Integer.toString(frontier.size()));
            metadata.put("yield_term", format(yieldTerm));
            Patch patch = new Patch(
                entry.getKey(),
                members.getFirst().family(),
                members.getFirst().strategy(),
                patchScore,
                members.stream().mapToDouble(Candidate::distance).min().orElse(Double.POSITIVE_INFINITY),
                members.size(),
                members.stream().map(Candidate::coord).sorted(POSITION_ORDER).toList(),
                frontier.stream().map(Candidate::coord).toList(),
                metadata
            );
            work.add(new PatchWork(patch, members));
        }
        work.sort(Comparator
            .comparingDouble((PatchWork item) -> item.patch().score()).reversed()
            .thenComparingDouble(item -> item.patch().nearestDistance())
            .thenComparing(item -> item.patch().id()));

        List<Patch> patches = new ArrayList<>();
        List<Candidate> frontierCandidates = new ArrayList<>();
        List<Candidate> interiorCandidates = new ArrayList<>();
        int patchRank = 0;
        for (PatchWork item : work) {
            patchRank++;
            patches.add(item.patch());
            Set<BlockPos> frontierPositions = new LinkedHashSet<>(item.patch().frontier());
            Map<BlockPos, Integer> frontierRanks = new HashMap<>();
            for (int index = 0; index < item.patch().frontier().size(); index++) {
                frontierRanks.put(item.patch().frontier().get(index), index + 1);
            }
            List<Candidate> orderedMembers = new ArrayList<>(item.members());
            orderedMembers.sort(Comparator
                .comparing((Candidate candidate) -> frontierPositions.contains(candidate.coord())).reversed()
                .thenComparing(candidate -> frontierRanks.getOrDefault(candidate.coord(), Integer.MAX_VALUE))
                .thenComparing(CANDIDATE_ORDER));
            for (Candidate candidate : orderedMembers) {
                Map<String, String> metadata = new LinkedHashMap<>(candidate.metadata());
                metadata.put("patch_rank", Integer.toString(patchRank));
                metadata.put("patch_score", format(item.patch().score()));
                metadata.put("patch_size", Integer.toString(item.patch().size()));
                boolean isFrontier = frontierPositions.contains(candidate.coord());
                metadata.put("patch_frontier", Boolean.toString(isFrontier));
                if (isFrontier) {
                    metadata.put("frontier_rank", Integer.toString(frontierRanks.get(candidate.coord())));
                }
                Candidate annotated = copyCandidate(candidate, metadata);
                if (isFrontier) frontierCandidates.add(annotated);
                else interiorCandidates.add(annotated);
            }
        }
        List<Candidate> flattened = new ArrayList<>(frontierCandidates.size() + interiorCandidates.size());
        // Every patch gets its few plausible entrances before any deep member.
        // This prevents one large patch from hiding all alternative patches at the result cap.
        flattened.addAll(frontierCandidates);
        flattened.addAll(interiorCandidates);
        return new RankedPatches(List.copyOf(flattened), List.copyOf(patches));
    }

    private static List<Candidate> score(Target target, Options options, StructuralResult structural) {
        Weights weights = options.weights();
        double totalWeight = weights.distance() + weights.knowledge() + weights.exposure() + weights.structure();
        List<Candidate> result = new ArrayList<>();
        for (PreliminaryCandidate candidate : structural.candidates()) {
            Observation observation = candidate.raw().observation();
            double distance = Math.sqrt(candidate.raw().squaredDistance());
            double distanceTerm = clamp(1.0 - distance / options.radius());
            double exposureTerm = observation.exposed() ? 1.0 : 0.0;
            double structureTerm = candidate.clusterSize() <= 1
                ? 0.0
                : clamp(Math.log(candidate.clusterSize()) / Math.log(32.0));
            double score = (
                weights.distance() * distanceTerm
                    + weights.knowledge() * candidate.knowledgeBias()
                    + weights.exposure() * exposureTerm
                    + weights.structure() * structureTerm
            ) / totalWeight;
            List<String> reasons = new ArrayList<>();
            reasons.add("nearby");
            reasons.addAll(candidate.reasons());
            if (observation.exposed()) reasons.add("exposed");
            if (candidate.clusterSize() > 1) reasons.add("connected_cluster");
            Map<String, String> metadata = new LinkedHashMap<>();
            metadata.put("air_neighbors", Integer.toString(observation.airNeighborCount()));
            metadata.put("solid_neighbors", Integer.toString(observation.solidNeighborCount()));
            metadata.put("stone_neighbors", Integer.toString(observation.stoneNeighborCount()));
            metadata.put("fluid_neighbors", Integer.toString(observation.fluidNeighborCount()));
            metadata.put("fluid_level", Integer.toString(observation.fluidLevel()));
            metadata.put("knowledge_bias", format(candidate.knowledgeBias()));
            metadata.put("distance_term", format(distanceTerm));
            metadata.put("structure_term", format(structureTerm));
            metadata.put("patch_id", candidate.patchId());
            result.add(new Candidate(
                observation.position(), observation.blockName(), target.family(), round(score), distance,
                observation.position().getY() - structural.originY(), reasons, candidate.clusterSize(),
                structural.strategy(), metadata
            ));
        }
        result.sort(Comparator
            .comparingDouble(Candidate::score).reversed()
            .thenComparingDouble(Candidate::distance)
            .thenComparingInt(candidate -> candidate.coord().getX())
            .thenComparingInt(candidate -> candidate.coord().getY())
            .thenComparingInt(candidate -> candidate.coord().getZ()));
        return List.copyOf(result);
    }

    private static final class KnowledgePriors {
        private KnowledgePriors() {
        }

        static List<PreliminaryCandidate> apply(
            Target target,
            BlockPos origin,
            Options options,
            List<RawCandidate> raw
        ) {
            List<PreliminaryCandidate> result = new ArrayList<>(raw.size());
            PriorWeights priors = options.priorWeights();
            for (RawCandidate candidate : raw) {
                Observation observation = candidate.observation();
                double bias = 0.0;
                List<String> reasons = new ArrayList<>();
                switch (target.family()) {
                    case STONE -> {
                        if (observation.position().getY() < origin.getY()) {
                            bias += priors.stoneBelow();
                            reasons.add("below_player");
                        }
                    }
                    case LOG -> {
                        if (observation.exposed()) {
                            bias += priors.logExposed();
                            reasons.add("surface_like");
                        }
                    }
                    case ORE -> {
                        if (observation.stoneNeighborCount() > 0) {
                            bias += Math.min(
                                priors.oreStoneMaximum(),
                                observation.stoneNeighborCount() * priors.oreStonePerNeighbor()
                            );
                            reasons.add("stone_neighbors");
                        }
                        if (observation.exposed()) bias += priors.oreExposed();
                    }
                    case GRAVEL -> {
                        if (observation.exposed()) {
                            bias += priors.gravelExposed();
                            reasons.add("surface_like");
                        }
                        if (observation.fluidNeighborCount() == 0) {
                            bias += priors.gravelDry();
                            reasons.add("dry_gravel");
                        }
                    }
                    case WATER, LAVA -> {
                        if (observation.sourceFluid()) {
                            bias += priors.sourceFluid();
                            reasons.add("source_like");
                        } else {
                            reasons.add("flowing");
                        }
                    }
                    default -> {
                    }
                }
                result.add(new PreliminaryCandidate(candidate, clamp(bias), reasons, 1, 0, false, ""));
            }
            return List.copyOf(result);
        }
    }

    /** Reusable structural primitives plus the small V1 target policy map. */
    private static final class StructuralStrategies {
        private StructuralStrategies() {
        }

        static StructuralResult apply(Target target, BlockPos origin, List<PreliminaryCandidate> candidates) {
            if (candidates.isEmpty()) return new StructuralResult("none", origin.getY(), List.of());
            String strategy = switch (target.family()) {
                case LOG -> "vertical_trace";
                case ORE -> "mineral_vein";
                case GRAVEL -> "gravel_patch";
                case STONE -> "connected_cluster";
                case WATER, LAVA -> "fluid_region";
                default -> "connected_patch";
            };

            Map<BlockPos, PreliminaryCandidate> byPosition = new HashMap<>();
            for (PreliminaryCandidate candidate : candidates) {
                byPosition.put(candidate.raw().observation().position(), candidate);
            }
            List<List<PreliminaryCandidate>> clusters = connectedComponents(byPosition, target.family());
            Map<BlockPos, PreliminaryCandidate> expanded = new HashMap<>();
            for (List<PreliminaryCandidate> cluster : clusters) {
                int minimumY = cluster.stream()
                    .mapToInt(item -> item.raw().observation().position().getY()).min().orElse(0);
                BlockPos patchSeed = cluster.stream()
                    .map(item -> item.raw().observation().position())
                    .min(POSITION_ORDER)
                    .orElseThrow();
                String patchId = patchId(strategy, patchSeed);
                Set<BlockPos> vertical = target.family() == Family.LOG ? verticalTrace(byPosition, cluster) : Set.of();
                for (PreliminaryCandidate candidate : cluster) {
                    Observation observation = candidate.raw().observation();
                    List<String> reasons = new ArrayList<>(candidate.reasons());
                    boolean verticallyStacked = vertical.contains(observation.position());
                    if (verticallyStacked) reasons.add("vertical_stack");
                    if (target.family() == Family.LOG && observation.position().getY() == minimumY && cluster.size() > 1) {
                        reasons.add("lower_trunk");
                    }
                    expanded.put(observation.position(), new PreliminaryCandidate(
                        candidate.raw(), candidate.knowledgeBias(), reasons, cluster.size(), minimumY,
                        verticallyStacked, patchId
                    ));
                }
            }
            return new StructuralResult(strategy, origin.getY(), List.copyOf(expanded.values()));
        }

        static List<List<PreliminaryCandidate>> connectedComponents(
            Map<BlockPos, PreliminaryCandidate> candidates,
            Family family
        ) {
            List<List<PreliminaryCandidate>> result = new ArrayList<>();
            Set<BlockPos> visited = new HashSet<>();
            List<BlockPos> ordered = new ArrayList<>(candidates.keySet());
            ordered.sort(POSITION_ORDER);
            for (BlockPos seed : ordered) {
                if (visited.contains(seed)) continue;
                result.add(floodFill(
                    seed,
                    candidates,
                    visited,
                    family,
                    switch (family) {
                        case STONE, BLOCK, GRAVEL -> MAX_STONE_PATCH_MEMBERS;
                        default -> Integer.MAX_VALUE;
                    }
                ));
            }
            return List.copyOf(result);
        }

        static List<PreliminaryCandidate> floodFill(
            BlockPos seed,
            Map<BlockPos, PreliminaryCandidate> candidates,
            Set<BlockPos> visited,
            Family family,
            int memberLimit
        ) {
            List<PreliminaryCandidate> result = new ArrayList<>();
            Queue<BlockPos> frontier = new ArrayDeque<>();
            frontier.add(seed);
            Set<BlockPos> queued = new HashSet<>();
            queued.add(seed);
            while (!frontier.isEmpty() && result.size() < memberLimit) {
                BlockPos position = frontier.remove();
                if (!visited.add(position)) continue;
                PreliminaryCandidate current = candidates.get(position);
                result.add(current);
                for (BlockPos direction : NEIGHBORS) {
                    BlockPos neighbor = position.add(direction);
                    PreliminaryCandidate next = candidates.get(neighbor);
                    if (next == null || visited.contains(neighbor) || queued.contains(neighbor)
                        || !sameStructure(current, next, family)) continue;
                    if (result.size() + frontier.size() >= memberLimit) continue;
                    queued.add(neighbor);
                    frontier.add(neighbor);
                }
            }
            return List.copyOf(result);
        }

        static Set<BlockPos> verticalTrace(
            Map<BlockPos, PreliminaryCandidate> candidates,
            List<PreliminaryCandidate> cluster
        ) {
            Set<BlockPos> result = new LinkedHashSet<>();
            for (PreliminaryCandidate candidate : cluster) {
                BlockPos position = candidate.raw().observation().position();
                if (candidates.containsKey(position.up()) || candidates.containsKey(position.down())) {
                    result.add(position);
                }
            }
            return Set.copyOf(result);
        }

        private static boolean sameStructure(
            PreliminaryCandidate left,
            PreliminaryCandidate right,
            Family family
        ) {
            Observation a = left.raw().observation();
            Observation b = right.raw().observation();
            return switch (family) {
                case ORE -> !a.oreFamily().isBlank() && a.oreFamily().equals(b.oreFamily());
                case WATER, LAVA -> a.fluidName().equals(b.fluidName());
                case LOG -> logSpecies(a.blockName()).equals(logSpecies(b.blockName()));
                default -> a.blockName().equals(b.blockName());
            };
        }

        private static String logSpecies(String blockName) {
            String normalized = blockName.replaceFirst("^stripped_", "");
            for (String suffix : List.of("_log", "_wood", "_stem", "_hyphae")) {
                if (normalized.endsWith(suffix)) {
                    return normalized.substring(0, normalized.length() - suffix.length());
                }
            }
            return normalized;
        }
    }

    private static long squaredDistance(BlockPos origin, BlockPos position) {
        long dx = position.getX() - origin.getX();
        long dy = position.getY() - origin.getY();
        long dz = position.getZ() - origin.getZ();
        return dx * dx + dy * dy + dz * dz;
    }

    private static double clamp(double value) {
        return Math.max(0.0, Math.min(1.0, value));
    }

    private static double round(double value) {
        return Math.round(value * 10_000.0) / 10_000.0;
    }

    private static String format(double value) {
        return String.format(java.util.Locale.ROOT, "%.4f", value);
    }

    private static int integer(Map<String, String> metadata, String key) {
        try {
            return Integer.parseInt(metadata.getOrDefault(key, "0"));
        } catch (NumberFormatException ignored) {
            return 0;
        }
    }

    private static String patchId(String strategy, BlockPos seed) {
        return strategy + "@" + seed.getX() + "," + seed.getY() + "," + seed.getZ();
    }

    private static Candidate copyCandidate(Candidate candidate, Map<String, String> metadata) {
        return new Candidate(
            candidate.coord(), candidate.blockName(), candidate.family(), candidate.score(), candidate.distance(),
            candidate.yDifference(), candidate.reasons(), candidate.clusterSize(), candidate.strategy(), metadata
        );
    }

    private static final Comparator<BlockPos> POSITION_ORDER = Comparator
        .comparingInt(BlockPos::getX)
        .thenComparingInt(BlockPos::getY)
        .thenComparingInt(BlockPos::getZ);

    private static final Comparator<RawCandidate> RAW_ORDER = Comparator
        .comparingLong(RawCandidate::squaredDistance)
        .thenComparing(candidate -> candidate.observation().position(), POSITION_ORDER);

    private static final Comparator<Candidate> CANDIDATE_ORDER = Comparator
        .comparingDouble(Candidate::score).reversed()
        .thenComparingDouble(Candidate::distance)
        .thenComparing(Candidate::coord, POSITION_ORDER);

    private record RawCandidate(Observation observation, long squaredDistance) {
    }

    private record PreliminaryCandidate(
        RawCandidate raw,
        double knowledgeBias,
        List<String> reasons,
        int clusterSize,
        int clusterMinimumY,
        boolean verticallyStacked,
        String patchId
    ) {
        private PreliminaryCandidate {
            reasons = List.copyOf(reasons);
        }
    }

    private record StructuralResult(String strategy, int originY, List<PreliminaryCandidate> candidates) {
    }

    private record PatchWork(Patch patch, List<Candidate> members) {
    }

    private record RankedPatches(List<Candidate> candidates, List<Patch> patches) {
    }
}
