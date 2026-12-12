package com.wavy.andynative.conceptgrow;

import com.wavy.andynative.conceptpath.ConceptWorld;
import com.wavy.andynative.planner.*;
import com.wavy.andynative.task.NativeTargeting;
import com.wavy.andynative.task.InteractionRayPolicy;
import com.google.gson.JsonObject;
import java.util.*;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;

/** Cooperative Concept route pricing. Reuses resource stance geometry; voxel searches are recovery only. */
class ConceptApproachQueries {
    private record Key(Object world, BlockPos start, BlockPos goal, Set<BlockPos> protectedBlocks, boolean surfaceOnly, long requirementsRevision) {}
    private ConstructionRequirements requirements;
    void requirements(ConstructionRequirements value) {
        if(requirements!=value) { reset(); requirements=value; }
    }
    ConceptWorld world(MinecraftClient client,Set<BlockPos> preserved) { return world(client,preserved,requirements); }
    private record Query(ConceptGrowSearch search, long startedAt) {}
    private final Map<Key, Query> queries = new LinkedHashMap<>();
    private boolean pending, fallback;
    private String reason = "";
    private java.util.function.Consumer<JsonObject> observer = detail -> {};

    record Preview(ConceptGrowSearch search, BlockPos goal, String state, String reason, String dimension) {}
    private java.util.function.Consumer<Preview> visualization = preview -> {};
    void visualizeWith(java.util.function.Consumer<Preview> visualization) { this.visualization = visualization; }

    void observeWith(java.util.function.Consumer<JsonObject> observer) { this.observer = observer; }

    private java.nio.file.Path replayDirectory;
    private java.util.function.Supplier<String> replayRequest = () -> "";
    void recordWith(java.nio.file.Path directory, java.util.function.Supplier<String> request) { replayDirectory = directory; replayRequest = request; }
    void reset() { queries.values().forEach(query -> query.search().closeReplay()); queries.clear(); pending = fallback = false; reason = ""; }
    boolean pending() { return pending; }
    boolean fallback() { return fallback; }
    String reason() { return reason; }

    ConceptGrowSearch takeSelected(MinecraftClient client, BlockPos goal, Set<BlockPos> protectedBlocks) {
        var iterator = queries.entrySet().iterator();
        while (iterator.hasNext()) {
            var entry = iterator.next();
            var key = entry.getKey(); var value = entry.getValue();
            if (key.world() == client.world && key.start().equals(client.player.getBlockPos())
                && key.requirementsRevision()==(requirements==null ? 0 : requirements.revision())
                && key.goal().equals(goal) && value.search().state().equals("preview")
                && System.nanoTime() - value.startedAt() < 30_000_000_000L
                && value.search().executionRoute().stream().allMatch(edge ->
                    ConceptApproachTrial.unsupported(edge, protectedBlocks).isEmpty())) {
                iterator.remove();
                return value.search();
            }
        }
        return null;
    }

    Optional<PlannerPort.PatchAccess> patch(MinecraftClient client, List<BlockPos> entries,
        Set<BlockPos> protectedBlocks, boolean surfaceOnly) {
        if (client.player == null || client.world == null || entries.isEmpty()) {
            pending = fallback = false; return Optional.empty();
        }
        // Shared estimator chooses one marker before any route search.
        var endpoints = entries.stream().filter(Objects::nonNull).distinct().map(p ->
            PrimitivePathPlanner.Endpoint.travel(p.toShortString(), p, p)).toList();
        var ranked = PrimitivePathPlanner.rankCandidates(PrimitivePathPlanner.TaskType.TRAVEL,
            client.player.getBlockPos(), endpoints, 1);
        if (ranked.isEmpty()) { pending = fallback = false; return Optional.empty(); }
        BlockPos goal = ranked.getFirst().endpoint().feet();
        var result = route(client, goal, protectedBlocks, surfaceOnly);
        return result.map(value -> new PlannerPort.PatchAccess(goal, value));
    }

    Optional<PlannerPort.MiningApproach> mining(MinecraftClient client, List<BlockPos> targets,
        Set<BlockPos> protectedBlocks) {
        pending = fallback = false;
        if (client.player == null || client.world == null || targets.isEmpty()) return Optional.empty();
        var candidates = targets.stream().sorted(Comparator.comparingDouble(p ->
            client.player.squaredDistanceTo(net.minecraft.util.math.Vec3d.ofCenter(p)))).limit(16).toList();
        // Geometry is shared with ordinary block/fluid acquisition. Mining/tool eligibility stays in the collector.
        var approach = candidates.stream().flatMap(p -> NativeTargeting.findResourceInteractionApproaches(
            client, p, 1, InteractionRayPolicy.BLOCK).stream())
            .min(Comparator.comparingDouble(a -> client.player.squaredDistanceTo(
                net.minecraft.util.math.Vec3d.ofBottomCenter(a.stance().feet()))));
        if (approach.isEmpty()) { fallback = true; reason = "no_geometric_interaction_stance"; return Optional.empty(); }
        var value = approach.get();
        var preserved = new HashSet<>(protectedBlocks); preserved.addAll(targets);
        return route(client, value.stance().feet(), Set.copyOf(preserved), false).map(result ->
            new PlannerPort.MiningApproach(value.stance().raycastTarget(), value.stance().feet(), value.stance().aimPoint(),
                value.submerged(), value.kind() == NativeTargeting.ResourceStanceKind.SUBMERGED_SWIM, result));
    }

    Optional<VoxelRoutePlanner.Result> route(MinecraftClient client, BlockPos goal,
        Set<BlockPos> protectedBlocks, boolean surfaceOnly) {
        pending = fallback = false;
        var key = new Key(client.world, client.player.getBlockPos(), goal, Set.copyOf(protectedBlocks), surfaceOnly,
            requirements==null ? 0 : requirements.revision());
        var query = queries.get(key);
        if (query == null) {
            if (queries.size() >= 64) queries.remove(queries.keySet().iterator().next()).search().closeReplay();
            query = new Query(ConceptGrowSearch.forApproach(world(client, protectedBlocks), key.start(), goal,
                key.hashCode()), System.nanoTime());
            queries.put(key, query);
            if (replayDirectory != null) query.search().recordTo(replayDirectory, "concept_approach_query", replayRequest.get());
            report("started", goal, "concept_query", query.search(), client);
        }
        var search = query.search();
        search.advance(PlanningBudget.deadline());
        if (search.running() && System.nanoTime() - query.startedAt() < 5_000_000_000L) {
            pending = true; reason = "concept_query_pending";
            report("pending", goal, reason, search, client); return Optional.empty();
        }
        if (!search.state().equals("preview")) {
            fallback = true; reason = "concept_query_" + search.state();
            if (!search.running()) search.closeReplay();
            report("voxel_fallback", goal, reason, search, client); return Optional.empty();
        }
        var route = search.executionRoute();
        String unavailable = route.stream().map(edge -> ConceptApproachTrial.unsupported(edge, protectedBlocks))
            .filter(s -> !s.isEmpty()).findFirst().orElse("");
        if (!unavailable.isEmpty() || (surfaceOnly && route.stream().anyMatch(edge -> !edge.travel()))) {
            fallback = true; reason = unavailable.isEmpty() ? "surface_route_requires_excavation" : unavailable;
            report("voxel_fallback", goal, reason, search, client);
            search.closeReplay();
            return Optional.empty();
        }
        reason = "concept_route_found";
        report("found", goal, reason, search, client);
        search.closeReplay();
        return Optional.of(receipt(search, route));
    }

    private void report(String state, BlockPos goal, String reason, ConceptGrowSearch search, MinecraftClient client) {
        visualization.accept(new Preview(search, goal, state, reason, client.world.getRegistryKey().getValue().toString()));
        if (state.equals("pending")) return;
        var detail = new JsonObject(); detail.addProperty("state", state); detail.addProperty("reason", reason);
        detail.add("goal", com.wavy.andynative.conceptpath.ConceptPlan.coord(goal));
        if (Double.isFinite(search.routeCost())) detail.addProperty("cost", search.routeCost());
        detail.addProperty("query_planner", "concept_grow"); observer.accept(detail);
    }

    static ConceptWorld world(MinecraftClient client, Set<BlockPos> protectedBlocks,ConstructionRequirements requirements) {
        return withRequirements(new MinecraftGrowWorld(client),protectedBlocks,requirements);
    }
    static ConceptWorld withRequirements(ConceptWorld world,Set<BlockPos> protectedBlocks,ConstructionRequirements requirements) {
        return new ConceptWorld() {
            public boolean known(BlockPos p) { return world.known(p); }
            public boolean passable(BlockPos p) { return world.passable(p); }
            public boolean support(BlockPos p) { return world.support(p); }
            public boolean dry(BlockPos p) { return world.dry(p); }
            public boolean placeable(BlockPos p) { return !protectedBlocks.contains(p) && world.placeable(p); }
            public double breakCost(BlockPos p) { return protectedBlocks.contains(p) ? Double.POSITIVE_INFINITY : world.breakCost(p); }
            public double restorationCost(BlockPos p) { return requirements==null ? 0 : requirements.restorationCost(p); }
            public com.google.gson.JsonArray predictedRepairs(Set<BlockPos> removed) {
                return requirements==null ? new com.google.gson.JsonArray() : requirements.predictedRepairs(removed);
            }
            public BlockPos surface(int x, int z) { return world.surface(x, z); }
            public JsonObject features(BlockPos p) { return world.features(p); }
            public com.wavy.andynative.perception.ViewSensor vision() { return world.vision(); }
        };
    }

    /** Compatibility cost receipt with coarse skill endpoints, never executed as a voxel route. */
    private static VoxelRoutePlanner.Result receipt(ConceptGrowSearch search, List<GrowEdge> route) {
        var steps = new ArrayList<VoxelRoutePlanner.RouteStep>();
        steps.add(new VoxelRoutePlanner.RouteStep(search.start(), VoxelRoutePlanner.Move.START, List.of(), List.of()));
        for (var edge : route) {
            var move = switch (edge.skill()) {
                case RUN -> edge.to().getY() < edge.from().getY() ? VoxelRoutePlanner.Move.DROP : VoxelRoutePlanner.Move.WALK;
                case ASCENDING -> VoxelRoutePlanner.Move.STEP_UP;
                case BRIDGE -> VoxelRoutePlanner.Move.SLOW_BRIDGE;
                case DIG_DOWN -> VoxelRoutePlanner.Move.DIG_DOWN;
                case DIG_SIDE -> VoxelRoutePlanner.Move.DIG_HORIZONTAL;
                default -> throw new IllegalStateException("unsupported Concept route receipt");
            };
            steps.add(new VoxelRoutePlanner.RouteStep(edge.to(), move, List.copyOf(edge.breaks()),
                edge.skill()==GrowEdge.Skill.BRIDGE ? List.copyOf(edge.requiredSupports()) : List.of()));
        }
        double cost = search.routeCost();
        return new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND, steps, 0, cost, "concept_macro_receipt");
    }
}
