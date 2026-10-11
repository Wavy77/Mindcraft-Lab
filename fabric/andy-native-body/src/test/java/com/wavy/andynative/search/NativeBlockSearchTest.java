package com.wavy.andynative.search;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.wavy.andynative.search.BlockSearch.Candidate;
import com.wavy.andynative.search.BlockSearch.Context;
import com.wavy.andynative.search.BlockSearch.Observation;
import com.wavy.andynative.search.BlockSearch.Options;
import com.wavy.andynative.search.BlockSearch.Result;
import com.wavy.andynative.search.BlockSearch.Target;
import com.wavy.andynative.search.BlockSearch.WorldView;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.function.Predicate;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class NativeBlockSearchTest {
    private static final BlockPos ORIGIN = new BlockPos(0, 64, 0);

    @Test
    void dryGravelOutranksEquidistantFluidAdjacentGravel() {
        FakeWorld world = new FakeWorld();
        world.put(observation(3, 64, 0, "gravel", false, "", "", false, 0, 1, 5, 0, 0));
        world.put(observation(-3, 64, 0, "gravel", false, "", "", false, 0, 1, 5, 0, 2));
        Result result = run(new NativeBlockSearch(), Target.of("gravel", Set.of("gravel")), world, smallOptions(5));
        assertEquals(new BlockPos(3, 64, 0), result.candidates().getFirst().coord());
        assertTrue(result.candidates().getFirst().reasons().contains("dry_gravel"));
        assertTrue(result.candidates().stream().noneMatch(candidate -> candidate.reasons().contains("fluid_nearby")));
    }

    @Test
    void genericSearchFindsMatchingNearbyBlocksThroughThePublicApi() {
        FakeWorld world = new FakeWorld();
        world.put(block(2, 64, 0, "dirt"));

        BlockSearch search = new NativeBlockSearch();
        Result result = run(search, Target.of("dirt", Set.of("dirt")), world, smallOptions(8));

        assertEquals("found", result.status());
        assertEquals(List.of(new BlockPos(2, 64, 0)), result.candidates().stream().map(Candidate::coord).toList());
    }

    @Test
    void defaultRadiusExcludesAOtherwiseMatchingCandidateAtFortyNineBlocks() {
        FakeWorld world = new FakeWorld();
        world.put(block(49, 64, 0, "stone"));

        Result result = run(new NativeBlockSearch(), stone(), world, Options.defaults());

        assertEquals(BlockSearch.DEFAULT_RADIUS, result.radius());
        assertEquals("not_found_local", result.status());
    }

    @Test
    void configurableRadiusChangesCoverage() {
        FakeWorld world = new FakeWorld();
        world.put(block(9, 64, 0, "stone"));

        Result near = run(new NativeBlockSearch(), stone(), world, smallOptions(8));
        Result wider = run(new NativeBlockSearch(), stone(), world, smallOptions(9));

        assertEquals("not_found_local", near.status());
        assertEquals("found", wider.status());
    }

    @Test
    void stoneBelowGetsASoftBonusWithoutFilteringStoneAbove() {
        FakeWorld world = new FakeWorld();
        world.put(block(0, 62, 0, "stone"));
        world.put(block(0, 66, 0, "stone"));

        Result result = run(new NativeBlockSearch(), stone(), world, smallOptions(4));

        assertEquals(2, result.candidates().size());
        assertEquals(new BlockPos(0, 62, 0), result.candidates().getFirst().coord());
        assertTrue(result.candidates().getFirst().reasons().contains("below_player"));
        assertTrue(result.candidates().stream().anyMatch(candidate -> candidate.coord().equals(new BlockPos(0, 66, 0))));
    }

    @Test
    void logStrategyTracesAConnectedVerticalStack() {
        FakeWorld world = new FakeWorld();
        world.put(log(2, 64, 0, "oak_log"));
        world.put(log(2, 65, 0, "oak_log"));
        world.put(log(2, 66, 0, "oak_log"));

        Result result = run(new NativeBlockSearch(), Target.of("any_log", Set.of()), world, smallOptions(6));

        assertEquals("vertical_trace", result.strategy());
        assertTrue(result.candidates().stream().allMatch(candidate -> candidate.clusterSize() == 3));
        assertTrue(result.candidates().stream().allMatch(candidate -> candidate.reasons().contains("vertical_stack")));
    }

    @Test
    void oreStrategyGroupsAdjacentVariantsOfTheSameMineralOnly() {
        FakeWorld world = new FakeWorld();
        world.put(ore(2, 64, 0, "iron_ore", "iron"));
        world.put(ore(3, 64, 0, "deepslate_iron_ore", "iron"));
        world.put(ore(2, 65, 0, "gold_ore", "gold"));

        Result result = run(
            new NativeBlockSearch(),
            Target.of("iron_ore", Set.of("iron_ore", "deepslate_iron_ore")),
            world,
            smallOptions(6)
        );

        assertEquals("mineral_vein", result.strategy());
        assertEquals(2, result.candidates().size());
        assertTrue(result.candidates().stream().allMatch(candidate -> candidate.clusterSize() == 2));
    }

    @Test
    void fullyBuriedOreRemainsRankedInsteadOfBeingFilteredOut() {
        FakeWorld world = new FakeWorld();
        world.put(observation(
            2, 62, 0, "iron_ore", false, "iron", "", false, 0,
            0, 6, 6, 0
        ));

        Result result = run(
            new NativeBlockSearch(),
            Target.of("iron_ore", Set.of("iron_ore", "deepslate_iron_ore")),
            world,
            smallOptions(6)
        );

        assertEquals("found", result.status());
        assertEquals(new BlockPos(2, 62, 0), result.candidates().getFirst().coord());
        assertEquals("0", result.candidates().getFirst().metadata().get("air_neighbors"));
    }

    @Test
    void gravelStrategyDetectsAConnectedPatch() {
        FakeWorld world = new FakeWorld();
        world.put(block(1, 64, 0, "gravel"));
        world.put(block(2, 64, 0, "gravel"));
        world.put(block(2, 64, 1, "gravel"));

        Result result = run(
            new NativeBlockSearch(), Target.of("gravel", Set.of("gravel")), world, smallOptions(5)
        );

        assertEquals("gravel_patch", result.strategy());
        assertTrue(result.candidates().stream().allMatch(candidate -> candidate.clusterSize() == 3));
    }

    @Test
    void sourceFluidsRankAheadOfEquidistantFlowingFluids() {
        for (String fluid : List.of("water", "lava")) {
            FakeWorld world = new FakeWorld();
            world.put(fluid(2, 64, 0, fluid, false, 3));
            world.put(fluid(-2, 64, 0, fluid, true, 8));

            Result result = run(
                new NativeBlockSearch(), Target.of(fluid, Set.of()), world, smallOptions(4)
            );

            assertEquals(new BlockPos(-2, 64, 0), result.candidates().getFirst().coord());
            assertTrue(result.candidates().getFirst().reasons().contains("source_like"));
            assertTrue(result.candidates().stream().anyMatch(candidate -> candidate.reasons().contains("flowing")));
        }
    }

    @Test
    void sourceWaterQueryUsesTheSharedIncrementalScanWithoutRetainingFlow() {
        FakeWorld world = new FakeWorld();
        world.put(fluid(1, 64, 0, "water", false, 4));
        world.put(fluid(2, 64, 0, "water", true, 8));

        Result result = run(new NativeBlockSearch(), Target.of("water_source", Set.of()),
            world, smallOptions(4));

        assertEquals("found", result.status());
        assertEquals(List.of(new BlockPos(2, 64, 0)),
            result.rankedReservoir().stream().map(Candidate::coord).toList());
        assertTrue(result.candidates().getFirst().reasons().contains("source_like"));
    }

    @Test
    void emptySearchReturnsCleanNotFoundResult() {
        Result result = run(
            new NativeBlockSearch(), Target.of("diamond_ore", Set.of("diamond_ore")),
            new FakeWorld(), smallOptions(5)
        );

        assertEquals("not_found_local", result.status());
        assertTrue(result.candidates().isEmpty());
        assertEquals(0, result.rawCount());
    }

    @Test
    void largeSearchYieldsAtTheConfiguredPerTickBudget() {
        FakeWorld world = new FakeWorld();
        NativeBlockSearch search = new NativeBlockSearch();
        Options options = new Options(48, 20, 100, 100, BlockSearch.Weights.defaults());
        CompletableFuture<Result> future = search.findCandidates(stone(), new Context(world, ORIGIN), options);

        search.tick();

        assertFalse(future.isDone());
        assertTrue(world.observations <= 100, "one client tick exceeded its bounded scan budget");
        future.cancel(false);
        search.tick();
    }

    @Test
    void callersDependOnlyOnStableFindCandidatesBoundary() {
        FakeWorld world = new FakeWorld();
        world.put(block(1, 64, 0, "stone"));
        BlockSearch api = new NativeBlockSearch();

        CompletableFuture<Result> future = api.findCandidates(stone(), new Context(world, ORIGIN), smallOptions(3));
        while (!future.isDone()) api.tick();

        assertEquals("found", future.join().status());
    }

    @Test
    void rankingIsDeterministicForIdenticalWorldAndConfiguration() {
        FakeWorld world = new FakeWorld();
        world.put(block(1, 63, 0, "stone"));
        world.put(block(-1, 63, 0, "stone"));
        world.put(block(0, 63, 1, "stone"));

        Result first = run(new NativeBlockSearch(), stone(), world, smallOptions(4));
        world.observations = 0;
        Result second = run(new NativeBlockSearch(), stone(), world, smallOptions(4));

        assertEquals(first.candidates(), second.candidates());
    }

    @Test
    void connectedBlocksBecomeOnePatchAndOnlyABoundedBoundaryGetsRouteProbes() {
        FakeWorld world = new FakeWorld();
        for (int x = 1; x <= 3; x++) {
            for (int y = 63; y <= 65; y++) {
                for (int z = 1; z <= 3; z++) {
                    world.put(observation(x, y, z, "dirt", false, "", "", false, 0, 0, 6, 0, 0));
                }
            }
        }

        Result result = run(
            new NativeBlockSearch(), Target.of("dirt", Set.of("dirt")), world, smallOptions(8)
        );

        assertEquals("connected_patch", result.strategy());
        assertEquals(1, result.patches().size());
        assertEquals(27, result.patches().getFirst().size());
        assertEquals(6, result.patches().getFirst().frontier().size());
        Candidate interior = result.candidates().stream()
            .filter(candidate -> candidate.coord().equals(new BlockPos(2, 64, 2)))
            .findFirst()
            .orElseThrow();
        assertEquals("false", interior.metadata().get("patch_frontier"));
    }

    @Test
    void giantStoneRegionsAreSegmentedIntoBoundedPlanningPatches() {
        FakeWorld world = new FakeWorld();
        for (int x = -20; x < 20; x++) {
            world.put(observation(x, 64, 0, "stone", false, "", "", false, 0, 0, 6, 0, 0));
        }

        Result result = run(new NativeBlockSearch(), stone(), world, smallOptions(24));

        assertEquals(2, result.patches().size());
        assertTrue(result.patches().stream().allMatch(patch -> patch.size() <= 32));
        assertEquals(40, result.patches().stream().mapToInt(BlockSearch.Patch::size).sum());
    }

    private static Result run(BlockSearch search, Target target, FakeWorld world, Options options) {
        CompletableFuture<Result> future = search.findCandidates(target, new Context(world, ORIGIN), options);
        int ticks = 0;
        while (!future.isDone() && ticks++ < 20_000) search.tick();
        assertTrue(future.isDone(), "search did not complete within the test tick bound");
        return future.join();
    }

    private static Options smallOptions(int radius) {
        return new Options(radius, 20, 257, 128, BlockSearch.Weights.defaults());
    }

    private static Target stone() {
        return Target.of("stone", Set.of("stone"));
    }

    private static Observation block(int x, int y, int z, String name) {
        return observation(x, y, z, name, false, "", "", false, 0, 1, 5, 0, 0);
    }

    private static Observation log(int x, int y, int z, String name) {
        return observation(x, y, z, name, true, "", "", false, 0, 2, 4, 0, 0);
    }

    private static Observation ore(int x, int y, int z, String name, String family) {
        return observation(x, y, z, name, false, family, "", false, 0, 1, 5, 5, 0);
    }

    private static Observation fluid(int x, int y, int z, String name, boolean source, int level) {
        return observation(x, y, z, name, false, "", name, source, level, 1, 0, 0, 4);
    }

    private static Observation observation(
        int x,
        int y,
        int z,
        String blockName,
        boolean log,
        String oreFamily,
        String fluidName,
        boolean source,
        int fluidLevel,
        int airNeighbors,
        int solidNeighbors,
        int stoneNeighbors,
        int fluidNeighbors
    ) {
        return new Observation(
            new BlockPos(x, y, z), blockName, log, oreFamily, fluidName, source, fluidLevel,
            airNeighbors, solidNeighbors, stoneNeighbors, fluidNeighbors
        );
    }

    private static final class FakeWorld implements WorldView {
        private final Map<BlockPos, Observation> blocks = new HashMap<>();
        private Predicate<BlockPos> loaded = ignored -> true;
        private int observations;

        void put(Observation observation) {
            blocks.put(observation.position(), observation);
        }

        @Override
        public boolean isLoaded(BlockPos position) {
            return loaded.test(position);
        }

        @Override
        public Observation observe(BlockPos position) {
            observations++;
            return blocks.getOrDefault(
                position,
                new Observation(position, "air", false, "", "", false, 0, 6, 0, 0, 0)
            );
        }
    }
}
