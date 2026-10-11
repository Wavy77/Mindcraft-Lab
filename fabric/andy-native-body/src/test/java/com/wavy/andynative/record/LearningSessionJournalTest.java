package com.wavy.andynative.record;
import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
final class LearningSessionJournalTest {
    @TempDir Path directory;
    @Test void writesLinkedOrderedEvidenceAndFinalReasonWithoutBlockingProducers() throws Exception {
        var j = new LearningSessionJournal(directory.resolve("keystroke log"), "fixture", 42);
        j.tick(17); var p = new JsonObject(); p.addProperty("phase", "rising");
        j.sensation(p); j.event("timing_adjusted", p); j.finish("signal_cleared");
        j.event("ignored_after_close", p); j.awaitWrites();
        var status = j.status(); var learning = Files.readAllLines(Path.of(status.get("learning_path").getAsString()));
        var sensation = Files.readAllLines(Path.of(status.get("sensation_path").getAsString()));
        assertEquals(3, learning.size()); assertEquals(1, sensation.size());
        var first = JsonParser.parseString(learning.get(0)).getAsJsonObject();
        var last = JsonParser.parseString(learning.get(2)).getAsJsonObject();
        var sense = JsonParser.parseString(sensation.get(0)).getAsJsonObject();
        assertEquals(first.get("session_id"), sense.get("session_id"));
        assertTrue(last.get("seq").getAsLong() > sense.get("seq").getAsLong());
        assertEquals(17, sense.get("client_tick").getAsLong());
        assertEquals("session_finished", last.get("type").getAsString()); assertEquals("", status.get("error").getAsString());
    }
}
