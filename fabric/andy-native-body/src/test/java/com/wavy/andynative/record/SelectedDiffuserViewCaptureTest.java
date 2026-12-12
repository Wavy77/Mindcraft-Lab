package com.wavy.andynative.record;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.wavy.andynative.perception.EyeRayPerception;
import com.wavy.andynative.perception.EyeRayPerceptionTest;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

final class SelectedDiffuserViewCaptureTest {
    @TempDir Path logs;
    static JsonObject selection(String concept) {
        var view=EyeRayPerception.sample(EyeRayPerceptionTest.tree(),EyeRayPerceptionTest.POSE,true);
        view.addProperty("sample_id",17);
        var selected=new JsonObject();selected.addProperty("goal_concept",concept);
        selected.addProperty("x",0);selected.addProperty("y",63);selected.addProperty("z",0);
        selected.addProperty("activation",.487);selected.addProperty("threshold",.45);
        selected.addProperty("candidate_count",3);selected.addProperty("route_id",52);selected.addProperty("virtual_ms",2000);
        selected.addProperty("selection_policy","uniform_random_distinct_qualifying_diffuser_positions");
        selected.add("view",view);return selected;
    }
    @ParameterizedTest @ValueSource(strings={"TREE","LAVA_POOL","FUTURE_VISUAL"})
    void eachNamedConceptWritesItsOwnFrozenPngAndFullSnapshot(String concept) throws Exception {
        var context=new JsonObject();context.addProperty("origin","capture-test");context.addProperty("request_id","request-one");
        var journal=new ConceptSearchJournal(logs,context);var selected=selection(concept);
        var original=selected.deepCopy();var descriptor=journal.captureSelectedView(4,selected);
        selected.getAsJsonObject("view").getAsJsonArray("blocks").remove(0);
        journal.event("concept_destination_selected",4,descriptor);journal.close();assertTrue(journal.awaitWrites());
        assertEquals("written",journal.selectedViewArtifact().get("state").getAsString());
        var metadata=JsonParser.parseString(Files.readString(Path.of(descriptor.get("snapshot").getAsString()))).getAsJsonObject();
        assertEquals(original,metadata.getAsJsonObject("selection"));assertEquals(context,metadata.getAsJsonObject("context"));
        assertEquals(49,metadata.getAsJsonObject("selection").getAsJsonObject("view").getAsJsonArray("rays").size());
        assertFalse(metadata.getAsJsonObject("artifact").get("rgb_framebuffer_capture").getAsBoolean());
        var image=ImageIO.read(Path.of(descriptor.get("png").getAsString()).toFile());
        assertEquals(SelectedDiffuserViewCapture.WIDTH,image.getWidth());assertEquals(SelectedDiffuserViewCapture.HEIGHT,image.getHeight());
        assertTrue(Files.readString(journal.path()).contains(descriptor.get("png").getAsString()));
    }
    @Test void writingAnImageCannotCancelOrDiscardTheSearchJournal() throws Exception {
        var journal=new ConceptSearchJournal(logs,new JsonObject());var selected=selection("TREE");
        var descriptor=SelectedDiffuserViewCapture.descriptor(journal.path(),selected);
        Files.createDirectory(Path.of(descriptor.get("png").getAsString()));
        journal.captureSelectedView(1,selected);
        journal.event("search_finished",1,new JsonObject());journal.close();assertTrue(journal.awaitWrites());
        assertEquals("failed",journal.selectedViewArtifact().get("state").getAsString());
        String text=Files.readString(journal.path());assertTrue(text.contains("search_finished"));assertTrue(text.contains("request_finished"));
    }
    @Test void imageRepresentsRayOrderAndKeepsMissDistinctFromUnknown() throws Exception {
        var capture=new JsonObject();capture.add("selection",selection("TREE"));
        var view=capture.getAsJsonObject("selection").getAsJsonObject("view");
        view.getAsJsonArray("rays").get(0).getAsJsonObject().addProperty("type","unavailable");
        var image=SelectedDiffuserViewCapture.render(capture);
        int y=SelectedDiffuserViewCapture.GRID_Y+3;
        assertNotEquals(image.getRGB(SelectedDiffuserViewCapture.GRID_X+3,y),
            image.getRGB(SelectedDiffuserViewCapture.GRID_X+SelectedDiffuserViewCapture.CELL_WIDTH+3,y));
        ImageIO.write(image,"png",Path.of(System.getProperty("java.io.tmpdir"),"andy-selected-diffuser-view-preview.png").toFile());
    }
}
