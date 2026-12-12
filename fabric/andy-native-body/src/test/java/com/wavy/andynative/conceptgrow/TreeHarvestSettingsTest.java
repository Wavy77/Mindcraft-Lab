package com.wavy.andynative.conceptgrow;
import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.*;
import com.wavy.andynative.perception.EyeRayPerceptionTest;
import java.nio.file.Path;
import java.util.*;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;

final class TreeHarvestSettingsTest {
    @Test void changesApplyToTheExistingObservationWithoutRecomputingOrChangingRecognition() {
        var observer=new EmbodiedConceptObserver();var settings=new TreeHarvestSettings();observer.treeSettings(settings);observer.goal("TREE");
        var view=ConceptFieldTest.view(2,4,0);view.addProperty("valid",true);
        observer.observeEdge(EmbodiedConceptTest.edge(GrowEdge.Skill.RUN,ConceptGrowSearchTest.START,ConceptGrowSearchTest.START),EyeRayPerceptionTest.POSE,view,1000);
        double score=observer.currentClose();assertTrue(score>.45&&score<.9);
        assertFalse(observer.reached(1000));var before=observer.snapshot().getAsJsonObject("values").deepCopy();
        var change=new JsonObject();change.addProperty("arrival_threshold",.45);change.addProperty("search_threshold",.45);settings.apply(change,false);
        assertTrue(observer.reached(1000));assertTrue(observer.treeSearchReady(1000));assertEquals(before,observer.snapshot().getAsJsonObject("values"));
        change.addProperty("arrival_threshold",.98);settings.apply(change,false);assertFalse(observer.reached(1000));
        assertEquals(score,observer.currentClose());assertFalse(observer.treeSearchReady(3000),"old observations cannot activate a search");
    }
    @Test void settingsPersistOnBodyAndInvalidEditsAreAtomic(@org.junit.jupiter.api.io.TempDir Path dir) {
        var settings=new TreeHarvestSettings();settings.load(dir.resolve("settings.json"));
        var edit=JsonParser.parseString("{\"search_threshold\":0.7,\"arrival_threshold\":0.98}").getAsJsonObject();settings.apply(edit,true);
        var reloaded=new TreeHarvestSettings();reloaded.load(dir.resolve("settings.json"));assertEquals(settings.json(),reloaded.json());
        edit.addProperty("search_threshold",.2);edit.addProperty("arrival_threshold",Double.NaN);
        assertThrows(IllegalArgumentException.class,()->settings.apply(edit,false));assertEquals(.7,settings.searchThreshold());
    }
    @Test void canopyEnvelopeIncludesGroundButDoesNotExpandAcrossFortyBlocks() {
        var bounds=TreeHarvestTask.hintBounds(new Box(900,120,900,960,130,960),110,3);
        assertTrue(bounds.getMinY()<=110);assertTrue(bounds.getBlockCountX()<=15);assertTrue(bounds.getBlockCountZ()<=15);
        assertTrue(bounds.getMaxY()-bounds.getMinY()<=32);
    }
    @Test void actualEyeLogsFeedLocalMiningWithoutAcceptingLeavesOrInventingAnUnseenTrunk() {
        var view=JsonParser.parseString("{\"blocks\":[{\"x\":1,\"y\":72,\"z\":-8,\"block\":\"minecraft:oak_log\"},{\"x\":2,\"y\":73,\"z\":-8,\"block\":\"minecraft:oak_leaves\"}]}").getAsJsonObject();
        var found=TreeHarvestTask.observedLogs(view);assertEquals(1,found.size());assertEquals(new BlockPos(1,72,-8),found.getFirst().coord());
        assertEquals("oak_log",found.getFirst().blockName());assertEquals("actual_eye",found.getFirst().strategy());
    }
}
