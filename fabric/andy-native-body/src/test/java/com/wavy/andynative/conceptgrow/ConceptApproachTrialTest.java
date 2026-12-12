package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.planner.VoxelRoutePlanner;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class ConceptApproachTrialTest {
    @Test void completedNodeSubmitsNextMotorBeforeTheBusResolvesTheSameTick() {
        var bus=new MotorIntentBus();int[] waypoint={0};
        var forward=new MotorSnapshot(true,false,false,false,false,false,false,false,false,-1,0,0);
        bus.submit(MotorSource.AUTONOMOUS,forward,100);
        ConceptApproachTrial.advanceSegments(() -> {
            if(waypoint[0]==0){bus.clearIntent(MotorSource.AUTONOMOUS);waypoint[0]++;}
            else bus.submit(MotorSource.AUTONOMOUS,forward,100);
        },()->waypoint[0],()->true);
        assertEquals(1,waypoint[0]);assertTrue(bus.drain(100).snapshot().forward());
    }
    @Test void instantHandoffStopsAtAnUnfinishedNodeOrTheBoundedChainLimit() {
        int[] waypoint={0},calls={0};
        ConceptApproachTrial.advanceSegments(()->calls[0]++,()->waypoint[0],()->true);
        assertEquals(1,calls[0]);
        ConceptApproachTrial.advanceSegments(()->waypoint[0]++,()->waypoint[0],()->true);
        assertEquals(64,waypoint[0]);
    }
    @Test void dropQueriesExecutionAndStatusAlwaysUseAStar() {
        var original=new Original();var motion=new Motion();var queries=new Queries();
        var phase=new AtomicReference<>("selecting");
        var port=ConceptApproachTrial.wrap(original,motion,phase::get,queries);
        var conceptAccess=port.planPatchAccess(null,List.of(GOAL),Set.of()).orElseThrow();
        port.followPatchAccess(conceptAccess,Set.of());assertTrue(motion.owns);
        assertSame(original,port.forDropPickup());assertFalse(motion.owns);
        for(String dropPhase:List.of("locating_drop","collecting_drop")) {
            phase.set(dropPhase);
            var access=port.planPatchAccess(null,List.of(GOAL),Set.of()).orElseThrow();
            assertEquals("voxel_route",access.route().reason());
            port.goToPreserving(Vec3d.ofBottomCenter(GOAL),MotorSource.AUTONOMOUS,.65,Set.of());
            assertEquals("original",port.status().get("state").getAsString());
        }
        assertEquals(1,queries.calls);assertEquals(2,original.selections);assertEquals(2,original.moves);
        assertEquals(1,motion.calls);assertFalse(motion.owns);
    }
    @Test void realConceptBeginFailureAndCancellationLeaveParentReplayUsable(
        @org.junit.jupiter.api.io.TempDir java.nio.file.Path directory) {
        var original = new Original();
        var bus = new MotorIntentBus();
        var trial = new ConceptApproachTrial(original, bus, directory, ignored -> {}, () -> "breaking");
        bus.setReplayActive(true);
        bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL.withMouseDelta(9, 4), 10);
        // No attached world: exercise the real begin -> failure cleanup, not a mocked Motion.
        trial.planner().goTo(Vec3d.ofBottomCenter(GOAL), MotorSource.REPLAY, .18);
        assertEquals("CONCEPT_TRIAL_REQUIRES_OVERWORLD_BODY", trial.reason());
        assertEquals(MotorSource.NEUTRAL, bus.drain(11).source());
        var aiming = MotorSnapshot.NEUTRAL.withMouseDelta(-15, 10);
        bus.submit(MotorSource.REPLAY, aiming, 12);
        assertEquals(aiming, bus.drain(12).snapshot());
        assertEquals(MotorSource.REPLAY, bus.drain(12).source());
        trial.planner().cancel("interaction_stance_reached");
        var mining = new MotorSnapshot(false, false, false, false, false,
            false, false, true, false, -1, 0, 0);
        bus.submit(MotorSource.REPLAY, mining, 13);
        assertTrue(bus.drain(13).snapshot().attack());
        assertEquals(MotorSource.REPLAY, bus.drain(13).source());
        bus.release(MotorSource.REPLAY); // actual parent cancellation still ends ownership
        bus.submit(MotorSource.REPLAY, mining, 14);
        assertEquals(MotorSource.NEUTRAL, bus.drain(14).source());
    }

    static final BlockPos START = new BlockPos(0, 63, 0), GOAL = START.add(12, 0, 7), ORE = GOAL.down();
    static final class Original implements PlannerPort {
        int selections, probes, moves, cancellations;
        public void goTo(Vec3d goal, MotorSource source, double radius) { moves++; }
        public void cancel(String reason) { cancellations++; }
        public void tick(MinecraftClient client, MotorIntentBus bus, long now) {}
        public RouteProbe probe(MinecraftClient client, Vec3d goal) { probes++; return new RouteProbe(true, 10, 0, 0, 30, 1, "original"); }
        public Optional<MiningApproach> planMiningApproach(MinecraftClient client, List<BlockPos> targets, Set<BlockPos> protectedBlocks) {
            selections++; return Optional.of(new MiningApproach(ORE, GOAL, Vec3d.ofCenter(ORE), false, false, null));
        }
        public Optional<PatchAccess> planPatchAccess(MinecraftClient client, List<BlockPos> entries, Set<BlockPos> protectedBlocks) {
            selections++;
            return Optional.of(new PatchAccess(GOAL, new VoxelRoutePlanner.Result(
                VoxelRoutePlanner.Status.FOUND, List.of(), 3, 1, "voxel_route")));
        }
        public JsonObject status() { JsonObject o = new JsonObject(); o.addProperty("state", "original"); return o; }
        public String lastPlanningReason() { throw new IllegalStateException("original query failure"); }
    }
    static class Motion implements ConceptApproachTrial.Motion {
        int calls; boolean owns; BlockPos goal; Set<BlockPos> protectedBlocks; Runnable fallback;
        public void start(BlockPos goal, Set<BlockPos> cells, MotorSource source, Runnable fallback) {
            calls++; owns = true; this.goal = goal; protectedBlocks = cells; this.fallback = fallback;
        }
        public void cancel(String reason) { owns = false; }
        public boolean ownsStatus() { return owns; }
        public JsonObject status() { JsonObject o = new JsonObject(); o.addProperty("state", "concept"); return o; }
    }
    static final class Queries extends ConceptApproachQueries {
        boolean unavailable, waiting; int calls;
        @Override String reason() { return waiting ? "concept_query_pending" : "test"; }
        @Override Optional<VoxelRoutePlanner.Result> route(MinecraftClient client, BlockPos goal, Set<BlockPos> blocks, boolean surface) {
            return unavailable || waiting ? Optional.empty() : Optional.of(new VoxelRoutePlanner.Result(
                VoxelRoutePlanner.Status.FOUND, List.of(), 0, 1, "concept_macro_receipt"));
        }
        @Override boolean fallback() { return unavailable; }
        @Override boolean pending() { return waiting; }
        @Override Optional<PlannerPort.PatchAccess> patch(MinecraftClient client, List<BlockPos> entries,
            Set<BlockPos> protectedBlocks, boolean surfaceOnly) {
            calls++;
            return unavailable || waiting ? Optional.empty() : Optional.of(new PlannerPort.PatchAccess(GOAL,
                new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND, List.of(), 0, 1, "concept_macro_receipt")));
        }
    }
    @Test void conceptQueryIsUsedBeforeVoxelSelectionAndVoxelRecoveryIsNotReplannedAgainByConcept() {
        var original = new Original(); var motion = new Motion(); var queries = new Queries();
        var port = ConceptApproachTrial.wrap(original, motion, () -> "selecting", queries);
        var access = port.planPatchAccess(null, List.of(GOAL), Set.of(ORE)).orElseThrow();
        assertEquals(1, queries.calls); assertEquals(0, original.selections);
        port.followPatchAccess(access, Set.of(ORE));
        assertEquals(1, motion.calls); assertEquals(0, original.moves);
        queries.unavailable = true;
        access = port.planPatchAccess(null, List.of(GOAL), Set.of(ORE)).orElseThrow();
        assertEquals(1, original.selections);
        port.followPatchAccess(access, Set.of(ORE));
        assertEquals(1, original.moves); assertEquals(1, motion.calls); assertFalse(motion.owns);
    }
    @Test void conceptPendingProbeStatusIsClearedByAnExecutionRequest() {
        var original = new Original(); var motion = new Motion(); var queries = new Queries(); queries.waiting = true;
        var port = ConceptApproachTrial.wrap(original, motion, () -> "selecting", queries);
        assertTrue(port.planPatchAccess(null, List.of(GOAL), Set.of()).isEmpty());
        assertTrue(port.planningPending());
        port.probe(null, Vec3d.ofBottomCenter(GOAL));
        assertTrue(port.planningPending());
        port.goTo(Vec3d.ofBottomCenter(GOAL));
        assertFalse(port.planningPending());
    }
    @Test void resourcesDefaultToConceptUnlessExplicitlyExcluded() {
        for (String resource : List.of("iron_ore", "minecraft:iron_ore", "deepslate_iron_ore", "gravel", "water")) {
            assertTrue(ConceptApproachTrial.allowed(ConceptApproachTrial.MODE, resource));
            assertTrue(ConceptApproachTrial.allowed("", resource));
            assertFalse(ConceptApproachTrial.allowed("voxel", resource));
        }
        for (String resource : List.of("any_log", "stone", "dirt", "iron_block"))
            assertTrue(ConceptApproachTrial.allowed(ConceptApproachTrial.MODE, resource));
    }
    @Test void waterApproachAndTaskRetreatUseConceptWithExplicitVoxelRecovery() {
        var original = new Original(); var motion = new Motion(); var phase = new AtomicReference<>("water:navigating");
        var port = ConceptApproachTrial.wrap(original, motion, phase::get);
        port.goToPreserving(Vec3d.ofBottomCenter(GOAL), MotorSource.AUTONOMOUS, .18, Set.of(ORE));
        assertEquals(1, motion.calls); assertEquals(0, original.moves);
        assertEquals(Set.of(ORE), motion.protectedBlocks);
        motion.fallback.run();
        assertEquals(1, original.moves);
        phase.set("water:retreating_to_air");
        port.goToPreserving(Vec3d.ofBottomCenter(START), MotorSource.AUTONOMOUS, .45, Set.of());
        assertEquals(2, motion.calls); assertEquals(1, original.moves); assertTrue(motion.owns);
    }
    @Test void liveApproachStopsAtFirstVerifiedRouteWithoutPreviewRefinementWait() {
        var search = ConceptGrowSearch.forApproach(new ConceptGrowSearchTest.World(), START, GOAL, 42);
        int ticks = 0;
        while (search.running() && ticks++ < 600) search.advance(Long.MAX_VALUE);
        assertEquals("preview", search.state());
        var route = search.executionRoute();
        assertEquals(START, route.getFirst().from());
        assertEquals(GOAL, route.getLast().to());
        assertTrue(ticks < 40, "live approaches should not wait through preview refinement");
    }
    @Test void selectedMovementDefaultsToConceptAndQueryFailuresRetainOriginalDiagnostics() {
        var original = new Original(); var motion = new Motion();
        var port = ConceptApproachTrial.wrap(original, motion, () -> "searching");
        assertTrue(port.prefersEstimatedApproachOrder());
        assertFalse(original.prefersEstimatedApproachOrder());
        assertEquals(GOAL, port.planMiningApproach(null, List.of(ORE), Set.of(ORE)).orElseThrow().feet());
        assertEquals(1, original.selections);
        assertTrue(port.probe(null, Vec3d.ofBottomCenter(GOAL)).reachable());
        port.goToWithoutDigging(Vec3d.ofBottomCenter(GOAL), MotorSource.AUTONOMOUS, .65);
        assertEquals(1, original.probes); assertEquals(0, original.moves); assertEquals(1, motion.calls);
        assertEquals("concept", port.status().get("state").getAsString());
        assertThrows(IllegalStateException.class, port::lastPlanningReason); // reflection must preserve the original failure
    }
    @Test void selectedStanceIsReplannedWithTargetAndPatchProtected() {
        var original = new Original(); var motion = new Motion();
        var port = ConceptApproachTrial.wrap(original, motion, () -> "selecting");
        BlockPos otherOre = ORE.east();
        port.followMiningApproach(new PlannerPort.MiningApproach(ORE, GOAL, Vec3d.ofCenter(ORE), false, false, null),
            MotorSource.AUTONOMOUS, Set.of(otherOre));
        assertEquals(GOAL, motion.goal); assertEquals(Set.of(ORE, otherOre), motion.protectedBlocks);
        assertEquals(0, original.moves); assertEquals("concept", port.status().get("state").getAsString());
        port.cancel("operator_stop");
        assertFalse(motion.owns); assertEquals(1, original.cancellations);
        assertEquals("original", port.status().get("state").getAsString());
    }
    @Test void patchPickupAndServiceReturnAllUseConcept() {
        var original = new Original(); var motion = new Motion(); var phase = new AtomicReference<>("planning_excavation_column");
        var port = ConceptApproachTrial.wrap(original, motion, phase::get);
        port.followPatchAccess(new PlannerPort.PatchAccess(GOAL, null), Set.of(ORE));
        port.goToTacticalStepPreserving(new PlannerPort.TacticalStepGoal(GOAL, List.of()), MotorSource.AUTONOMOUS, Set.of(ORE));
        port.goToGroundOnly(Vec3d.ofBottomCenter(GOAL), MotorSource.AUTONOMOUS, .35);
        assertEquals(3, motion.calls); assertEquals(0, original.moves);
        phase.set("breaking");
        port.goToPreserving(Vec3d.ofBottomCenter(GOAL), MotorSource.AUTONOMOUS, .65, Set.of(ORE)); // pickup
        phase.set("returning_to_service_anchor");
        port.goToGroundOnly(Vec3d.ofBottomCenter(START), MotorSource.AUTONOMOUS, .45);
        assertEquals(5, motion.calls); assertEquals(0, original.moves); assertTrue(motion.owns);
    }
    @Test void blacklistIsExplicitAndExactStanceContractsSurviveDispatchToConcept() {
        var original = new Original(); var captured = new AtomicReference<ConceptApproachTrial.TravelRequest>();
        var recoveryRef = new AtomicReference<Runnable>();
        var motion = new Motion() {
            @Override public void start(ConceptApproachTrial.TravelRequest request, Runnable recovery) {
                captured.set(request); recoveryRef.set(recovery);
            }
        };
        var port = ConceptApproachTrial.wrap(original, motion, () -> "portal", null, name -> !name.equals("goToGroundOnly"));
        var stance = com.wavy.andynative.planner.QuantizedStanceGoal.aboveSupport(GOAL.down(),
            new Vec3d(GOAL.getX() + .32, GOAL.getY(), GOAL.getZ() + .68), .07, true, true);
        port.goToStanceWithoutDigging(stance, MotorSource.REPLAY);
        var request = captured.get();
        assertSame(stance, request.stance()); assertEquals(stance.navigationPoint(), request.point());
        assertEquals(.07, request.radius()); assertEquals(MotorSource.REPLAY, request.source());
        assertFalse(request.allowDigging()); assertTrue(request.forbidSprintJump()); assertEquals(0, original.moves);
        recoveryRef.get().run(); assertEquals(1, original.moves);
        captured.set(null);
        port.goToGroundOnly(Vec3d.ofBottomCenter(START), MotorSource.AUTONOMOUS, .45);
        assertNull(captured.get()); assertEquals(2, original.moves);
        var controls = ConceptApproachTrial.travelControls(GrowEdge.Skill.ASCENDING, true, 0, 0, true);
        assertFalse(controls.sprint()); assertTrue(controls.jump());
    }

    static GrowEdge edge(GrowEdge.Skill motor, BlockPos from, BlockPos to, Set<BlockPos> edits) {
        return new GrowEdge(motor, from, to, edits, Set.of(), List.of(), 0, 0, 0);
    }
    @Test void arbitraryBearingTravelIsAcceptedWithoutAxisRestrictionAndUnsupportedDiggingIsExplicit() {
        assertEquals("", ConceptApproachTrial.unsupported(edge(GrowEdge.Skill.RUN, START, GOAL, Set.of()), Set.of()));
        assertEquals("", ConceptApproachTrial.unsupported(edge(GrowEdge.Skill.ASCENDING, START, GOAL.up(8), Set.of()), Set.of()));
        assertEquals("", ConceptApproachTrial.unsupported(edge(GrowEdge.Skill.DIG_SIDE, START, START.east(4), Set.of()), Set.of()));
        assertEquals("CONCEPT_MOTOR_NOT_WIRED:DIG_SIDE",
            ConceptApproachTrial.unsupported(edge(GrowEdge.Skill.DIG_SIDE, START, GOAL, Set.of()), Set.of()));
        assertEquals("CONCEPT_MOTOR_NOT_WIRED:DIG_STAIR_UP",
            ConceptApproachTrial.unsupported(edge(GrowEdge.Skill.DIG_STAIR_UP, START, GOAL.up(), Set.of()), Set.of()));
    }
    @Test void digdownUsesBoundedNativeGeometryAndNeverMinesTheResource() {
        assertEquals("", ConceptApproachTrial.unsupported(edge(GrowEdge.Skill.DIG_DOWN, START, START.down(4), Set.of(START.down())), Set.of(ORE)));
        assertEquals("PROTECTED_RESOURCE_IN_CONCEPT_EDITS",
            ConceptApproachTrial.unsupported(edge(GrowEdge.Skill.DIG_DOWN, GOAL, GOAL.down(4), Set.of(ORE)), Set.of(ORE)));
        assertEquals("INVALID_NATIVE_DIGDOWN_GEOMETRY",
            ConceptApproachTrial.unsupported(edge(GrowEdge.Skill.DIG_DOWN, START, START.down().east(), Set.of()), Set.of()));
    }
    @Test void finalizedSearchHandsOffExactMacroPhasesWithoutRerunningAStar() {
        var search = new ConceptGrowSearch(new ConceptGrowSearchTest.World(), START, GOAL, 42);
        assertThrows(IllegalStateException.class, search::executionRoute);
        ConceptGrowSearchTest.finish(search);
        var route = search.executionRoute();
        assertEquals(START, route.getFirst().from()); assertEquals(GOAL, route.getLast().to());
        assertTrue(route.stream().allMatch(GrowEdge::travel));
        assertEquals(route, search.executionRoute());
    }
    @Test void executionUsesTheSameMotorBindingsAsTheConceptPreviewAndTurnsBeforeMoving() {
        var run = ConceptApproachTrial.travelControls(GrowEdge.Skill.RUN, true, 2, 0);
        assertTrue(run.forward()); assertFalse(run.jump()); assertFalse(run.sprint()); assertFalse(run.attack());
        var ascending = ConceptApproachTrial.travelControls(GrowEdge.Skill.ASCENDING, true, 0, 0);
        assertTrue(ascending.forward()); assertTrue(ascending.jump()); assertTrue(ascending.sprint());
        var turning = ConceptApproachTrial.travelControls(GrowEdge.Skill.ASCENDING, false, 4, 0);
        assertFalse(turning.forward()); assertFalse(turning.jump()); assertFalse(turning.sprint());
        assertEquals(4, turning.mouseDx());
    }
}
