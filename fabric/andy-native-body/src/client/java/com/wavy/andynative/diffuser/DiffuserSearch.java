package com.wavy.andynative.diffuser;

import com.wavy.andynative.diffuser.DiffuserMotorPolicy.Choice;
import com.wavy.andynative.motor.TowerRhythmMotor;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.function.ToDoubleFunction;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

final class DiffuserSearch {
    private static final int MAX_PROPOSALS = 2400;
    private static final int MAX_ROUTE_TICKS = 480;
    private static final double ARRIVAL_RADIUS = .32;
    private static final double Y_TOLERANCE = .15;
    private static final double MAX_YAW_CHANGE = 24;
    private static final int ASCENT_CONTINUATION_LIMIT = 4;

    enum Skill {
        WALK, SPRINT, RUN, ALIGN, JUMP, SPRINT_JUMP, SWIM,
        TUNNEL, DIG_UP, DIG_DOWN, DIG_STAIR_UP, DIG_STAIR_DOWN, GATHER_SCAFFOLD,
        TOWER_UP, ADAPTIVE_TOWER_UP, TOWER_BLOCK, MINE_UP, BRIDGE, SLOW_BRIDGE, PLACE;

        boolean tower() {
            return this == TOWER_UP || this == ADAPTIVE_TOWER_UP || this == TOWER_BLOCK || this == MINE_UP;
        }

        boolean jump() {
            return this == JUMP || this == SPRINT_JUMP || this == DIG_STAIR_UP;
        }

        boolean continuesAscent() {
            return tower() || this == DIG_UP;
        }
    }

    record Branch(long id, Branch parent, GhostPhysics.State pose, Map<BlockPos, GhostPhysics.Cell> edits,
                  int scaffold, int ticks, double cost, Skill skill, List<Vec3d> path,
                  List<GhostPhysics.Contact> contacts, String cue, double intentYaw,
                  Map<String, Double> concepts, List<String> availableMotors, List<Action> actions,
                  com.wavy.andynative.planner.VoxelRoutePlanner.JumpLaunch jumpLaunch) {}

    record Action(String type, BlockPos block, int routeTick) {}

    // Quantization is only a duplicate-search key. Simulation and rendering always use the exact pose.
    private record Key(long x, long y, long z, long vx, long vy, long vz, int yaw,
                       boolean grounded, int scaffold, Map<BlockPos, GhostPhysics.Cell> edits, List<BlockPos> contacts) {
        static Key of(Branch b) {
            var p = b.pose();
            return new Key(Math.round(p.feet().x * 6), Math.round(p.feet().y * 16), Math.round(p.feet().z * 6),
                Math.round(p.velocity().x * 20), Math.round(p.velocity().y * 24), Math.round(p.velocity().z * 20),
                Math.round(Math.floorMod(Math.round(p.yaw()), 360) / 20f) % 18, p.grounded(), b.scaffold(), b.edits(),
                b.contacts().stream().map(GhostPhysics.Contact::pos).sorted().toList());
        }
    }

    // Collapse repeated sweeps, not poses. A different exit, obstacle face, or local
    // terrain edit can make the same patch worth exploring again.
    private record Sweep(long x, long y, long z, int bearing, Skill skill, int momentum, int scaffold,
                         boolean grounded, boolean aimingAtGoal, BlockPos waypoint, BlockPos placement,
                         List<BlockPos> cuts, List<BlockPos> contacts, Map<BlockPos, GhostPhysics.Cell> edits) {
        static Sweep of(Branch branch, Choice choice) {
            var feet = branch.pose().feet();
            var block = BlockPos.ofFloored(feet);
            boolean precise = choice.skill() == Skill.ALIGN || choice.skill().tower() || choice.skill() == Skill.DIG_DOWN
                || choice.skill().jump() || choice.skill() == Skill.BRIDGE || choice.skill() == Skill.SLOW_BRIDGE;
            double scale = precise ? 3.0 : 1.4;
            int bearing = (int) Math.floorMod(Math.round(choice.yaw() / 45), 8);
            int momentum = choice.skill().jump() && branch.pose().velocity().horizontalLength() > .13 ? 1 : 0;
            var localEdits = new HashMap<BlockPos, GhostPhysics.Cell>();
            branch.edits().forEach((pos, value) -> {
                if (Math.abs(pos.getX() - block.getX()) <= 4 && Math.abs(pos.getY() - block.getY()) <= 3
                    && Math.abs(pos.getZ() - block.getZ()) <= 4) localEdits.put(pos, value);
            });
            return new Sweep(Math.round(feet.x * scale), Math.round(feet.y * 3), Math.round(feet.z * scale),
                bearing, choice.skill(), momentum, branch.scaffold(), branch.pose().grounded(), choice.steerToGoal(),
                choice.waypoint() == null ? null : BlockPos.ofFloored(choice.waypoint()), choice.placement(),
                choice.breaks(), choice.skill() == Skill.TUNNEL
                    ? branch.contacts().stream().map(GhostPhysics.Contact::pos).sorted().toList() : List.of(),
                Map.copyOf(localEdits));
        }
    }

    private final class Expansion {
        final Branch parent;
        final List<Choice> choices;
        final double routeScore;
        final Map<String, Double> concepts;
        final List<String> availableMotors;
        final long serial = ++nextSerial;
        final BlockPos region;
        double debt;
        int cursor;

        Expansion(Branch parent, boolean continueAscent) {
            this.parent = parent;
            concepts = activation(parent, observe.apply(parent));
            Vec3d foothold = guide != null && parent.edits().isEmpty() && parent.pose().grounded()
                ? guide.bearingTarget(parent.pose().feet()) : null;
            choices = DiffuserMotorPolicy.choices(physics, parent, goal, concepts, foothold, tunnelDistanceWeight > 0, caveExit).stream()
                .filter(c -> allowed.test(c.skill()))
                .sorted(Comparator.comparingInt((Choice c) -> continueAscent && c.skill().continuesAscent() ? 0 : 1)
                    .thenComparingDouble(c -> bias(parent, concepts, c))).toList();
            choices.forEach(c -> eligibleSkills.add(c.skill()));
            availableMotors = choices.stream().map(c -> c.skill().name()).distinct().toList();
            double missing = Math.max(0, Math.ceil(goal.y - parent.pose().feet().y - .2) - parent.scaffold());
            double distance = horizontalDistance(parent.pose().feet(), goal);
            double materialEffort = distance < 7 && goal.y - parent.pose().feet().y > 1.3 ? 1.24 * missing : 0;
            var feet = parent.pose().feet();
            double distanceCost = remaining(feet);
            if (guide != null && parent.edits().isEmpty()) {
                double direct = shaftEntry == null ? distanceCost : .52 * horizontalDistance(feet, shaftEntry);
                distanceCost = guide.remaining(feet, direct)
                    + (shaftEntry == null ? 0 : 1.25 * Math.max(0, shaftEntry.y - goal.y));
            }
            routeScore = parent.cost() + distanceCost + materialEffort;
            region = regionOf(parent);
            debt = regionalDebt();
        }

        double priority() {
            return routeScore + bias(parent, concepts, choices.get(cursor)) + .16 * cursor + debt;
        }

        double regionalDebt() {
            double cave = concepts.getOrDefault("CAVE", 0.0);
            return Math.min(3.6, .16 * Math.max(0, regionalStalls.getOrDefault(region, 0) - 3)) * (.5 + .5 * cave);
        }
    }

    private final GhostPhysics physics;
    private final Vec3d goal;
    private final Function<Branch, Map<String, Double>> observe;
    private final ToDoubleFunction<String> preference;
    private final Predicate<Skill> allowed;
    private final Predicate<Branch> executable;
    private final Map<BlockPos, Integer> regionalStalls = new HashMap<>();
    private int reopenedEarlier;
    private Branch previousExpansion;
    private final Branch root;
    private final DiffuserDescentGuide guide;
    private final Vec3d shaftEntry;
    private final double tunnelDistanceWeight;
    private final Vec3d caveExit;
    private boolean seeded;
    private final PriorityQueue<Expansion> frontier = new PriorityQueue<>(
        Comparator.comparingDouble(Expansion::priority).thenComparingLong(e -> e.serial));
    private final Map<Key, Double> visited = new HashMap<>();
    private final Map<Sweep, Double> swept = new HashMap<>();
    private final Set<Skill> eligibleSkills = java.util.EnumSet.noneOf(Skill.class);
    private int redundantSweeps;
    private final Map<String, Integer> attemptedSkills = new java.util.LinkedHashMap<>();
    private Branch best, winner, lastExplored;
    private String lastDecision = "start";
    private Expansion active;
    private Expansion ascentContinuation;
    private int ascentBurst;
    private Rollout rollout;
    private int proposals, simulatedTicks;
    private long nextSerial, nextNodeId;
    private String status = "growing";

    DiffuserSearch(GhostPhysics physics, GhostPhysics.State start, Vec3d goal, int scaffold) {
        this(physics, start, goal, scaffold, branch -> Map.of());
    }

    DiffuserSearch(GhostPhysics physics, GhostPhysics.State start, Vec3d goal, int scaffold,
                   Function<Branch, Map<String, Double>> observe) {
        this(physics, start, goal, scaffold, observe, key -> 0);
    }

    DiffuserSearch(GhostPhysics physics, GhostPhysics.State start, Vec3d goal, int scaffold,
                   Function<Branch, Map<String, Double>> observe, ToDoubleFunction<String> preference) {
        this(physics, start, goal, scaffold, observe, preference, skill -> true, branch -> true);
    }

    DiffuserSearch(GhostPhysics physics, GhostPhysics.State start, Vec3d goal, int scaffold,
                   Function<Branch, Map<String, Double>> observe, ToDoubleFunction<String> preference,
                   Predicate<Skill> allowed, Predicate<Branch> executable) {
        this.physics = physics;
        this.goal = goal;
        this.observe = observe;
        this.preference = preference;
        this.allowed = allowed;
        this.executable = executable;
        shaftEntry = shaftEntry(physics, start.feet(), goal);
        tunnelDistanceWeight = allowed.test(Skill.TUNNEL) ? tunnelDistanceWeight(physics, start.feet(), goal) : 0;
        caveExit = allowed.test(Skill.MINE_UP) ? caveExit(physics, start.feet(), goal, scaffold) : null;
        Vec3d guideGoal = shaftEntry != null ? shaftEntry : goal;
        guide = needsFootholdGuide(physics, start.feet(), guideGoal) ? new DiffuserDescentGuide(physics, start.feet(), guideGoal) : null;
        root = new Branch(++nextNodeId, null, start, Map.of(), scaffold, 0, 0, null, List.of(), List.of(), "start", start.yaw(), Map.of(), List.of(), List.of(), null);
        best = root;
        if (arrived(root) && executable.test(root)) win(root);
    }

    /** A shaft is a suggestion only. Rollouts recheck the actual alignment, reach, and landing. */
    private static Vec3d shaftEntry(GhostPhysics physics, Vec3d start, Vec3d goal) {
        if (start.y - goal.y <= 1.65 || Math.abs(goal.y - Math.round(goal.y)) > .01) return null;
        var center = Vec3d.ofBottomCenter(BlockPos.ofFloored(goal));
        if (horizontalDistance(center, goal) > ARRIVAL_RADIUS) return null;
        double top = physics.floorHeight(center, Math.min(32, start.y - goal.y + 2), 0, Map.of());
        if (!Double.isFinite(top) || top - goal.y <= .65 || Math.abs(top - Math.round(top)) > .01) return null;
        var entry = new Vec3d(center.x, top, center.z);
        var edits = new HashMap<BlockPos, GhostPhysics.Cell>();
        for (var feet = entry; feet.y > goal.y + .1;) {
            var cut = BlockPos.ofFloored(feet).down();
            int ticks = physics.cell(cut, edits).breakTicks();
            if (ticks <= 0 || ticks > 100) return null;
            edits.put(cut, GhostPhysics.AIR);
            double next = physics.floorHeight(feet, 0, 3.05, edits);
            if (!Double.isFinite(next) || next >= feet.y - .5 || next < goal.y - .15) return null;
            feet = new Vec3d(feet.x, next, feet.z);
        }
        return entry;
    }

    private static boolean needsFootholdGuide(GhostPhysics physics, Vec3d start, Vec3d goal) {
        double distance = horizontalDistance(start, goal);
        if (distance < 3) return false;
        if (start.y - goal.y >= 3) return true;
        if (Math.abs(start.y - goal.y) > 1.1) return false;
        var direction = goal.subtract(start).multiply(1, 0, 1).normalize();
        double runway = physics.levelRunway(start, direction, Math.min(distance, 10), Map.of());
        if (runway >= Math.min(distance, 10) - .01) return false;
        var edge = start.add(direction.multiply(runway + .9));
        return physics.clear(physics.box(edge), Map.of())
            && !physics.inWater(edge, Map.of()) && physics.floorHeight(edge, .05, 1.8, Map.of()) < start.y - 1.8;
    }

    private static double tunnelDistanceWeight(GhostPhysics physics, Vec3d start, Vec3d goal) {
        double distance = horizontalDistance(start, goal);
        if (distance < 2 || distance > 12 || Math.abs(start.y - goal.y) > 1.1 || !physics.usable(goal, Map.of())
            || physics.clear(physics.box(start).stretch(0, 2, 0), Map.of())
            || physics.clear(physics.box(goal).stretch(0, 2, 0), Map.of())) return 0;
        var blocks = new HashSet<BlockPos>();
        int samples = (int) Math.ceil(distance / .5);
        for (int i = 1; i < samples; i++) {
            var point = start.lerp(goal, (double) i / samples);
            blocks.addAll(physics.obstructions(physics.box(new Vec3d(point.x, Math.floor(point.y), point.z)), Map.of()));
        }
        if (blocks.size() < 2) return 0;
        double work = 0;
        for (var block : blocks) {
            int ticks = physics.cell(block, Map.of()).breakTicks();
            if (ticks <= 0 || ticks > 100) return 0;
            work += ticks / 20.0 + .35;
        }
        return Math.clamp(1.25 + work / distance, 1.8, 5.0);
    }

    private static Vec3d caveExit(GhostPhysics physics, Vec3d start, Vec3d goal, int scaffold) {
        if (goal.y - start.y <= 2.65 || horizontalDistance(start, goal) < 1.6
            || !physics.clear(physics.box(goal).stretch(0, 2, 0), Map.of())) return null;
        var center = Vec3d.ofBottomCenter(BlockPos.ofFloored(start));
        if (Math.abs(center.y - start.y) > .01 || !physics.usable(center, Map.of())) return null;
        double top = physics.floorHeight(center, Math.min(12, goal.y - start.y + 1), 0, Map.of());
        if (!Double.isFinite(top) || top <= start.y + .65 || top > start.y + scaffold || Math.abs(top - Math.round(top)) > .01) return null;
        for (var block : physics.obstructions(physics.box(center).stretch(0, top - start.y, 0), Map.of())) {
            int ticks = physics.cell(block, Map.of()).breakTicks();
            if (ticks <= 0 || ticks > 100) return null;
        }
        var exit = new Vec3d(center.x, top, center.z);
        return physics.usable(exit, Map.of()) ? exit : null;
    }

    static String learningKey(Branch parent, Skill skill, Vec3d goal) {
        double height = goal.y - parent.pose().feet().y;
        return (height > .65 ? "up" : height < -.65 ? "down" : "level") + ":" + skill;
    }

    static String contextKey(Branch parent, Skill skill, Vec3d goal, Map<String, Double> concepts) {
        String context = concepts.getOrDefault("CAVE", 0.0) >= .55 ? "cave"
            : Math.max(concepts.getOrDefault("SURFACE", 0.0), concepts.getOrDefault("OPEN", 0.0)) >= .55
                ? "surface" : "mixed";
        return context + ":" + learningKey(parent, skill, goal);
    }

    private double bias(Branch branch, Map<String, Double> concepts, Choice choice) {
        double learned = preference.applyAsDouble(contextKey(branch, choice.skill(), goal, concepts));
        if (learned == 0 && choice.skill() != Skill.RUN) {
            var previousSkill = choice.skill() == Skill.SPRINT ? Skill.RUN : choice.skill();
            learned = .5 * preference.applyAsDouble(learningKey(branch, previousSkill, goal));
        }
        return choice.penalty() - learned;
    }

    void advance(long deadline) { advance(deadline, false); }

    boolean advance(long deadline, boolean singleProposal) {
        if (!seeded && running()) {
            if (guide != null && !guide.advance(deadline)) return false;
            offer(root);
            visited.put(Key.of(root), 0.0);
            seeded = true;
        }
        for (int i = 0; i < 48 && running() && System.nanoTime() < deadline; i++) {
            if (rollout == null && !startRollout(deadline)) return false;
            rollout.tick();
            if (rollout.finished) {
                finishRollout(singleProposal);
                if (singleProposal) return true;
            }
        }
        return false;
    }

    private boolean startRollout(long deadline) {
        while (proposals < MAX_PROPOSALS && !frontier.isEmpty()) {
            if (System.nanoTime() >= deadline) return false;
            // Let a viable climb grow for a few steps before returning to normal priority.
            boolean continuingAscent = ascentContinuation != null && ascentBurst < ASCENT_CONTINUATION_LIMIT
                && frontier.remove(ascentContinuation);
            active = continuingAscent ? ascentContinuation : frontier.remove();
            ascentContinuation = null;
            if (!continuingAscent) ascentBurst = 0;
            double actualDebt = active.regionalDebt();
            if (!continuingAscent && actualDebt > active.debt && !frontier.isEmpty()) {
                active.debt = actualDebt;
                frontier.offer(active);
                continue;
            }
            Choice choice = active.choices.get(active.cursor++);
            Sweep key = Sweep.of(active.parent, choice);
            double cost = active.parent.cost();
            if (swept.getOrDefault(key, Double.POSITIVE_INFINITY) <= cost + .35) {
                redundantSweeps++;
                if (active.cursor < active.choices.size()) frontier.offer(active);
                continue;
            }
            swept.put(key, cost);
            if (previousExpansion != null && active.parent.id() < previousExpansion.id()
                && !active.region.equals(regionOf(previousExpansion))) reopenedEarlier++;
            previousExpansion = active.parent;
            attemptedSkills.merge(choice.skill().name(), 1, Integer::sum);
            if (continuingAscent) ascentBurst++;
            proposals++;
            rollout = new Rollout(active.parent, choice, active.concepts, active.availableMotors);
            return true;
        }
        status = proposals >= MAX_PROPOSALS ? "search_limit" : "exhausted";
        return false;
    }

    int redundantSweeps() { return redundantSweeps; }
    Set<Skill> eligibleSkills() { return Set.copyOf(eligibleSkills); }

    private static BlockPos regionOf(Branch branch) {
        var block = BlockPos.ofFloored(branch.pose().feet());
        return new BlockPos(Math.floorDiv(block.getX(), 4), Math.floorDiv(block.getY(), 3), Math.floorDiv(block.getZ(), 4));
    }

    int reopenedEarlier() { return reopenedEarlier; }

    private void finishRollout(boolean singleProposal) {
        Branch next = rollout.result();
        lastExplored = next == null && singleProposal ? rollout.snapshot() : next;
        lastDecision = "rejected";
        boolean progress = next != null && remaining(next.pose().feet()) + .2 < remaining(best.pose().feet());
        if (progress) regionalStalls.remove(active.region);
        else regionalStalls.merge(active.region, 1, Integer::sum);
        active.debt = active.regionalDebt();
        if (active.cursor < active.choices.size()) frontier.offer(active);
        rollout = null;
        if (next == null) return;
        if (arrived(next) && executable.test(next)) { lastDecision = "target reached"; win(next); return; }
        if (next.ticks() >= MAX_ROUTE_TICKS) return;

        Key key = Key.of(next);
        if (visited.getOrDefault(key, Double.POSITIVE_INFINITY) <= next.cost()) {
            lastDecision = "dominated duplicate";
            return;
        }
        lastDecision = next.contacts().isEmpty() ? "branch retained" : "contact";
        visited.put(key, next.cost());
        boolean upwardProgress = next.skill().continuesAscent() && next.pose().feet().y < goal.y - .65
            && (next.pose().feet().y > next.parent().pose().feet().y + .65
                || next.skill() == Skill.DIG_UP && !next.edits().equals(next.parent().edits()));
        offer(next, upwardProgress);
        if (remaining(next.pose().feet()) < remaining(best.pose().feet())) best = next;
    }

    private void win(Branch branch) {
        winner = best = branch;
        status = "preview";
        frontier.clear();
    }

    private void offer(Branch branch) {
        offer(branch, false);
    }

    private void offer(Branch branch, boolean continueAscent) {
        var expansion = new Expansion(branch, continueAscent);
        if (expansion.choices.isEmpty()) return;
        frontier.offer(expansion);
        if (continueAscent && expansion.choices.getFirst().skill().continuesAscent()) ascentContinuation = expansion;
    }

    private final class Rollout {
        final Branch parent;
        final Choice choice;
        final long id = ++nextNodeId;
        final List<Vec3d> path = new ArrayList<>();
        final List<Action> actions = new ArrayList<>();
        GhostPhysics.State pose;
        Map<BlockPos, GhostPhysics.Cell> edits;
        List<GhostPhysics.Contact> contacts = List.of();
        int age, work, scaffold;
        boolean finished, failed, launched, placed;
        BlockPos towerCell;
        List<BlockPos> cuts = List.of();
        final Map<String, Double> activation;
        final List<String> availableMotors;
        final TowerRhythmMotor rhythm;
        com.wavy.andynative.planner.VoxelRoutePlanner.JumpLaunch jumpLaunch;

        Rollout(Branch parent, Choice choice, Map<String, Double> activation, List<String> availableMotors) {
            this.parent = parent;
            this.choice = choice;
            this.activation = activation;
            this.availableMotors = availableMotors;
            rhythm = choice.skill() == Skill.ADAPTIVE_TOWER_UP
                ? new TowerRhythmMotor(new TowerRhythmMotor.Rhythm(1, 2, 3, 4)) : null;
            pose = parent.pose();
            edits = parent.edits();
            scaffold = parent.scaffold();
            if (choice.skill() == Skill.TUNNEL && choice.breaks().isEmpty()) prepareContactDig();
            else if (choice.skill() == Skill.DIG_DOWN && (!physics.shaftAligned(pose.feet(), BlockPos.ofFloored(pose.feet()))
                || pose.velocity().horizontalLengthSquared() > .0009)) failed = finished = true;
            else if (!choice.breaks().isEmpty()) prepareCuts(choice.breaks());
            if (!failed && choice.skill().tower()) prepareTower();
        }

        void tick() {
            if (finished) return;
            if (age + work + parent.ticks() >= MAX_ROUTE_TICKS) { finished = true; return; }
            boolean tower = towerCell != null;
            Skill motor = choice.skill();
            if (age == 0 && choice.placement() != null && !tower) {
                if (scaffold <= 0 || !physics.placeAgainst(choice.placement(), BlockPos.ofFloored(pose.feet()).down(), pose.feet(), edits)) {
                    failed = finished = true;
                    return;
                }
                edits = edit(choice.placement(), GhostPhysics.SUPPORT);
                scaffold--;
                placed = true;
                work += 4;
                actions.add(new Action("place", choice.placement(), parent.ticks() + work));
            }
            Vec3d feet = pose.feet();
            var pulse = rhythm == null ? null : rhythm.tick();
            if (tower && (pulse == null || pulse.use()) && !placed && feet.y >= towerCell.getY() + 1 + 1e-5 && pose.velocity().y > 0) {
                edits = edit(towerCell, GhostPhysics.SUPPORT);
                actions.add(new Action("place", towerCell, parent.ticks() + work + age));
                placed = true;
                scaffold--;
            }
            Vec3d waypoint = choice.waypoint();
            boolean backward = motor == Skill.BRIDGE;
            double targetYaw = choice.steerToGoal() ? bearing(feet, goal, pose.yaw()) : choice.yaw();
            if (waypoint != null && !motor.jump() && horizontalDistance(feet, waypoint) > .065)
                targetYaw = bearing(feet, waypoint, pose.yaw()) + (backward ? 180 : 0);
            double delta = wrap(targetYaw - pose.yaw());
            float yaw = (float) wrap(pose.yaw() + Math.clamp(delta, -MAX_YAW_CHANGE, MAX_YAW_CHANGE));
            double distance = horizontalDistance(feet, goal);
            double brakingDistance = .18 + .9 * pose.velocity().horizontalLength();
            boolean near = distance <= brakingDistance && Math.abs(feet.y - goal.y) <= Y_TOLERANCE
                && pose.grounded() && (choice.steerToGoal() || motor.jump());
            if (waypoint != null) near = horizontalDistance(feet, waypoint) <= (motor == Skill.ALIGN ? .105 : .14);
            if (choice.steerToGoal() && distance < .15) near = true;
            boolean aligned = Math.abs(wrap(targetYaw - yaw)) <= 14;
            boolean runHop = motor == Skill.RUN && aligned && pose.grounded() && distance >= 5
                && age < choice.ticks() && physics.sprintJumpRunway(feet, DiffuserMotorPolicy.direction(yaw), 5, edits);
            boolean jump = runHop || (motor.jump() || tower && (pulse == null || pulse.jump()))
                && !launched && pose.grounded() && aligned;
            boolean stationary = tower || motor == Skill.DIG_DOWN || motor == Skill.DIG_UP || motor == Skill.PLACE || motor == Skill.GATHER_SCAFFOLD;
            boolean moving = !stationary && aligned && !near;
            boolean sneak = motor == Skill.BRIDGE || motor == Skill.SLOW_BRIDGE || motor == Skill.ALIGN;
            boolean sprint = (motor == Skill.RUN || motor == Skill.SPRINT) && distance > 1.2
                || motor == Skill.SPRINT_JUMP || motor == Skill.JUMP && distance > 1.6;
            if (jump && moving && (motor == Skill.JUMP || motor == Skill.SPRINT_JUMP))
                jumpLaunch = new com.wavy.andynative.planner.VoxelRoutePlanner.JumpLaunch(feet, yaw, sprint);
            if (jumpLaunch != null) {
                yaw = jumpLaunch.yaw();
                sprint = jumpLaunch.sprint();
                moving = true;
            }
            double swimY = motor == Skill.SWIM ? Math.clamp((goal.y - feet.y) * 2, -1, 1) : 0;
            launched |= jump;
            Vec3d before = pose.feet();
            var step = physics.tick(pose, new GhostPhysics.Input(yaw, moving && !backward, sprint, jump, sneak, moving && backward, swimY), edits);
            age++;
            simulatedTicks++;
            if (step.unsafe()) { failed = finished = true; return; }
            pose = step.state();
            contacts = step.contacts();
            if (!pose.feet().equals(path.isEmpty() ? parent.pose().feet() : path.getLast())) path.add(pose.feet());

            if (atGoal(pose, edits) && (!tower || placed)) { finished = true; return; }
            if (tower || motor.jump()) {
                finished = launched && pose.grounded() || age >= choice.ticks();
            } else if (motor == Skill.GATHER_SCAFFOLD) {
                scaffold += cuts.size();
                for (BlockPos pos : cuts) actions.add(new Action("collect_dirt", pos, parent.ticks() + work + age));
                finished = true;
            } else if (motor == Skill.DIG_UP || motor == Skill.PLACE) {
                finished = true;
            } else if (motor == Skill.ALIGN || motor == Skill.BRIDGE || motor == Skill.SLOW_BRIDGE) {
                finished = near && pose.velocity().horizontalLengthSquared() <= .0009 || age >= choice.ticks();
            } else if (motor == Skill.SWIM) {
                finished = age >= choice.ticks() || age > 2 && pose.grounded() && !physics.inWater(pose.feet(), edits)
                    && physics.inWater(parent.pose().feet(), edits);
            } else {
                boolean obstructed = !contacts.isEmpty()
                    && (choice.steerToGoal() || horizontalDistance(before, pose.feet()) < .025);
                boolean runwayEnds = (motor == Skill.RUN || motor == Skill.SPRINT) && aligned && distance > 1.2
                    && physics.levelRunway(pose.feet(), DiffuserMotorPolicy.direction(yaw), .9, edits) < .85;
                finished = pose.grounded() && (obstructed || runwayEnds || waypoint != null && near || age >= choice.ticks())
                    || age >= choice.ticks() + 14;
            }
            if (finished && (tower && (!placed || !pose.grounded()) || motor.jump() && !pose.grounded()))
                failed = true;
        }

        private void prepareContactDig() {
            for (var contact : parent.contacts()) {
                var pos = contact.pos();
                int ticks = physics.cell(pos, edits).breakTicks();
                if (ticks > 0 && ticks <= 100 && physics.canReach(pose.feet().add(0, physics.body.eyeHeight(), 0), pos, edits)) {
                    prepareCuts(List.of(pos));
                    return;
                }
            }
            failed = finished = true;
        }

        private void prepareCuts(List<BlockPos> blocks) {
            if (!pose.grounded()) { failed = finished = true; return; }
            var eye = pose.feet().add(0, physics.body.eyeHeight(), 0);
            var pending = new ArrayList<>(blocks);
            while (!pending.isEmpty()) {
                var next = pending.stream().filter(pos -> physics.canReach(eye, pos, edits)).findFirst().orElse(null);
                if (next == null) { failed = finished = true; edits = parent.edits(); actions.clear(); return; }
                int cost = physics.cell(next, edits).breakTicks();
                if (cost <= 0 || cost > 100) { failed = finished = true; edits = parent.edits(); actions.clear(); return; }
                work += cost;
                edits = edit(next, GhostPhysics.AIR);
                actions.add(new Action("break", next, parent.ticks() + work));
                pending.remove(next);
            }
            cuts = blocks;
        }

        private void prepareTower() {
            BlockPos cell = BlockPos.ofFloored(pose.feet());
            double halfWidth = physics.body.width() / 2;
            double x = pose.feet().x - cell.getX(), z = pose.feet().z - cell.getZ();
            if (!pose.grounded() || pose.velocity().horizontalLengthSquared() > .0009
                || x <= halfWidth || x >= 1 - halfWidth || z <= halfWidth || z >= 1 - halfWidth
                || Math.abs(pose.feet().y - cell.getY()) > .01
                || !physics.cell(cell, edits).replaceable()
                || !physics.clear(physics.box(pose.feet()).stretch(0, 1.15, 0), edits)) {
                failed = finished = true;
                return;
            }
            towerCell = cell;
            work += 4;
        }

        private Map<BlockPos, GhostPhysics.Cell> edit(BlockPos pos, GhostPhysics.Cell value) {
            var map = new HashMap<>(edits);
            map.put(pos, value);
            return Map.copyOf(map);
        }

        Branch snapshot() {
            double away = Math.max(0, remaining(pose.feet()) - remaining(parent.pose().feet()));
            double below = Math.max(0, goal.y - pose.feet().y - .75);
            double priorBelow = Math.max(0, goal.y - parent.pose().feet().y - .75);
            double unwantedDescent = Math.max(0, below - priorBelow) * .6;
            double cost = parent.cost() + (age + work) / 20.0 + .45 * away + unwantedDescent
                + (placed ? .5 : 0) + .35 * cuts.size();
            var values = new java.util.LinkedHashMap<>(activation);
            values.put("OFFDIRECTION", Math.min(1, away));
            values.put("SWITCHMOTOR", parent.skill() != null && choice.skill() != parent.skill() ? 1.0 : 0.0);
            values.put("DIGSIDE", choice.skill() == Skill.TUNNEL ? 1.0 : 0.0);
            values.put("TUNNELING", cuts.size() > 1 || choice.skill() == Skill.TUNNEL && parent.skill() == Skill.TUNNEL ? 1.0 : 0.0);
            values.put("BRIDGE", placed && !choice.skill().tower() ? 1.0 : 0.0);
            return new Branch(id, parent, pose, edits, scaffold, parent.ticks() + age + work,
                cost, choice.skill(), List.copyOf(path), contacts, choice.cue(), choice.yaw(),
                Map.copyOf(values), availableMotors, List.copyOf(actions), jumpLaunch);
        }

        Branch result() {
            if (failed || path.isEmpty() && contacts.isEmpty() && edits.equals(parent.edits())) return null;
            return snapshot();
        }
    }

    private boolean atGoal(GhostPhysics.State pose, Map<BlockPos, GhostPhysics.Cell> edits) {
        return (pose.grounded() || physics.inWater(pose.feet(), edits)) && horizontalDistance(pose.feet(), goal) <= ARRIVAL_RADIUS
            && Math.abs(pose.feet().y - goal.y) <= Y_TOLERANCE && pose.velocity().horizontalLengthSquared() <= .01;
    }

    private boolean arrived(Branch b) {
        return atGoal(b.pose(), b.edits()) && (physics.usable(b.pose().feet(), b.edits())
            || physics.inWater(b.pose().feet(), b.edits()));
    }

    private Map<String, Double> activation(Branch branch, Map<String, Double> observed) {
        var values = new java.util.LinkedHashMap<>(observed);
        Vec3d feet = branch.pose().feet();
        double height = goal.y - feet.y;
        boolean aligned = physics.shaftAligned(feet, BlockPos.ofFloored(feet));
        double close = 1.0 / (1.0 + remaining(feet));
        values.put("CLOSE", close);
        values.put("OFF", 1 - close);
        values.put("GOINGUP", Math.clamp(height, 0, 1));
        values.put("UPHILL", branch.parent() == null ? 0.0 : Math.clamp(feet.y - branch.parent().pose().feet().y, 0, 1));
        values.put("DOWNHILL", branch.parent() == null ? 0.0 : Math.clamp(branch.parent().pose().feet().y - feet.y, 0, 1));
        values.put("DIGDOWN", height < -.65 && horizontalDistance(feet, goal) < 1.35 ? Math.min(1, -height) : 0.0);
        values.put("IS_ALIGNED", aligned ? 1.0 : 0.0);
        values.put("WATER", Math.max(values.getOrDefault("WATER", 0.0), physics.inWater(feet, branch.edits()) ? 1 : 0));
        return Map.copyOf(values);
    }

    private double remaining(Vec3d feet) {
        double height = goal.y - feet.y;
        if (shaftEntry != null && height < 0) {
            double horizontal = horizontalDistance(feet, shaftEntry);
            double depth = Math.max(-height, horizontal < .72 ? 0 : shaftEntry.y - goal.y);
            return .62 * horizontal + 1.36 * depth;
        }
        double vertical = height >= 0 ? height * DiffuserMotorPolicy.ASCENT_WEIGHT
            : -height * DiffuserMotorPolicy.DESCENT_WEIGHT;
        return Math.max(DiffuserMotorPolicy.DISTANCE_WEIGHT, tunnelDistanceWeight) * horizontalDistance(feet, goal) + vertical;
    }

    static double bearing(Vec3d from, Vec3d to, double fallback) {
        return horizontalDistance(from, to) < 1e-6 ? fallback
            : Math.toDegrees(Math.atan2(from.x - to.x, to.z - from.z));
    }

    private static double horizontalDistance(Vec3d a, Vec3d b) {
        return Math.hypot(a.x - b.x, a.z - b.z);
    }

    static double wrap(double degrees) {
        return degrees - 360 * Math.floor((degrees + 180) / 360);
    }

    boolean running() { return status.equals("growing"); }
    String status() { return status; }
    Vec3d goal() { return goal; }
    Branch best() { return best; }
    Branch explorer() {
        return rollout == null ? best : rollout.snapshot();
    }
    Branch lastExplored() { return lastExplored == null ? root : lastExplored; }
    String lastDecision() { return lastDecision; }
    Branch winner() { return winner; }
    int proposed() { return proposals; }
    int simulatedTicks() { return simulatedTicks; }
    Map<String, Integer> attemptedSkills() { return Map.copyOf(attemptedSkills); }
    List<Branch> alternatives() {
        return frontier.stream().sorted(frontier.comparator()).limit(6).map(e -> e.parent).toList();
    }
}
