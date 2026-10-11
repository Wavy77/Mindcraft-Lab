package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptPlan;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.planner.PlannerPort;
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
        void cancel(String reason);
        boolean ownsStatus();
        JsonObject status();
    }

    /** Resource approach requests use Concept; pickup and service returns retain ordinary navigation. */
    static PlannerPort wrap(PlannerPort original, Motion motion, Supplier<String> phase) {
        return wrap(original, motion, phase, null);
    }
    static PlannerPort wrap(PlannerPort original, Motion motion, Supplier<String> phase,
        ConceptApproachQueries queries) {
        boolean[] queryOwnsStatus = { false };
        return (PlannerPort) Proxy.newProxyInstance(PlannerPort.class.getClassLoader(),
            new Class<?>[]{PlannerPort.class}, (proxy, method, args) -> {
                String name = method.getName();
                if (name.equals("prefersEstimatedApproachOrder")) return true;
                if (queries != null) {
                    if (name.equals("planningPending") && queryOwnsStatus[0]) return queries.pending();
                    if (name.equals("lastPlanningReason") && queryOwnsStatus[0]) return queries.reason();
                    if (name.equals("findReachableGroundGoal") && phase.get().equals("planning_excavation_column")) {
                        var result = queries.patch((MinecraftClient) args[0], blocksList(args[1]), Set.of(), true);
                        queryOwnsStatus[0] = !queries.fallback();
                        if (queryOwnsStatus[0]) return result.map(PlannerPort.PatchAccess::feet);
                    } else if (Set.of("planPatchAccess", "planSurfaceAccess", "planMiningApproach", "planLocalMiningApproach").contains(name)) {
                        var client = (MinecraftClient) args[0];
                        Set<BlockPos> preserved = args.length > 2 ? blocks(args[2]) : Set.of();
                        Object result = name.equals("planPatchAccess") || name.equals("planSurfaceAccess")
                            ? queries.patch(client, blocksList(args[1]), preserved, name.equals("planSurfaceAccess"))
                            : queries.mining(client, blocksList(args[1]), preserved);
                        queryOwnsStatus[0] = !queries.fallback();
                        if (queryOwnsStatus[0]) return result;
                    } else if (name.startsWith("probe") || name.startsWith("findReachable")
                        || name.startsWith("estimate") || name.startsWith("plan") || name.startsWith("goTo")
                        || name.startsWith("follow") || name.equals("cancel")) {
                        queryOwnsStatus[0] = false;
                    }
                }
                if (name.equals("followMiningApproach")) {
                    var approach = (PlannerPort.MiningApproach) args[0];
                    if (queries != null && approach.route() != null
                        && !approach.route().reason().equals("concept_macro_receipt")) {
                        motion.cancel("voxel_selection_recovery");
                        invoke(original, method, args);
                        return null;
                    }
                    var protectedBlocks = new HashSet<BlockPos>(blocks(args[2]));
                    protectedBlocks.add(approach.target());
                    motion.start(approach.feet(), protectedBlocks, (MotorSource) args[1],
                        () -> original.goToPreserving(Vec3d.ofBottomCenter(approach.feet()), (MotorSource) args[1], .18, protectedBlocks));
                    return null;
                }
                if (name.equals("followPatchAccess")) {
                    var access = (PlannerPort.PatchAccess) args[0];
                    if (queries != null && access.route() != null
                        && !access.route().reason().equals("concept_macro_receipt")) {
                        motion.cancel("voxel_selection_recovery");
                        invoke(original, method, args);
                        return null;
                    }
                    BlockPos goal = access.feet();
                    motion.start(goal, blocks(args[1]), MotorSource.AUTONOMOUS,
                        () -> original.goToPreserving(Vec3d.ofBottomCenter(goal), MotorSource.AUTONOMOUS, .35, blocks(args[1])));
                    return null;
                }
                if (name.equals("goToTacticalStepPreserving")) {
                    BlockPos goal = args[0] instanceof PlannerPort.TacticalStepGoal step
                        ? step.feet() : BlockPos.ofFloored((Vec3d) args[0]);
                    motion.start(goal, blocks(args[2]), (MotorSource) args[1], () -> invoke(original, method, args));
                    return null;
                }
                if (name.equals("goToGroundOnly") && phase.get().equals("planning_excavation_column")) {
                    motion.start(BlockPos.ofFloored((Vec3d) args[0]), Set.of(), (MotorSource) args[1],
                        () -> invoke(original, method, args));
                    return null;
                }
                if (phase.get().startsWith("water:") && !phase.get().contains("retreating_to_air")
                    && !phase.get().contains("recovering_air")
                    && (name.equals("goToPreserving") || name.equals("goToWithoutDigging"))) {
                    motion.start(BlockPos.ofFloored((Vec3d) args[0]),
                        name.equals("goToPreserving") ? blocks(args[3]) : Set.of(), (MotorSource) args[1],
                        () -> invoke(original, method, args));
                    return null;
                }
                if (name.equals("status") && motion.ownsStatus()) return motion.status();
                if (name.equals("cancel") || name.startsWith("goTo") || name.startsWith("follow"))
                    motion.cancel(name.equals("cancel") ? (String) args[args.length - 1] : "original_motion:" + name);
                try { return method.invoke(original, args); }
                catch (InvocationTargetException error) { throw error.getCause(); }
            });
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
    private final Consumer<JsonObject> publish;
    private final PlannerPort adapter;
    private final ConceptApproachQueries queries = new ConceptApproachQueries();
    private final NativeDigDownTask down = new NativeDigDownTask();
    private final NativeDigSideTask side = new NativeDigSideTask();
    private boolean enabled, owned, executed, entered, called;
    private MinecraftClient client;
    private Object worldContext;
    private String resource = "", state = "idle", reason = "", id = "", dimension = "";
    private Path log;
    private ConceptGrowSearch search;
    private List<GrowEdge> route = List.of();
    private Set<BlockPos> protectedBlocks = Set.of();
    private final Set<BlockPos> observedBreaks = new HashSet<>();
    private BlockPos goal;
    private Vec3d lastProgress;
    private long lastProgressAt, segmentAt;
    private long planningAt;
    private int index, ticks, replans;
    private Runnable fallback;
    private boolean fellBack;
    private String fallbackReason = "";

    public ConceptApproachTrial(PlannerPort original, MotorIntentBus bus, Path directory,
        Consumer<JsonObject> publish, Supplier<String> phase) {
        this.original = original; this.bus = bus; this.directory = directory; this.publish = publish;
        adapter = wrap(original, new Motion() {
            public void start(BlockPos target, Set<BlockPos> protectedCells, MotorSource source, Runnable recovery) {
                begin(target, protectedCells, source, recovery);
            }
            public void cancel(String why) { cancelMotion(why); }
            public boolean ownsStatus() { return owned; }
            public JsonObject status() { return ConceptApproachTrial.this.status(); }
        }, phase, queries);
    }
    public static boolean allowed(String mode, String block) {
        String name = block.startsWith("minecraft:") ? block.substring(10) : block;
        return (mode.isBlank() || MODE.equals(mode))
            && Set.of("iron_ore", "deepslate_iron_ore", "gravel", "water").contains(name);
    }
    public PlannerPort planner() { return enabled ? adapter : original; }
    public boolean enabled() { return enabled; }
    public void configure(MinecraftClient client, String mode, String block) {
        reset("new_collection");
        enabled = allowed(mode, block);
        if (!enabled) return;
        this.client = client; resource = block;
        id = java.util.UUID.randomUUID().toString();
        try {
            Files.createDirectories(directory);
            String stamp = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmssSSS'Z'").withZone(ZoneOffset.UTC).format(Instant.now());
            log = directory.resolve(stamp + "_construct_nether_concept_" + block.replace(':', '_') + "_" + id.substring(0, 8) + ".jsonl");
        } catch (java.io.IOException error) { reportLogError(error); }
        queries.observeWith(detail -> write("approach_query", detail));
        write("collection_started", new JsonObject());
    }
    private void begin(BlockPos target, Set<BlockPos> protectedCells, MotorSource source, Runnable recovery) {
        cancelMotion("next_approach");
        fallback = recovery; fellBack = false; fallbackReason = "";
        original.cancel(client, "concept_approach_owns_motion");
        bus.release(MotorSource.AUTONOMOUS);
        goal = target.toImmutable(); protectedBlocks = Set.copyOf(protectedCells);
        observedBreaks.clear(); replans = 0; ticks = 0; executed = false; owned = true;
        worldContext = client.world;
        if (source != MotorSource.AUTONOMOUS) { finish("failed", "CONCEPT_TRIAL_REQUIRES_AUTONOMOUS"); return; }
        if (client.player == null || client.world == null || !new MinecraftGrowWorld(client).available()) {
            finish("failed", "CONCEPT_TRIAL_REQUIRES_OVERWORLD_BODY"); return;
        }
        dimension = client.world.getRegistryKey().getValue().toString();
        plan("selected_approach");
    }
    private void plan(String why) {
        down.cancel(bus, why); side.cancel(bus, why); bus.release(MotorSource.AUTONOMOUS);
        state = "planning"; reason = why; route = List.of(); index = 0; entered = false;
        planningAt = System.nanoTime();
        search = replans == 0 ? queries.takeSelected(client, goal, protectedBlocks) : null;
        if (search == null) search = ConceptGrowSearch.forApproach(ConceptApproachQueries.world(client, protectedBlocks),
            client.player.getBlockPos(), goal, id.hashCode() + replans);
        emit("planning_started");
    }
    public void tick(MinecraftClient client, long now) {
        try { tickOwned(client, now); }
        catch (RuntimeException error) { finish("failed", "CONCEPT_ADAPTER_ERROR:" + error.getMessage()); }
    }
    private void tickOwned(MinecraftClient client, long now) {
        this.client = client;
        if (!enabled || !owned || !Set.of("planning", "running").contains(state)) return;
        if (client.player == null || client.world != worldContext) { finish("failed", "BODY_WORLD_CHANGED"); return; }
        ticks++;
        if (state.equals("planning")) {
            if (now - planningAt > 5_000_000_000L) { finish("failed", "CONCEPT_PLANNING_TIMEOUT"); return; }
            if (!client.player.getBlockPos().equals(search.start())) { replan("source_moved_during_planning"); return; }
            search.advance(System.nanoTime() + 4_000_000L);
            if (ticks % 4 == 0 || !search.running()) emit("planning_update");
            if (search.running()) return;
            if (!search.state().equals("preview")) { finish("failed", "CONCEPT_PLAN_" + search.state()); return; }
            route = search.executionRoute();
            for (var edge : route) {
                String unavailable = unsupported(edge, protectedBlocks);
                if (!unavailable.isEmpty()) { finish("failed", unavailable); return; }
            }
            state = "running"; entered = false; emit("route_finalized");
        }
        if (index >= route.size()) {
            // Horizontal waypoint completion is sufficient for a RUN, but never proves final vertical arrival.
            if (client.player.getBlockPos().getY() == goal.getY()
                && Math.hypot(client.player.getX() - goal.getX() - .5, client.player.getZ() - goal.getZ() - .5) <= .85)
                finish("succeeded", "selected_stance_reached_actual_eye_validation_remains_with_collector");
            else replan("final_stance_not_reached");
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
                down.startPlannedColumn(edge.from(), edge.to(), MotorSource.AUTONOMOUS, edge.breaks());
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
            if (progress == TravelIntent.Progress.STALLED) { replan("travel_stalled"); return; }
            var aim = NativeLookController.aimAt(client, new Vec3d(target.x, client.player.getEyePos().y, target.z));
            boolean aligned = Math.abs(aim.yawError()) <= 15;
            bus.submit(MotorSource.AUTONOMOUS, travelControls(edge.skill(), aligned, aim.mouseDx(), aim.mouseDy()), now);
            recordCalled(edge);
            executed = true;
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
                    bus.submit(MotorSource.AUTONOMOUS, MotorSnapshot.NEUTRAL.withMouseDelta(aim.mouseDx(), aim.mouseDy()), now);
                    executed = true; return;
                }
                if (!client.player.getBlockPos().equals(edge.from())) { replan("digside_source_changed"); return; }
                side.start(Math.abs(edge.to().getX() - edge.from().getX()) + Math.abs(edge.to().getZ() - edge.from().getZ()));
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
        if (!edge.travel() && entered && client.crosshairTarget instanceof net.minecraft.util.hit.BlockHitResult hit
            && protectedBlocks.contains(hit.getBlockPos())) {
            finish("failed", "PROTECTED_RESOURCE_UNDER_NATIVE_ATTACK_RAY"); return;
        }
        if (ticks % 20 == 0) emit("execution_update");
    }
    static String unsupported(GrowEdge edge, Set<BlockPos> protectedBlocks) {
        if (edge.breaks().stream().anyMatch(protectedBlocks::contains)) return "PROTECTED_RESOURCE_IN_CONCEPT_EDITS";
        if (edge.travel()) return "";
        if (edge.skill() == GrowEdge.Skill.DIG_DOWN) {
            boolean valid = edge.from().getX() == edge.to().getX() && edge.from().getZ() == edge.to().getZ()
                && edge.from().getY() > edge.to().getY() && edge.breaks().stream().allMatch(p ->
                    p.getX() == edge.from().getX() && p.getZ() == edge.from().getZ()
                    && p.getY() >= edge.to().getY() && p.getY() < edge.from().getY());
            return valid ? "" : "INVALID_NATIVE_DIGDOWN_GEOMETRY";
        }
        if (edge.skill() == GrowEdge.Skill.DIG_SIDE && edge.from().getY() == edge.to().getY()
            && (edge.from().getX() == edge.to().getX() || edge.from().getZ() == edge.to().getZ())) return "";
        return "CONCEPT_MOTOR_NOT_WIRED:" + edge.skill();
    }
    static MotorSnapshot travelControls(GrowEdge.Skill motor, boolean aligned, double mouseDx, double mouseDy) {
        var held = MotorAssociations.held(motor);
        return new MotorSnapshot(aligned && held.contains("W"), false, false, false,
            aligned && held.contains("JUMP"), aligned && held.contains("SPRINT"), false, false, false,
            -1, mouseDx, mouseDy);
    }
    private void next(String why) {
        bus.release(MotorSource.AUTONOMOUS); write("motor_completed", status());
        index++; entered = false; reason = why;
    }
    private void recordCalled(GrowEdge edge) {
        if (called) return;
        called = true;
        JsonObject event = new JsonObject(); event.addProperty("function", edge.command());
        event.addProperty("adapter", edge.travel() ? "MotorIntentBus" : edge.skill() == GrowEdge.Skill.DIG_DOWN
            ? "NativeDigDownTask" : "NativeDigSideTask");
        event.add("actual_feet", ConceptPlan.coord(client.player.getBlockPos()));
        write("motor_called", event);
    }
    private void replan(String why) {
        if (++replans > 2) { finish("failed", "CONCEPT_REPLAN_LIMIT:" + why); return; }
        plan(why);
    }
    public void pauseForSafety(long elapsed) { segmentAt += elapsed; lastProgressAt += elapsed; planningAt += elapsed; }
    public boolean failed() { return enabled && owned && state.equals("failed"); }
    public String reason() { return reason; }
    private void finish(String outcome, String why) {
        down.cancel(bus, why); side.cancel(bus, why); bus.release(MotorSource.AUTONOMOUS);
        state = outcome; reason = why; emit("approach_finished");
        if (outcome.equals("failed") && fallback != null && client != null && client.world == worldContext
            && client.player != null) {
            Runnable recovery = fallback; fallback = null;
            fellBack = true; fallbackReason = why;
            write("voxel_fallback_started", status());
            owned = false;
            recovery.run();
        }
    }
    private void cancelMotion(String why) {
        if (!owned) return;
        if (state.equals("planning") || state.equals("running")) finish("cancelled", why);
        down.cancel(bus, why); side.cancel(bus, why); bus.release(MotorSource.AUTONOMOUS); owned = false;
    }
    public void reset(String why) {
        cancelMotion(why);
        if (enabled) write("collection_finished", status());
        enabled = false; search = null; route = List.of(); log = null; state = "idle"; fallback = null;
        queries.reset();
    }
    public JsonObject status() {
        JsonObject result = new JsonObject(); result.addProperty("state", state); result.addProperty("reason", reason);
        result.addProperty("planner", MODE); result.addProperty("resource", resource); result.addProperty("executed", executed);
        result.addProperty("waypoint", index); result.addProperty("route_nodes", route.size() + 1);
        result.addProperty("completed_breaks", observedBreaks.size()); result.addProperty("replans", replans);
        result.addProperty("legacy_execution_fallback", fellBack);
        result.addProperty("voxel_fallback", fellBack);
        result.addProperty("voxel_fallback_reason", fallbackReason);
        if (goal != null) result.add("goal", ConceptPlan.coord(goal));
        if (log != null) result.addProperty("log_path", log.toString());
        return result;
    }
    private void emit(String event) {
        JsonObject result = search == null ? new JsonObject() : search.snapshot(id, dimension);
        result.addProperty("schema", "andy_concept_grow_v1"); result.addProperty("trial", MODE);
        result.addProperty("state", state.equals("planning") && search != null ? search.state() : state);
        result.addProperty("reason", reason); result.addProperty("executed", executed);
        result.add("execution", status()); result.add("chat_lines", new JsonArray());
        if (client != null && client.player != null) result.add("actual_feet", ConceptPlan.coord(client.player.getBlockPos()));
        publish.accept(result); write(event, result);
    }
    private void write(String event, JsonObject detail) {
        if (log == null) return;
        JsonObject record = new JsonObject(); record.addProperty("timestamp", Instant.now().toString());
        record.addProperty("event", event); record.addProperty("trial", MODE); record.addProperty("duty_id", id);
        record.addProperty("resource", resource); record.add("detail", detail);
        try { Files.writeString(log, record + System.lineSeparator(), StandardOpenOption.CREATE, StandardOpenOption.APPEND); }
        catch (java.io.IOException error) { reportLogError(error); }
    }
    private void reportLogError(Exception error) { log = null; LoggerFactory.getLogger("andy_native_body/concept_trial").warn("Trial log unavailable", error); }
}
