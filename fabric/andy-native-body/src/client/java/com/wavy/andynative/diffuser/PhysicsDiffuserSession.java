package com.wavy.andynative.diffuser;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.record.ConceptSearchJournal;
import com.wavy.andynative.conceptgrow.DiffuserNodeConcepts;
import com.wavy.andynative.perception.EyeRayPerception;
import com.wavy.andynative.perception.ViewPose;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.ClientPlayerEntity;
import net.minecraft.client.world.ClientWorld;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/** Independent preview lifecycle. The ghost has no motor bus or world-writing access. */
public final class PhysicsDiffuserSession implements AutoCloseable {
    public static final String EVENT = "planner.physicsdiffuser";
    static final String RESOURCE_CHANNEL = "physicsdiffuser_resource";
    private static final String CHANNEL = "physicsdiffuser";
    private static final long SLOW_INTERVAL = 250_000_000L;
    private static final int MAX_BODY_TICKS = 600;
    private final Path logs;
    private final Consumer<JsonObject> publish;
    private DiffuserSearch search;
    private MinecraftGhostTerrain terrain;
    private ClientWorld world;
    private ClientPlayerEntity player;
    private ConceptSearchJournal journal;
    private Iterator<BlockPos> verify;
    private String dimension = "", id = "";
    private int ticks, verificationTicks;
    private boolean active, slow, paused;
    private long readyAt;
    private JsonObject lastFrame;
    private ViewPose observer;
    private Vec3d requestedGoal;
    private final Map<ViewKey, Map<String, Double>> views = new LinkedHashMap<>();
    record ViewKey(BlockPos block, long heading, Map<BlockPos, GhostPhysics.Cell> edits) {}

    public PhysicsDiffuserSession(Path logs, Consumer<JsonObject> publish) {
        this.logs = logs;
        this.publish = publish;
    }

    public void start(MinecraftClient client, Vec3d goal, String requestId, boolean slow) {
        if (client.world == null || client.player == null || !MinecraftGhostTerrain.supportedPose(client.player))
            throw new IllegalStateException("Physics diffuser requires an available standing BODY in dry terrain.");
        Vec3d feet = client.player.getEntityPos();
        if (!Double.isFinite(goal.x) || !Double.isFinite(goal.y) || !Double.isFinite(goal.z)
            || Math.hypot(goal.x - feet.x, goal.z - feet.z) > 64 || Math.abs(goal.y - feet.y) > 32
            || !client.world.isInBuildLimit(BlockPos.ofFloored(goal))
            || !client.world.isChunkLoaded(BlockPos.ofFloored(goal).getX() >> 4, BlockPos.ofFloored(goal).getZ() >> 4)
            || !client.world.getWorldBorder().contains(goal))
            throw new IllegalArgumentException("Pick a loaded feet position within 64 horizontal and 32 vertical blocks.");

        var candidateTerrain = new MinecraftGhostTerrain(client.world, client.player);
        var physics = new GhostPhysics(candidateTerrain, MinecraftGhostTerrain.body(client.player));
        if (!physics.clear(physics.box(feet), Map.of()))
            throw new IllegalStateException("The BODY pose is obstructed or outside the supported dry terrain.");
        if (active) finish("cancelled", "replaced by another preview", false);
        world = client.world;
        player = client.player;
        dimension = world.getRegistryKey().getValue().toString();
        id = requestId;
        ticks = verificationTicks = 0;
        this.slow = slow;
        observer = EyeRayPerception.livePose(client);
        views.clear();
        paused = false;
        readyAt = 0;
        lastFrame = null;
        verify = null;
        terrain = candidateTerrain;
        requestedGoal = goal;
        Vec3d destination = shaftGoal(physics, feet, goal);
        var weights = ResourceDiffuser.loadWeights(logs.resolveSibling("diffuser-resource-policy.json"));
        search = new DiffuserSearch(physics, new GhostPhysics.State(feet, player.getVelocity(), player.getYaw(),
            player.isOnGround(), player.fallDistance), destination, MinecraftGhostTerrain.scaffold(client),
            branch -> observe(client, branch, destination), key -> ResourceDiffuser.weight(weights, key));
        var context = new JsonObject();
        context.addProperty("origin", slow ? "slow_physics_diffuser_preview" : "physics_diffuser_preview");
        context.addProperty("request_id", id);
        context.add("start", point(feet));
        context.add("goal", point(goal));
        if (!goal.equals(destination)) context.add("resolved_goal", point(destination));
        journal = new ConceptSearchJournal(logs, context);
        active = true;
        emit("growing", "", false);
    }

    static Vec3d shaftGoal(GhostPhysics physics, Vec3d start, Vec3d requested) {
        if (start.y - requested.y <= 1.65 || requested.x != Math.floor(requested.x)
            || requested.z != Math.floor(requested.z) || physics.clear(physics.box(requested), Map.of())) return requested;
        var center = Vec3d.ofBottomCenter(BlockPos.ofFloored(requested));
        return new Vec3d(center.x, requested.y, center.z);
    }

    private Map<String, Double> observe(MinecraftClient client, DiffuserSearch.Branch branch, Vec3d goal) {
        return observe(client, branch, goal, observer, views);
    }

    static Map<String, Double> observe(MinecraftClient client, DiffuserSearch.Branch branch, Vec3d goal,
                                       ViewPose observer, Map<ViewKey, Map<String, Double>> views) {
        var feet = branch.pose().feet();
        float yaw = (float) DiffuserSearch.bearing(feet, goal, branch.pose().yaw());
        var key = new ViewKey(BlockPos.ofFloored(feet), Math.round(yaw / 25.0), branch.edits());
        var evidence = views.get(key);
        if (evidence != null) return evidence;
        var removed = new HashSet<BlockPos>();
        var placed = new HashSet<BlockPos>();
        branch.edits().forEach((pos, value) -> (value == GhostPhysics.AIR ? removed : placed).add(pos));
        double eyeHeight = observer.eyeHeight();
        var pose = new ViewPose(feet.add(0, eyeHeight, 0), yaw, 6, observer.fov(), observer.aspect(),
            eyeHeight, observer.bodyWidth(), observer.bodyHeight());
        evidence = DiffuserNodeConcepts.sample(client, pose, removed, placed).activations();
        if (views.size() >= 384) views.remove(views.keySet().iterator().next());
        views.put(key, evidence);
        return evidence;
    }

    public void tick(MinecraftClient client) {
        if (!active) return;
        if (world != client.world || player != client.player) {
            finish("cancelled", "BODY world or player changed", true);
            return;
        }
        long now = System.nanoTime();
        if (paused || slow && now < readyAt) return;
        ticks++;
        if (!slow && ticks > MAX_BODY_TICKS || slow && search.simulatedTicks() >= MAX_BODY_TICKS * 48) {
            finish("search_limit", "preview compute budget reached", false);
            return;
        }
        long deadline = now + 4_000_000L;
        if (search.running()) {
            boolean presented = search.advance(deadline, slow);
            if (slow && presented) {
                readyAt = now + SLOW_INTERVAL;
                emit("growing", "", false);
                return;
            }
        }
        if (search.winner() != null) {
            if (++verificationTicks > MAX_BODY_TICKS) {
                finish("search_limit", "terrain verification budget reached", false);
                return;
            }
            if (verify == null) verify = terrain.fingerprint();
            while (verify.hasNext() && System.nanoTime() < deadline) {
                if (!terrain.unchanged(verify.next())) {
                    finish("terrain_changed", "observed blocks changed during the preview", true);
                    return;
                }
            }
            if (!verify.hasNext()) {
                finish("preview", "first feasible route reached the feet target", false);
                return;
            }
        } else if (!search.running()) {
            finish(search.status(), "no route reached the target within the sampled search", false);
            return;
        }
        if (!slow && ticks % 4 == 0) emit(verify == null ? "growing" : "verifying", "", false);
    }

    public void togglePause(String requestId) {
        if (!active || !slow || !id.equals(requestId) || lastFrame == null) return;
        paused = !paused;
        var frame = lastFrame.deepCopy();
        frame.addProperty("paused", paused);
        frame.addProperty("state", paused ? "paused" : "growing");
        publishFrame(frame);
    }

    public void clear(String requestId) {
        id = requestId;
        finish("cleared", "preview cleared", true);
        search = null;
        terrain = null;
        world = null;
        player = null;
    }

    private void finish(String status, String reason, boolean clear) {
        active = false;
        paused = false;
        emit(status, reason, clear);
        closeJournal();
    }

    private void emit(String status, String reason, boolean clear) {
        var response = new JsonObject();
        response.addProperty("request_id", id);
        response.addProperty("state", status);
        response.addProperty("reason", reason);
        response.addProperty("executed", false);
        response.addProperty("slow", slow);
        response.addProperty("paused", paused);
        response.addProperty("can_pause", slow && active);
        response.addProperty("decision", search == null ? "" : search.lastDecision());
        var graph = new JsonObject();
        graph.addProperty("schema", "nodes_and_edges_graph_v2");
        graph.addProperty("channel", CHANNEL);
        graph.addProperty("dimension", dimension);
        if (clear) graph.addProperty("clear", true);
        else {
            JsonArray nodes = new JsonArray(), edges = new JsonArray();
            var indices = new IdentityHashMap<DiffuserSearch.Branch, Integer>();
            var tip = status.equals("growing") ? (slow ? search.lastExplored() : search.explorer()) : search.best();
            int color = status.equals("preview") ? 0xFF7CFF9B
                : slow && search.lastDecision().equals("rejected") ? 0xFFFF675C : 0xFFFFD35A;
            addPath(tip, nodes, edges, indices, color, slow);
            if (!slow && active && search.running()) for (var branch : search.alternatives())
                addPath(branch, nodes, edges, indices, 0x707C94B5, false);
            var target = point(search.goal());
            target.addProperty("color", 0xFFFFC940);
            nodes.add(target);
            graph.add("nodes", nodes);
            graph.add("edges", edges);
            if (slow) {
                var view = new JsonObject();
                view.addProperty("pitch", observer.pitch());
                view.addProperty("fov", observer.fov());
                view.addProperty("aspect", observer.aspect());
                view.addProperty("eye_height", observer.eyeHeight());
                view.addProperty("width", observer.bodyWidth());
                view.addProperty("height", observer.bodyHeight());
                response.add("observer", view);
            }
            response.add("goal", point(search.goal()));
            if (!search.goal().equals(requestedGoal)) response.add("requested_goal", point(requestedGoal));
            response.add("tip", point(tip.pose().feet()));
            response.add("velocity", point(tip.pose().velocity()));
            response.addProperty("yaw", tip.pose().yaw());
            response.addProperty("grounded", tip.pose().grounded());
            if (tip.skill() != null) response.addProperty("skill", tip.skill().name());
            response.addProperty("terrain_cue", tip.cue());
            response.addProperty("attempts", search.proposed());
            response.addProperty("earlier_regions_reopened", search.reopenedEarlier());
            response.addProperty("redundant_sweeps_skipped", search.redundantSweeps());
            var eligible = new JsonArray();
            search.eligibleSkills().stream().sorted().forEach(skill -> eligible.add(skill.name()));
            response.add("eligible_skills", eligible);
            response.addProperty("simulated_ticks", search.simulatedTicks());
            var skills = new JsonObject();
            search.attemptedSkills().forEach(skills::addProperty);
            response.add("skill_attempts", skills);
            var edits = new JsonArray();
            tip.edits().forEach((pos, cell) -> {
                var edit = point(Vec3d.of(pos));
                edit.addProperty("action", cell == GhostPhysics.AIR ? "break" : "place");
                edits.add(edit);
            });
            response.add("predicted_edits", edits);
            if (!active || slow) response.add("concept_report", conceptReport(tip));
        }
        response.add("graph", graph);
        publishFrame(response);
    }

    private void publishFrame(JsonObject response) {
        if (journal != null) {
            response.addProperty("journal", journal.path().toString());
            journal.event("physics_diffuser_frame", ticks, response);
        }
        lastFrame = response;
        publish.accept(response);
    }

    static JsonObject resourceFrame(DiffuserSearch search, String id, String dimension, String state, String resource) {
        var response = new JsonObject();
        response.addProperty("request_id", id);
        response.addProperty("state", state);
        response.addProperty("reason", "");
        response.addProperty("slow", false);
        response.addProperty("executed", false);
        response.addProperty("resource", resource);
        var graph = new JsonObject();
        graph.addProperty("schema", "nodes_and_edges_graph_v2");
        graph.addProperty("channel", RESOURCE_CHANNEL);
        graph.addProperty("dimension", dimension);
        if (search == null) {
            graph.addProperty("clear", true);
        } else {
            var nodes = new JsonArray();
            var edges = new JsonArray();
            var indices = new IdentityHashMap<DiffuserSearch.Branch, Integer>();
            var drawnEdges = new HashSet<Long>();
            var winner = search.winner();
            addPath(winner == null ? search.explorer() : winner, nodes, edges, indices,
                winner == null ? 0xFFFFD35A : 0xFF7CFF9B, false, drawnEdges);
            if (search.running()) for (var branch : search.alternatives()) {
                addPath(branch, nodes, edges, indices, 0x707C94B5, false, drawnEdges);
            }
            var target = point(search.goal());
            target.addProperty("color", 0xFFFFC940);
            nodes.add(target);
            graph.add("nodes", nodes);
            graph.add("edges", edges);
            response.addProperty("attempts", search.proposed());
            response.addProperty("earlier_regions_reopened", search.reopenedEarlier());
            response.addProperty("redundant_sweeps_skipped", search.redundantSweeps());
            var eligible = new JsonArray();
            search.eligibleSkills().stream().sorted().forEach(skill -> eligible.add(skill.name()));
            response.add("eligible_skills", eligible);
            response.addProperty("simulated_ticks", search.simulatedTicks());
            if (winner != null) response.add("concept_report", conceptReport(winner));
        }
        response.add("graph", graph);
        return response;
    }

    private static void addPath(DiffuserSearch.Branch tip, JsonArray nodes, JsonArray edges,
                                Map<DiffuserSearch.Branch, Integer> indices, int color, boolean inspect) {
        addPath(tip, nodes, edges, indices, color, inspect, null);
    }

    private static void addPath(DiffuserSearch.Branch tip, JsonArray nodes, JsonArray edges,
                                Map<DiffuserSearch.Branch, Integer> indices, int color, boolean inspect,
                                java.util.Set<Long> drawnEdges) {
        var route = ancestry(tip);
        int begin = 0;
        int from = addNode(route.getFirst(), route.size() > 1 ? route.get(1) : null, nodes, indices, color, inspect);
        for (int end = 1; end < route.size(); end++) {
            var last = route.get(end);
            if (end + 1 < route.size() && transition(last, route.get(end + 1)).isEmpty()) continue;
            int to = addNode(last, end + 1 < route.size() ? route.get(end + 1) : null, nodes, indices, color, inspect);
            var edge = new JsonObject();
            edge.addProperty("from", from);
            edge.addProperty("to", to);
            edge.addProperty("color", color);
            edge.addProperty("label", last.skill().name());
            edge.addProperty("terrain_cue", route.get(begin + 1).cue());
            var samples = new ArrayList<Vec3d>();
            for (int j = begin + 1; j <= end; j++) {
                samples.addAll(route.get(j).path());
            }
            Vec3d start = route.get(begin).pose().feet();
            Vec3d finish = last.pose().feet();
            var via = overlayWaypoints(start, finish, samples);
            if (!via.isEmpty()) edge.add("via", via);
            long endpointPair = ((long) Math.min(from, to) << 32) | Math.max(from, to);
            if ((start.squaredDistanceTo(finish) > 0 || !via.isEmpty())
                && (drawnEdges == null || drawnEdges.add(endpointPair))) edges.add(edge);
            begin = end;
            from = to;
        }
    }

    static JsonArray overlayWaypoints(Vec3d start, Vec3d finish, List<Vec3d> samples) {
        var waypoints = new ArrayList<Vec3d>();
        Vec3d previous = start;
        for (Vec3d sample : samples) {
            if (previous.squaredDistanceTo(sample) == 0) continue;
            waypoints.add(sample);
            previous = sample;
        }
        if (!waypoints.isEmpty() && previous.squaredDistanceTo(finish) == 0) waypoints.removeLast();
        var via = new JsonArray();
        waypoints.forEach(waypoint -> via.add(point(waypoint)));
        return via;
    }

    private static int addNode(DiffuserSearch.Branch b, DiffuserSearch.Branch outgoing, JsonArray nodes, Map<DiffuserSearch.Branch, Integer> indices,
                               int color, boolean inspect) {
        Integer existing = indices.get(b);
        if (existing != null) return existing;
        int index = nodes.size();
        indices.put(b, index);
        var node = point(b.pose().feet());
        node.addProperty("color", b.parent() == null ? 0xFF55E6FF : color);
        if (inspect) node.add("inspection", inspection(b, outgoing));
        nodes.add(node);
        return index;
    }

    private static List<DiffuserSearch.Branch> ancestry(DiffuserSearch.Branch tip) {
        var path = new ArrayList<DiffuserSearch.Branch>();
        for (var b = tip; b != null; b = b.parent()) path.add(b);
        return path.reversed();
    }

    static String transition(DiffuserSearch.Branch prior, DiffuserSearch.Branch next) {
        if (prior.skill() == null) return "start motor";
        if (prior.skill() != next.skill()) return "motor switch";
        double delta = DiffuserSearch.wrap(next.intentYaw() - prior.intentYaw());
        return Math.abs(delta) >= 14 ? "steering change" : "";
    }

    static JsonArray conceptReport(DiffuserSearch.Branch tip) {
        var result = new JsonArray();
        JsonArray plannedActions = null;
        for (var branch : ancestry(tip)) {
            if (branch.parent() == null) continue;
            String change = transition(branch.parent(), branch);
            if (!change.isEmpty()) {
                var decision = new JsonObject();
                decision.add("feet", point(branch.parent().pose().feet()));
                decision.addProperty("boundary", change);
                decision.addProperty("motor", branch.skill().name());
                decision.addProperty("bearing", DiffuserSearch.wrap(branch.intentYaw()));
                decision.addProperty("reason", branch.cue());
                decision.add("activations", activations(branch));
                decision.add("eligible_motors", motors(branch));
                plannedActions = new JsonArray();
                decision.add("planned_actions", plannedActions);
                result.add(decision);
            }
            for (var action : branch.actions()) {
                var detail = point(Vec3d.of(action.block()));
                detail.addProperty("action", action.type());
                detail.addProperty("route_tick", action.routeTick());
                plannedActions.add(detail);
            }
        }
        return result;
    }

    private static JsonObject activations(DiffuserSearch.Branch branch) {
        var activation = new JsonObject();
        branch.concepts().forEach(activation::addProperty);
        return activation;
    }

    private static JsonArray motors(DiffuserSearch.Branch branch) {
        var motors = new JsonArray();
        branch.availableMotors().forEach(motors::add);
        return motors;
    }

    private static JsonObject inspection(DiffuserSearch.Branch b, DiffuserSearch.Branch outgoing) {
        var node = new JsonObject();
        node.addProperty("id", b.id());
        node.addProperty("skill", b.skill() == null ? "Start" : b.skill().name());
        node.addProperty("terrain_cue", b.cue());
        if (outgoing != null) {
            node.addProperty("next_motor", outgoing.skill().name());
            node.addProperty("boundary", transition(b, outgoing));
            node.addProperty("terrain_cue", outgoing.cue());
            node.add("activations", activations(outgoing));
            node.add("eligible_motors", motors(outgoing));
        }
        node.addProperty("yaw", b.pose().yaw());
        node.add("velocity", point(b.pose().velocity()));
        node.addProperty("grounded", b.pose().grounded());
        node.addProperty("route_ticks", b.ticks());
        node.addProperty("cost", b.cost());
        node.addProperty("scaffold", b.scaffold());
        var edits = new JsonArray();
        b.edits().forEach((pos, cell) -> {
            var edit = point(Vec3d.of(pos));
            edit.addProperty("action", cell == GhostPhysics.AIR ? "break" : "place");
            edits.add(edit);
        });
        node.add("edits", edits);
        var contacts = new JsonArray();
        b.contacts().forEach(contact -> contacts.add(point(Vec3d.of(contact.pos()))));
        node.add("contacts", contacts);
        return node;
    }

    private static JsonObject point(Vec3d v) {
        var result = new JsonObject();
        result.addProperty("x", v.x);
        result.addProperty("y", v.y);
        result.addProperty("z", v.z);
        return result;
    }

    private void closeJournal() {
        if (journal != null) journal.close();
        journal = null;
    }

    @Override public void close() {
        active = false;
        closeJournal();
    }
}
