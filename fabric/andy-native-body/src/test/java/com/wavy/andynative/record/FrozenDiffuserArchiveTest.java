package com.wavy.andynative.record;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.*;
import java.nio.file.*;
import java.util.concurrent.TimeUnit;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class FrozenDiffuserArchiveTest {
    @TempDir Path directory;
    static JsonObject snapshot() {
        var a=new JsonObject();a.add("selection",SelectedDiffuserViewCaptureTest.selection("TREE"));
        a.addProperty("dimension","minecraft:overworld");var observations=new JsonArray();
        for(int i=1;i<=2;i++) {
            var row=SelectedDiffuserViewCaptureTest.selection("TREE");row.addProperty("observation_id",i);
            row.addProperty("selected",i==1);row.addProperty("decision",i==1?"selected destination":"qualified and eligible; not selected by seeded random draw");
            row.getAsJsonObject("view").addProperty("yaw",i==1?0:180);
            var prefix=new JsonArray();var start=new JsonObject();start.addProperty("x",0);start.addProperty("y",63);start.addProperty("z",-2);prefix.add(start);row.add("prefix",prefix);
            var diffuser=new JsonObject();diffuser.addProperty("source_sample_id",i);row.add("diffuser",diffuser);observations.add(row);
        }
        a.add("observations",observations);a.add("decisions",new JsonArray());return a;
    }
    @Test void freezesExactObservationsAndExportsAllViewsAtOneCoordinateAfterRestart() throws Exception {
        var source=snapshot();Path journal=directory.resolve("run_concept_search_test.jsonl");
        Path archive=FrozenDiffuserArchive.freeze(journal,source).get(5,TimeUnit.SECONDS);
        source.getAsJsonArray("observations").remove(0);
        assertEquals(2,JsonParser.parseString(Files.readString(archive)).getAsJsonObject().getAsJsonArray("observations").size());
        FrozenDiffuserArchive.forgetCachedLatest(directory);
        var report=FrozenDiffuserArchive.inspect(directory,new BlockPos(0,63,0),"inspect").get(10,TimeUnit.SECONDS);
        assertEquals("written",report.get("state").getAsString(),report.toString());assertEquals(2,report.get("match_count").getAsInt());
        assertEquals(2,report.getAsJsonArray("artifacts").size());assertFalse(report.get("resampled").getAsBoolean());
        for(var entry:report.getAsJsonArray("artifacts")) assertTrue(Files.isRegularFile(Path.of(entry.getAsJsonObject().get("png").getAsString())));
        assertTrue(Files.isRegularFile(Path.of(report.getAsJsonArray("contact_sheets").get(0).getAsString())));
        assertEquals("diffuser_inspection",report.getAsJsonObject("graph").get("channel").getAsString());
        assertTrue(report.getAsJsonArray("decisions").get(1).getAsJsonObject().get("decision").getAsString().contains("random draw"));
        Files.copy(Path.of(report.getAsJsonArray("contact_sheets").get(0).getAsString()),
            Path.of(System.getProperty("java.io.tmpdir"),"andy-frozen-diffuser-contact-preview.png"),StandardCopyOption.REPLACE_EXISTING);
        Files.writeString(Path.of(System.getProperty("java.io.tmpdir"),"andy-frozen-diffuser-graph.json"),report.get("graph").toString());
    }
    @Test void latestRunReplacesOnlyDefaultLookupAndDoesNotDeleteOlderEvidence() throws Exception {
        Path old=FrozenDiffuserArchive.freeze(directory.resolve("old.jsonl"),snapshot()).get(5,TimeUnit.SECONDS);
        var next=snapshot();for(var row:next.getAsJsonArray("observations"))row.getAsJsonObject().addProperty("x",5);
        Path latest=FrozenDiffuserArchive.freeze(directory.resolve("new.jsonl"),next).get(5,TimeUnit.SECONDS);
        var noMatch=FrozenDiffuserArchive.inspect(directory,new BlockPos(0,63,0),"missing").get(5,TimeUnit.SECONDS);
        assertEquals("not_sampled",noMatch.get("state").getAsString());assertEquals(latest.toString(),noMatch.get("archive").getAsString());
        assertTrue(Files.isRegularFile(old));assertFalse(noMatch.get("resampled").getAsBoolean());
    }
    @Test void frozenBlueMarkersAreRecordedViewpointsAndRemainInspectableAfterRestart() throws Exception {
        var source=snapshot();var blue=source.getAsJsonArray("observations").get(1).getAsJsonObject().deepCopy();
        blue.addProperty("x",3);blue.addProperty("observation_id",3);source.getAsJsonArray("observations").add(blue);
        var graph=FrozenExplorationGraph.from(source);source.add("exploration_graph",graph.deepCopy());
        assertEquals("diffuser_exploration",graph.get("channel").getAsString());
        assertEquals(2,graph.getAsJsonArray("nodes").size(),"different headings at the same feet block share a marker");
        var marker=graph.getAsJsonArray("nodes").get(1).getAsJsonObject();
        assertEquals(0xB07C94B5,marker.get("color").getAsInt());assertTrue(marker.get("inspectable").getAsBoolean());
        assertFalse(marker.get("traversal_waypoint").getAsBoolean());
        assertEquals(2,graph.getAsJsonArray("nodes").get(0).getAsJsonObject().getAsJsonArray("observation_ids").size());
        Path saved=FrozenDiffuserArchive.freeze(directory.resolve("blue.jsonl"),source).get(5,TimeUnit.SECONDS);
        FrozenDiffuserArchive.forgetCachedLatest(directory);
        var report=FrozenDiffuserArchive.inspect(directory,new BlockPos(3,63,0),"blue").get(10,TimeUnit.SECONDS);
        assertEquals("written",report.get("state").getAsString(),report.toString());assertEquals(1,report.get("match_count").getAsInt());
        assertEquals(graph,report.get("frozen_exploration_graph"));
        assertEquals("diffuser_inspection",report.getAsJsonObject("graph").get("channel").getAsString());
        var inspection=JsonParser.parseString(Files.readString(Path.of(report.getAsJsonArray("artifacts").get(0).getAsJsonObject().get("snapshot").getAsString()))).getAsJsonObject();
        assertEquals(blue.get("view"),inspection.getAsJsonObject("selection").get("view"));
        assertFalse(inspection.getAsJsonObject("selection").get("selected").getAsBoolean());
        assertTrue(Files.isRegularFile(saved));assertFalse(report.get("resampled").getAsBoolean());
    }
    @Test void oldArchivesCanRebuildExplorationWithoutInventingUnsampledBlueMarkers() {
        var source=snapshot();var graph=FrozenExplorationGraph.from(source);
        assertEquals(1,graph.getAsJsonArray("nodes").size(),"the unsampled prefix coordinate is not an image-bearing marker");
        assertTrue(graph.getAsJsonArray("edges").isEmpty());
        var sourcePoint=source.getAsJsonArray("observations").get(0).getAsJsonObject().deepCopy();sourcePoint.addProperty("x",2);
        sourcePoint.addProperty("observation_id",3);source.add("start",sourcePoint.deepCopy());source.getAsJsonArray("observations").add(sourcePoint);
        var decision=new JsonObject();decision.add("from",sourcePoint.deepCopy());decision.add("to",source.get("selection").deepCopy());
        source.getAsJsonArray("decisions").add(decision);source.getAsJsonArray("decisions").add(decision.deepCopy());
        graph=FrozenExplorationGraph.from(source);
        assertEquals(1,graph.getAsJsonArray("edges").size(),"duplicate phase events must not duplicate edges");
        assertEquals(0xFF55E6FF,graph.getAsJsonArray("nodes").get(1).getAsJsonObject().get("color").getAsInt());
        assertEquals(0xFFFFD740,graph.getAsJsonArray("nodes").get(0).getAsJsonObject().get("color").getAsInt());
    }
    @Test void commandWaitsForPendingFreezeWithoutNeedingLiveWorldOrNavigation() throws Exception {
        var pending=FrozenDiffuserArchive.freeze(directory.resolve("test.jsonl"),snapshot());
        var report=FrozenDiffuserArchive.inspect(directory,new BlockPos(0,63,0),"same-tick").get(10,TimeUnit.SECONDS);
        assertTrue(pending.isDone());assertEquals("written",report.get("state").getAsString(),report.toString());
    }
    @Test void noArchiveAndInvalidPersistedReferencesFailWithoutWritingImages() throws Exception {
        var noRun=FrozenDiffuserArchive.inspect(directory,BlockPos.ORIGIN,"none").get(5,TimeUnit.SECONDS);
        assertEquals("failed",noRun.get("state").getAsString());
        Files.writeString(directory.resolve("latest_frozen_diffusers.json"),"{\"archive\":\"../outside_diffusers.json\"}");
        var invalid=FrozenDiffuserArchive.inspect(directory,BlockPos.ORIGIN,"bad").get(5,TimeUnit.SECONDS);
        assertTrue(invalid.get("reason").getAsString().contains("invalid archive reference"));
    }
}
