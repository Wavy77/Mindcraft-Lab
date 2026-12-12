package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonParser;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class ConceptReplayJournalTest {
    @TempDir Path directory;

    @Test void tracingPreservesSearchResultAndRecordsOrderedBranchDecisions() throws Exception {
        var start = new BlockPos(0, 63, 0); var goal = start.add(12, 0, 7);
        var plain = new ConceptGrowSearch(new ConceptGrowSearchTest.World(), start, goal, 123);
        var traced = new ConceptGrowSearch(new ConceptGrowSearchTest.World(), start, goal, 123);
        var journal = traced.recordTo(directory, "synthetic_world_test", "test-request");
        for (int i = 0; i < 950 && plain.running(); i++) plain.advance(Long.MAX_VALUE);
        for (int i = 0; i < 950 && traced.running(); i++) traced.advance(Long.MAX_VALUE);
        var a = plain.snapshot("fixture", "minecraft:overworld");
        var b = traced.snapshot("fixture", "minecraft:overworld"); b.remove("concept_replay_log");
        assertEquals(a, b, "recording must not change logical route selection or costs");
        traced.closeReplay(); assertTrue(journal.awaitWrites());
        var rows = Files.readAllLines(journal.path()).stream().map(line -> JsonParser.parseString(line).getAsJsonObject()).toList();
        assertEquals("request_started", rows.getFirst().get("event").getAsString());
        assertEquals("request_finished", rows.getLast().get("event").getAsString());
        assertTrue(rows.stream().anyMatch(row -> row.get("event").getAsString().equals("route_selected")));
        assertTrue(rows.stream().anyMatch(row -> row.get("event").getAsString().equals("route_finalized")));
        assertTrue(rows.stream().anyMatch(row -> row.get("event").getAsString().equals("route_concept_update")));
        var updateTimes = new java.util.HashMap<Long, Long>();
        long previous = Long.MIN_VALUE, sequence = 0;
        for (var row : rows) {
            long timestamp = Long.parseLong(row.get("monotonic_nanos").getAsString());
            assertTrue(timestamp >= previous); previous = timestamp;
            assertTrue(row.get("seq").getAsLong() > sequence); sequence = row.get("seq").getAsLong();
            if (row.get("event").getAsString().equals("route_assessed")) assertTrue(row.getAsJsonObject("data").has("parent"));
            var data = row.getAsJsonObject("data");
            if (row.get("event").getAsString().equals("route_concept_update")) {
                assertTrue(data.has("id") && data.has("parent") && data.has("update_index") && data.has("node_boundary"));
                assertTrue(data.getAsJsonObject("assessment").has("concepts"));
                updateTimes.put(data.get("id").getAsLong(), timestamp);
            }
            if (row.get("event").getAsString().equals("route_assessed") && updateTimes.containsKey(data.get("id").getAsLong()))
                assertTrue(timestamp >= updateTimes.get(data.get("id").getAsLong()));
        }
        Files.copy(journal.path(), Path.of("build", "concept-replay-fixture.jsonl"), StandardCopyOption.REPLACE_EXISTING);
    }
}
