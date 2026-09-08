package com.wavy.andynative.record;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.wavy.andynative.control.BreathingGoalSearch;
import com.wavy.andynative.search.BlockSearch;
import com.wavy.andynative.task.NativeTargeting;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class RankingDecisionLoggerTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void recordsAvailableTopRanksAndTheirSelectionOutcome() throws Exception {
        BlockSearch.Candidate rejected = candidate(new BlockPos(1, 64, 1), 0.9);
        BlockSearch.Candidate selected = candidate(new BlockPos(2, 64, 2), 0.8);
        RankingDecisionLogger logger = new RankingDecisionLogger(temporaryDirectory);
        logger.recordDecision(
            394,
            "oak_log",
            2,
            0,
            new BlockPos(0, 64, 0),
            List.of(rejected, selected),
            1,
            new NativeTargeting.InteractionStance(
                new BlockPos(2, 64, 1),
                new BlockPos(2, 64, 2),
                Vec3d.ofCenter(new BlockPos(2, 64, 2))
            ),
            Map.of(rejected.coord(), "REJECTED_ROUTE:no route")
        );
        Path path = logger.logPath();
        logger.close();

        String text = Files.readString(path);
        assertTrue(text.contains("selected_rank=2"));
        assertTrue(text.contains("[rank 1] coord=1,64,1"));
        assertTrue(text.contains("outcome=REJECTED_ROUTE:no route"));
        assertTrue(text.contains("[rank 2] coord=2,64,2"));
        assertTrue(text.contains("outcome=SELECTED"));
        assertTrue(text.contains("reasons=nearby,exposed"));
        assertTrue(text.contains("metadata={air_neighbors=2"));
    }

    @Test
    void limitsOrdinarySelectionsToTheTopFiveRanks() throws Exception {
        List<BlockSearch.Candidate> candidates = candidates(10);
        RankingDecisionLogger logger = new RankingDecisionLogger(temporaryDirectory);
        logger.recordDecision(
            395,
            "stone",
            1,
            0,
            new BlockPos(0, 64, 0),
            candidates,
            1,
            stanceFor(candidates.get(1)),
            Map.of()
        );
        Path path = logger.logPath();
        logger.close();

        String text = Files.readString(path);
        assertTrue(text.contains("[rank 5]"));
        assertFalse(text.contains("[rank 6]"));
    }

    @Test
    void expandsPastFiveOnlyFarEnoughToIncludeTheSelection() throws Exception {
        List<BlockSearch.Candidate> candidates = candidates(10);
        RankingDecisionLogger logger = new RankingDecisionLogger(temporaryDirectory);
        logger.recordDecision(
            396,
            "stone",
            1,
            0,
            new BlockPos(0, 64, 0),
            candidates,
            7,
            stanceFor(candidates.get(7)),
            Map.of()
        );
        Path path = logger.logPath();
        logger.close();

        String text = Files.readString(path);
        assertTrue(text.contains("selected_rank=8"));
        assertTrue(text.contains("[rank 8]"));
        assertTrue(text.contains("[rank 8] coord=8,64,8"));
        assertTrue(text.contains("outcome=SELECTED"));
        assertFalse(text.contains("[rank 9]"));
    }

    @Test
    void ranksVisibleAndNoDigAccessibleSourcesAheadOfRejectedSources() throws Exception {
        BlockPos visibleSource = new BlockPos(1, 63, 0);
        BlockPos occludedSource = new BlockPos(2, 63, 0);
        BlockPos walkingSource = new BlockPos(3, 63, 0);
        NativeTargeting.SourceFluidSearchResult search = new NativeTargeting.SourceFluidSearchResult(
            List.of(),
            List.of(
                new NativeTargeting.FluidCandidateEvaluation(
                    walkingSource, 1.0, true, "INTERACTION_STANCE_ACCEPTED", new BlockPos(3, 64, 1)
                ),
                new NativeTargeting.FluidCandidateEvaluation(
                    occludedSource, 2.0, true, "REJECTED_NO_NON_SUBMERGED_SAFE_RAYCAST_STANCE", null
                ),
                new NativeTargeting.FluidCandidateEvaluation(
                    visibleSource, 9.0, true, "INTERACTION_STANCE_ACCEPTED", new BlockPos(0, 64, 0)
                )
            ),
            125,
            3,
            3,
            2,
            Map.of()
        );
        NativeTargeting.InteractionTarget selected = new NativeTargeting.InteractionTarget(
            visibleSource,
            new NativeTargeting.InteractionStance(
                new BlockPos(0, 64, 0),
                visibleSource,
                Vec3d.ofCenter(visibleSource)
            )
        );
        RankingDecisionLogger logger = new RankingDecisionLogger(temporaryDirectory);
        logger.recordFluidDecision(
            397,
            "water",
            new BlockPos(0, 64, 0),
            48,
            24,
            search,
            selected,
            Map.of(
                visibleSource,
                new RankingDecisionLogger.FluidAccess(
                    0, "ACCEPTED_VISIBLE_FROM_CURRENT_NON_SUBMERGED_POSITION", "CURRENT_VISIBLE", true,
                    0, 0, 0, 0.0, 0, 0
                ),
                walkingSource,
                new RankingDecisionLogger.FluidAccess(
                    1, "ACCEPTED_DRY_STANCE_REACHABLE_WITHOUT_DIGGING", "WALK_NO_DIG", false,
                    4, 0, 0, 4.0, 0, 0
                )
            )
        );
        Path path = logger.logPath();
        logger.close();

        String text = Files.readString(path);
        assertTrue(text.contains("[fluid decision] world_tick=397 query=water"));
        assertTrue(text.contains("source_blocks=3"));
        assertTrue(text.contains("[fluid rank 1] coord=1,63,0 score=9.0000 outcome=SELECTED access=CURRENT_VISIBLE"));
        assertTrue(text.contains("[fluid rank 2] coord=3,63,0 score=1.0000 outcome=ACCEPTED_DRY_STANCE_REACHABLE_WITHOUT_DIGGING access=WALK_NO_DIG"));
        assertTrue(text.contains("[fluid rank 3] coord=2,63,0 score=2.0000 outcome=REJECTED_NO_NON_SUBMERGED_SAFE_RAYCAST_STANCE access=NONE"));
        assertTrue(text.contains("[end fluid decision]"));
    }

    @Test
    void capsEachFluidDecisionAtOneHundredTotalLines() throws Exception {
        List<NativeTargeting.FluidCandidateEvaluation> evaluations = IntStream.range(0, 110)
            .mapToObj(index -> new NativeTargeting.FluidCandidateEvaluation(
                new BlockPos(index, 63, 0),
                index,
                true,
                "REJECTED_RAW_RANK_LIMIT",
                null
            ))
            .toList();
        NativeTargeting.SourceFluidSearchResult search = new NativeTargeting.SourceFluidSearchResult(
            List.of(), evaluations, 461_041, 110, 110, 98, Map.of()
        );
        RankingDecisionLogger logger = new RankingDecisionLogger(temporaryDirectory);
        logger.recordFluidDecision(
            398,
            "water",
            new BlockPos(0, 64, 0),
            48,
            24,
            search,
            null,
            Map.of()
        );
        Path path = logger.logPath();
        logger.close();

        String text = Files.readString(path);
        assertTrue(text.contains("logged_ranks=98 omitted_ranks=12"));
        assertTrue(text.lines().filter(line -> line.startsWith("[fluid rank ")).count() == 98);
    }

    @Test
    void recordsOnlyVisibleWaterLeadsAndTheirBoundedUpstreamTraces() throws Exception {
        BlockPos flow = new BlockPos(-420, 36, 234);
        BlockPos source = new BlockPos(-420, 36, 237);
        NativeTargeting.WaterObservation observation = new NativeTargeting.WaterObservation(
            List.of(new NativeTargeting.VisibleWaterLead(
                flow, false, 6, false, Vec3d.ofCenter(flow), 3.25
            )),
            4_513,
            7
        );
        NativeTargeting.UpstreamWaterTrace trace = new NativeTargeting.UpstreamWaterTrace(
            flow,
            List.of(flow, new BlockPos(-420, 36, 235), source),
            List.of(source),
            3,
            "SOURCE_TRACED"
        );
        RankingDecisionLogger logger = new RankingDecisionLogger(temporaryDirectory);
        logger.recordWaterFeedback(
            399,
            new BlockPos(-422, 36, 231),
            observation,
            List.of(trace),
            source,
            new BlockPos(-420, 36, 233),
            "SOURCE_APPROACH_SELECTED"
        );
        Path path = logger.logPath();
        logger.close();

        String text = Files.readString(path);
        assertTrue(text.contains("andy_fluid_ranking_v4"));
        assertTrue(text.contains("[water lead 1] coord=-420,36,234 kind=FLOWING"));
        assertTrue(text.contains("[water trace 1] seed=-420,36,234 result=SOURCE_TRACED"));
        assertTrue(text.contains("selected_stance=-420,36,233 result=SOURCE_APPROACH_SELECTED"));
    }

    @Test
    void recordsQualityAirRankingThroughTheSelectedRouteGoal() throws Exception {
        List<BreathingGoalSearch.Candidate> candidates = IntStream.range(0, 8)
            .mapToObj(index -> new BreathingGoalSearch.Candidate(
                new BlockPos(index, 64, 0),
                4,
                6 + index,
                index + 1.0,
                index + 0.5
            ))
            .toList();
        RankingDecisionLogger logger = new RankingDecisionLogger(temporaryDirectory);
        logger.recordAirEscapeDecision(
            400,
            new BlockPos(0, 50, 0),
            16,
            24,
            candidates,
            candidates.get(6).feet()
        );
        Path path = logger.logPath();
        logger.close();

        String text = Files.readString(path);
        assertTrue(text.contains("andy_air_escape_ranking_v1"));
        assertTrue(text.contains("selected_rank=7 selected=6,64,0"));
        assertTrue(text.contains("[air escape rank 7] feet=6,64,0"));
        assertTrue(text.contains("outcome=SELECTED"));
        assertFalse(text.contains("[air escape rank 8]"));
    }

    private static List<BlockSearch.Candidate> candidates(int count) {
        return IntStream.range(0, count)
            .mapToObj(index -> candidate(new BlockPos(index + 1, 64, index + 1), 1.0 - (index * 0.01)))
            .toList();
    }

    private static NativeTargeting.InteractionStance stanceFor(BlockSearch.Candidate candidate) {
        BlockPos feet = candidate.coord().west();
        return new NativeTargeting.InteractionStance(feet, candidate.coord(), Vec3d.ofCenter(candidate.coord()));
    }

    private static BlockSearch.Candidate candidate(BlockPos coordinate, double score) {
        return new BlockSearch.Candidate(
            coordinate,
            "oak_log",
            BlockSearch.Family.LOG,
            score,
            3.0,
            0,
            List.of("nearby", "exposed"),
            3,
            "vertical_trace",
            Map.of("air_neighbors", "2", "knowledge_bias", "0.5000")
        );
    }
}
