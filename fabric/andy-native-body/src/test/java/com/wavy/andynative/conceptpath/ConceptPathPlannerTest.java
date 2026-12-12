package com.wavy.andynative.conceptpath;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class ConceptPathPlannerTest {
    private static final BlockPos START = new BlockPos(0, 63, 0);

    @Test void replayJournalPreservesBeamResultAndRecordsCandidateParentage(@org.junit.jupiter.api.io.TempDir java.nio.file.Path directory) throws Exception {
        var goal = START.add(12, 0, 7);
        var plain = ConceptPathPlanner.plan(new World(), START, goal);
        var context = new JsonObject(); context.addProperty("origin", "conceptplan_synthetic_world_test");
        var journal = new com.wavy.andynative.record.ConceptSearchJournal(directory, context);
        var traced = ConceptPathPlanner.plan(new World(), START, goal, Long.MAX_VALUE, journal);
        journal.close(); assertTrue(journal.awaitWrites());
        assertEquals(plain.toJson("fixture"), traced.toJson("fixture"));
        var rows = java.nio.file.Files.readAllLines(journal.path()).stream()
            .map(line -> JsonParser.parseString(line).getAsJsonObject()).toList();
        assertTrue(rows.stream().anyMatch(row -> row.get("event").getAsString().equals("route_finalized")));
        assertTrue(rows.stream().filter(row -> row.get("event").getAsString().equals("route_assessed"))
            .allMatch(row -> row.getAsJsonObject("data").has("parent")));
        java.nio.file.Files.copy(journal.path(), java.nio.file.Path.of("build", "conceptplan-replay-fixture.jsonl"), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
    }

    @Test void hypotheticalConceptsMatchExistingSurfaceAndCaveCoefficients() {
        var features = JsonParser.parseString("""
            {"sky":0.25,"neighbor_sky":0.5,"terrain":0.75,"burial":0.6,
             "enclosure":0.9,"geology":0.7,"submerged":0,"coverage":0.9}
            """).getAsJsonObject();
        var sample = ConceptProbe.score(START, features);
        assertEquals(.245, sample.surface(), 1e-9);
        assertEquals(.4572, sample.cave(), 1e-9);
        assertEquals(.9, sample.confidence());
        assertEquals(ConceptProbe.Dominant.CAVE, sample.dominant());
    }

    @Test void smallConceptFluctuationsStayInOneCoarseRegion() {
        var samples = List.of(new ConceptProbe.Sample(START, .91, .05, 1),
            new ConceptProbe.Sample(START.add(8, 0, 3), .87, .08, 1),
            new ConceptProbe.Sample(START.add(16, 0, 6), .93, .04, 1));
        assertEquals(1, ConceptRegionBuilder.group(samples).size());
        assertEquals(2, ConceptRegionBuilder.group(List.of(samples.getFirst(),
            new ConceptProbe.Sample(START.add(8, 0, 3), .2, .8, 1))).size());
    }

    @Test void fortyBlockArbitraryAngleSurfaceRunHasOnlyTwoNodes() {
        World world = new World(); BlockPos target = new BlockPos(40, 63, 13);
        var plan = ConceptPathPlanner.plan(world, START, target);
        assertTrue(plan.found(), plan.reason());
        assertEquals(2, plan.nodes().size()); assertEquals(1, plan.edges().size());
        assertEquals(ConceptPlan.Skill.RUN, plan.edges().getFirst().skill());
        assertTrue(plan.edges().getFirst().breaks().isEmpty());
        var json = plan.toJson("test");
        assertEquals("andy_concept_plan_v1", json.get("schema").getAsString());
        assertFalse(json.get("executed").getAsBoolean()); assertFalse(json.get("voxel_search_used").getAsBoolean());
        assertTrue(plan.probes() <= ConceptNodeGenerator.MAX_PROBES);
        var graph = plan.graph("minecraft:overworld");
        assertEquals(2, graph.getAsJsonArray("nodes").size());
        assertEquals(13, graph.getAsJsonArray("nodes").get(1).getAsJsonObject().get("z").getAsInt());
        assertFalse(graph.getAsJsonArray("edges").get(0).getAsJsonObject().has("via"));
        assertTrue(world.blocks.isEmpty(), "preview must not alter terrain");
    }

    @Test void arbitraryAngleTunnelIsOneDigSideSkillWithoutAxisLegs() {
        World world = new World(); BlockPos start = new BlockPos(0, 58, 0), goal = new BlockPos(12, 58, 5);
        world.put(start, "air"); world.put(start.up(), "air");
        var from = node(world, start);
        var to = node(world, goal);
        var edge = SkillEdgeGenerator.connect(world, from, to).getFirst();
        assertEquals(ConceptPlan.Skill.DIG_SIDE, edge.skill());
        assertEquals(goal, edge.to()); assertFalse(edge.breaks().isEmpty());
    }

    @Test void twoBlockCapAndThreeBlockFallAreOneDescentToStableLanding() {
        World world = new World(); BlockPos target = new BlockPos(8, 58, 3);
        world.put(new BlockPos(8, 62, 3), "dirt"); world.put(new BlockPos(8, 61, 3), "dirt");
        for (int y = 58; y <= 60; y++) world.put(new BlockPos(8, y, 3), "air");
        Map<BlockPos, String> before = Map.copyOf(world.blocks);
        var plan = ConceptPathPlanner.plan(world, START, target);
        assertTrue(plan.found(), plan.reason());
        assertEquals(List.of(ConceptPlan.Skill.RUN, ConceptPlan.Skill.DIG_DOWN), plan.edges().stream().map(ConceptPlan.Edge::skill).toList());
        assertEquals(3, plan.nodes().size());
        assertEquals(2, plan.edges().getLast().breaks().size());
        assertEquals("digdown(63,58)", plan.edges().getLast().command());
        assertEquals(before, world.blocks);
    }

    @Test void stairHeadingCanHaveUnequalXAndZComponents() {
        World world = new World(); BlockPos start = new BlockPos(0, 57, 0), exit = new BlockPos(6, 63, 2);
        world.put(start, "air"); world.put(start.up(), "air");
        var edge = SkillEdgeGenerator.connect(world, node(world, start), node(world, exit)).getFirst();
        assertEquals(ConceptPlan.Skill.DIG_STAIR_UP, edge.skill());
        assertEquals(exit, edge.to());
    }

    @Test void openCaveRunIsCheapAndDoesNotCreatePerBlockNodes() {
        World world = new World(); BlockPos start = new BlockPos(0, 57, 0), goal = new BlockPos(20, 57, 7);
        for (int x = -1; x <= 21; x++) for (int z = -1; z <= 8; z++) {
            world.put(new BlockPos(x, 57, z), "air"); world.put(new BlockPos(x, 58, z), "air");
        }
        var plan = ConceptPathPlanner.plan(world, start, goal);
        assertTrue(plan.found(), plan.reason()); assertEquals(2, plan.nodes().size());
        assertEquals(ConceptPlan.Skill.RUN, plan.edges().getFirst().skill());
        assertTrue(plan.cost() < 3);
    }

    @Test void directDescentRejectsLongFallsUnknownCellsAndMissingLanding() {
        World world = new World(); BlockPos bottom = new BlockPos(0, 58, 0);
        for (int y = 58; y <= 61; y++) world.put(new BlockPos(0, y, 0), "air");
        assertTrue(SkillEdgeGenerator.connect(world, node(world, START), node(world, bottom)).isEmpty());
        world = new World(); world.put(bottom.down(), "air");
        assertTrue(SkillEdgeGenerator.connect(world, node(world, START), node(world, bottom)).isEmpty());
        world = new World(); world.unknown = new BlockPos(0, 60, 0);
        assertTrue(SkillEdgeGenerator.connect(world, node(world, START), node(world, bottom)).isEmpty());
    }

    @Test void caveToCaveTravelCanPreferExitSurfaceRunAndDescentOverLongTunnel() {
        World world = new World(); BlockPos start = new BlockPos(0, 57, 0), goal = new BlockPos(30, 57, 11);
        world.put(start, "air"); world.put(start.up(), "air");
        var plan = ConceptPathPlanner.plan(world, start, goal);
        assertTrue(plan.found(), plan.reason());
        var skills = plan.edges().stream().map(ConceptPlan.Edge::skill).toList();
        assertTrue(skills.contains(ConceptPlan.Skill.DIG_STAIR_UP), skills.toString());
        assertTrue(skills.contains(ConceptPlan.Skill.RUN), plan.toJson("debug").toString());
        assertTrue(skills.contains(ConceptPlan.Skill.DIG_DOWN), plan.toJson("debug").toString());
        assertTrue(plan.nodes().size() <= 6); assertTrue(plan.edges().size() <= ConceptPathPlanner.MAX_EDGES);
        assertTrue(plan.nodes().stream().anyMatch(n -> n.sample().dominant() == ConceptProbe.Dominant.SURFACE));
        assertEquals(ConceptProbe.Dominant.CAVE, plan.nodes().getLast().sample().dominant());
        var tunnel = SkillEdgeGenerator.connect(world, node(world, start), node(world, goal)).getFirst();
        assertTrue(plan.cost() < tunnel.cost());
    }

    @Test void substantialConceptBoundarySplitsRunButNoiseDoesNot() {
        World world = new World(); world.boundary = true;
        var plan = ConceptPathPlanner.plan(world, START, START.add(40, 0, 0));
        assertTrue(plan.found(), plan.reason());
        assertTrue(plan.nodes().size() >= 3);
        assertTrue(plan.nodes().size() <= 6);
        assertTrue(plan.edges().stream().allMatch(e -> e.skill() == ConceptPlan.Skill.RUN));
        assertTrue(plan.nodes().stream().anyMatch(n -> n.position().getX() >= 17 && n.position().getX() <= 23), plan.toJson("debug").toString());
    }

    @Test void playerWidthSweepCannotCutThroughProtectedCorner() {
        World world = new World(); world.put(START.add(1, 0, 0), "protected");
        assertTrue(SkillEdgeGenerator.connect(world, node(world, START), node(world, START.add(4, 0, 4))).isEmpty());
    }

    @Test void limitsAndMissingConceptCoverageAreExplicitAndClearOverlay() {
        World world = new World();
        assertFalse(ConceptPathPlanner.plan(world, START, START.add(97, 0, 0)).found());
        var expired = ConceptPathPlanner.plan(world, START, START.add(20, 0, 5), 0);
        assertFalse(expired.found()); assertTrue(expired.reason().contains("wall-time"));
        assertTrue(expired.graph("minecraft:overworld").get("clear").getAsBoolean());
        world.confidence = .2;
        assertTrue(ConceptPathPlanner.plan(world, START, START.add(4, 0, 3)).reason().contains("coverage"));
    }

    @Test void alreadyAtGoalIsOneNodeWithoutSkillOrMutation() {
        var plan = ConceptPathPlanner.plan(new World(), START, START);
        assertTrue(plan.found(), plan.reason()); assertEquals(1, plan.nodes().size()); assertTrue(plan.edges().isEmpty());
    }

    private static ConceptNodeGenerator.Node node(World w, BlockPos p) {
        return new ConceptNodeGenerator.Node(ConceptProbe.at(w, p), 0, "test");
    }
    private static final class World implements ConceptWorld {
        final Map<BlockPos, String> blocks = new HashMap<>(); BlockPos unknown; boolean boundary; double confidence = 1;
        void put(BlockPos p, String value) { blocks.put(p, value); }
        String material(BlockPos p) { return blocks.getOrDefault(p, p.getY() >= 63 ? "air" : "stone"); }
        public boolean known(BlockPos p) { return !p.equals(unknown); }
        public boolean passable(BlockPos p) { return known(p) && material(p).equals("air"); }
        public boolean support(BlockPos p) { return known(p) && !passable(p) && !material(p).equals("water"); }
        public boolean dry(BlockPos p) { return known(p) && !material(p).equals("water"); }
        public double breakCost(BlockPos p) { return !known(p) || material(p).equals("protected") ? Double.POSITIVE_INFINITY
            : passable(p) ? 0 : material(p).equals("dirt") ? 1 : 3; }
        public BlockPos surface(int x, int z) { return new BlockPos(x, 63, z); }
        public JsonObject features(BlockPos p) {
            boolean cave = p.getY() < 63 || boundary && p.getX() >= 20;
            JsonObject f = new JsonObject(); f.addProperty("coverage", confidence);
            f.addProperty("sky", cave ? 0 : 1); f.addProperty("neighbor_sky", cave ? 0 : 1);
            f.addProperty("terrain", cave ? 0 : 1); f.addProperty("burial", cave ? 1 : 0);
            f.addProperty("enclosure", cave ? 1 : 0); f.addProperty("geology", cave ? 1 : 0); return f;
        }
    }
}
