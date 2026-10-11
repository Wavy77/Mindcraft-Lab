package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.*;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class MacroPlannerTest {
    private static final BlockPos START = new BlockPos(0, 63, 0), TARGET = new BlockPos(2, 57, 0);

    @Test void sixDirtLayersAreOneSkillRatherThanSixSearchEdges() {
        World world = new World();
        MacroPlan plan = MacroPlanner.plan(world, START, TARGET);
        assertTrue(plan.found(), plan.reason());
        assertEquals(2, plan.steps().size());
        assertEquals(MacroPlan.Skill.RUN, plan.steps().getFirst().skill());
        var dig = plan.steps().getLast();
        assertEquals(MacroPlan.Skill.DIG_DOWN, dig.skill());
        assertEquals(6, dig.units());
        assertEquals("digdown(63,57)", dig.command());
        assertTrue(plan.expanded() <= MacroPlanner.MAX_EXPANDED);
        assertTrue(plan.steps().getFirst().boundary().contains("RUN -> DIG_DOWN"));
        assertEquals("dirt", world.material(TARGET)); // Planning leaves terrain unchanged.
    }

    @Test void openAndPartiallyFilledShaftsUseLedgeDropThenOneLongDig() {
        for (int layers : new int[]{0, 1, 3, 4, 6}) {
            World world = new World();
            for (int y = 57 + layers; y <= 62; y++) world.put(2, y, 0, "air");
            MacroPlan plan = MacroPlanner.plan(world, START, TARGET);
            assertTrue(plan.found(), "layers=" + layers + ": " + plan.reason());
            assertTrue(plan.steps().size() + 1 <= MacroPlan.MAX_NODES);
            long dig = plan.steps().stream().filter(s -> s.skill() == MacroPlan.Skill.DIG_DOWN).count();
            assertEquals(layers == 0 ? 0 : 1, dig);
            assertEquals(layers, plan.steps().stream().filter(s -> s.skill() == MacroPlan.Skill.DIG_DOWN)
                .mapToDouble(MacroPlan.Step::units).sum());
        }
    }

    @Test void materialBoundaryGetsAUsefulNodeWhenThereIsRoom() {
        World world = new World();
        for (int y = 57; y <= 59; y++) world.put(2, y, 0, "stone");
        MacroPlan plan = MacroPlanner.plan(world, START, TARGET);
        assertTrue(plan.found(), plan.reason());
        assertEquals(3, plan.steps().size());
        assertEquals(new BlockPos(2, 60, 0), plan.steps().get(1).to());
        assertEquals("material dirt -> stone", plan.steps().get(1).boundary());
        assertEquals("digdown(63,60)", plan.steps().get(1).command());
        assertEquals("digdown(60,57)", plan.steps().get(2).command());
    }

    @Test void materialChangesNeverGrowPastFiveNodesOrEraseMotorChanges() {
        World world = new World();
        for (int y = 57; y <= 62; y++) world.put(2, y, 0, y % 2 == 0 ? "stone" : "dirt");
        var plan = MacroPlanner.plan(world, START, TARGET);
        assertTrue(plan.found(), plan.reason());
        assertTrue(plan.steps().size() + 1 <= MacroPlan.MAX_NODES);
        assertEquals(MacroPlan.Skill.RUN, plan.steps().getFirst().skill());
        assertEquals(6, plan.steps().stream().filter(s -> s.skill() == MacroPlan.Skill.DIG_DOWN)
            .mapToDouble(MacroPlan.Step::units).sum());
    }

    @Test void reverseCompositionCanDigDownThenTunnelHorizontally() {
        World world = new World();
        // A protected wall blocks every generated surface approach. Its lower dirt is mineable.
        for (int z = -127; z <= 127; z++) {
            for (int y = 63; y <= 70; y++) world.put(1, y, z, "protected");
        }
        var plan = MacroPlanner.plan(world, START, new BlockPos(3, 60, 0));
        assertTrue(plan.found(), plan.reason());
        assertTrue(plan.steps().stream().anyMatch(s -> s.skill() == MacroPlan.Skill.DIG_SIDE));
        assertTrue(plan.steps().size() + 1 <= MacroPlan.MAX_NODES);
    }

    @Test void unknownUnsupportedAndForbiddenDestinationsAreNotPromised() {
        World world = new World(); world.put(2, 57, 0, "protected");
        assertFalse(MacroPlanner.plan(world, START, TARGET).found());
        world = new World(); world.put(2, 56, 0, "air");
        assertFalse(MacroPlanner.plan(world, START, TARGET).found());
        assertFalse(MacroPlanner.plan(new World(), START, new BlockPos(200, 57, 0)).found());
        world = new World(); world.unknown = TARGET;
        assertFalse(MacroPlanner.plan(world, START, TARGET).found());
    }

    @Test void previewJsonNamesNodesAndCommandsWithoutExecuting() {
        var json = MacroPlanner.plan(new World(), START, TARGET).toJson("request-1");
        assertEquals("request-1", json.get("request_id").getAsString());
        assertFalse(json.get("executed").getAsBoolean());
        assertEquals(3, json.getAsJsonArray("nodes").size());
        assertEquals(4, json.getAsJsonArray("chat_lines").size());
        assertEquals("digdown(63,57)", json.getAsJsonArray("steps").get(1)
            .getAsJsonObject().get("command").getAsString());
        assertTrue(json.getAsJsonArray("chat_lines").get(2).getAsString().contains("runLocalAStar"));
        assertTrue(MacroPlanner.plan(new World(), START, START).found());
    }

    @Test void upwardExitIsExplicitlyAnUnimplementedStairAdapter() {
        // Create a cleared starting chamber with natural step support above it.
        World world = new World(); world.put(0, 60, 0, "air"); world.put(0, 61, 0, "air");
        var plan = MacroPlanner.plan(world, new BlockPos(0, 60, 0), new BlockPos(3, 63, 0));
        assertTrue(plan.found(), plan.reason());
        assertTrue(plan.steps().stream().anyMatch(s -> s.skill() == MacroPlan.Skill.DIG_STAIR_UP));
        assertTrue(plan.toJson("up").getAsJsonArray("chat_lines").toString().contains("adapter pending"));
    }

    @Test void arbitraryAngleOpenGroundIsOneRunMacroWithTwoNodes() {
        var goal = new BlockPos(12, 63, 5);
        var plan = MacroPlanner.plan(new World(), START, goal);
        assertTrue(plan.found(), plan.reason()); assertEquals(1, plan.steps().size());
        assertEquals("direct_walk", plan.steps().getFirst().routeEvaluator());
        assertEquals(1.3, plan.cost(), 1.0e-8);
        assertEquals(java.util.List.of(START, goal), plan.steps().getFirst().localRoute());
        assertEquals(2, plan.toJson("direct").getAsJsonArray("nodes").size());
    }

    @Test void localAStarFindsARunAroundAnObstacleWithoutCreatingMacroNodesForEveryBlock() {
        World world = new World();
        for (int z = -1; z <= 1; z++) {
            world.put(2, 63, z, "protected"); world.put(2, 64, z, "protected");
        }
        var goal = new BlockPos(4, 63, 0);
        var plan = MacroPlanner.plan(world, START, goal);
        assertTrue(plan.found(), plan.reason()); assertEquals(1, plan.steps().size());
        var run = plan.steps().getFirst();
        assertEquals("local_astar", run.routeEvaluator());
        assertTrue(run.localRoute().size() > 2); assertTrue(run.units() > 4);
        assertEquals(2, plan.toJson("detour").getAsJsonArray("nodes").size());
        assertTrue(plan.toJson("detour").getAsJsonArray("steps").get(0).getAsJsonObject().has("local_route"));
    }

    private static final class World implements MacroNodeGenerator.World {
        private final Map<BlockPos, String> blocks = new HashMap<>();
        BlockPos unknown;
        void put(int x, int y, int z, String material) { blocks.put(new BlockPos(x, y, z), material); }
        public boolean known(BlockPos p) { return !p.equals(unknown) && Math.abs(p.getX()) < 128 && Math.abs(p.getZ()) < 128; }
        public String material(BlockPos p) { return blocks.getOrDefault(p, p.getY() <= 62 ? "dirt" : "air"); }
        public boolean passable(BlockPos p) { return material(p).equals("air"); }
        public boolean support(BlockPos p) { return !passable(p); }
        public boolean breakable(BlockPos p) { return !material(p).equals("protected"); }
        public int maxDropDistance() { return 7; }
        public BlockPos surface(int x, int z) {
            for (int y = 70; y >= 56; y--) {
                BlockPos p = new BlockPos(x, y, z);
                if (known(p) && passable(p) && passable(p.up()) && support(p.down())) return p;
            }
            return null;
        }
    }
}
