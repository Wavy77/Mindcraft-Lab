package com.wavy.andynative.diffuser;

import com.wavy.andynative.diffuser.DiffuserSearch.Skill;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;

/** Terrain affinities suggest motor intervals. Simulated motion determines which intervals work. */
final class DiffuserMotorPolicy {
    static final double DISTANCE_WEIGHT = .38;
    static final double ASCENT_WEIGHT = 1.17;
    static final double DESCENT_WEIGHT = .65;

    record Choice(Skill skill, double yaw, boolean steerToGoal, int ticks, double penalty, String cue,
                  Vec3d waypoint, BlockPos placement, List<BlockPos> breaks) {
        Choice(Skill skill, double yaw, boolean steerToGoal, int ticks, double penalty, String cue) {
            this(skill, yaw, steerToGoal, ticks, penalty, cue, null, null, List.of());
        }
    }

    private DiffuserMotorPolicy() {}

    static List<Choice> choices(GhostPhysics physics, DiffuserSearch.Branch branch, Vec3d goal,
                                Map<String, Double> concepts, Vec3d foothold, boolean tunnelBetweenPockets, Vec3d caveExit) {
        var feet = branch.pose().feet();
        double yaw = DiffuserSearch.bearing(feet, goal, branch.pose().yaw());
        double horizontal = Math.hypot(goal.x - feet.x, goal.z - feet.z);
        double height = goal.y - feet.y;
        var ahead = direction(yaw);
        var edits = branch.edits();
        var options = new ArrayList<Choice>();

        boolean contact = !branch.contacts().isEmpty();
        double clear = physics.levelRunway(feet, ahead, Math.min(2, horizontal), edits);
        boolean runway = clear > 0 && clear >= Math.min(1.8, horizontal) - .01 && branch.pose().grounded();
        var direct = runway ? feet : physics.supportedAhead(feet, ahead, Math.min(2.7, horizontal), edits);
        var cell = BlockPos.ofFloored(feet);
        var center = Vec3d.ofBottomCenter(cell);
        boolean grounded = branch.pose().grounded();
        boolean column = grounded && Math.abs(feet.y - cell.getY()) < .015;
        boolean centered = column && physics.shaftAligned(feet, cell);
        double cave = concepts.getOrDefault("CAVE", 0.0);
        double surface = concepts.getOrDefault("SURFACE", 0.0);
        double climbBias = .35 * surface - 1.15 * cave;
        double columnDistance = Math.hypot(goal.x - center.x, goal.z - center.z);
        boolean atExitColumn = caveExit != null && center.x == caveExit.x && center.z == caveExit.z && feet.y < caveExit.y - .65;
        double ascent = atExitColumn ? caveExit.y - feet.y : height;
        if (atExitColumn) climbBias -= .7;
        boolean ascend = branch.scaffold() >= Math.max(1, Math.ceil(ascent - 1.05))
            && (atExitColumn || concepts.getOrDefault("GOINGUP", 0.0) > .65 && horizontal < (contact ? 3.5 : 1.6));
        boolean descend = concepts.getOrDefault("DIGDOWN", 0.0) > .65;
        boolean stopped = branch.pose().velocity().horizontalLengthSquared() <= .0009;
        boolean water = physics.inWater(feet, edits);
        double open = concepts.getOrDefault("OPEN", 0.0);
        double off = concepts.getOrDefault("OFF", 0.0);
        double uncertainty = concepts.getOrDefault("UNCERTAINTY", 0.0);

        if (water) {
            options.add(new Choice(Skill.SWIM, yaw, true, 26, 0, "WATER and goal bearing"));
            for (double offset : new double[]{-48, 48, -94, 94, 180})
                options.add(new Choice(Skill.SWIM, yaw + offset, false, 18, .36, "look for an exit from water"));
            return List.copyOf(options);
        }
        if (foothold != null && foothold.subtract(feet).horizontalLength() > .22) {
            double bearing = DiffuserSearch.bearing(feet, foothold, yaw);
            var grade = physics.supportedAhead(feet, direction(bearing), Math.min(1.5, foothold.subtract(feet).horizontalLength()), edits);
            if (!grade.equals(feet))
                options.add(new Choice(Skill.WALK, bearing, false, 20, -.92,
                    height < -1.1 ? "DOWNHILL around the steep edge" : "follow supported ground around the gap", foothold, null, List.of()));
            else if (jumpLanding(physics, branch, direction(bearing), false) == Skill.JUMP)
                options.add(new Choice(Skill.JUMP, bearing, false, 24, -.48,
                    "jump to the next foothold above the descent"));
        }
        if (grounded && !runway && physics.inWater(feet.add(ahead.multiply(.7)).add(0, -.45, 0), edits))
            options.add(new Choice(Skill.SWIM, yaw, true, 26, .18, "enter observed water"));

        if (column && (ascend || descend) && (!centered || !stopped) && physics.usable(center, edits))
            options.add(new Choice(Skill.ALIGN, DiffuserSearch.bearing(feet, center, branch.pose().yaw()), false,
                25, descend && columnDistance < .65 ? -.82 : ascend ? .03 + climbBias : .03,
                "center and stop for a vertical motor", center, null, List.of()));

        if (centered && stopped && ascend) {
            Box rise = physics.box(feet).stretch(0, 1.26, 0);
            var overhead = physics.obstructions(rise, edits);
            if (overhead.isEmpty() && physics.cell(cell, edits).replaceable()) {
                Skill skill = branch.skill() == Skill.MINE_UP || branch.skill() == Skill.DIG_UP ? Skill.TOWER_BLOCK
                    : (branch.skill() == Skill.TOWER_UP || branch.skill() == Skill.ADAPTIVE_TOWER_UP) && horizontal < .75 ? Skill.ADAPTIVE_TOWER_UP : Skill.TOWER_UP;
                options.add(new Choice(skill, branch.pose().yaw(), false, 26, .08 + climbBias, "GOINGUP and scaffold in a clear column"));
            } else if (canBreak(physics, branch, overhead)) {
                if (branch.scaffold() >= Math.ceil(ascent - .2))
                    options.add(new Choice(Skill.MINE_UP, branch.pose().yaw(), false, 26, .12 + climbBias,
                        "GOINGUP meets a reachable ceiling", null, cell, overhead));
                options.add(new Choice(Skill.DIG_UP, branch.pose().yaw(), false, 8, .35 + climbBias,
                    "open vertical clearance before ascent", null, null, overhead));
            }
        }
        if (centered && stopped && descend && canBreak(physics, branch, List.of(cell.down()))) {
            var after = new java.util.HashMap<>(edits);
            after.put(cell.down(), GhostPhysics.AIR);
            double floor = physics.floorHeight(feet, 0, 3.05, after);
            if (Double.isFinite(floor) && floor < feet.y - .5 && floor >= goal.y - .15)
                options.add(new Choice(Skill.DIG_DOWN, branch.pose().yaw(), false, 23, columnDistance < .65 ? -1.30 : .55 - .2 * cave,
                    "DIGDOWN with clear landing below the mined support", null, null, List.of(cell.down())));
        }

        if (grounded && height > 1.3 && horizontal < 7 && branch.scaffold() < Math.ceil(height - .2)) {
            Vec3d eye = feet.add(0, physics.body.eyeHeight(), 0);
            var supplies = new ArrayList<BlockPos>();
            for (Direction direction : Direction.Type.HORIZONTAL) {
                var dirt = cell.down().offset(direction);
                var ground = physics.cell(dirt, edits);
                if (!ground.dropsScaffold() || !breakable(physics, dirt, edits)
                    || Vec3d.ofCenter(dirt).squaredDistanceTo(feet) > 1.48
                    || !physics.canReach(eye, dirt, edits)) continue;
                var dug = new java.util.HashMap<>(edits);
                dug.put(dirt, GhostPhysics.AIR);
                if (!physics.usable(feet, dug)) continue;
                supplies.add(dirt);
            }
            supplies.sort(Comparator.comparingDouble(pos -> Vec3d.ofCenter(pos).dotProduct(ahead)
                + .04 * physics.cell(pos, edits).breakTicks()));
            int needed = (int) Math.max(0, Math.ceil(height - .2) - branch.scaffold());
            var collected = new ArrayList<BlockPos>();
            var after = new java.util.HashMap<>(edits);
            for (var block : supplies) {
                if (collected.size() >= needed || !physics.canReach(eye, block, after)) continue;
                after.put(block, GhostPhysics.AIR);
                if (physics.usable(feet, after)) collected.add(block);
                else after.remove(block);
            }
            if (!collected.isEmpty())
                options.add(new Choice(Skill.GATHER_SCAFFOLD, yaw, false, 1, .18,
                    "collect reachable dirt before committing to the ascent", null, null, List.copyOf(collected)));
        }

        boolean atVerticalColumn = centered && horizontal < .69 && (ascend || descend);
        if (runway && horizontal >= 2) {
            double groundBias = .13 * cave + .06 * uncertainty - off * .08 * Math.max(open, surface);
            if (horizontal >= 6.2 && physics.sprintJumpRunway(feet, ahead, 5, edits))
                options.add(new Choice(Skill.RUN, yaw, true, 30, groundBias + .4 * cave - .07 - .11 * Math.max(open, surface),
                    "clear takeoff, full headroom and supported sprint-jump runway"));
            options.add(new Choice(Skill.SPRINT, yaw, true, 32, groundBias + .02, "clear level runway without a hop"));
        } else if (!atVerticalColumn && (!contact || clear >= .9))
            options.add(new Choice(Skill.WALK, yaw, true, 12, gradeBias(feet, direct, goal),
                direct.y < feet.y - .2 ? "follow supported downhill terrain" : "approach terrain change or settle"));

        if (branch.pose().grounded() && (contact || !runway) && horizontal >= .35) {
            double heading = contact ? branch.pose().yaw() : yaw;
            Vec3d jumpDirection = direction(heading);
            Skill jump = jumpLanding(physics, branch, jumpDirection, contact);
            if (jump != null)
                options.add(new Choice(jump, heading, false, 24, jump == Skill.SPRINT_JUMP ? -.42 : -.16, "supported landing across terrain change"));
        }

        // A short approach can put the ghost on the takeoff lip without walking into the gap.
        if (grounded && !runway && horizontal > 1.25 && clear > .4) {
            var takeoff = feet.add(ahead.multiply(clear - .22));
            if (physics.usable(takeoff, edits)
                && jumpLanding(physics, takeoff, edits, ahead, false) == Skill.SPRINT_JUMP)
                options.add(new Choice(Skill.WALK, yaw, false, 16, -.28,
                    "approach the supported sprint-jump takeoff", takeoff, null, List.of()));
        }

        // Test both sides of an obstruction. Open-ground turns are still available
        // if the direct branch subsequently stalls, at a lower search priority.
        for (double offset : new double[]{-42, 42, -90, 90, -145, 145}) {
            double heading = yaw + offset;
            Vec3d detourDirection = direction(heading);
            double room = physics.levelRunway(feet, detourDirection, contact ? 5.4 : 1.5, edits);
            Vec3d grade = runway ? feet : physics.supportedAhead(feet, detourDirection, 2.7, edits);
            if (!runway && grounded && room < 1.0) {
                Skill jump = jumpLanding(physics, branch, detourDirection, false);
                if (jump == Skill.JUMP)
                    options.add(new Choice(jump, heading, false, 24, .33 + Math.abs(offset) / 600,
                        "turn to a reachable raised landing"));
            }
            if (room < .3 && grade.equals(feet)) continue;
            double bypass = contact ? bypassDistance(physics, feet, detourDirection, room, goal, branch) : 0;
            double penalty = (runway ? 1.2 : .28) + .25 * Math.max(0, 1.5 - room) + Math.abs(offset) / 360;
            if (bypass > 0) penalty = .16 + .035 * bypass;
            penalty += gradeBias(feet, grade, goal);
            int ticks = bypass > 0 ? Math.min(36, (int) Math.ceil(bypass / .20 + Math.abs(offset) / 24 + 2)) : 14;
            options.add(new Choice(Skill.WALK, heading, false, ticks, penalty,
                bypass > 0 ? "clear bypass around contact"
                    : grade.y < feet.y - .2 ? "steer toward supported descent"
                    : contact || !runway ? "detour along support" : "alternate heading"));
        }
        if (contact && branch.contacts().stream().anyMatch(c -> breakable(physics, c.pos(), edits)))
            options.add(new Choice(Skill.TUNNEL, branch.pose().yaw(), false, 12, .85 + cave * Math.clamp(height * .22, -.25, .65), "DIGSIDE at breakable contact"));
        if (tunnelBetweenPockets && column && !runway && horizontal > .6) {
            for (Direction heading : Direction.Type.HORIZONTAL) {
                var next = Vec3d.ofBottomCenter(cell.offset(heading));
                if (next.subtract(goal).horizontalLength() >= center.subtract(goal).horizontalLength() - .08) continue;
                var cuts = physics.obstructions(physics.box(next), edits);
                if (!canBreak(physics, branch, cuts)) continue;
                var cleared = new java.util.HashMap<>(edits);
                cuts.forEach(pos -> cleared.put(pos, GhostPhysics.AIR));
                if (physics.usable(next, cleared))
                    options.add(new Choice(Skill.TUNNEL, DiffuserSearch.bearing(feet, next, yaw), false, 16, -.42,
                        "open the next supported section toward the underground target", next, null, cuts));
            }
        }
        if (column && horizontal > .65 && (!runway || contact || descend)) {
            Direction cardinal = cardinal(ahead);
            var beside = cell.offset(cardinal);
            var next = Vec3d.ofBottomCenter(beside);
            double cardinalYaw = DiffuserSearch.bearing(center, next, yaw);
            if (branch.scaffold() > 0 && physics.cell(beside.down(), edits).replaceable()
                && !physics.cell(beside.down(), edits).water() && physics.clear(physics.box(next), edits)
                && physics.placeAgainst(beside.down(), cell.down(), feet, edits)) {
                var places = new java.util.HashMap<>(edits);
                places.put(beside.down(), GhostPhysics.SUPPORT);
                if (physics.usable(next, places)) {
                    options.add(new Choice(Skill.SLOW_BRIDGE, cardinalYaw, false, 38, .55,
                        "BRIDGE across missing support", next, beside.down(), List.of()));
                    options.add(new Choice(Skill.BRIDGE, cardinalYaw + 180, false, 43, .8,
                        "BRIDGE with backward sneaking placement", next, beside.down(), List.of()));
                    options.add(new Choice(Skill.PLACE, cardinalYaw, false, 8, 1.3,
                        "place reachable support before walking", null, beside.down(), List.of()));
                }
            }
            if (Math.abs(height) >= .85 && centered && stopped) {
                int dy = height > 0 ? 1 : -1;
                var stairs = beside.add(0, dy, 0);
                var landing = Vec3d.ofBottomCenter(stairs);
                var blockers = physics.obstructions(physics.box(next).stretch(0, dy > 0 ? 1.2 : -1, 0), edits);
                var cuts = blockers.stream().filter(pos -> !pos.equals(stairs.down())).toList();
                if (!cuts.isEmpty() && canBreak(physics, branch, cuts)) {
                    var cleared = new java.util.HashMap<>(edits);
                    cuts.forEach(pos -> cleared.put(pos, GhostPhysics.AIR));
                    if (physics.usable(landing, cleared))
                        options.add(new Choice(dy > 0 ? Skill.DIG_STAIR_UP : Skill.DIG_STAIR_DOWN, cardinalYaw, false, 29, dy < 0 && columnDistance < 1.6 ? -.28 : .12,
                            "excavate a supported stair toward the goal", landing, null, cuts));
                }
            }
        }

        return options.stream().sorted(Comparator.comparingDouble(Choice::penalty)).toList();
    }

    private static double bypassDistance(GhostPhysics physics, Vec3d start, Vec3d heading, double room,
                                         Vec3d goal, DiffuserSearch.Branch branch) {
        for (double distance = .9; distance <= room; distance += .45) {
            Vec3d feet = start.add(heading.multiply(distance));
            Vec3d toward = goal.subtract(feet).multiply(1, 0, 1).normalize();
            double probe = Math.min(2.4, Math.hypot(goal.x - feet.x, goal.z - feet.z));
            if (probe > .35 && physics.levelRunway(feet, toward, probe, branch.edits()) >= probe - .01)
                return distance;
        }
        return 0;
    }

    private static double gradeBias(Vec3d from, Vec3d to, Vec3d goal) {
        double progress = Math.abs(goal.y - from.y) - Math.abs(goal.y - to.y);
        return Math.clamp(-.34 * progress, -.76, .34);
    }

    private static boolean breakable(GhostPhysics physics, BlockPos pos, Map<BlockPos, GhostPhysics.Cell> edits) {
        int ticks = physics.cell(pos, edits).breakTicks();
        return ticks > 0 && ticks <= 100;
    }

    private static boolean canBreak(GhostPhysics physics, DiffuserSearch.Branch branch, List<BlockPos> blocks) {
        return !blocks.isEmpty() && blocks.stream().allMatch(pos -> breakable(physics, pos, branch.edits()));
    }

    private static Direction cardinal(Vec3d ahead) {
        if (Math.abs(ahead.x) > Math.abs(ahead.z)) return ahead.x > 0 ? Direction.EAST : Direction.WEST;
        return ahead.z > 0 ? Direction.SOUTH : Direction.NORTH;
    }

    private static Skill jumpLanding(GhostPhysics physics, DiffuserSearch.Branch branch, Vec3d heading, boolean contact) {
        return jumpLanding(physics, branch.pose().feet(), branch.edits(), heading, contact);
    }

    private static Skill jumpLanding(GhostPhysics physics, Vec3d start, Map<BlockPos, GhostPhysics.Cell> edits,
                                     Vec3d heading, boolean contact) {
        // Cheap terrain cue only. The full arc still has to clear the ceiling and land under physics.
        if (!physics.clear(physics.box(start).stretch(0, .35, 0), edits)) return null;
        double rise = Math.min(1.25, physics.body.jumpStrength() * physics.body.jumpStrength()
            / Math.max(.04, 2 * physics.body.gravity()) + .15);
        boolean gap = false;
        for (double distance : new double[]{.55, .9, 1.3, 1.8, 2.35, 2.9, 3.2}) {
            Vec3d feet = start.add(heading.multiply(distance));
            double landing = physics.floorHeight(feet, rise, 2.5, edits);
            if (landing > start.y + physics.body.stepHeight()) return Skill.JUMP;
            if (!contact && gap && landing >= start.y - .6) return Skill.SPRINT_JUMP;
            if (!contact && landing < start.y - .6 && physics.clear(physics.box(feet), edits)) gap = true;
        }
        return null;
    }

    static Vec3d direction(double yaw) {
        double radians = Math.toRadians(yaw);
        return new Vec3d(-Math.sin(radians), 0, Math.cos(radians));
    }
}
