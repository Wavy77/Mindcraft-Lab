package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import com.wavy.andynative.conceptcore.DigWorksitePolicy;
import com.wavy.andynative.perception.*;
import java.util.*;
import java.nio.file.*;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class DigWorksiteTest {
    static final ViewPose POSE=new ViewPose(new Vec3d(.5,65.62,.5),0,0,90,1.5,1.62);
    static EyeRayPerceptionTest.Field flat(boolean cliff) {
        var field=new EyeRayPerceptionTest.Field(){
            @Override public JsonObject hit(Vec3d eye,Vec3d end) {
                var hit=super.hit(eye,end);if(hit==null)return null;
                var boxes=new JsonArray();var box=new JsonObject();
                for(String axis:List.of("x","y","z")){double value=hit.get(axis).getAsDouble();box.addProperty("min_"+axis,value);box.addProperty("max_"+axis,value+1);}
                boxes.add(box);hit.add("collision_boxes",boxes);return hit;
            }
        };
        for(int x=-8;x<=8;x++)for(int z=-8;z<=8;z++) {
            int y=cliff&&x>=1?59:63;field.blocks.put(new BlockPos(x,y,z),"minecraft:grass_block");
        }
        return field;
    }
    static void observeAround(ObservedTerrainConcepts concepts,EyeRayPerceptionTest.Field field,long start) {
        concepts.observe(POSE,EyeRayPerception.sample(field,POSE,false),start);
        for(int i=0;i<8;i++) {
            var pose=new ViewPose(POSE.eye(),i*45,65,90,1.5,1.62);
            concepts.observe(pose,EyeRayPerception.sample(field,pose,false),start+50*(i+1));
        }
    }
    @Test void ordinarySurfaceWithLowEdgeQualifiesWithoutPerfectFlatnessOrZeroCave() {
        assertTrue(DigWorksitePolicy.evaluate(.9,.2,.1,.2,.75,true).eligible());
        assertTrue(DigWorksitePolicy.evaluate(.8,.4,0,.2,.5,true).eligible());
        assertFalse(DigWorksitePolicy.evaluate(.95,0,.9,0,1,true).eligible());
        assertFalse(DigWorksitePolicy.evaluate(.2,.8,0,0,1,true).eligible());
        assertFalse(DigWorksitePolicy.evaluate(1,0,0,0,.1,true).eligible());
        assertFalse(DigWorksitePolicy.evaluate(1,0,0,0,1,false).eligible());
    }
    @Test void actualRayHistoryActivatesCellsGloballyWithoutAnActiveGoal() throws Exception {
        var concepts=new ObservedTerrainConcepts();observeAround(concepts,flat(false),1000);
        assertFalse(concepts.cells().isEmpty());
        assertTrue(concepts.cells().stream().anyMatch(ObservedTerrainConcepts.Cell::eligible),concepts.json().toString());
        assertTrue(concepts.cells().stream().allMatch(c->c.elevation()==0));
        Files.writeString(Path.of("build/worksite-flat-observed.json"),concepts.json().toString());
        var selected=concepts.cells().stream().filter(c->DigWorksiteNavigation.atFeet(c,new Vec3d(.5,64,.5))).findFirst().orElse(null);
        assertNotNull(selected);assertTrue(selected.surface()>=.5);assertTrue(selected.edge()<.65);
    }
    @Test void missingObservationsAreUnavailableRatherThanZeroEdgeSuccess() {
        var concepts=new ObservedTerrainConcepts();var unknown=flat(false);unknown.unknown=true;
        observeAround(concepts,unknown,1000);
        assertTrue(concepts.cells().isEmpty());
        assertEquals(WorksiteHeading.State.UNKNOWN,concepts.heading());
    }
    @Test void cliffSupportProducesEdgeEvidenceAndSteeringPrefersTheSupportedSide() throws Exception {
        var concepts=new ObservedTerrainConcepts();observeAround(concepts,flat(true),1000);
        Files.writeString(Path.of("build/worksite-cliff-observed.json"),concepts.json().toString());
        assertTrue(concepts.cells().stream().anyMatch(c->c.edge()>.65),concepts.json().toString());
        assertTrue(concepts.cells().stream().filter(c->c.edge()>.65).noneMatch(ObservedTerrainConcepts.Cell::eligible));
    }
    @Test void elevatedTerrainIsObservationalAndIndependentOfGoingUp() {
        assertEquals(0,CellElevationConcept.evaluate(64,64,0));
        assertTrue(CellElevationConcept.evaluate(64,65,0)>0);
        assertTrue(DigWorksitePolicy.evaluate(.9,0,0,.4,1,true).eligible());
        assertTrue(DigWorksitePolicy.evaluate(.9,0,0,0,1,true).score()>DigWorksitePolicy.evaluate(.9,0,0,.4,1,true).score());
    }
    @Test void edgeGeometryDoesNotRequireSkyButADigGoalDoes() {
        var concepts=new ObservedTerrainConcepts();var field=flat(true);
        for(int i=0;i<8;i++) {
            var pose=new ViewPose(POSE.eye(),i*45,65,90,1.5,1.62);
            concepts.observe(pose,EyeRayPerception.sample(field,pose,false),1000+i*50);
        }
        assertTrue(concepts.cells().stream().anyMatch(c->c.known()>=.5&&c.edge()>.65));
        assertTrue(concepts.cells().stream().noneMatch(ObservedTerrainConcepts.Cell::eligible));
        assertTrue(concepts.cells().stream().noneMatch(ObservedTerrainConcepts.Cell::contextKnown));
    }
    @Test void goalAtActualFeetAndAttributionUseTheSameLocalCondition() throws Exception {
        var observer=new EmbodiedConceptObserver();var field=flat(false);
        long now=1000;observer.worksiteGoal(true);
        observer.observe("worksite-session",new BlockPos(0,64,0),POSE,EyeRayPerception.sample(field,POSE,false),com.wavy.andynative.control.MotorSnapshot.NEUTRAL,now);
        for(int i=0;i<8;i++) {
            var pose=new ViewPose(POSE.eye(),i*45,65,90,1.5,1.62);
            observer.observe("worksite-session",new BlockPos(0,64,0),pose,EyeRayPerception.sample(field,pose,false),com.wavy.andynative.control.MotorSnapshot.NEUTRAL,now+=50);
        }
        var frame=observer.snapshot();Files.writeString(Path.of("build/worksite-body-frame.json"),frame.toString());
        assertEquals(0,frame.getAsJsonObject("values").get("GOINGUP").getAsDouble());
        assertTrue(frame.getAsJsonObject("values").get("GOAL").getAsDouble()>=.55,frame.toString());
        var terrain=observer.terrainCells(now);assertFalse(terrain.isEmpty());
        var map=frame.getAsJsonObject("cell_attribution");
        assertTrue(map.getAsJsonArray("view_cells").asList().stream().map(JsonElement::getAsJsonObject)
            .anyMatch(c->c.has("regional_concepts")&&c.getAsJsonObject("support").has("SURFACE")));
        observer.worksiteGoal(false);
        observer.observe("worksite-session",new BlockPos(0,64,0),POSE,EyeRayPerception.sample(field,POSE,false),com.wavy.andynative.control.MotorSnapshot.NEUTRAL,now+=50);
        assertEquals(0,observer.snapshot().getAsJsonObject("values").get("GOAL").getAsDouble());
    }
}
