package com.wavy.andynative.record;

import com.wavy.andynative.search.BlockSearch;
import com.wavy.andynative.control.BreathingGoalSearch;
import com.wavy.andynative.task.NativeTargeting;
import java.io.BufferedWriter;
import java.io.Closeable;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import net.minecraft.util.math.BlockPos;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Writes the top ranked candidates through at least the selected block. */
public final class RankingDecisionLogger implements Closeable {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/ranking_log");
    private static final int DEFAULT_VISIBLE_RANKS = 5;
    private static final int MAX_FLUID_DECISION_LINES = 100;

    private BufferedWriter writer;
    private Path logPath;

    public RankingDecisionLogger(Path directory) {
        try {
            Files.createDirectories(directory);
            String timestamp = DateTimeFormatter.ISO_INSTANT.format(Instant.now()).replace(':', '-');
            logPath = directory.resolve("rankings_" + timestamp + ".txt");
            writer = Files.newBufferedWriter(
                logPath,
                StandardCharsets.UTF_8,
                StandardOpenOption.CREATE_NEW,
                StandardOpenOption.WRITE
            );
            writer.write("[schema] andy_block_ranking_v2\n");
            writer.write("[schema_extension] andy_fluid_ranking_v4\n");
            writer.write("[schema_extension] andy_air_escape_ranking_v1\n");
            writer.flush();
            LOGGER.info("Started Andy block ranking log {}", logPath);
        } catch (IOException error) {
            writer = null;
            logPath = null;
            LOGGER.warn("Could not start Andy block ranking log in {}", directory, error);
        }
    }

    public synchronized void recordDecision(
        long worldTick,
        String query,
        int requested,
        int alreadyCollected,
        BlockPos origin,
        List<BlockSearch.Candidate> candidates,
        int selectedIndex,
        NativeTargeting.InteractionStance stance,
        Map<BlockPos, String> outcomes
    ) {
        if (writer == null || selectedIndex < 0 || selectedIndex >= candidates.size()) return;
        BlockSearch.Candidate selected = candidates.get(selectedIndex);
        try {
            writer.write(String.format(
                Locale.ROOT,
                "[decision] world_tick=%d query=%s progress=%d/%d origin=%s selected_rank=%d selected_patch_rank=%s selected_patch=%s selected=%s stance=%s%n",
                worldTick,
                safe(query),
                alreadyCollected,
                requested,
                coordinate(origin),
                selectedIndex + 1,
                safe(selected.metadata().getOrDefault("patch_rank", "none")),
                safe(selected.metadata().getOrDefault("patch_id", "none")),
                coordinate(selected.coord()),
                coordinate(stance.feet())
            ));
            int visibleRanks = Math.min(candidates.size(), Math.max(DEFAULT_VISIBLE_RANKS, selectedIndex + 1));
            for (int index = 0; index < visibleRanks; index++) {
                BlockSearch.Candidate candidate = candidates.get(index);
                String outcome = index == selectedIndex
                    ? "SELECTED"
                    : outcomes.getOrDefault(
                        candidate.coord(),
                        index < selectedIndex ? "REJECTED_UNSPECIFIED" : "NOT_EVALUATED_AFTER_SELECTION"
                    );
                writer.write(String.format(
                    Locale.ROOT,
                    "[rank %d] coord=%s block=%s score=%.4f distance=%.3f y_delta=%d outcome=%s strategy=%s cluster=%d reasons=%s metadata=%s%n",
                    index + 1,
                    coordinate(candidate.coord()),
                    safe(candidate.blockName()),
                    candidate.score(),
                    candidate.distance(),
                    candidate.yDifference(),
                    safe(outcome),
                    safe(candidate.strategy()),
                    candidate.clusterSize(),
                    safe(String.join(",", candidate.reasons())),
                    safe(new TreeMap<>(candidate.metadata()).toString())
                ));
            }
            writer.write("[end decision]\n");
            writer.flush();
        } catch (IOException error) {
            LOGGER.warn("Could not append Andy block ranking decision {}", logPath, error);
            closeWriter();
        }
    }

    public synchronized Path logPath() {
        return logPath;
    }

    /** Records every quality-air candidate considered by the emergency route
     * search, through at least the selected rank and within the shared 100-line
     * decision cap. */
    public synchronized void recordAirEscapeDecision(
        long worldTick,
        BlockPos origin,
        int horizontalRadius,
        int verticalRadius,
        List<BreathingGoalSearch.Candidate> candidates,
        BlockPos selected
    ) {
        if (writer == null) return;
        try {
            int selectedIndex = -1;
            for (int index = 0; index < candidates.size(); index++) {
                if (candidates.get(index).feet().equals(selected)) {
                    selectedIndex = index;
                    break;
                }
            }
            int visible = Math.min(
                candidates.size(),
                Math.min(MAX_FLUID_DECISION_LINES - 2, Math.max(DEFAULT_VISIBLE_RANKS, selectedIndex + 1))
            );
            writer.write(String.format(
                Locale.ROOT,
                "[air escape decision] world_tick=%d origin=%s horizontal_radius=%d vertical_radius=%d required_vertical_air=%d required_connected_air=%d candidates=%d selected_rank=%s selected=%s result=%s%n",
                worldTick,
                coordinate(origin),
                horizontalRadius,
                verticalRadius,
                BreathingGoalSearch.REQUIRED_VERTICAL_AIR,
                BreathingGoalSearch.REQUIRED_CONNECTED_AIR,
                candidates.size(),
                selectedIndex < 0 ? "none" : Integer.toString(selectedIndex + 1),
                coordinateOrNone(selected),
                selected == null ? "NO_REACHABLE_QUALITY_AIR" : "SELECTED"
            ));
            for (int index = 0; index < visible; index++) {
                BreathingGoalSearch.Candidate candidate = candidates.get(index);
                String outcome = index == selectedIndex
                    ? "SELECTED"
                    : selected == null ? "NOT_REACHABLE_OR_NOT_SELECTED" : "HIGHER_ROUTE_COST";
                writer.write(String.format(
                    Locale.ROOT,
                    "[air escape rank %d] feet=%s score=%.4f direct_distance=%.3f vertical_air=%d connected_air=%d outcome=%s%n",
                    index + 1,
                    coordinate(candidate.feet()),
                    candidate.score(),
                    candidate.directDistance(),
                    candidate.verticalAir(),
                    candidate.connectedAir(),
                    outcome
                ));
            }
            writer.write("[end air escape decision]\n");
            writer.flush();
        } catch (IOException error) {
            LOGGER.warn("Could not append Andy air escape ranking decision {}", logPath, error);
            closeWriter();
        }
    }

    /** Records water/lava discovery even when no candidate survives far
     * enough to produce a selected interaction target. */
    public synchronized void recordFluidDecision(
        long worldTick,
        String query,
        BlockPos origin,
        int horizontalRadius,
        int verticalRadius,
        NativeTargeting.SourceFluidSearchResult search,
        NativeTargeting.InteractionTarget selected,
        Map<BlockPos, FluidAccess> accessBySource
    ) {
        if (writer == null) return;
        BlockPos selectedBlock = selected == null ? null : selected.block();
        try {
            List<NativeTargeting.FluidCandidateEvaluation> ordered = new ArrayList<>(search.evaluations());
            ordered.sort(Comparator
                .comparingInt((NativeTargeting.FluidCandidateEvaluation evaluation) ->
                    fluidPriority(evaluation, accessBySource))
                .thenComparingInt(evaluation -> {
                    FluidAccess access = accessBySource.get(evaluation.coord());
                    return access == null ? Integer.MAX_VALUE : access.obstructionCount();
                })
                .thenComparingDouble(evaluation -> {
                    FluidAccess access = accessBySource.get(evaluation.coord());
                    return access == null ? Double.POSITIVE_INFINITY : access.routeCost();
                })
                .thenComparingDouble(NativeTargeting.FluidCandidateEvaluation::score)
                .thenComparingInt(evaluation -> evaluation.coord().getX())
                .thenComparingInt(evaluation -> evaluation.coord().getY())
                .thenComparingInt(evaluation -> evaluation.coord().getZ()));
            int rankLines = Math.min(ordered.size(), MAX_FLUID_DECISION_LINES - 2);
            writer.write(String.format(
                Locale.ROOT,
                "[fluid decision] world_tick=%d query=%s origin=%s horizontal_radius=%d vertical_radius=%d scanned=%d source_blocks=%d raw_retained=%d interaction_candidates=%d logged_ranks=%d omitted_ranks=%d selected=%s result=%s%n",
                worldTick,
                safe(query),
                coordinate(origin),
                horizontalRadius,
                verticalRadius,
                search.scannedBlocks(),
                search.sourceBlocks(),
                search.rawRetained(),
                search.candidates().size(),
                rankLines,
                Math.max(0, ordered.size() - rankLines),
                coordinateOrNone(selectedBlock),
                selectedBlock == null ? "NO_REACHABLE_SOURCE" : "SELECTED"
            ));
            int rank = 0;
            for (NativeTargeting.FluidCandidateEvaluation evaluation : ordered.subList(0, rankLines)) {
                rank++;
                FluidAccess access = accessBySource.get(evaluation.coord());
                String outcome = selectedBlock != null && selectedBlock.equals(evaluation.coord())
                    ? "SELECTED"
                    : access == null ? evaluation.outcome() : access.outcome();
                writer.write(String.format(
                    Locale.ROOT,
                    "[fluid rank %d] coord=%s score=%.4f outcome=%s access=%s current_visible=%s route_nodes=%d swim_steps=%d placement_steps=%d route_cost=%.4f ray_obstructions=%d upstream_trace_steps=%d stance=%s%n",
                    rank,
                    coordinate(evaluation.coord()),
                    evaluation.score(),
                    safe(outcome),
                    access == null ? "NONE" : safe(access.access()),
                    access != null && access.currentVisible(),
                    access == null ? 0 : access.routeNodes(),
                    access == null ? 0 : access.swimSteps(),
                    access == null ? 0 : access.placementSteps(),
                    access == null ? Double.POSITIVE_INFINITY : access.routeCost(),
                    access == null ? 0 : access.obstructionCount(),
                    access == null ? 0 : access.upstreamTraceSteps(),
                    coordinateOrNone(evaluation.stanceFeet())
                ));
            }
            writer.write("[end fluid decision]\n");
            writer.flush();
        } catch (IOException error) {
            LOGGER.warn("Could not append Andy fluid ranking decision {}", logPath, error);
            closeWriter();
        }
    }

    /** Visibility-first feedback telemetry. Only water that Andy could
     * presently see, and bounded traces originating from it, are emitted. */
    public synchronized void recordWaterFeedback(
        long worldTick,
        BlockPos origin,
        NativeTargeting.WaterObservation observation,
        List<NativeTargeting.UpstreamWaterTrace> traces,
        BlockPos selectedSource,
        BlockPos selectedStance,
        String result
    ) {
        if (writer == null) return;
        try {
            writer.write(String.format(
                Locale.ROOT,
                "[water feedback] world_tick=%d origin=%s scanned=%d exposed_water=%d visible_leads=%d traces=%d selected_source=%s selected_stance=%s result=%s%n",
                worldTick,
                coordinate(origin),
                observation.scannedBlocks(),
                observation.exposedWaterBlocks(),
                observation.leads().size(),
                traces.size(),
                coordinateOrNone(selectedSource),
                coordinateOrNone(selectedStance),
                safe(result)
            ));
            int lines = 1;
            int leadRank = 0;
            for (NativeTargeting.VisibleWaterLead lead : observation.leads()) {
                if (lines >= MAX_FLUID_DECISION_LINES - 1) break;
                leadRank++;
                lines++;
                writer.write(String.format(
                    Locale.ROOT,
                    "[water lead %d] coord=%s kind=%s level=%d falling=%s distance=%.3f%n",
                    leadRank,
                    coordinate(lead.pos()),
                    lead.source() ? "SOURCE" : "FLOWING",
                    lead.level(),
                    lead.falling(),
                    lead.distance()
                ));
            }
            int traceRank = 0;
            for (NativeTargeting.UpstreamWaterTrace trace : traces) {
                if (lines >= MAX_FLUID_DECISION_LINES - 1) break;
                traceRank++;
                lines++;
                writer.write(String.format(
                    Locale.ROOT,
                    "[water trace %d] seed=%s result=%s expanded=%d breadcrumbs=%d frontier=%s sources=%s%n",
                    traceRank,
                    coordinateOrNone(trace.seed()),
                    safe(trace.result()),
                    trace.expanded(),
                    trace.breadcrumbs().size(),
                    coordinateOrNone(trace.frontier()),
                    safe(trace.sources().stream().map(RankingDecisionLogger::coordinate).toList().toString())
                ));
            }
            writer.write("[end water feedback]\n");
            writer.flush();
        } catch (IOException error) {
            LOGGER.warn("Could not append Andy water feedback decision {}", logPath, error);
            closeWriter();
        }
    }

    @Override
    public synchronized void close() {
        closeWriter();
    }

    private void closeWriter() {
        if (writer == null) return;
        try {
            writer.flush();
            writer.close();
        } catch (IOException error) {
            LOGGER.warn("Could not close Andy block ranking log {}", logPath, error);
        } finally {
            writer = null;
        }
    }

    private static String coordinate(BlockPos position) {
        return position.getX() + "," + position.getY() + "," + position.getZ();
    }

    private static String coordinateOrNone(BlockPos position) {
        return position == null ? "none" : coordinate(position);
    }

    private static int fluidPriority(
        NativeTargeting.FluidCandidateEvaluation evaluation,
        Map<BlockPos, FluidAccess> accessBySource
    ) {
        FluidAccess access = accessBySource.get(evaluation.coord());
        if (access != null) return access.priority();
        return switch (evaluation.outcome()) {
            case "REJECTED_NO_NON_SUBMERGED_SAFE_RAYCAST_STANCE" -> 3;
            case "NOT_EVALUATED_AFTER_INTERACTION_LIMIT" -> 4;
            case "REJECTED_RAW_RANK_LIMIT" -> 5;
            default -> 6;
        };
    }

    public record FluidAccess(
        int priority,
        String outcome,
        String access,
        boolean currentVisible,
        int routeNodes,
        int swimSteps,
        int placementSteps,
        double routeCost,
        int obstructionCount,
        int upstreamTraceSteps
    ) {
    }

    private static String safe(String value) {
        return String.valueOf(value == null ? "" : value)
            .replaceAll("[\\r\\n]+", " ")
            .replaceAll("\\s+", " ")
            .trim();
    }
}
