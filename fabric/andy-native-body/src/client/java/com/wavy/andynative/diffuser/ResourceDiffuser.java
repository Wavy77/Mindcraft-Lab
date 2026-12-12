package com.wavy.andynative.diffuser;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.wavy.andynative.planner.VoxelRoutePlanner;
import com.wavy.andynative.perception.EyeRayPerception;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/** Bounded physics search for a stance selected by a resource task. */
public final class ResourceDiffuser {
    public static final String MODE = "physics-diffuser-reinforce";
    private final Path checkpoint;
    private final JsonObject weights;
    private MinecraftGhostTerrain terrain;
    private DiffuserSearch search;
    private List<String> executedSkills = List.of();
    private VoxelRoutePlanner.Result selected;

    public ResourceDiffuser(Path checkpoint) {
        this.checkpoint = checkpoint;
        weights = loadWeights(checkpoint);
    }

    static JsonObject loadWeights(Path checkpoint) {
        if (Files.isRegularFile(checkpoint)) {
            try { return JsonParser.parseString(Files.readString(checkpoint)).getAsJsonObject(); }
            catch (IOException | RuntimeException error) {
                org.slf4j.LoggerFactory.getLogger(ResourceDiffuser.class).warn("Cannot read diffuser checkpoint", error);
            }
        }
        return new JsonObject();
    }

    static double weight(JsonObject snapshot, String key) {
        var value = snapshot.get(key);
        if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isNumber()) return 0;
        double weight = value.getAsDouble();
        return Double.isFinite(weight) ? Math.clamp(weight, -.8, .8) : 0;
    }

    public boolean start(MinecraftClient client, Vec3d goal, Set<BlockPos> preserved,
        boolean digging, boolean placement, boolean forbidSprintJump) {
        search = null;
        executedSkills = List.of();
        selected = null;
        var player = client.player;
        if (player == null || client.world == null || !MinecraftGhostTerrain.supportedPose(player)) return false;
        var feet = player.getEntityPos();
        if (Math.hypot(goal.x-feet.x, goal.z-feet.z) > 64 || Math.abs(goal.y-feet.y) > 32) return false;
        terrain = new MinecraftGhostTerrain(client.world, player, preserved, digging, placement);
        var physics = new GhostPhysics(terrain, MinecraftGhostTerrain.body(player));
        var snapshot = weights.deepCopy();
        var pose = EyeRayPerception.livePose(client);
        var views = new java.util.LinkedHashMap<PhysicsDiffuserSession.ViewKey, java.util.Map<String, Double>>();
        search = new DiffuserSearch(physics, new GhostPhysics.State(feet, player.getVelocity(),
            player.getYaw(), player.isOnGround(), player.fallDistance), goal,
            placement ? MinecraftGhostTerrain.scaffold(client) : 0,
            branch -> PhysicsDiffuserSession.observe(client, branch, goal, pose, views),
            key -> weight(snapshot, key),
            skill -> skill != DiffuserSearch.Skill.GATHER_SCAFFOLD && (!forbidSprintJump
                || skill != DiffuserSearch.Skill.RUN && skill != DiffuserSearch.Skill.SPRINT_JUMP),
            branch -> accept(branch, goal));
        return true;
    }

    public void advance(long deadline) { search.advance(deadline); }
    public boolean running() { return search.running(); }
    public int proposals() { return search == null ? 0 : search.proposed(); }
    public JsonObject frame(String id, String dimension, String state, String resource) {
        return PhysicsDiffuserSession.resourceFrame(state.equals("cleared") ? null : search, id, dimension, state, resource);
    }

    public VoxelRoutePlanner.Result route() {
        if (selected != null) selected = new VoxelRoutePlanner.Result(selected.status(), selected.steps(),
            search.proposed(), selected.cost(), selected.reason());
        return selected;
    }

    private boolean accept(DiffuserSearch.Branch branch, Vec3d goal) {
        if (branch.parent() != null) {
            for (var last = branch; last.parent() != null; last = last.parent())
                for (var action : last.actions()) if (!terrain.unchanged(action.block())) return false;
        }
        var steps = translate(branch);
        if (steps == null) return false;
        var skills = new LinkedHashSet<String>();
        for (var last = branch; last.parent() != null; last = last.parent()) {
            skills.add(DiffuserSearch.contextKey(last.parent(), last.skill(), goal, last.concepts()));
        }
        executedSkills = List.copyOf(skills);
        selected = new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND, steps, 0, branch.cost(), "physics_diffuser");
        return true;
    }

    static List<VoxelRoutePlanner.RouteStep> translate(DiffuserSearch.Branch winner) {
        var branches = new ArrayDeque<DiffuserSearch.Branch>();
        for (var branch = winner; branch.parent() != null; branch = branch.parent()) branches.addFirst(branch);
        var start = branches.isEmpty() ? winner : branches.getFirst().parent();
        var previous = BlockPos.ofFloored(start.pose().feet());
        var steps = new ArrayList<VoxelRoutePlanner.RouteStep>();
        steps.add(step(start.pose().feet(), VoxelRoutePlanner.Move.START, false, false));
        for (var branch : branches) {
            var skill = branch.skill();
            var breaks = branch.actions().stream().filter(a -> a.type().equals("break")).map(DiffuserSearch.Action::block).toList();
            var places = branch.actions().stream().filter(a -> a.type().equals("place")).map(DiffuserSearch.Action::block).toList();
            var end = BlockPos.ofFloored(branch.pose().feet());
            if (skill.tower()) {
                if (!end.equals(previous.up()) || !places.equals(List.of(previous))) return null;
                steps.add(new VoxelRoutePlanner.RouteStep(end, VoxelRoutePlanner.Move.PLACE_UP, breaks, places));
            } else if (skill == DiffuserSearch.Skill.DIG_DOWN) {
                int depth = previous.getY() - end.getY();
                if (depth < 1 || depth > 3 || !end.equals(previous.down(depth))
                    || !breaks.equals(List.of(previous.down()))) return null;
                steps.add(new VoxelRoutePlanner.RouteStep(end, VoxelRoutePlanner.Move.DIG_DOWN, breaks, places,
                    new VoxelRoutePlanner.Motion(branch.pose().feet(), false, false)));
            } else if (skill == DiffuserSearch.Skill.SPRINT_JUMP) {
                if (!breaks.isEmpty() || !places.isEmpty() || !branch.pose().grounded() || branch.jumpLaunch() == null) return null;
                steps.add(jumpStep(branch, VoxelRoutePlanner.Move.SPRINT_JUMP));
            } else if (breaks.isEmpty() && places.isEmpty()) {
                appendTravel(steps, branch);
            } else {
                if (places.size() > 1 || Math.abs(end.getX()-previous.getX()) > 1
                    || Math.abs(end.getZ()-previous.getZ()) > 1 || end.getY()-previous.getY() > 1) return null;
                var move = !places.isEmpty() ? VoxelRoutePlanner.Move.SLOW_BRIDGE
                    : end.getY() > previous.getY() ? VoxelRoutePlanner.Move.STEP_UP
                    : end.getY() < previous.getY() ? VoxelRoutePlanner.Move.DROP
                    : VoxelRoutePlanner.Move.WALK;
                steps.add(new VoxelRoutePlanner.RouteStep(end, move, breaks, places));
            }
            previous = end;
        }
        return List.copyOf(steps);
    }

    private static void appendTravel(List<VoxelRoutePlanner.RouteStep> steps, DiffuserSearch.Branch branch) {
        var skill = branch.skill();
        var start = branch.parent().pose().feet();
        var end = branch.pose().feet();
        if (end.distanceTo(start) < .04) return;
        double dy = end.y - start.y;
        var move = skill == DiffuserSearch.Skill.SWIM ? VoxelRoutePlanner.Move.SWIM
            : dy > .5 ? VoxelRoutePlanner.Move.STEP_UP : dy < -.5 ? VoxelRoutePlanner.Move.DROP : VoxelRoutePlanner.Move.WALK;
        // Running and jumping target a landing rather than an airborne sample.
        if (branch.jumpLaunch() != null) {
            steps.add(jumpStep(branch, move));
            return;
        }
        if (skill == DiffuserSearch.Skill.RUN || move != VoxelRoutePlanner.Move.WALK) {
            steps.add(step(end, move, skill == DiffuserSearch.Skill.RUN, false));
            return;
        }
        // Preserve bends in slow travel while keeping a straight segment continuous.
        var cursor = start;
        var path = branch.path();
        for (int i = 1; i + 1 < path.size(); i++) {
            var sample = path.get(i);
            var before = sample.subtract(cursor).multiply(1, 0, 1);
            var after = path.get(i + 1).subtract(sample).multiply(1, 0, 1);
            if (before.horizontalLength() > .55 && after.horizontalLength() > .04
                && before.normalize().dotProduct(after.normalize()) < .985) {
                steps.add(step(sample, move, false, false));
                cursor = sample;
            }
        }
        steps.add(step(end, move, false, false));
    }

    private static VoxelRoutePlanner.RouteStep step(Vec3d point, VoxelRoutePlanner.Move move, boolean run, boolean jump) {
        return new VoxelRoutePlanner.RouteStep(BlockPos.ofFloored(point), move, List.of(), List.of(),
            new VoxelRoutePlanner.Motion(point, run, jump));
    }

    private static VoxelRoutePlanner.RouteStep jumpStep(DiffuserSearch.Branch branch, VoxelRoutePlanner.Move move) {
        var point = branch.pose().feet();
        return new VoxelRoutePlanner.RouteStep(BlockPos.ofFloored(point), move, List.of(), List.of(),
            new VoxelRoutePlanner.Motion(point, false, true, branch.jumpLaunch()));
    }

    /** Recheck the continuous takeoff whenever execution reaches a new run segment. */
    public static boolean canRun(MinecraftClient client, Vec3d toward) {
        var terrain = new MinecraftGhostTerrain(client.world, client.player, Set.of(), false, false);
        var physics = new GhostPhysics(terrain, MinecraftGhostTerrain.body(client.player));
        var feet = client.player.getEntityPos();
        var heading = toward.subtract(feet).multiply(1, 0, 1);
        return heading.horizontalLength() >= 4.8
            && physics.sprintJumpRunway(feet, heading.normalize(), Math.min(5, heading.horizontalLength()), java.util.Map.of());
    }

    public static boolean safeShaftEdit(MinecraftClient client, BlockPos cut) {
        var terrain = new MinecraftGhostTerrain(client.world, client.player);
        return terrain.cell(cut).breakTicks() > 0;
    }

    public static VoxelRoutePlanner.JumpLaunch liveJump(MinecraftClient client, Vec3d target,
        VoxelRoutePlanner.JumpLaunch planned) {
        var terrain = new MinecraftGhostTerrain(client.world, client.player, Set.of(), false, false);
        var physics = new GhostPhysics(terrain, MinecraftGhostTerrain.body(client.player));
        var feet = client.player.getEntityPos();
        if (!client.player.isOnGround()) return null;
        var state = new GhostPhysics.State(feet, client.player.getVelocity(), client.player.getYaw(), true, 0);
        return launchFor(physics, state, target, planned);
    }

    public static boolean matchesLiveJump(MinecraftClient client, Vec3d target, boolean sprint) {
        var terrain = new MinecraftGhostTerrain(client.world, client.player, Set.of(), false, false);
        var physics = new GhostPhysics(terrain, MinecraftGhostTerrain.body(client.player));
        var start = new GhostPhysics.State(client.player.getEntityPos(), client.player.getVelocity(),
            client.player.getYaw(), client.player.isOnGround(), client.player.fallDistance);
        var landing = jumpLanding(physics, start, start.yaw(), sprint);
        return landing != null && landsNear(landing, target, .48);
    }

    static VoxelRoutePlanner.JumpLaunch launchFor(GhostPhysics physics, GhostPhysics.State start, Vec3d target,
        VoxelRoutePlanner.JumpLaunch planned) {
        if (Math.abs(start.feet().y - planned.takeoff().y) > .22
            || start.feet().subtract(planned.takeoff()).horizontalLength() > .85) return null;
        float bearing = (float) DiffuserSearch.bearing(start.feet(), target, planned.yaw());
        for (boolean sprint : new boolean[]{planned.sprint(), !planned.sprint()}) {
            for (float yaw : new float[]{planned.yaw(), bearing, planned.yaw()-8, planned.yaw()+8, bearing-12, bearing+12}) {
                var landing = jumpLanding(physics, start, yaw, sprint);
                if (landing != null && landsNear(landing, target, .42))
                    return new VoxelRoutePlanner.JumpLaunch(start.feet(), yaw, sprint);
            }
        }
        return null;
    }

    static Vec3d jumpLanding(GhostPhysics physics, GhostPhysics.State state, float yaw, boolean sprint) {
        for (int i = 0; i < 30; i++) {
            var step = physics.tick(state, new GhostPhysics.Input(yaw, true, sprint, i == 0), java.util.Map.of());
            if (step.unsafe() || i == 0 && step.state().feet().y <= state.feet().y + .01) return null;
            state = step.state();
            if (state.grounded()) return physics.usable(state.feet(), java.util.Map.of()) ? state.feet() : null;
        }
        return null;
    }

    private static boolean landsNear(Vec3d landing, Vec3d target, double radius) {
        return landing.subtract(target).horizontalLength() <= radius && Math.abs(landing.y - target.y) <= .2;
    }

    public List<String> skills() { return executedSkills; }

    public boolean reinforce(boolean reached) {
        if (executedSkills.isEmpty()) return false;
        for (String key : executedSkills) {
            double previous = weight(weights, key);
            weights.addProperty(key, Math.clamp(previous + (reached ? .06 : -.03), -.8, .8));
        }
        try {
            Files.createDirectories(checkpoint.getParent());
            var temporary = Files.createTempFile(checkpoint.getParent(), "diffuser-policy-", ".json");
            try {
                Files.writeString(temporary, weights.toString());
                Files.move(temporary, checkpoint, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } finally { Files.deleteIfExists(temporary); }
            return true;
        } catch (IOException error) {
            org.slf4j.LoggerFactory.getLogger(ResourceDiffuser.class).warn("Cannot save diffuser checkpoint", error);
            return false;
        }
    }
}
