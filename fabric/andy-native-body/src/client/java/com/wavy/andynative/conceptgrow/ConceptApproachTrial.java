package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptPlan;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.planner.NativeMotorPlanner;
import com.wavy.andynative.diffuser.ResourceDiffuser;
import com.wavy.andynative.task.NativeDigDownTask;
import com.wavy.andynative.task.NativeDigSideTask;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Consumer;
import java.util.function.Supplier;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.slf4j.LoggerFactory;

/** Resource approach through shared Concept skills, with the original planner as a bounded recovery. */
public final class ConceptApproachTrial {
    public static final String MODE = "construct-nether-concept-v1";
    interface Motion {
        void start(BlockPos goal, Set<BlockPos> protectedBlocks, MotorSource source, Runnable fallback);
        default void start(TravelRequest request, Runnable fallback) {
            start(request.feet(), request.preserved(), request.source(), fallback);
        }
        void cancel(String reason);
        boolean ownsStatus();
        JsonObject status();
    }

    record TravelRequest(Vec3d point, double radius, MotorSource source, Set<BlockPos> preserved,
                         com.wavy.andynative.planner.QuantizedStanceGoal stance,
                         boolean allowDigging, boolean allowPlacement, boolean forbidSprintJump) {
        BlockPos feet() { return stance == null ? BlockPos.ofFloored(point) : stance.feet(); }
        static TravelRequest of(String method, Object[] args) {
            Object target = args[0];
            var stance = target instanceof com.wavy.andynative.planner.QuantizedStanceGoal value ? value : null;
            Vec3d point = stance != null ? stance.navigationPoint() : target instanceof PlannerPort.TacticalStepGoal step
                ? Vec3d.ofBottomCenter(step.feet()) : (Vec3d) target;
            double radius = stance != null ? stance.arrivalRadius() : args.length > 2 && args[2] instanceof Number value
                ? value.doubleValue() : method.contains("Tactical") ? .18 : .65;
            Set<BlockPos> preserved = Set.of();
            for (Object arg : args) if (arg instanceof Set<?>) preserved = blocks(arg);
            return new TravelRequest(point, radius, args.length > 1 && args[1] instanceof MotorSource value
                ? value : MotorSource.AUTONOMOUS, preserved, stance,
                !method.contains("WithoutDigging") && !method.contains("WithoutEdits") && !method.equals("goToGroundOnly"),
                !method.contains("WithoutPlacement") && !method.contains("WithoutEdits") && !method.equals("goToGroundOnly"),
                method.equals("goToWithoutSprintJump") || stance != null && stance.forbidSprintJump());
        }
    }

    /** All selected stances use Concept unless explicitly excluded by the policy. */
    static PlannerPort wrap(PlannerPort original, Motion motion, Supplier<String> phase) {
        return wrap(original, motion, phase, null);
    }
    static PlannerPort wrap(PlannerPort original, Motion motion, Supplier<String> phase, ConceptApproachQueries queries) {
        return wrap(original, motion, phase, queries, method -> true);
    }
    static PlannerPort wrap(PlannerPort original, Motion motion, Supplier<String> phase,
        ConceptApproachQueries queries, java.util.function.Predicate<String> accept) {
        return wrap(original, motion, phase, queries, accept, true);
    }
    private static PlannerPort wrap(PlannerPort original, Motion motion, Supplier<String> phase,
        ConceptApproachQueries queries, java.util.function.Predicate<String> accept, boolean directStanceTravel) {
        return wrap(original, motion, phase, queries, accept, directStanceTravel, () -> false);
    }
    private static PlannerPort wrap(PlannerPort original, Motion motion, Supplier<String> phase,
        ConceptApproachQueries queries, java.util.function.Predicate<String> accept, boolean directStanceTravel,
        java.util.function.BooleanSupplier surfaceSearch) {
        boolean[] queryOwnsStatus = { false };
        return (PlannerPort) Proxy.newProxyInstance(PlannerPort.class.getClassLoader(), new Class<?>[]{PlannerPort.class},
            (proxy, method, args) -> {
                String name = method.getName();
                if (name.equals("forDropPickup")) {
                    queryOwnsStatus[0]=false;
                    if(motion.ownsStatus())motion.cancel("drop_pickup_astar");
                    return original.forDropPickup();
                }
                // Item pickup is ordinary A*: both stance queries and execution bypass Concept.
                if (Set.of("locating_drop", "collecting_drop").contains(phase.get())) {
                    queryOwnsStatus[0] = false;
                    if (motion.ownsStatus()) motion.cancel("drop_pickup_astar");
                    return invokeResult(original, method, args);
                }
                if(name.equals("setConstructionRequirements")) {
                    if(queries!=null) queries.requirements((com.wavy.andynative.planner.ConstructionRequirements)args[0]);
                    return invokeResult(original,method,args);
                }
                if (name.equals("status") && motion.ownsStatus()) return motion.status();
                if (!accept.test(name)) {
                    queryOwnsStatus[0] = false;
                    if (name.startsWith("goTo") || name.startsWith("follow") || name.startsWith("getTo")) motion.cancel("explicit_voxel_policy");
                    return invokeResult(original, method, args);
                }
                if (name.equals("prefersEstimatedApproachOrder")) return true;
                if (name.equals("prefersDirectStanceTravel")) return directStanceTravel;
                if (name.equals("prefersSurfaceWaterAccess")) return !directStanceTravel;
                if (name.equals("beginSurfaceWaterSearch")) return surfaceSearch.getAsBoolean();
                if (queries != null) {
                    if (name.equals("planningPending") && queryOwnsStatus[0]) return queries.pending();
                    if (name.equals("lastPlanningReason") && queryOwnsStatus[0]) return queries.reason();
                    Object result = null; boolean query = true;
                    if (Set.of("planPatchAccess", "planSurfaceAccess").contains(name)) {
                        result = queries.patch((MinecraftClient) args[0], blocksList(args[1]), blocks(args[2]), name.equals("planSurfaceAccess"));
                    } else if (Set.of("planMiningApproach", "planLocalMiningApproach", "planBlockApproach").contains(name)) {
                        var selected = queries.mining((MinecraftClient) args[0], blocksList(args[1]), args.length > 2 ? blocks(args[2]) : Set.of());
                        result = name.equals("planBlockApproach") ? selected.map(a -> new PlannerPort.BlockApproach(
                            a.target(), a.feet(), a.aim(), a.submerged(), a.swimming(), a.route())) : selected;
                    } else if (name.startsWith("findReachable")) {
                        var selected = queries.patch((MinecraftClient) args[0], blocksList(args[1]), args.length > 2 ? blocks(args[2]) : Set.of(),
                            name.contains("WithoutDigging") || name.contains("Ground"));
                        result = selected.map(PlannerPort.PatchAccess::feet);
                    } else if (name.startsWith("probe")) {
                        var route = queries.route((MinecraftClient) args[0], BlockPos.ofFloored((Vec3d) args[1]),
                            args.length > 2 ? blocks(args[2]) : Set.of(), name.contains("WithoutDigging"));
                        result = route.map(r -> new PlannerPort.RouteProbe(true, r.steps().size(), 0, 0, 0, r.cost(), "concept_macro_receipt"))
                            .orElse(new PlannerPort.RouteProbe(false, 0, 0, 0, 0, Double.POSITIVE_INFINITY, queries.reason()));
                    } else query = false;
                    if (query) {
                        queryOwnsStatus[0] = !queries.fallback();
                        if (queryOwnsStatus[0]) return result;
                    } else if (name.startsWith("goTo") || name.startsWith("follow") || name.equals("cancel") || name.startsWith("getTo")) queryOwnsStatus[0] = false;
                }
                if (Set.of("followMiningApproach", "followBlockApproach", "followPatchAccess").contains(name)) {
                    BlockPos feet; Set<BlockPos> preserved; MotorSource source; com.wavy.andynative.planner.VoxelRoutePlanner.Result receipt;
                    if (args[0] instanceof PlannerPort.PatchAccess a) {
                        feet = a.feet(); receipt = a.route(); preserved = blocks(args[1]); source = MotorSource.AUTONOMOUS;
                    } else {
                        BlockPos target;
                        if (args[0] instanceof PlannerPort.MiningApproach a) { feet = a.feet(); receipt = a.route(); target = a.target(); }
                        else { var a = (PlannerPort.BlockApproach) args[0]; feet = a.feet(); receipt = a.route(); target = a.target(); }
                        var cells = new HashSet<BlockPos>(blocks(args[2])); cells.add(target); preserved = Set.copyOf(cells); source = (MotorSource) args[1];
                    }
                    if (directStanceTravel && receipt != null && !receipt.reason().equals("concept_macro_receipt")) {
                        motion.cancel("voxel_selection_recovery"); return invokeResult(original, method, args);
                    }
                    motion.start(new TravelRequest(Vec3d.ofBottomCenter(feet), name.equals("followPatchAccess") ? .35 : .18,
                        source, preserved, null, true, true, false), () -> invoke(original, method, args)); return null;
                }
                if (name.startsWith("goTo") || name.startsWith("getTo")) {
                    motion.start(TravelRequest.of(name, args), () -> invoke(original, method, args)); return null;
                }
                if (name.equals("cancel")) motion.cancel((String) args[args.length - 1]);
                return invokeResult(original, method, args);
            });
    }
    private static Object invokeResult(PlannerPort original, java.lang.reflect.Method method, Object[] args) throws Throwable {
        try { return method.invoke(original, args); }
        catch (InvocationTargetException error) { throw error.getCause(); }
    }
    private static void invoke(PlannerPort original, java.lang.reflect.Method method, Object[] args) {
        try { method.invoke(original, args); }
        catch (ReflectiveOperationException error) { throw new IllegalStateException("fallback dispatch failed", error); }
    }
    @SuppressWarnings("unchecked") private static Set<BlockPos> blocks(Object value) { return (Set<BlockPos>) value; }
    @SuppressWarnings("unchecked") private static List<BlockPos> blocksList(Object value) { return (List<BlockPos>) value; }

    private final PlannerPort original;
    private final MotorIntentBus bus;
    private final Path directory;
    private final ConceptApproachView view;
    private final PlannerPort adapter;
    private final PlannerPort diffuserAdapter;
    private final ResourceDiffuser diffuser;
    private boolean diffuserEnabled;
    private Vec3d diffuserGoal;
    private boolean diffuserEgress;
    private long diffuserFrameAt;
    private int diffuserFrames;
    private boolean diffuserOverlayVisible;
    private Consumer<JsonObject> publishDiffuser = frame -> {};
    private final ConceptApproachQueries queries = new ConceptApproachQueries();
    private final NativeDigDownTask down = new NativeDigDownTask();
    private final NativeDigSideTask side = new NativeDigSideTask();
    private final com.wavy.andynative.task.NativeBridgeTask bridge;
    private boolean enabled = true, owned, executed, entered, called;
    private MinecraftClient client;
    private Object worldContext;
    private String resource = "navigation", state = "idle", reason = "", id = "", dimension = "";
    private Path log;
    private ConceptGrowSearch search;
    private List<GrowEdge> route = List.of();
    private Set<BlockPos> protectedBlocks = Set.of();
    private final Set<BlockPos> observedBreaks = new HashSet<>();
    private final Set<ConceptGrowSearch.TravelSegment> blockedTravel = new HashSet<>();
    private BlockPos goal;
    private Vec3d lastProgress;
    private long lastProgressAt, segmentAt;
    private long planningAt;
    private int index, ticks, replans;
    private Runnable fallback;
    private TravelRequest request;
    private MotorSource motorSource = MotorSource.AUTONOMOUS;
    private long settlingAt;
    private com.wavy.andynative.perception.ViewPose arrivalView;
    private SpatialConcept arrivalConcept;
    private long arrivalViewAt,lastArrivalSample;
    private boolean arrivalViewConfirmed;
    private Set<String> blacklist = Set.of();
    public void setBlacklist(Set<String> names) { blacklist = Set.copyOf(names); }
    public void diffuserOverlay(Consumer<JsonObject> publish) { publishDiffuser = publish; }
    public void attach(MinecraftClient client) { this.client = client; }
    private boolean accepts(String method) {
        return enabled && !blacklist.contains("*") && !blacklist.contains(resource.replace("minecraft:", ""))
            && !blacklist.contains(method);
    }
    private boolean fellBack;
    private String fallbackReason = "";
    private boolean standalone;
    private boolean coordinateDestination;
    private long standaloneSeed;
    private ConceptGrowSearch handedOff;

    /** Direct motor test uses ordinary preview search and deliberately has no voxel recovery. */
    void startStandalone(MinecraftClient client, BlockPos target, long seed, ConceptGrowSearch selected) {
        coordinateDestination=false;
        reset("direct_concept_test_started");
        this.client = client; resource = "conceptgrow_navigation"; standalone = true;
        standaloneSeed = seed; handedOff = selected;
        begin(target, Set.of(), MotorSource.AUTONOMOUS, null);
        request = new TravelRequest(Vec3d.ofBottomCenter(target), .75, MotorSource.AUTONOMOUS,
            Set.of(), null, true, true, false);
    }
    void startCoordinate(MinecraftClient client,BlockPos target,long seed) {
        startStandalone(client,target,seed,null);
        coordinateDestination=true;
        request=coordinateRequest(target);
    }
    static TravelRequest coordinateRequest(BlockPos target) {
        return new TravelRequest(Vec3d.ofBottomCenter(target),.2,MotorSource.AUTONOMOUS,
            Set.of(),null,true,true,false);
    }
    /** Walk the exact discovered prefix; neither this handoff nor its recovery may excavate or place blocks. */
    void startWalkingRoute(MinecraftClient client, ConceptGrowSearch selected) {
        startStandalone(client, selected.goal(), selected.seed(), selected);
        arrivalView=selected.destinationView();arrivalConcept=selected.destinationConcept();
        request = walkingRequest(selected);
    }
    static TravelRequest walkingRequest(ConceptGrowSearch selected) {
        var pose=selected.destinationView();var concept=selected.destinationConcept();
        boolean fieldGoal=pose!=null && concept!=null;
        // Settle near the sampled stance before confirming its interaction view.
        // An already-suitable source retains its actual fractional feet position.
        var point=fieldGoal && selected.executionRoute().isEmpty()
            ?pose.eye().subtract(0,pose.eyeHeight(),0):Vec3d.ofBottomCenter(selected.goal());
        return new TravelRequest(point,fieldGoal?.2:.75,MotorSource.AUTONOMOUS,Set.of(),null,false,false,false);
    }
    static ConceptGrowSearch standaloneSearch(com.wavy.andynative.conceptpath.ConceptWorld world,
        BlockPos start, BlockPos goal, long seed, ConceptGrowSearch selected) {
        if (selected == null) return new ConceptGrowSearch(world, start, goal, seed);
        if (!selected.start().equals(start) || !selected.goal().equals(goal))
            throw new IllegalStateException("CONCEPTGROW_PREVIEW_SOURCE_CHANGED_REPLAN_FIRST");
        return selected;
    }

    public ConceptApproachTrial(PlannerPort original, MotorIntentBus bus, Path directory,
        Consumer<JsonObject> publish, Supplier<String> phase) {
        this(original,bus,directory,publish,phase,new com.wavy.andynative.planner.ScaffoldMaterialService(),
            new com.wavy.andynative.control.NativeInventoryAutomation("concept_bridge"));
    }
    public ConceptApproachTrial(PlannerPort original, MotorIntentBus bus, Path directory,
        Consumer<JsonObject> publish, Supplier<String> phase,com.wavy.andynative.planner.ScaffoldMaterialService materials,
        com.wavy.andynative.control.NativeInventoryAutomation inventory) {
        bridge=new com.wavy.andynative.task.NativeBridgeTask(materials,inventory);
        this.original = original; this.bus = bus; this.directory = directory; this.view = new ConceptApproachView(publish);
        diffuser = new ResourceDiffuser(directory.resolveSibling("diffuser-resource-policy.json"));
        var motion = new Motion() {
            public void start(BlockPos target, Set<BlockPos> protectedCells, MotorSource source, Runnable recovery) {
                begin(target, protectedCells, source, recovery);
            }
            public void start(TravelRequest next, Runnable recovery) {
                begin(next, recovery);
            }
            public void cancel(String why) { cancelMotion(why); }
            public boolean ownsStatus() { return owned; }
            public JsonObject status() { return ConceptApproachTrial.this.status(); }
        };
        adapter = wrap(original, motion, phase, queries, this::accepts);
        diffuserAdapter = wrap(original, motion, phase, null, this::accepts, false, this::beginSurfaceWaterSearch);
        queries.visualizeWith(preview -> { ensureSession(); view.query(preview); });
        queries.observeWith(detail -> write("approach_query", detail));
        queries.recordWith(directory, () -> { ensureSession(); return id; });
    }
    public static boolean allowed(String mode, String block) {
        return !Set.of("voxel", "astar", "ordinary_astar").contains(mode.toLowerCase(java.util.Locale.ROOT));
    }
    public PlannerPort planner() { return diffuserEnabled ? diffuserAdapter : adapter; }
    public boolean enabled() { return enabled; }
    public void configure(MinecraftClient client, String mode, String block) {
        reset("new_collection");
        enabled = allowed(mode, block);
        diffuserEnabled = ResourceDiffuser.MODE.equals(mode);
        if (!enabled) return;
        this.client = client; resource = block;
        ensureSession();
    }
    /** Explicit coordinate execution through the same planner and adapter as a resource leg. */
    public void startPhysicsExecution(MinecraftClient client, Vec3d destination, boolean allowDigging, boolean allowPlacement) {
        configure(client, ResourceDiffuser.MODE, "navigation");
        begin(new TravelRequest(destination, .35, MotorSource.AUTONOMOUS, Set.of(), null,
            allowDigging, allowPlacement, false), null);
    }

    private void ensureSession() {
        if (!id.isBlank()) return;
        id = java.util.UUID.randomUUID().toString(); view.configure(id, resource);
        try {
            Files.createDirectories(directory);
            String stamp = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmssSSS'Z'").withZone(ZoneOffset.UTC).format(Instant.now());
            String label = standalone ? "conceptgrow_navigation"
                : (diffuserEnabled ? "physics_diffuser_" : "construct_nether_concept_") + resource.replace(':', '_');
            log = directory.resolve(stamp + "_" + label + "_" + id.substring(0, 8) + ".jsonl");
        } catch (java.io.IOException error) { reportLogError(error); }
        write("collection_started", new JsonObject());
    }
    private void begin(BlockPos target, Set<BlockPos> protectedCells, MotorSource source, Runnable recovery) {
        begin(new TravelRequest(Vec3d.ofBottomCenter(target), .35, source, protectedCells, null, true, true, false), recovery);
    }

    private void begin(TravelRequest next, Runnable recovery) {
        cancelMotion("next_approach");
        request = next;
        var target = request.feet();
        var source = request.source();
        ensureSession();
        settlingAt = 0; motorSource = source;
        arrivalView=null;arrivalConcept=null;arrivalViewAt=0;lastArrivalSample=0;arrivalViewConfirmed=false;
        fallback = recovery; fellBack = false; fallbackReason = "";
        original.cancel(client, "concept_approach_owns_motion");
        bus.clearIntent(motorSource);
        goal = target.toImmutable(); protectedBlocks = Set.copyOf(request.preserved());
        observedBreaks.clear(); replans = 0; ticks = 0; executed = false; owned = true;
        blockedTravel.clear();
        worldContext = client == null ? null : client.world;
        if (source == MotorSource.TELEOP || source == MotorSource.NEUTRAL) { finish("failed", "CONCEPT_TRIAL_REQUIRES_AUTONOMOUS"); return; }
        if (client == null || client.player == null || client.world == null || !new MinecraftGrowWorld(client).available()) {
            finish("failed", "CONCEPT_TRIAL_REQUIRES_OVERWORLD_BODY"); return;
        }
        dimension = client.world.getRegistryKey().getValue().toString();
        if (diffuserEnabled) {
            diffuserGoal = request.point();
            diffuserEgress = false;
            var surface = request.allowDigging() && request.allowPlacement()
                && request.point().subtract(client.player.getEntityPos()).horizontalLength() > 5
                && !client.world.isSkyVisible(client.player.getBlockPos().up())
                ? nearbySurface(client.world.isSkyVisible(request.feet().up()) ? request.point().y + 7 : request.point().y + 2)
                : null;
            if (surface != null) {
                diffuserGoal = Vec3d.ofBottomCenter(surface);
                diffuserEgress = true;
            }
            beginDiffuserLeg("selected_approach");
            return;
        }
        plan("selected_approach");
    }

    private boolean beginSurfaceWaterSearch() {
        var surface = nearbySurface(Double.POSITIVE_INFINITY);
        if (surface == null) return false;
        begin(surface, Set.of(), MotorSource.AUTONOMOUS, () -> original.goToPreserving(Vec3d.ofBottomCenter(surface),
            MotorSource.AUTONOMOUS, .35, Set.of()));
        return true;
    }

    private BlockPos nearbySurface(double maximumY) {
        var feet = client.player.getBlockPos();
        var world = new MinecraftGrowWorld(client);
        for (int radius = 0; radius <= 3; radius++) {
            for (int x = -radius; x <= radius; x++) {
                for (int z = -radius; z <= radius; z++) {
                    if (Math.max(Math.abs(x), Math.abs(z)) != radius) continue;
                    var surface = world.surface(feet.getX() + x, feet.getZ() + z);
                    if (surface != null && surface.getY() - feet.getY() >= 4 && surface.getY() <= maximumY
                        && client.world.isSkyVisible(surface)
                        && com.wavy.andynative.planner.LocalTraversalPlanner.standable(world, surface)) {
                        return surface;
                    }
                }
            }
        }
        return null;
    }

    private void beginDiffuserLeg(String why) {
        state = "planning";
        reason = why;
        planningAt = System.nanoTime();
        lastProgress = client.player.getEntityPos();
        if (!diffuser.start(client, diffuserGoal, protectedBlocks,
            request.allowDigging(), request.allowPlacement(), request.forbidSprintJump())) {
            finish("failed", "DIFFUSER_START_UNAVAILABLE");
        } else {
            diffuserFrameAt = System.nanoTime();
            diffuserFrames = 0;
            showDiffuser("growing");
        }
    }
    private void plan(String why) {
        if (search != null) search.closeReplay();
        down.cancel(bus, why); side.cancel(bus, why); bridge.cancel(bus,why); bus.clearIntent(motorSource);
        state = "planning"; reason = why; route = List.of(); index = 0; entered = false;
        planningAt = System.nanoTime();
        if (standalone) {
            search = standaloneSearch(new MinecraftGrowWorld(client), client.player.getBlockPos(), goal,
                standaloneSeed + replans, replans == 0 ? handedOff : null);
        } else {
            search = replans == 0 ? queries.takeSelected(client, goal, protectedBlocks) : null;
            if (search == null) search = ConceptGrowSearch.forApproach(queries.world(client, protectedBlocks),
                client.player.getBlockPos(), goal, id.hashCode() + replans);
        }
        search.avoidTravel(blockedTravel);
        search.recordTo(directory, standalone ? "conceptgrow_navigation" : "chain_concept_approach:" + resource, id);
        emit("planning_started");
    }
    public void tick(MinecraftClient client, long now) {
        try {
            ticks++;
            // A completed segment hands off before MotorExecutor resolves this tick's inputs.
            // Bound zero-length chains so malformed routes cannot monopolize a game tick.
            advanceSegments(() -> tickOwned(client,now),() -> index,() -> state.equals("running"));
        }
        catch (RuntimeException error) { finish("failed", "CONCEPT_ADAPTER_ERROR:" + error.getMessage()); }
    }
    static void advanceSegments(Runnable advance,java.util.function.IntSupplier waypoint,java.util.function.BooleanSupplier running) {
        for(int handoffs=0;handoffs<64;handoffs++) {
            int before=waypoint.getAsInt();advance.run();
            if(!running.getAsBoolean() || waypoint.getAsInt()==before)break;
        }
    }
    private void tickOwned(MinecraftClient client, long now) {
        this.client = client;
        if (!enabled || !owned || !Set.of("planning", "running").contains(state)) return;
        if (client.player == null || client.world != worldContext) { finish("failed", "BODY_WORLD_CHANGED"); return; }
        if (diffuserEnabled) {
            tickDiffuser(client, now);
            return;
        }
        if (state.equals("planning")) {
            if (now - planningAt > (standalone ? 60_000_000_000L : 5_000_000_000L)) { finish("failed", "CONCEPT_PLANNING_TIMEOUT"); return; }
            if (!client.player.getBlockPos().equals(search.start())) { replan("source_moved_during_planning"); return; }
            search.advance(System.nanoTime() + 4_000_000L);
            if (ticks % 4 == 0 || !search.running()) emit("planning_update");
            if (search.running()) return;
            if (!search.state().equals("preview")) { finish("failed", "CONCEPT_PLAN_" + search.state()); return; }
            route = search.executionRoute();
            for (var edge : route) {
                String unavailable = unsupported(edge, protectedBlocks);
                if (!unavailable.isEmpty()) { finish("failed", unavailable); return; }
                if (!request.allowDigging() && !edge.breaks().isEmpty()
                    || !request.allowPlacement() && (edge.skill() == GrowEdge.Skill.PLACE || edge.skill()==GrowEdge.Skill.BRIDGE)) {
                    finish("failed", "CONCEPT_ROUTE_VIOLATES_REQUEST_CONSTRAINT"); return;
                }
            }
            state = "running"; entered = false; emit("route_finalized");
        }
        if (index >= route.size()) {
            boolean reached = request.stance() != null ? request.stance().isSatisfied(client)
                : Math.abs(client.player.getY() - request.point().y) < .15
                    && Math.hypot(client.player.getX() - request.point().x, client.player.getZ() - request.point().z) <= request.radius();
            if (reached) {
                if(arrivalView!=null && arrivalConcept!=null) confirmArrivalView(client,now);
                else finish("succeeded", coordinateDestination ? "feet_destination_reached" : "selected_stance_reached");
                return;
            }
            if (settlingAt == 0) settlingAt = now;
            if (now - settlingAt > 3_000_000_000L) { finish("failed", "CONCEPT_FINAL_STANCE_NOT_REACHED"); return; }
            var aim = NativeLookController.aimAt(client, new Vec3d(request.point().x, client.player.getEyeY(), request.point().z));
            boolean forward = Math.hypot(client.player.getX() - request.point().x, client.player.getZ() - request.point().z) > request.radius()
                && Math.abs(aim.yawError()) <= 15;
            bus.submit(motorSource, new MotorSnapshot(forward, false, false, false, false, false,
                request.stance() != null && request.stance().replayRecordedSneakOnFinalApproach(), false, false,
                -1, aim.mouseDx(), aim.mouseDy()), now);
            return;
        }
        var edge = route.get(index);
        if (!entered) {
            entered = true; called = false; lastProgress = new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ()); lastProgressAt = segmentAt = now;
            JsonObject event = new JsonObject(); event.addProperty("function", edge.command());
            event.add("from", ConceptPlan.coord(edge.from())); event.add("to", ConceptPlan.coord(edge.to()));
            write("motor_requested", event);
            if (edge.skill() == GrowEdge.Skill.DIG_DOWN) {
                if (!client.player.getBlockPos().equals(edge.from())) { replan("digdown_source_changed"); return; }
                down.startPlannedColumn(edge.from(), edge.to(), motorSource, edge.breaks());
                recordCalled(edge);
            }
            if(edge.skill()==GrowEdge.Skill.BRIDGE) {
                if(!client.player.getBlockPos().equals(edge.from())) { replan("bridge_source_changed"); return; }
                bridge.start(edge.from(),edge.to(),edge.requiredSupports(),motorSource);
                recordCalled(edge);
            }
        }
        if (new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ()).squaredDistanceTo(lastProgress) > .04) {
            lastProgress = new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ()); lastProgressAt = now;
        }
        for (BlockPos p : edge.breaks()) if (client.world.getBlockState(p).isAir()) observedBreaks.add(p);
        if (now - segmentAt > 60_000_000_000L) { finish("failed", "CONCEPT_MOTOR_TIMEOUT"); return; }
        if (edge.travel()) {
            Vec3d target = Vec3d.ofBottomCenter(edge.to());
            var progress = TravelIntent.progress(edge.from().getX() + .5, edge.from().getZ() + .5,
                target.x, target.z, client.player.getX(), client.player.getZ(), now - lastProgressAt > 3_000_000_000L);
            if (progress == TravelIntent.Progress.REACHED || progress == TravelIntent.Progress.PASSED) { next(progress.name()); return; }
            if (progress == TravelIntent.Progress.STALLED) {
                blockedTravel.add(new ConceptGrowSearch.TravelSegment(edge.from(),edge.to()));
                replan("travel_stalled"); return;
            }
            var aim = NativeLookController.aimAt(client, new Vec3d(target.x, client.player.getEyePos().y, target.z));
            boolean aligned = Math.abs(aim.yawError()) <= 15;
            bus.submit(motorSource, travelControls(edge.skill(), aligned, aim.mouseDx(), aim.mouseDy(), request.forbidSprintJump()), now);
            recordCalled(edge);
            executed = true;
        } else if(edge.skill()==GrowEdge.Skill.BRIDGE) {
            bridge.tick(client,bus,now); executed=true;
            String nativeState=bridge.status().get("state").getAsString();
            if(nativeState.equals("succeeded")) next("bridge_succeeded");
            else if(!nativeState.equals("running")) finish("failed","NATIVE_BRIDGE:"+bridge.status().get("reason").getAsString());
        } else if (edge.skill() == GrowEdge.Skill.DIG_DOWN) {
            down.tick(client, bus); executed = true;
            String nativeState = down.status().get("state").getAsString();
            if (nativeState.equals("succeeded")) next("digdown_succeeded");
            else if (!nativeState.equals("running")) finish("failed", "NATIVE_DIGDOWN_" + nativeState);
        } else {
            Vec3d target = Vec3d.ofBottomCenter(edge.to());
            if (!side.status().get("state").getAsString().equals("running")) {
                var aim = NativeLookController.aimAt(client, new Vec3d(target.x, client.player.getEyePos().y, target.z));
                if (Math.abs(aim.yawError()) > 3) {
                    bus.submit(motorSource, MotorSnapshot.NEUTRAL.withMouseDelta(aim.mouseDx(), aim.mouseDy()), now);
                    executed = true; return;
                }
                if (!client.player.getBlockPos().equals(edge.from())) { replan("digside_source_changed"); return; }
                side.start(Math.abs(edge.to().getX() - edge.from().getX()) + Math.abs(edge.to().getZ() - edge.from().getZ()), motorSource);
                recordCalled(edge);
            }
            side.tick(client, bus); executed = true;
            JsonObject status = side.status();
            if (status.has("target_x")) {
                BlockPos hit = new BlockPos(status.get("target_x").getAsInt(), status.get("target_y").getAsInt(), status.get("target_z").getAsInt());
                // Bus inputs are applied later in the BODY tick; veto before a target block can be attacked.
                if (protectedBlocks.contains(hit) || !edge.breaks().contains(hit)) {
                    finish("failed", "DIGSIDE_EDIT_OUTSIDE_CONCEPT_PLAN"); return;
                }
            }
            String nativeState = status.get("state").getAsString();
            if (nativeState.equals("succeeded")) next("digside_succeeded");
            else if (!nativeState.equals("running")) finish("failed", "NATIVE_DIGSIDE_" + nativeState);
        }
        if (!edge.breaks().isEmpty() && entered && client.crosshairTarget instanceof net.minecraft.util.hit.BlockHitResult hit
            && protectedBlocks.contains(hit.getBlockPos())) {
            finish("failed", "PROTECTED_RESOURCE_UNDER_NATIVE_ATTACK_RAY"); return;
        }
        if (ticks % 20 == 0) emit("execution_update");
    }

    private void tickDiffuser(MinecraftClient client, long now) {
        if (state.equals("planning")) {
            if (now - planningAt > 9_000_000_000L || client.player.getEntityPos().squaredDistanceTo(lastProgress) > .12) {
                if (diffuserEgress && !executed) {
                    diffuserEgress = false;
                    diffuserGoal = request.point();
                    beginDiffuserLeg("egress_budget_try_direct");
                    return;
                }
                finish("failed", now - planningAt > 9_000_000_000L ? "DIFFUSER_PLANNING_BUDGET" : "DIFFUSER_BODY_MOVED");
                return;
            }
            diffuser.advance(System.nanoTime() + 3_000_000L);
            if (diffuser.running()) {
                if (now - diffuserFrameAt >= 200_000_000L) {
                    diffuserFrameAt = now;
                    showDiffuser("growing");
                }
                return;
            }
            var selected = diffuser.route();
            if (selected == null || !(original instanceof NativeMotorPlanner motor)) {
                if (diffuserEgress && !executed) {
                    diffuserEgress = false;
                    diffuserGoal = request.point();
                    beginDiffuserLeg("egress_no_route_try_direct");
                    return;
                }
                finish("failed", "DIFFUSER_NO_EXECUTABLE_ROUTE");
                return;
            }
            state = "running";
            showDiffuser("selected");
            motor.followDiffuserRoute(diffuserGoal, motorSource, diffuserEgress ? .35 : request.radius(), protectedBlocks, selected,
                diffuserEgress ? null : request.stance(), request.allowPlacement(), request.allowDigging());
            executed = true;
            emit("diffuser_route_started");
            return;
        }
        var motor = original.status();
        var outcome = motor.get("state").getAsString();
        if (!Set.of("succeeded", "failed", "cancelled").contains(outcome)) return;
        recordDiffuserOutcome(outcome);
        if (diffuserEgress && outcome.equals("succeeded")) {
            diffuserEgress = false;
            diffuserGoal = request.point();
            fallback = () -> {
                if (request.stance() != null) original.goToStancePreserving(request.stance(), motorSource, protectedBlocks);
                else original.goToPreserving(request.point(), motorSource, request.radius(), protectedBlocks);
            };
            beginDiffuserLeg("surface_reached");
            return;
        }
        finish(outcome.equals("succeeded") ? outcome : "failed", motor.get("detail").getAsString());
    }

    private void recordDiffuserOutcome(String outcome) {
        var sample = status();
        sample.addProperty("reinforced", diffuser.reinforce(outcome.equals("succeeded") || outcome.equals("resource_acquired")));
        sample.addProperty("outcome", outcome);
        write("diffuser_learning_sample", sample);
    }

    private void showDiffuser(String phase) {
        var frame = diffuser.frame(id, dimension, phase, resource);
        publishDiffuser.accept(frame);
        if (phase.equals("growing")) diffuserFrames++;
        if (phase.equals("selected")) {
            var graph = frame.getAsJsonObject("graph");
            var evidence = new JsonObject();
            evidence.addProperty("growing_frames", diffuserFrames);
            evidence.addProperty("nodes", graph.getAsJsonArray("nodes").size());
            evidence.addProperty("edges", graph.getAsJsonArray("edges").size());
            write("diffuser_overlay_selected", evidence);
        }
        diffuserOverlayVisible = !phase.equals("cleared");
    }
    static String unsupported(GrowEdge edge, Set<BlockPos> protectedBlocks) {
        return MotorAssociations.unavailable(edge, protectedBlocks);
    }

    static MotorSnapshot travelControls(GrowEdge.Skill motor, boolean aligned, double mouseDx, double mouseDy) {
        return travelControls(motor, aligned, mouseDx, mouseDy, false);
    }
    static MotorSnapshot travelControls(GrowEdge.Skill motor, boolean aligned, double mouseDx, double mouseDy, boolean forbidSprintJump) {
        var held = MotorAssociations.held(motor);
        return new MotorSnapshot(aligned && held.contains("W"), false, false, false,
            aligned && held.contains("JUMP"), aligned && !forbidSprintJump && held.contains("SPRINT"), false, false, false,
            -1, mouseDx, mouseDy);
    }
    private void next(String why) {
        bus.clearIntent(motorSource); write("motor_completed", status());
        index++; entered = false; reason = why;
    }
    private void recordCalled(GrowEdge edge) {
        if (called) return;
        called = true;
        JsonObject event = new JsonObject(); event.addProperty("function", edge.command());
        event.addProperty("adapter", edge.travel() ? "MotorIntentBus" : edge.skill() == GrowEdge.Skill.DIG_DOWN
            ? "NativeDigDownTask" : edge.skill()==GrowEdge.Skill.BRIDGE ? "NativeBridgeTask" : "NativeDigSideTask");
        event.add("actual_feet", ConceptPlan.coord(client.player.getBlockPos()));
        write("motor_called", event);
    }
    private void replan(String why) {
        if (++replans > 2) { finish("failed", "CONCEPT_REPLAN_LIMIT:" + why); return; }
        plan(why);
    }
    /** A concept destination includes the selected viewing direction, not just its feet block. */
    private void confirmArrivalView(MinecraftClient client,long now) {
        if(arrivalViewAt==0) arrivalViewAt=now;
        if(now-arrivalViewAt>3_000_000_000L) { finish("failed","CONCEPT_GOAL_VIEW_NOT_CONFIRMED:"+arrivalConcept.id());return; }
        double yaw=NativeLookController.shortestYawError(arrivalView.yaw(),client.player.getYaw());
        double pitch=arrivalView.pitch()-client.player.getPitch();
        bus.submit(motorSource,new MotorSnapshot(false,false,false,false,false,false,false,false,false,-1,
            NativeLookController.yawCounts(client,yaw),NativeLookController.pitchCounts(client,pitch)),now);
        if(Math.abs(yaw)>2 || Math.abs(pitch)>2 || now-lastArrivalSample<500_000_000L) return;
        lastArrivalSample=now;
        var source=new MinecraftGrowWorld(client);
        var actual=source.observe(com.wavy.andynative.perception.EyeRayPerception.livePose(client),Set.of(),Set.of());
        // A fresh observation must support the goal; remembered hypothetical evidence cannot finish the real duty.
        var attention=arrivalAttention(arrivalConcept,com.wavy.andynative.perception.EyeRayPerception.livePose(client),actual);
        arrivalViewConfirmed=attention.reached();
        var detail=new JsonObject();detail.addProperty("goal_concept",arrivalConcept.id());
        detail.add("attention",attention.json());
        detail.addProperty("confirmed",arrivalViewConfirmed);detail.add("view",actual);
        write("goal_view_observed",detail);
        if(arrivalViewConfirmed) finish("succeeded","selected_concept_view_confirmed");
    }
    static ConceptAttention.State arrivalAttention(SpatialConcept concept,com.wavy.andynative.perception.ViewPose pose,JsonObject view) {
        return ConceptAttention.observe(null,concept,pose,view,0);
    }
    public void pauseForSafety(long elapsed) { segmentAt += elapsed; lastProgressAt += elapsed; planningAt += elapsed;
        if(arrivalViewAt!=0)arrivalViewAt+=elapsed;bridge.pauseForSafety(elapsed); }
    public boolean failed() { return enabled && owned && state.equals("failed"); }
    public String reason() { return reason; }
    private void finish(String outcome, String why) {
        var finishedSearch = search;
        down.cancel(bus, why); side.cancel(bus, why); bridge.cancel(bus,why); bus.clearIntent(motorSource);
        state = outcome; reason = why; emit("approach_finished");
        if (!outcome.equals("succeeded") && diffuserOverlayVisible) showDiffuser("cleared");
        if (outcome.equals("failed") && fallback != null && client != null && client.world == worldContext
            && client.player != null) {
            Runnable recovery = fallback; fallback = null;
            fellBack = true; fallbackReason = why;
            write("voxel_fallback_started", status());
            emit("execution_fallback");
            owned = false;
            if (finishedSearch != null) finishedSearch.closeReplay();
            recovery.run();
        }
        if (finishedSearch != null) finishedSearch.closeReplay();
    }
    private void cancelMotion(String why) {
        if (owned) {
            if (diffuserEnabled && state.equals("running") && lastProgress != null && client != null
                && client.player != null && client.player.getEntityPos().squaredDistanceTo(lastProgress) >= .25
                && Set.of("current_eye_resource_acquired", "visible_water_source_acquired").contains(why)) {
                recordDiffuserOutcome("resource_acquired");
            }
            if (state.equals("planning") || state.equals("running")) finish("cancelled", why);
            down.cancel(bus, why); side.cancel(bus, why); bridge.cancel(bus,why); bus.clearIntent(motorSource); owned = false;
        }
        if (!why.equals("next_approach")) view.clear(why);
    }
    public void reset(String why) {
        cancelMotion(why);
        if (diffuserOverlayVisible) showDiffuser("cleared");
        if (enabled) write("collection_finished", status());
        if (search != null) search.closeReplay();
        view.clear(why);
        enabled = true; resource = "navigation"; id = ""; request = null; search = null; route = List.of(); log = null; state = "idle"; fallback = null;
        diffuserEnabled = false;
        queries.reset();
        standalone = false; handedOff = null;
    }
    public JsonObject status() {
        JsonObject result = new JsonObject(); result.addProperty("state", state.equals("planning") ? "running" : state); result.addProperty("phase", state); result.addProperty("reason", reason);
        result.addProperty("detail", reason); result.addProperty("implementation", diffuserEnabled ? "physics_diffuser" : "concept_grow");
        result.addProperty("planner", diffuserEnabled ? ResourceDiffuser.MODE : MODE); result.addProperty("resource", resource); result.addProperty("executed", executed);
        if (diffuserEnabled) {
            result.add("motor_executor", original.status());
            result.addProperty("surface_egress", diffuserEgress);
            result.addProperty("diffuser_proposals", diffuser.proposals());
            var skills = new JsonArray();
            diffuser.skills().forEach(skills::add);
            result.add("policy_skills", skills);
        }
        result.addProperty("waypoint", index); result.addProperty("route_nodes", route.size() + 1);
        if(index<route.size())result.addProperty("active_motor",route.get(index).skill().name());
        result.addProperty("completed_breaks", observedBreaks.size()); result.addProperty("replans", replans);
        if(arrivalView!=null) { result.addProperty("goal_view_yaw",arrivalView.yaw());result.addProperty("goal_view_pitch",arrivalView.pitch());
            result.addProperty("goal_view_confirmed",arrivalViewConfirmed); }
        result.add("bridge_motor",bridge.status());
        result.addProperty("legacy_execution_fallback", fellBack);
        result.addProperty("voxel_fallback", fellBack);
        result.addProperty("voxel_fallback_reason", fallbackReason);
        if (goal != null) result.add("goal", ConceptPlan.coord(goal));
        if (log != null) result.addProperty("log_path", log.toString());
        return result;
    }
    private void emit(String event) {
        JsonObject result = search == null ? new JsonObject() : search.snapshot(id, dimension);
        result.addProperty("schema", "andy_concept_grow_v1"); result.addProperty("trial", diffuserEnabled ? ResourceDiffuser.MODE : MODE);
        result.addProperty("state", state.equals("planning") && search != null ? search.state() : state);
        result.addProperty("reason", reason); result.addProperty("executed", executed);
        result.add("execution", status()); result.add("chat_lines", new JsonArray());
        if (client != null && client.player != null) result.add("actual_feet", ConceptPlan.coord(client.player.getBlockPos()));
        view.execution(result, fellBack ? "voxel_fallback" : state, reason);
        write(event, result);
    }
    private void write(String event, JsonObject detail) {
        if (search != null && !Set.of("planning_update", "execution_update", "approach_query").contains(event))
            search.replayEvent("execution_" + event, detail);
        if (log == null) return;
        JsonObject record = new JsonObject(); record.addProperty("timestamp", Instant.now().toString());
        record.addProperty("monotonic_nanos", Long.toString(System.nanoTime()));
        record.addProperty("event", event); record.addProperty("trial", diffuserEnabled ? ResourceDiffuser.MODE : MODE); record.addProperty("duty_id", id);
        record.addProperty("resource", resource); record.add("detail", detail);
        try { Files.writeString(log, record + System.lineSeparator(), StandardOpenOption.CREATE, StandardOpenOption.APPEND); }
        catch (java.io.IOException error) { reportLogError(error); }
    }
    private void reportLogError(Exception error) { log = null; LoggerFactory.getLogger("andy_native_body/concept_trial").warn("Trial log unavailable", error); }
}
