package com.wavy.andynative.conceptgrow;
import com.google.gson.*;
import com.wavy.andynative.control.*;
import com.wavy.andynative.conceptpath.ConceptPlan;
import com.wavy.andynative.search.*;
import com.wavy.andynative.task.*;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.planner.LocalTraversalPlanner;
import com.wavy.andynative.replay.MotorProgramReplay;
import com.wavy.andynative.record.ConceptSearchJournal;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.nio.file.Path;
import java.util.function.Consumer;
import net.minecraft.block.Block;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.util.math.*;
/** Coordinates steering, hint-local discovery and existing collection with one movement owner. */
public final class TreeHarvestTask {
    private static final int MAX_REJECTED_GRAPH_TREES = 4;
    private static final int MAX_REJECTED_LOGS_PER_TREE = 8;

    public record Profile(String search, String navigation, String approach, String pickup, String closeSource) {
        public static final int VERSION = 1;

        public static Profile parse(JsonObject payload) {
            if (payload == null || !payload.has("version") || !payload.get("version").isJsonPrimitive()
                || !payload.getAsJsonPrimitive("version").isNumber()
                || payload.get("version").getAsDouble() != VERSION) {
                throw new IllegalArgumentException("Unsupported Autoporting profile");
            }
            var search = payload.get("search");
            if (search == null || !search.isJsonPrimitive() || !search.getAsJsonPrimitive().isString()
                || !Set.of("hybrid", "eye", "graph_match").contains(search.getAsString())) {
                throw new IllegalArgumentException("Unknown Autoporting search algorithm");
            }
            return new Profile(search.getAsString(),
                algorithm(payload, "navigation", "cell_alignment", "off_steps", LocalTraversalPlanner.ID, ParkourTreeMovement.ID),
                algorithm(payload, "approach", "clearance", "steer_only", "clearance_geto"),
                algorithm(payload, "pickup", "direct_first", "planner_first", LocalTraversalPlanner.ID),
                payload.has("close_source") ? algorithm(payload, "close_source", "learned", "regional") : "learned");
        }

        private static boolean choice(JsonObject payload, String key, String enabled, String disabled) {
            return enabled.equals(algorithm(payload, key, enabled, disabled));
        }

        private static String algorithm(JsonObject payload, String key, String... choices) {
            var value = payload.get(key);
            if (value != null && value.isJsonPrimitive() && value.getAsJsonPrimitive().isString()
                && List.of(choices).contains(value.getAsString())) return value.getAsString();
            throw new IllegalArgumentException("Unknown Autoporting " + key + " algorithm");
        }

        boolean clearObstructions() { return !"steer_only".equals(approach); }
        boolean requiresGetoArrival() { return "clearance_geto".equals(approach); }
        boolean alignCells() { return "cell_alignment".equals(navigation); }
        public boolean useParkour() { return ParkourTreeMovement.ID.equals(navigation); }
        boolean directPickup() { return "direct_first".equals(pickup); }
        boolean useLocalTraversal() { return LocalTraversalPlanner.ID.equals(navigation); }

        JsonObject json() {
            var out = new JsonObject();
            out.addProperty("version", VERSION);
            out.addProperty("search", search);
            out.addProperty("navigation", navigation);
            out.addProperty("approach", approach);
            out.addProperty("pickup", pickup);
            if (requiresGetoArrival()) out.addProperty("close_source", closeSource);
            return out;
        }
    }

    private final EmbodiedConceptNavigation navigation;private final EmbodiedConceptObserver observer;
    private final NativeBlockCollector collector;private final MotorIntentBus bus;private final TreeHarvestSettings settings;
    private final NativeBlockSearch search=new NativeBlockSearch();private final TreeApproachClearance clearance=new TreeApproachClearance();
    private final Consumer<JsonObject> publish;private final Path logs;
    private CompletableFuture<BlockSearch.Result> pending;private ConceptSearchJournal journal;
    private final JsonObject collectionOutputs=new JsonObject();
    private String state="idle",phase="idle",reason="",requestId="";private Object world;
    private int requested,baseline,ticks,searches,rejections,collected;private boolean collectorStarted,fallbackTried,ownsCollectionStatus;
    private long started,searchStarted,firstCandidate,firstAttack,lastPublish,stuckAt,lastTick;private double stuck;
    private Vec3d searchedCenter;
    private Profile profile;
    private boolean previousAlignment;
    private boolean arrivedForMining;
    private TreeGraphSweep graphSweep;
    private TreeGraphScan graphScan;
    private Map<Block, Integer> graphMaterials;
    private Consumer<JsonObject> publishGraphScan;
    private Consumer<JsonObject> publishGraphRoot;
    private JsonObject graphReply, selectedTree;
    private List<BlockPos> selectedLogs = List.of();
    private final Set<BlockPos> rejectedTraversalTargets = new HashSet<>();
    private final Set<BlockPos> rejectedGraphRoots = new LinkedHashSet<>();
    private BlockPos visibleRoot, selectedRoot;
    private JsonArray selectedArrivalCells;
    private int scanSequence, awaitingScan;
    private boolean sentFinalSweep;
    private ParkourTreeMovement parkour;
    public ParkourTreeMovement parkour() { return active() ? parkour : null; }
    public TreeHarvestTask(EmbodiedConceptNavigation n,EmbodiedConceptObserver o,NativeBlockCollector c,MotorIntentBus bus,
        TreeHarvestSettings settings,Path logs,Consumer<JsonObject> publish){navigation=n;observer=o;collector=c;this.bus=bus;this.settings=settings;this.logs=logs;this.publish=publish;}
    public boolean active(){return state.equals("running");}
    /** Keep the coordinator's terminal result authoritative until another task replaces it. */
    public boolean ownsCollectionStatus(){return ownsCollectionStatus;}
    public boolean clearing(){return active()&&clearance.active();}
    /** Keep discovery's candidate cache available while preventing premature current-eye acquisition. */
    public boolean usesLocalPickup() {
        return active() && profile != null && LocalTraversalPlanner.ID.equals(profile.pickup());
    }
    public boolean canTickCollector() {
        return !active() || profile == null || (!profile.requiresGetoArrival() && !profile.useParkour()) || arrivedForMining
            || collector.localHarvestInteractionActive();
    }
    public String movementOwner(){return clearing()?"tree_tunneling":collectorStarted&&collector.localHarvestInteractionActive()?"tree_local_interaction":"";}
    public void start(MinecraftClient c,int count,String id,long now){
        start(c, count, id, now, null);
    }

    public void start(MinecraftClient c,int count,String id,long now,Profile profile){
        start(c, count, id, now, profile, null, null, null);
    }

    public void start(MinecraftClient c, int count, String id, long now, Profile profile, JsonArray materials,
        Consumer<JsonObject> publishGraphScan, Consumer<JsonObject> publishGraphRoot) {
        start(c, count, id, now, profile, materials, publishGraphScan, publishGraphRoot, null);
    }

    public void start(MinecraftClient c, int count, String id, long now, Profile profile, JsonArray materials,
        Consumer<JsonObject> publishGraphScan, Consumer<JsonObject> publishGraphRoot, ParkourTreeMovement parkour) {
        if ((profile != null && profile.useParkour()) != (parkour != null)) {
            throw new IllegalArgumentException("PARKOUR requires a cognition controller");
        }
        if(count<1||count>64)throw new IllegalArgumentException("Harvest count must be between 1 and 64");
        if(c==null||c.player==null||c.world==null)throw new IllegalStateException("BODY_WORLD_UNAVAILABLE");
        boolean graphSearch = profile != null && "graph_match".equals(profile.search());
        if (graphSearch != (publishGraphScan != null)) throw new IllegalArgumentException("TREE graph search requires a matcher");
        graphMaterials = graphSearch ? TreeGraphScan.materials(materials) : null;
        this.publishGraphScan = publishGraphScan;
        this.publishGraphRoot = publishGraphRoot;
        graphSweep = null; graphScan = null; graphReply = null; selectedTree = null;
        visibleRoot = null; selectedRoot = null;
        selectedArrivalCells = null;
        selectedLogs = List.of(); scanSequence = 0; awaitingScan = 0;
        rejectedTraversalTargets.clear(); rejectedGraphRoots.clear();
        this.profile = profile;
        this.parkour = parkour;
        arrivedForMining = false;
        if (profile != null) {
            previousAlignment = navigation.alignmentEnabled();
            navigation.alignmentEnabled(profile.alignCells());
        }
        state="running";ownsCollectionStatus=true;phase="steering";reason="actual_eye_tree_search";requested=count;requestId=id;world=c.world;
        collectionOutputs.keySet().clear();
        baseline=logsInInventory(c);collected=0;started=lastTick=now;firstCandidate=firstAttack=0;ticks=searches=rejections=0;collectorStarted=fallbackTried=false;
        searchedCenter=null;stuck=0;clearance.reset(bus);
        var context=new JsonObject();context.addProperty("origin","tree_harvest");context.addProperty("requested",count);context.addProperty("request_id",id);
        journal=new ConceptSearchJournal(logs,context);
        if (graphSearch) {
            phase = "looking_around_for_tree";
            reason = "saved_tree_graph_search";
        } else startTreeNavigation(c, now);
        event("harvest_started",status());
    }
    public void acceptConceptObservation(JsonObject p){
        if(!active()||!p.has("context_valid")||!p.get("context_valid").getAsBoolean()||!p.has("valid")||!p.get("valid").getAsBoolean()||!p.has("values"))return;
        var values=p.getAsJsonObject("values");if(!values.has("STUCK"))return;
        var observations=p.has("concept_observations")?p.getAsJsonObject("concept_observations"):null;
        var evidence=observations!=null&&observations.has("STUCK")?observations.getAsJsonObject("STUCK"):null;
        if(evidence==null||!evidence.has("valid")||!evidence.get("valid").getAsBoolean())return;
        if(!evidence.has("observation_at_ms")||evidence.get("observation_at_ms").isJsonNull())return;
        long at=evidence.get("observation_at_ms").getAsLong(),age=System.currentTimeMillis()-at;
        if(age< -1000||age>1500)return;
        stuck=values.get("STUCK").getAsDouble();stuckAt=at;
    }
    public void pauseForSafety(long elapsed){
        started+=elapsed;lastTick+=elapsed;searchStarted+=elapsed;clearance.pause(elapsed);
        if (graphSweep != null) graphSweep.pause(elapsed);
    }
    public void tick(MinecraftClient c,PlannerPort planner,MotorProgramReplay replay,long now){
        if(!active())return;ticks++;long elapsed=Math.max(0,now-lastTick);lastTick=now;
        if(c.player==null||c.world!=world){collector.cancel(planner,replay,bus,"harvest_world_changed");finish("failed","BODY_WORLD_CHANGED");return;}
        int gained=Math.max(0,logsInInventory(c)-baseline);collected=gained;
        if(gained>=requested){captureCollectionOutputs();collector.cancel(planner,replay,bus,"harvest_inventory_confirmed");finish("succeeded","requested_blocks_collected");return;}
        if(now-started>120_000_000_000L){collector.cancel(planner,replay,bus,"harvest_timeout");finish("failed","TREE_HARVEST_TIMEOUT");return;}
        if (parkour != null && parkour.failure() != null) {
            collector.cancel(planner, replay, bus, "parkour_failed");
            finish("failed", parkour.failure());
            return;
        }
        if (graphMaterials != null && !locateGraphTree(c, planner, replay, now)) {
            if (parkour != null) parkour.tick(c, null, false, now);
            return;
        }
        if(!collectorStarted){startCollector(c,gained,planner,replay);collectorStarted=true;}
        {
            var status=collector.status();String cs=status.get("state").getAsString();
            captureCollectionOutputs(status);
            if(cs.equals("failed")||cs.equals("interrupted")||cs.equals("succeeded")) {
                rejections++;if(rejections>6){finish("failed","TREE_HARVEST_INTERACTION_RETRIES_EXHAUSTED");return;}
                var detail=status.deepCopy();event("local_interaction_retry",detail);
                startCollector(c,gained,planner,replay);searchedCenter=null;
            }
        }
        // Fresh observed logs update the same collector cache even while a regional scan is pending.
        if(graphMaterials == null && observer.fresh(System.currentTimeMillis())) {
            var observed=observedLogs(observer.currentView());collector.offerLocalHarvestCandidates(observed);
            if(firstCandidate==0&&!observed.isEmpty())firstCandidate=now;
        }
        if(pending!=null){
            search.tick();
            if(pending.isDone()) {
                BlockSearch.Result result;
                try{result=pending.join();}catch(RuntimeException error){finish("failed","TREE_REGION_SEARCH_ERROR:"+error.getMessage());return;}
                pending=null;event("region_search_finished",searchResult(result,now));
                var candidates=result.rankedReservoir().stream().filter(x->c.world.isChunkLoaded(x.coord())&&c.world.getBlockState(x.coord()).isIn(BlockTags.LOGS)).toList();
                if(!candidates.isEmpty()) {
                    var supplied=new BlockSearch.Result(result.status(),result.target(),result.radius(),result.rawCount(),result.retainedCount(),result.scannedCount(),result.skippedUnloaded(),result.ticks(),result.strategy(),candidates,result.patches(),candidates);
                    if(firstCandidate==0)firstCandidate=now;
                    collector.offerLocalHarvestCandidates(candidates);
                    event("candidate_cache_updated",searchResult(supplied,now));
                }
            }
        }
        boolean scanRegions = profile == null || "hybrid".equals(profile.search());
        var region = scanRegions ? observer.treeRegion(System.currentTimeMillis()) : null;
        if(scanRegions&&pending==null&&region!=null) {
            boolean logVisible=visibleLog(observer.currentView());
            var center=region.getCenter();
            if((logVisible||observer.treeSearchReady(System.currentTimeMillis()))&&(searchedCenter==null||searchedCenter.squaredDistanceTo(center)>16)) {
                var bounds=hintBounds(region,c.player.getBlockY(),rejections>0?6:3);
                pending=search.findInRegion(BlockSearch.Target.of("any_log",Set.of()),NativeBlockSearch.context(c),BlockSearch.Options.defaults().withLimit(60),bounds);
                searchedCenter=center;searchStarted=now;searches++;phase="steering_and_searching";
                var detail=new JsonObject();detail.addProperty("revision",observer.observationRevision());detail.addProperty("expected_structure","vertical_stack_preferred");detail.addProperty("bounds",bounds.toString());event("region_search_started",detail);
            }
        }
        if(scanRegions&&pending==null&&firstCandidate==0&&now-started>15_000_000_000L&&!fallbackTried) {
            fallbackTried=true;searchStarted=now;searches++;
            pending=search.findCandidates(BlockSearch.Target.of("any_log",Set.of()),NativeBlockSearch.context(c),BlockSearch.Options.defaults().withLimit(60));
            event("palette_fallback_started",status());
        }
        if (parkour != null && !clearance.active() && tickParkour(c, elapsed, now)) {
            emit(now);
            return;
        }
        // Available in every harvest phase. Physical forward blockage is evidence even when
        // conservative steering declined to hold W, so observed STUCK legitimately stayed zero.
        if((profile==null||profile.clearObstructions())&&!clearance.active()&&clearance.begin(c,now)) {
            var detail=new JsonObject();detail.addProperty("trigger",stuck>=.6&&System.currentTimeMillis()-stuckAt<1500?"STUCK_and_visible_blockade":"visible_forward_body_blockade");
            event("tree_tunneling_started",detail);
        }
        if(clearance.active()) {
            // Pause competing child motors rather than discard their mining/pickup progress.
            bus.clearIntent(MotorSource.REPLAY);bus.clearIntent(MotorSource.AUTONOMOUS);
            navigation.pauseForSafety(elapsed);
            if(clearance.tick(c,bus,now)){phase="clearing_tree_obstruction";emit(now);return;}
            event("tree_tunneling_finished",status());
        }
        if(collector.localHarvestInteractionActive()) {
            arrivedForMining = false;
            navigation.localTreeTarget(null);
            navigation.pauseForSafety(elapsed);bus.clearIntent(MotorSource.AUTONOMOUS);phase="local_mining_or_pickup";
        } else if (parkour == null || !arrivedForMining) {
            if(!navigation.active())startTreeNavigation(c, now);
            if (profile != null && profile.useLocalTraversal()) {
                // The collector had a tick to acquire a reachable log after A* rejected its route.
                if (selectedRoot != null && navigation.localTreeRouteRejected()) {
                    rejectGraphRoute(c, planner, replay);
                    if (selectedRoot == null) return;
                }
                var target = traversalTarget(c);
                if (!Objects.equals(target, navigation.localTreeTarget())) {
                    navigation.localTreeTarget(target);
                    if (selectedRoot != null && target != null) observer.treeSearchTarget(target, selectedArrivalCells);
                }
            }
            if (miningHandoffReady(System.currentTimeMillis())) {
                navigation.pauseForSafety(elapsed);
            } else {
                phase=pending==null?"steering":"steering_and_searching";
                navigation.tickForInteraction(c,now);
            }
        }
        emit(now);
    }

    private boolean tickParkour(MinecraftClient client, long elapsed, long now) {
        if (collector.localHarvestInteractionActive()) {
            parkour.tick(client, null, false, now);
            return false;
        }
        var target = traversalTarget(client);
        if (target == null) {
            parkour.tick(client, null, false, now);
            return false; // Discovery owns its look-and-step policy until it returns a coordinate.
        }
        if (!navigation.active()) startTreeNavigation(client, now);
        if (selectedRoot == null) observer.treeSearchTarget(target);
        navigation.pauseForSafety(elapsed);
        bus.clearIntent(MotorSource.AUTONOMOUS);
        boolean reachable = client.player.isOnGround()
            && client.player.getEyePos().squaredDistanceTo(Vec3d.ofCenter(target)) < 49
            && NativeTargeting.findVisibleAimPointFromCurrentEye(client, target, Vec3d.ofCenter(target), null).isPresent();
        var at = System.currentTimeMillis();
        arrivedForMining = reachable && (!profile.requiresGetoArrival() || navigation.arrived(at));
        parkour.tick(client, target, arrivedForMining, now);
        phase = arrivedForMining ? "waiting_for_mining_acquisition" : "parkour_wanting";
        return !arrivedForMining;
    }

    private void startTreeNavigation(MinecraftClient client, long now) {
        boolean learned = profile != null && profile.requiresGetoArrival() && "learned".equals(profile.closeSource());
        navigation.start(client, "TREE", requestId, now, "geto", learned, profile != null && profile.useLocalTraversal());
    }

    private BlockPos traversalTarget(MinecraftClient client) {
        if (selectedRoot != null) {
            if (!rejectedTraversalTargets.contains(selectedRoot) && isLoadedLog(client, selectedRoot)) return selectedRoot;
            return selectedLogs.stream().filter(pos -> !rejectedTraversalTargets.contains(pos) && isLoadedLog(client, pos))
                .findFirst().orElse(null);
        }
        var current = parkour == null ? navigation.localTreeTarget() : parkour.target();
        if (current != null && isLoadedLog(client, current)) return current;
        return collector.localHarvestCandidates().stream().map(BlockSearch.Candidate::coord)
            .filter(pos -> isLoadedLog(client, pos))
            .min(Comparator.comparingDouble(pos -> pos.getSquaredDistance(client.player.getBlockPos())))
            .orElse(null);
    }

    boolean miningHandoffReady(long now) {
        if (profile == null || !profile.requiresGetoArrival()) return false;
        if (arrivedForMining) return true;
        if (!navigation.arrived(now)) return false;
        arrivedForMining = true;
        phase = "waiting_for_mining_acquisition";
        event("geto_arrival_mining_handoff", status());
        return true;
    }

    private void startCollector(MinecraftClient client,int gained,PlannerPort planner,MotorProgramReplay replay) {
        collector.startLocalHarvest(requested-gained,planner,replay,bus,profile==null||profile.directPickup());
        if (graphMaterials != null) {
            var candidates = selectedLogs.stream().filter(pos -> isLoadedLog(client, pos)).map(pos ->
                new BlockSearch.Candidate(pos, Registries.BLOCK.getId(client.world.getBlockState(pos).getBlock()).getPath(),
                    BlockSearch.Family.LOG, 1, 0, 0, List.of("tree_graph_match"), selectedLogs.size(),
                    "tree_graph_match", Map.of("patch_id", "selected_tree", "patch_frontier", "true"))).toList();
            collector.selectLocalHarvestCandidates(candidates);
        }
    }

    public void acceptGraphMatch(JsonObject reply) {
        if (active() && awaitingScan != 0 && graphReply == null
            && requestId.equals(reply.get("request_id").getAsString()) && awaitingScan == reply.get("scan_id").getAsInt()) {
            graphReply = reply;
        }
    }

    private boolean locateGraphTree(MinecraftClient client, PlannerPort planner, MotorProgramReplay replay, long now) {
        // Let pickup finish before invalidating the mined log it belongs to.
        if (collectorStarted && collector.localHarvestInteractionActive()) return true;
        if (selectedRoot != null) {
            var remaining = selectedLogs.stream().filter(pos -> isLoadedLog(client, pos)).toList();
            if (!remaining.isEmpty()) {
                if (profile.useLocalTraversal() && remaining.stream().allMatch(rejectedTraversalTargets::contains)) {
                    rejectGraphTree(planner, replay);
                    return false;
                } else if (!profile.useLocalTraversal()) {
                    observer.treeSearchTarget(remaining.contains(selectedRoot) ? selectedRoot : remaining.getFirst());
                }
                return true;
            }
            releaseGraphTree(planner, replay, "matched_tree_depleted");
        }
        if (graphReply != null) {
            var reply = graphReply;
            graphReply = null;
            awaitingScan = 0;
            if (reply.has("error")) {
                finish("failed", reply.get("error").getAsString());
                return false;
            }
            var result = reply.get("match");
            var match = result == null || result.isJsonNull() ? null : result.getAsJsonObject();
            if (graphSweep != null) {
                if (match != null) {
                    visibleRoot = ConceptCellAttribution.position(match.getAsJsonObject("root"));
                    match.addProperty("sweep_degrees", graphSweep.turned());
                    event("tree_graph_seen", match);
                    highlightGraphRoot(visibleRoot, false);
                    graphSweep = null;
                    bus.clearIntent(MotorSource.AUTONOMOUS);
                    graphScan = new TreeGraphScan(client.player.getBlockPos(), visibleRoot, graphMaterials);
                } else if (sentFinalSweep) {
                    finish("failed", rejectedGraphRoots.isEmpty() ? "TREE_GRAPH_NOT_SEEN_AFTER_SWEEP" : "TREE_GRAPH_NO_REACHABLE_MATCH");
                    return false;
                }
            } else {
                if (match == null) {
                    if (rejectedGraphRoots.isEmpty()) {
                        finish("failed", "TREE_GRAPH_NOT_FOUND_AT_VISIBLE_LOG");
                    } else {
                        rejectedGraphRoots.add(visibleRoot);
                        visibleRoot = null;
                        stopIfGraphRouteBudgetExhausted();
                    }
                    return false;
                }
                return selectGraphTree(client, match, now);
            }
        }
        if (visibleRoot == null) {
            phase = "looking_around_for_tree";
            if (graphSweep == null) {
                graphSweep = new TreeGraphSweep(client.player.getBlockPos(), graphMaterials,
                    observer.observationRevision(), now);
                sentFinalSweep = false;
                searches++;
            }
            graphSweep.tick(client, observer, bus, now);
            if (graphSweep.timedOut(now)) {
                finish("failed", "TREE_SWEEP_INCOMPLETE");
                return false;
            }
            if (awaitingScan == 0 && graphSweep.ready()) {
                sentFinalSweep = graphSweep.complete();
                requestGraphMatch(graphSweep.snapshot());
            }
        } else {
            phase = "refining_visible_tree_graph";
            if (graphScan != null) {
                var scan = graphScan.tick(client);
                if (scan != null) {
                    graphScan = null;
                    requestGraphMatch(scan);
                }
            }
        }
        emit(now);
        return false;
    }

    private void requestGraphMatch(JsonObject scan) {
        awaitingScan = ++scanSequence;
        scan.addProperty("request_id", requestId);
        scan.addProperty("scan_id", awaitingScan);
        var exclusions = new JsonArray();
        rejectedGraphRoots.forEach(root -> exclusions.add(ConceptPlan.coord(root)));
        if (!exclusions.isEmpty()) scan.add("rejected_roots", exclusions);
        publishGraphScan.accept(scan);
    }

    private void rejectGraphRoute(MinecraftClient client, PlannerPort planner, MotorProgramReplay replay) {
        var target = navigation.localTreeTarget();
        rejectedTraversalTargets.add(target);
        event("tree_graph_log_route_rejected", ConceptPlan.coord(target));
        if (rejectedTraversalTargets.size() >= MAX_REJECTED_LOGS_PER_TREE || traversalTarget(client) == null) {
            rejectGraphTree(planner, replay);
        }
    }

    private void rejectGraphTree(PlannerPort planner, MotorProgramReplay replay) {
        rejectedGraphRoots.add(selectedRoot);
        event("tree_graph_route_exhausted", ConceptPlan.coord(selectedRoot));
        releaseGraphTree(planner, replay, "matched_tree_no_local_route");
        stopIfGraphRouteBudgetExhausted();
    }

    private void stopIfGraphRouteBudgetExhausted() {
        if (rejectedGraphRoots.size() >= MAX_REJECTED_GRAPH_TREES) {
            finish("failed", "TREE_GRAPH_NO_REACHABLE_MATCH");
        }
    }

    private void releaseGraphTree(PlannerPort planner, MotorProgramReplay replay, String why) {
        captureCollectionOutputs();
        collector.cancel(planner, replay, bus, why);
        collectorStarted = false;
        arrivedForMining = false;
        selectedRoot = null;
        selectedArrivalCells = null;
        observer.treeSearchTarget(null);
        navigation.cancel(why);
    }

    private boolean selectGraphTree(MinecraftClient client, JsonObject match, long now) {
        var root = ConceptCellAttribution.position(match.getAsJsonObject("root"));
        var logs = new ArrayList<BlockPos>();
        for (var entry : match.getAsJsonArray("logs")) {
            var pos = ConceptCellAttribution.position(entry.getAsJsonObject());
            if (isLoadedLog(client, pos)) logs.add(pos);
        }
        if (!logs.contains(root)) {
            finish("failed", "TREE_GRAPH_ROOT_CHANGED");
            return false;
        }
        match.add("visible_root", ConceptPlan.coord(visibleRoot));
        visibleRoot = null;
        selectedRoot = root;
        selectedLogs = List.copyOf(logs);
        rejectedTraversalTargets.clear();
        selectedTree = match;
        selectedTree.remove("logs");
        var arrivalCells = selectedTree.remove("arrival_cells");
        selectedArrivalCells = arrivalCells == null ? null : arrivalCells.getAsJsonArray();
        if (firstCandidate == 0) firstCandidate = now;
        startTreeNavigation(client, now);
        observer.treeSearchTarget(root, selectedArrivalCells);
        event("tree_graph_selected", selectedTree);
        highlightGraphRoot(root, true);
        return true;
    }

    private void highlightGraphRoot(BlockPos root, boolean selected) {
        if (publishGraphRoot == null) return;
        var marker = new JsonObject();
        marker.add("root", ConceptPlan.coord(root));
        marker.addProperty("selected", selected);
        publishGraphRoot.accept(marker);
    }

    private static boolean isLoadedLog(MinecraftClient client, BlockPos pos) {
        return client.world.isChunkLoaded(pos) && client.world.getBlockState(pos).isIn(BlockTags.LOGS);
    }
    static List<BlockSearch.Candidate> observedLogs(JsonObject view) {
        if(!view.has("blocks"))return List.of();var result=new ArrayList<BlockSearch.Candidate>();
        for(var entry:view.getAsJsonArray("blocks")) {
            var hit=entry.getAsJsonObject();if(!com.wavy.andynative.perception.ViewEvidence.supports(hit,"log"))continue;
            var p=new BlockPos(hit.get("x").getAsInt(),hit.get("y").getAsInt(),hit.get("z").getAsInt());
            result.add(new BlockSearch.Candidate(p,hit.get("block").getAsString().replace("minecraft:",""),BlockSearch.Family.LOG,1,1,0,
                List.of("actual_eye_log"),1,"actual_eye",Map.of("patch_id","observed_tree","patch_frontier","true")));
        }
        return result;
    }
    public static boolean visibleLog(JsonObject view){if(!view.has("blocks"))return false;for(var e:view.getAsJsonArray("blocks"))if(com.wavy.andynative.perception.ViewEvidence.supports(e.getAsJsonObject(),"log"))return true;return false;}
    public static BlockBox hintBounds(Box region,int feetY,int padding){
        // Canopy evidence locates a column, not its unseen trunk. Bound the search downward toward current ground height.
        int bottom=Math.max((int)Math.floor(region.minY)-16,Math.min(feetY-2,(int)Math.floor(region.minY)-2));
        var center=BlockPos.ofFloored(region.getCenter());int width=padding+4;
        return new BlockBox(Math.max(center.getX()-width,(int)Math.floor(region.minX)-padding),bottom,Math.max(center.getZ()-width,(int)Math.floor(region.minZ)-padding),
            Math.min(center.getX()+width,(int)Math.floor(region.maxX)+padding),(int)Math.floor(region.maxY)+2,Math.min(center.getZ()+width,(int)Math.floor(region.maxZ)+padding));
    }
    static int logsInInventory(MinecraftClient c){int count=0;if(c.player!=null)for(int i=0;i<c.player.getInventory().size();i++){var stack=c.player.getInventory().getStack(i);if(stack.isIn(net.minecraft.registry.tag.ItemTags.LOGS))count+=stack.getCount();}return count;}
    private JsonObject searchResult(BlockSearch.Result r,long now){var d=new JsonObject();d.addProperty("elapsed_ms",(now-searchStarted)/1_000_000);d.addProperty("scan_ticks",r.ticks());d.addProperty("scanned_blocks",r.scannedCount());d.addProperty("candidates",r.candidates().size());d.addProperty("strategy",r.strategy());d.add("discovery_work",search.statistics());return d;}
    private void emit(long now){if(now-lastPublish>=250_000_000L){lastPublish=now;publish.accept(status());}}
    private void event(String name,JsonObject d){if(journal!=null)journal.event(name,ticks,d);}
    public void recordApplied(MinecraftClient c,MotorSource source,MotorSnapshot motor,long now){
        if(!active()||!collectorStarted||clearing()||firstAttack!=0||!motor.attack()||source==MotorSource.SAFETY||source==MotorSource.TELEOP||c.player==null||c.world==null)return;
        if(c.crosshairTarget instanceof net.minecraft.util.hit.BlockHitResult hit&&hit.getType()==net.minecraft.util.hit.HitResult.Type.BLOCK
            &&c.world.getBlockState(hit.getBlockPos()).isIn(BlockTags.LOGS)) {
            firstAttack=now;var detail=new JsonObject();detail.addProperty("first_log_attack_ms",(now-started)/1_000_000);event("first_log_attack_applied",detail);
        }
    }
    public void settingsChanged(){event("thresholds_changed",settings.json());}
    /** Preserve the collector's choice; the coordinator must not independently choose a species. */
    private void captureCollectionOutputs(){
        if(!active()||!collectorStarted||collector==null)return;
        captureCollectionOutputs(collector.status());
    }
    private void captureCollectionOutputs(JsonObject child){
        for(String key:List.of("selected_log_type","selected_plank_type")) {
            var value=child.get(key);
            if(value!=null&&!value.isJsonNull()&&!value.getAsString().isBlank())collectionOutputs.add(key,value.deepCopy());
        }
    }
    public void cancel(String why){if(active())finish("interrupted",why);ownsCollectionStatus=false;}
    private void finish(String outcome,String why){
        captureCollectionOutputs();
        if(pending!=null)pending.cancel(false);
        pending=null;
        if (graphSweep != null) bus.clearIntent(MotorSource.AUTONOMOUS);
        graphSweep = null; graphScan = null; graphReply = null; awaitingScan = 0; publishGraphScan = null;
        publishGraphRoot = null;
        if (parkour != null) parkour.stop(why);
        parkour = null;
        observer.treeSearchTarget(null);
        navigation.cancel(why);
        if(profile!=null)navigation.alignmentEnabled(previousAlignment);
        clearance.cancel(bus);
        state=outcome;phase=outcome;reason=why;
        event("harvest_finished",status());
        if(journal!=null)journal.close();
        publish.accept(status());
    }
    public JsonObject status(){
        long now = System.currentTimeMillis();
        captureCollectionOutputs();
        var o=collectionOutputs.deepCopy();o.addProperty("schema","native_task_status_v1");o.addProperty("task","collect_blocks");o.addProperty("request_id",requestId);o.addProperty("state",state);o.addProperty("phase",phase);o.addProperty("reason",reason);o.addProperty("block","any_log");o.addProperty("requested",requested);o.addProperty("collected",collected);o.addProperty("implementation","concept_tree_harvest");o.addProperty("search_pending",pending!=null);o.addProperty("region_searches",searches);o.addProperty("movement_owner",clearing()?"tree_tunneling":collectorStarted&&collector.localHarvestInteractionActive()?"local_interaction":"body_steering");o.addProperty("navigation_policy","actual_eye_geto_no_diffuser");o.addProperty("mining_policy","current_eye_only");o.add("close_settings",settings.json());o.addProperty("CLOSE",observer.currentClose(now));if(started!=0){o.addProperty("elapsed_ms",(System.nanoTime()-started)/1_000_000);if(firstCandidate!=0)o.addProperty("first_candidate_ms",(firstCandidate-started)/1_000_000);if(firstAttack!=0)o.addProperty("first_mining_action_ms",(firstAttack-started)/1_000_000);}if(journal!=null)o.addProperty("log_path",journal.path().toString());
        if(profile!=null)o.add("autoporting_profile",profile.json());
        if(graphSweep!=null)o.addProperty("sweep_degrees",graphSweep.turned());
        if(selectedTree!=null)o.add("selected_tree",selectedTree.deepCopy());
        if (profile != null && profile.requiresGetoArrival() && "learned".equals(profile.closeSource()))
            o.add("learned_arrival", observer.learnedArrivalStatus(now));
        return o;
    }
}
