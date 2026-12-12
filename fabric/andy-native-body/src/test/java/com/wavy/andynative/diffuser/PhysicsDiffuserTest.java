package com.wavy.andynative.diffuser;

import static org.junit.jupiter.api.Assertions.*;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.util.shape.VoxelShapes;
import org.junit.jupiter.api.Test;

final class PhysicsDiffuserTest {
    private static final GhostPhysics.Body BODY = new GhostPhysics.Body(.6, 1.8, 1.62, .1, .42, .08, .6);
    private static final GhostPhysics.Cell SOLID = GhostPhysics.SUPPORT;
    private static final GhostPhysics.Cell BREAKABLE = new GhostPhysics.Cell(VoxelShapes.fullCube(), .6, 1, 1, true, 8, false);

    private static GhostPhysics scene(Map<BlockPos, GhostPhysics.Cell> blocks) {
        return new GhostPhysics(pos -> blocks.getOrDefault(pos, pos.getY() < 0 ? SOLID : GhostPhysics.AIR), BODY);
    }

    private static GhostPhysics.State player(double x, double z, float yaw) {
        return new GhostPhysics.State(new Vec3d(x, 0, z), Vec3d.ZERO, yaw, true, 0);
    }

    @Test void keepsFractionalMotionAndVelocityAcrossATurn() {
        var physics = scene(Map.of());
        var initial = player(.31, .73, -31);
        var first = physics.tick(initial, new GhostPhysics.Input(-31, true, false, false), Map.of()).state();
        assertEquals(.31 + .098 * Math.sin(Math.toRadians(31)), first.feet().x, 1e-6);
        assertEquals(.73 + .098 * Math.cos(Math.toRadians(31)), first.feet().z, 1e-6);
        var second = physics.tick(first, new GhostPhysics.Input(-90, true, false, false), Map.of()).state();
        assertTrue(second.feet().z > first.feet().z, "momentum persists across the turn");
        assertTrue(second.feet().x > first.feet().x);
        assertTrue(second.grounded());
    }

    @Test void fullPlayerHeightHitsHeadroomAndReportsRealContact() {
        var physics = scene(Map.of(new BlockPos(1, 1, 0), BREAKABLE));
        var pose = player(.5, .5, -90);
        GhostPhysics.Step result = null;
        for (int i = 0; i < 12; i++) {
            result = physics.tick(pose, new GhostPhysics.Input(-90, true, false, false), Map.of());
            pose = result.state();
            assertFalse(result.unsafe());
        }
        assertEquals(.7, pose.feet().x, 1e-7);
        assertNotNull(result);
        assertEquals(List.of(new BlockPos(1, 1, 0)), result.contacts().stream().map(GhostPhysics.Contact::pos).toList());
    }

    @Test void jumpHasAnArcAndLandsOnTheBlock() {
        var physics = scene(Map.of(new BlockPos(1, 0, 0), SOLID));
        var pose = player(.53, .5, -90);
        var heights = new ArrayList<Double>();
        for (int i = 0; i < 16; i++) {
            var step = physics.tick(pose, new GhostPhysics.Input(-90, i < 10, false, i == 0), Map.of());
            pose = step.state();
            assertFalse(step.unsafe());
            heights.add(pose.feet().y);
        }
        assertEquals(.42, heights.getFirst(), 1e-7);
        assertTrue(heights.stream().mapToDouble(y -> y).max().orElseThrow() > 1.2);
        assertEquals(1, pose.feet().y, 1e-7);
        assertTrue(pose.grounded());
    }

    @Test void lowerSlabUsesAutomaticStepAndJumpHitsTheCeiling() {
        var slab = new GhostPhysics.Cell(VoxelShapes.cuboid(0, 0, 0, 1, .5, 1), .6, 1, 1, true, -1, false);
        var physics = scene(Map.of(new BlockPos(1, 0, 0), slab, new BlockPos(0, 2, 0), SOLID));
        var initial = player(.5, .5, -90);
        var jump = physics.tick(initial, new GhostPhysics.Input(-90, false, false, true), Map.of());
        assertEquals(.2, jump.state().feet().y, 1e-7);
        assertTrue(jump.state().velocity().y < 0);

        var open = scene(Map.of(new BlockPos(1, 0, 0), slab));
        var pose = initial;
        for (int i = 0; i < 5; i++)
            pose = open.tick(pose, new GhostPhysics.Input(-90, true, false, false), Map.of()).state();
        assertTrue(pose.feet().x > 1);
        assertEquals(.5, pose.feet().y, 1e-7);
    }

    @Test void previewSearchReachesOffGridTargetAndKeepsTrajectorySamples() {
        var search = search(scene(Map.of()), player(.31, .73, -20), new Vec3d(5.22, 0, 3.29), 0);
        assertEquals("preview", search.status());
        assertNotNull(search.winner());
        assertTrue(search.winner().pose().feet().distanceTo(search.goal()) <= .32);
        assertTrue(route(search).stream().anyMatch(b -> b.path().size() > 3));
        assertTrue(search.winner().edits().isEmpty());
        int proposals = search.proposed();
        search.advance(Long.MAX_VALUE);
        assertEquals(proposals, search.proposed(), "first success ends the search");
    }

    @Test void clearGroundKeepsGrowingTheDirectRunAcrossHeadings() {
        var initial = player(2.8387632380259036, -11.624751949132573, -63.488552f);
        var targets = List.of(new Vec3d(27, 0, -19), new Vec3d(-20, 0, -4),
            new Vec3d(initial.feet().x, 0, -53.2));
        for (var goal : targets) {
            var search = search(scene(Map.of()), initial, goal, 0);
            assertEquals("preview", search.status(), goal.toString());
            assertTrue(search.proposed() <= 5, search.attemptedSkills().toString());
            assertTrue(search.attemptedSkills().containsKey("RUN"), search.attemptedSkills().toString());
            assertTrue(search.attemptedSkills().keySet().stream().allMatch(List.of("RUN","SPRINT","WALK")::contains));
            assertTrue(route(search).stream().flatMap(b -> b.path().stream()).anyMatch(point -> point.y > .8));
            var line = goal.subtract(initial.feet());
            for (var b : route(search)) for (var point : b.path()) {
                assertTrue(point.subtract(initial.feet()).multiply(1, 0, 1).crossProduct(line).length() / line.length() < .001);
            }
        }
    }

    @Test void detoursAroundAnUnjumpableWallWithoutSearchingJumpArcs() {
        var blocks = new HashMap<BlockPos, GhostPhysics.Cell>();
        for (int y = 0; y < 3; y++) for (int z = -3; z <= 3; z++)
            blocks.put(new BlockPos(7, y, z), SOLID);
        var search = search(scene(blocks), player(.5, .5, -90), new Vec3d(18.5, 0, .5), 0);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertTrue(search.proposed() <= 45, search.attemptedSkills().toString());
        assertFalse(search.attemptedSkills().containsKey("JUMP"), search.attemptedSkills().toString());
        assertTrue(search.winner().edits().isEmpty());
    }

    @Test void jumpsAcrossAShortStepAndRunsOnTheOtherSide() {
        var blocks = new HashMap<BlockPos, GhostPhysics.Cell>();
        for (int x = 5; x <= 6; x++) for (int z = -1; z <= 1; z++)
            blocks.put(new BlockPos(x, 0, z), SOLID);
        var search = search(scene(blocks), player(.5, .5, -90), new Vec3d(12.5, 0, .5), 0);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertTrue(route(search).stream().anyMatch(b -> b.skill() == DiffuserSearch.Skill.JUMP));
        assertTrue(route(search).stream().flatMap(b -> b.path().stream()) .allMatch(p -> Math.abs(p.z - .5) < .7),
            () -> route(search).stream().map(b -> b.skill() + " " + b.pose().feet()).toList().toString());
        assertTrue(search.winner().edits().isEmpty());
    }

    @Test void contactCanLeadToJumpWithoutExcavation() {
        var physics = scene(Map.of(new BlockPos(1, 0, 0), SOLID, new BlockPos(2, 0, 0), SOLID));
        var search = search(physics, player(.53, .5, -90), new Vec3d(1.65, 1, .5), 0);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertTrue(route(search).stream().anyMatch(b -> b.skill() == DiffuserSearch.Skill.JUMP));
        assertTrue(search.winner().edits().isEmpty());
    }

    @Test void resourceJumpPreservesLaunchAndRechecksTheSameArc() {
        var physics = scene(Map.of(new BlockPos(1, 0, 0), SOLID, new BlockPos(2, 0, 0), SOLID));
        var search = search(physics, player(.53, .5, -90), new Vec3d(2.4, 1, .5), 0);
        assertEquals("preview", search.status());
        var branch = route(search).stream().filter(b -> b.skill() == DiffuserSearch.Skill.JUMP).findFirst().orElseThrow();
        var step = ResourceDiffuser.translate(search.winner()).stream()
            .filter(candidate -> candidate.motion() != null && candidate.motion().launch() != null).findFirst().orElseThrow();
        assertEquals(branch.jumpLaunch(), step.motion().launch());
        var grounded = player(branch.jumpLaunch().takeoff().x, branch.jumpLaunch().takeoff().z, branch.jumpLaunch().yaw());
        assertNotNull(ResourceDiffuser.launchFor(physics, grounded, step.position(), step.motion().launch()));
        var blocked = scene(Map.of(new BlockPos(0, 2, 0), SOLID, new BlockPos(1, 0, 0), SOLID));
        assertNull(ResourceDiffuser.launchFor(blocked, grounded, step.position(), step.motion().launch()));
    }

    @Test void towerPlacesOnlyInItsBranchAndConsumesOneMaterial() {
        var physics = scene(Map.of());
        var search = search(physics, player(.5, .5, 0), new Vec3d(.5, 1, .5), 1);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertEquals(DiffuserSearch.Skill.TOWER_UP, search.winner().skill());
        assertEquals(0, search.winner().scaffold());
        assertEquals(SOLID, search.winner().edits().get(BlockPos.ORIGIN));
        assertEquals(GhostPhysics.AIR, physics.cell(BlockPos.ORIGIN, Map.of()));
        assertTrue(search.winner().path().stream().anyMatch(p -> p.y > 1.2));
    }

    @Test void tunnelClearsOnlyReachableContactBlocksInItsBranch() {
        var high = new BlockPos(1, 1, 0);
        var low = new BlockPos(1, 0, 0);
        var physics = new GhostPhysics(pos -> {
            if (pos.equals(high) || pos.equals(low)) return BREAKABLE;
            return pos.getY() < 0 || pos.getY() >= 2 || pos.getZ() != 0 ? SOLID : GhostPhysics.AIR;
        }, BODY);
        var search = search(physics, player(.5, .5, -90), new Vec3d(2.4, 0, .5), 0);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertTrue(route(search).stream().anyMatch(b -> b.skill() == DiffuserSearch.Skill.TUNNEL));
        assertEquals(Map.of(low, GhostPhysics.AIR, high, GhostPhysics.AIR), search.winner().edits());
        assertEquals(BREAKABLE, physics.cell(low, Map.of()));
    }

    @Test void reachesAContactFaceWithTheLivePlayersFloatWidth() {
        var body = new GhostPhysics.Body((double) .6f, (double) 1.8f, (double) 1.62f, .1, .42, .08, .6);
        var low = new BlockPos(3, 0, 0);
        var high = low.up();
        var physics = new GhostPhysics(pos -> {
            if (pos.equals(low) || pos.equals(high)) return BREAKABLE;
            return pos.getY() < 0 || pos.getY() >= 2 || pos.getZ() != 0 ? SOLID : GhostPhysics.AIR;
        }, body);
        var search = search(physics, player(.5, .5, -90), new Vec3d(6.5, 0, .5), 0);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertEquals(Map.of(low, GhostPhysics.AIR, high, GhostPhysics.AIR), search.winner().edits());
    }

    @Test void centersAnOffColumnBodyThenTowersWithTimedPlacement() {
        var start = player(.06, .04, 30);
        var search = search(scene(Map.of()), start, new Vec3d(.04, 3, .08), 4);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertTrue(route(search).stream().anyMatch(b -> b.skill() == DiffuserSearch.Skill.ALIGN));
        assertTrue(route(search).stream().anyMatch(b -> b.skill() == DiffuserSearch.Skill.ADAPTIVE_TOWER_UP));
        assertEquals(3, search.winner().edits().size());
    }

    @Test void canMineThroughCeilingAndTowerFromTheSamePhysicalColumn() {
        var ceiling = new BlockPos(0, 2, 0);
        var search = search(scene(Map.of(ceiling, BREAKABLE)), player(.5, .5, 0), new Vec3d(.5, 3, .5), 4);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertTrue(route(search).stream().anyMatch(b -> b.skill() == DiffuserSearch.Skill.MINE_UP));
        var decision = PhysicsDiffuserSession.conceptReport(search.winner()).asList().stream().map(row -> row.getAsJsonObject())
            .filter(row -> row.get("motor").getAsString().equals("MINE_UP")).findFirst().orElseThrow();
        assertEquals(List.of("break", "place"), decision.getAsJsonArray("planned_actions").asList().stream()
            .map(a -> a.getAsJsonObject().get("action").getAsString()).toList());
        assertEquals(List.of(ceiling), route(search).stream().filter(b -> b.skill() == DiffuserSearch.Skill.MINE_UP)
            .flatMap(b -> b.edits().entrySet().stream()).filter(e -> e.getValue() == GhostPhysics.AIR).map(Map.Entry::getKey).toList());
    }

    @Test void digsDownOnlyWithAReachableSupportAndSafeLanding() {
        var floor = new BlockPos(0, -1, 0);
        var search = search(scene(Map.of(floor, BREAKABLE)), player(.5, .5, 0), new Vec3d(.5, -1, .5), 0);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertEquals(DiffuserSearch.Skill.DIG_DOWN, search.winner().skill());
        assertEquals(GhostPhysics.AIR, search.winner().edits().get(floor));
    }

    @Test void continuesAnAscentThroughSuccessiveObstructedLayers() {
        var canopy = new HashMap<BlockPos, GhostPhysics.Cell>();
        var hard = new GhostPhysics.Cell(VoxelShapes.fullCube(), .6, 1, 1, true, 25, false);
        for (int y = 4; y <= 6; y++) {
            for (int x = -1; x <= 1; x++) {
                for (int z = -1; z <= 1; z++) canopy.put(new BlockPos(x, y, z), hard);
            }
        }
        var search = new DiffuserSearch(scene(canopy), player(.5, .5, 0), new Vec3d(.5, 7, .5), 7);
        while (search.running() && search.best().pose().feet().y < 1) search.advance(Long.MAX_VALUE, true);
        var firstRise = search.best();
        assertEquals(DiffuserSearch.Skill.TOWER_UP, firstRise.skill());
        assertTrue(search.advance(Long.MAX_VALUE, true));
        assertSame(firstRise, search.lastExplored().parent());
        assertEquals(DiffuserSearch.Skill.MINE_UP, search.lastExplored().skill());
        while (search.running()) search.advance(Long.MAX_VALUE);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertTrue(route(search).stream().filter(b -> b.skill() == DiffuserSearch.Skill.MINE_UP).count() >= 2);
    }

    @Test void buildsSupportThenSprintJumpsAcrossTheRemainingGap() {
        var physics = new GhostPhysics(pos -> pos.getY() <= -5 || pos.getY() == -1
            && (pos.getX() <= 0 || pos.getX() >= 5) ? SOLID : GhostPhysics.AIR, BODY);
        var search = search(physics, player(.5, .5, -90), new Vec3d(6.4, 0, .5), 4);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertEquals(1, search.winner().edits().size(), () -> route(search).stream()
            .map(b -> b.skill() + " " + b.pose().feet()).toList() + " " + search.attemptedSkills());
        var skills = route(search).stream().map(DiffuserSearch.Branch::skill).toList();
        assertTrue(skills.contains(DiffuserSearch.Skill.SLOW_BRIDGE) || skills.contains(DiffuserSearch.Skill.PLACE)
            || skills.contains(DiffuserSearch.Skill.BRIDGE), skills.toString());
        assertTrue(skills.contains(DiffuserSearch.Skill.SPRINT_JUMP), skills.toString());
    }

    @Test void minesAHeadroomStepWithoutRemovingTheRiser() {
        var riser = new BlockPos(1, 0, 0);
        var roof = riser.up();
        var search = search(scene(Map.of(riser, SOLID, roof, BREAKABLE)), player(.5, .5, -90),
            new Vec3d(1.5, 1, .5), 0);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertEquals(Map.of(roof, GhostPhysics.AIR), search.winner().edits());
        assertTrue(search.attemptedSkills().containsKey("DIG_STAIR_UP"), search.attemptedSkills().toString());
    }

    @Test void excavatesASupportedDescendingStair() {
        var stair = new BlockPos(1, -1, 0);
        var search = search(scene(Map.of(stair, BREAKABLE)), player(.5, .5, -90), new Vec3d(1.5, -1, .5), 0);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertEquals(Map.of(stair, GhostPhysics.AIR), search.winner().edits());
        assertTrue(search.attemptedSkills().containsKey("DIG_STAIR_DOWN")
            || route(search).stream().anyMatch(b -> b.skill() == DiffuserSearch.Skill.DIG_DOWN));
    }

    @Test void swimsInObservedStillWaterAndDoesNotEditTheBottom() {
        var water = new GhostPhysics.Cell(VoxelShapes.empty(), .6, 1, 1, true, -1, false, true, false);
        var physics = new GhostPhysics(p -> p.getY() < 0 ? SOLID : p.getY() == 0 ? water : GhostPhysics.AIR, BODY);
        var search = search(physics, player(.5, .5, -90), new Vec3d(4.5, 0, .5), 0);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertTrue(route(search).stream().anyMatch(b -> b.skill() == DiffuserSearch.Skill.SWIM));
        assertTrue(search.winner().edits().isEmpty());
    }

    @Test void findsTheSwitchbackInsteadOfDroppingSixBlocks() {
        var physics = new GhostPhysics(p -> {
            int height = p.getX() <= 0 ? 6 : p.getZ() >= 2 ? Math.max(0, 6 - 2 * p.getX()) : 0;
            return p.getY() < height ? SOLID : GhostPhysics.AIR;
        }, BODY);
        var search = search(physics, new GhostPhysics.State(new Vec3d(.5, 6, .5), Vec3d.ZERO, -90, true, 0),
            new Vec3d(4.5, 0, .5), 0);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        assertTrue(route(search).stream().flatMap(b -> b.path().stream()).mapToDouble(p -> p.z).max().orElseThrow() >= 2);
        assertTrue(search.winner().edits().isEmpty());
        assertTrue(search.proposed() < 100, search.attemptedSkills().toString());
    }

    @Test void conceptReportCollapsesLongRunsAndIncludesDecisionEvidence() {
        var goal = new Vec3d(24, 0, .5);
        var search = new DiffuserSearch(scene(Map.of()), player(.5, .5, -90), goal, 0, ignored -> Map.of("OPEN", .8));
        while (search.running()) search.advance(Long.MAX_VALUE);
        var report = PhysicsDiffuserSession.conceptReport(search.winner());
        assertTrue(search.proposed() > 1);
        assertTrue(report.size() <= 2, report.toString());
        var row = report.get(0).getAsJsonObject();
        assertEquals("start motor", row.get("boundary").getAsString());
        assertEquals(.8, row.getAsJsonObject("activations").get("OPEN").getAsDouble());
        assertTrue(row.getAsJsonObject("activations").has("CLOSE"));
    }

    @Test void resourceRouteKeepsFractionalDiagonalAndTheRunMotor() {
        var target = new Vec3d(18.17, 0, 10.36);
        var search = search(scene(Map.of()), player(.5, .5, -55), target, 0);
        var steps = ResourceDiffuser.translate(search.winner());
        assertNotNull(steps);
        assertTrue(steps.stream().anyMatch(step -> step.motion() != null && step.motion().run()));
        assertTrue(steps.stream().skip(1).allMatch(step -> step.motion() != null));
        assertTrue(steps.getLast().position().distanceTo(target) < .32);
        assertTrue(steps.stream().skip(1).anyMatch(step -> Math.abs(step.position().x % 1 - .5) > .03
            && Math.abs(step.position().z % 1 - .5) > .03));
    }

    @Test void resourceRouteHandsAlignedStraightExcavationToDigDown() {
        var floor = new BlockPos(0, -1, 0);
        var search = search(scene(Map.of(floor, BREAKABLE)), player(.22, .42, 4), new Vec3d(.5, -1, .5), 0);
        var steps = ResourceDiffuser.translate(search.winner());
        assertNotNull(steps);
        assertTrue(steps.get(1).motion().position().horizontalLength() < 1);
        assertEquals(com.wavy.andynative.planner.VoxelRoutePlanner.Move.DIG_DOWN, steps.getLast().move());
        assertEquals(List.of(floor), steps.getLast().blocksToBreak());
    }

    @Test void learnedTerrainPreferenceChangesTheFirstEligibleMotor() {
        var initial = player(.5, .5, -90);
        var goal = new Vec3d(20.5, 0, .5);
        var neutral = new DiffuserSearch(scene(Map.of()), initial, goal, 0,
            ignored -> Map.of("SURFACE", 1.0));
        var learned = new DiffuserSearch(scene(Map.of()), initial, goal, 0,
            ignored -> Map.of("SURFACE", 1.0), key -> key.equals("surface:level:SPRINT") ? .8 : 0);
        assertTrue(neutral.advance(Long.MAX_VALUE, true));
        assertTrue(learned.advance(Long.MAX_VALUE, true));
        assertEquals(DiffuserSearch.Skill.RUN, neutral.lastExplored().skill());
        assertEquals(DiffuserSearch.Skill.SPRINT, learned.lastExplored().skill());
    }

    @Test void anUnexecutableArrivalLeavesOtherBranchesAvailable() {
        var initial = player(.5, .5, -90);
        var goal = new Vec3d(8.5, 0, .5);
        var rejected = new int[1];
        var search = new DiffuserSearch(scene(Map.of()), initial, goal, 0, ignored -> Map.of(), key -> 0,
            skill -> true, branch -> ++rejected[0] > 1);
        while (search.running()) search.advance(Long.MAX_VALUE);
        assertEquals("preview", search.status());
        assertTrue(rejected[0] > 1);
    }

    @Test void skipsRepeatedSweepsInTheSameEnclosedPatch() {
        var physics = new GhostPhysics(p -> p.getY() < 0 || Math.abs(p.getX()) > 1 || Math.abs(p.getZ()) > 1
            ? SOLID : GhostPhysics.AIR, BODY);
        var search = search(physics, player(.5, .5, -90), new Vec3d(4.5, 0, .5), 0);
        assertEquals("exhausted", search.status());
        assertTrue(search.redundantSweeps() > 0);
        assertTrue(search.proposed() < 160, search.attemptedSkills().toString());
    }

    @Test void centersInTheRequestedBuriedColumnBeforeDigging() {
        GhostPhysics physics = new GhostPhysics(p -> p.getY() == -5 ? GhostPhysics.AIR
            : p.getY() < 0 ? BREAKABLE : GhostPhysics.AIR, BODY);
        var start = player(.33, .53, -90);
        var requested = new Vec3d(0, -5, 0);
        Vec3d goal = PhysicsDiffuserSession.shaftGoal(physics, start.feet(), requested);
        assertEquals(new Vec3d(.5, -5, .5), goal);
        assertEquals(new Vec3d(.3, -5, .3),
            PhysicsDiffuserSession.shaftGoal(physics, start.feet(), new Vec3d(.3, -5, .3)));
        var search = search(physics, start, goal, 0);
        assertEquals("preview", search.status(), search.attemptedSkills().toString());
        var skills = route(search).stream().map(DiffuserSearch.Branch::skill).toList();
        assertTrue(skills.indexOf(DiffuserSearch.Skill.ALIGN) > 0);
        assertTrue(skills.indexOf(DiffuserSearch.Skill.DIG_DOWN) > skills.indexOf(DiffuserSearch.Skill.ALIGN));
        assertEquals(4, search.winner().edits().size());
        assertTrue(search.winner().edits().keySet().stream().allMatch(pos -> pos.getX() == 0 && pos.getZ() == 0));
    }

    @Test void slowPlaybackPresentsEachRolloutOnceAndFindsTheSameFirstRoute() {
        var targets = new Vec3d(5.22, 0, 3.29);
        var start = player(.31, .73, -20);
        var slow = new DiffuserSearch(scene(Map.of()), start, targets, 0);
        int delivered = 0;
        long lastNode = slow.lastExplored().id();
        while (slow.running()) {
            if (!slow.advance(Long.MAX_VALUE, true)) continue;
            assertEquals(++delivered, slow.proposed());
            assertTrue(slow.lastExplored().id() > lastNode);
            lastNode = slow.lastExplored().id();
        }
        var ordinary = search(scene(Map.of()), start, targets, 0);
        assertEquals("preview", slow.status());
        assertEquals(ordinary.proposed(), delivered);
        assertEquals(ordinary.winner().pose(), slow.winner().pose());
    }

    @Test void resourceOverlayUsesItsOwnChannelForSearchSelectionAndClear() {
        var search = new DiffuserSearch(scene(Map.of()), player(.5, .5, -90), new Vec3d(15, 0, .5), 0);
        String channel = "physicsdiffuser_resource";
        while (search.running()) {
            search.advance(Long.MAX_VALUE, true);
            var growing = PhysicsDiffuserSession.resourceFrame(search, "water-test", "minecraft:overworld", "growing", "water");
            var graph = growing.getAsJsonObject("graph");
            assertEquals(channel, graph.get("channel").getAsString());
            assertTrue(graph.getAsJsonArray("nodes").size() >= 2);
            var endpoints = new java.util.HashSet<java.util.Set<Integer>>();
            for (var element : graph.getAsJsonArray("edges")) {
                var edge = element.getAsJsonObject();
                assertTrue(endpoints.add(java.util.Set.of(edge.get("from").getAsInt(), edge.get("to").getAsInt())));
            }
        }
        var selected = PhysicsDiffuserSession.resourceFrame(search, "water-test", "minecraft:overworld", "selected", "water");
        assertFalse(selected.getAsJsonObject("graph").getAsJsonArray("edges").isEmpty());
        var cleared = PhysicsDiffuserSession.resourceFrame(null, "water-test", "minecraft:overworld", "cleared", "water");
        assertTrue(cleared.getAsJsonObject("graph").get("clear").getAsBoolean());
        assertEquals(channel, cleared.getAsJsonObject("graph").get("channel").getAsString());
    }

    @Test void overlayKeepsTurnsWhenSamplesRepeatAnEndpoint() {
        var start = new Vec3d(1, 0, 2);
        var turn = new Vec3d(1, 0, 3);
        var finish = new Vec3d(2, 0, 3);
        var via = PhysicsDiffuserSession.overlayWaypoints(start, finish,
            List.of(start, start, turn, turn, finish, finish));
        assertEquals(1, via.size());
        assertEquals(1, via.get(0).getAsJsonObject().get("x").getAsInt());
        assertEquals(3, via.get(0).getAsJsonObject().get("z").getAsInt());
        assertTrue(PhysicsDiffuserSession.overlayWaypoints(start, start, List.of(start)).isEmpty());
    }

    private static DiffuserSearch search(GhostPhysics physics, GhostPhysics.State start, Vec3d target, int materials) {
        var search = new DiffuserSearch(physics, start, target, materials);
        for (int i = 0; i < 1600 && search.running(); i++) search.advance(Long.MAX_VALUE);
        return search;
    }

    private static List<DiffuserSearch.Branch> route(DiffuserSearch search) {
        var result = new ArrayList<DiffuserSearch.Branch>();
        for (var b = search.winner(); b != null; b = b.parent()) result.add(b);
        return result.reversed();
    }
}
