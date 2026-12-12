package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import com.wavy.andynative.perception.*;
import com.wavy.andynative.conceptpath.ConceptProbe;
import java.io.*;
import java.nio.file.*;
import java.util.zip.GZIPInputStream;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class WorksiteSteeringTest {
    static ViewPose pose(double x,float yaw,float pitch){return new ViewPose(new Vec3d(x,65.62,.5),yaw,pitch,90,1.5,1.62);}
    @Test void OFFChangesWithActualFacingWhileLocationAndObservedCliffStayTheSame() {
        var terrain=new ObservedTerrainConcepts();var field=DigWorksiteTest.flat(true);
        DigWorksiteTest.observeAround(terrain,field,1000);
        var toward=pose(.5,-90,55);terrain.observe(toward,EyeRayPerception.sample(field,toward,false),1450);
        var a=terrain.heading();
        var away=pose(.5,90,55);terrain.observe(away,EyeRayPerception.sample(field,away,false),1500);
        var b=terrain.heading();
        assertTrue(a.edge()>.6,a.toString());assertFalse(a.canExplore(),a.toString());
        assertTrue(b.off()<a.off(),a+" -> "+b);assertTrue(b.canExplore(),b.toString());
    }
    @Test void leftVisibleDropProducesRightYawRatherThanAnUnsignedScan() {
        var terrain=new ObservedTerrainConcepts();var field=DigWorksiteTest.flat(true);
        DigWorksiteTest.observeAround(terrain,field,1000);
        var left=pose(.5,0,55);terrain.observe(left,EyeRayPerception.sample(field,left,false),1450);
        assertTrue(terrain.heading().leftRisk()>terrain.heading().rightRisk(),terrain.heading().toString());
        assertTrue(terrain.heading().steerDegrees()>5,terrain.heading().toString());
        assertFalse(terrain.heading().canExplore());
        var lower=terrain.cells().stream().filter(c->c.feet().y<62&&c.edge()>0).findFirst().orElseThrow();
        assertEquals(1,lower.json().getAsJsonObject("concept_coverage").get("EDGE").getAsDouble());
    }
    @Test void exploratoryMovementDoesNotRequireAnAlreadyQualifyingWorksiteOrSurfaceContext() {
        var terrain=new ObservedTerrainConcepts();var field=DigWorksiteTest.flat(false);
        var p=pose(.5,0,55);terrain.observe(p,EyeRayPerception.sample(field,p,false),1000);
        assertTrue(terrain.cells().stream().noneMatch(ObservedTerrainConcepts.Cell::eligible));
        assertTrue(terrain.heading().canExplore(),terrain.heading().toString());
        assertFalse(WorksiteHeading.State.UNKNOWN.canExplore());
    }
    @Test void oneBlockTerrainStepIsNotTheSameAsACliffAndFourBlocksClearsEdge() {
        var step=DigWorksiteTest.flat(true);
        step.blocks.entrySet().removeIf(e->e.getKey().getX()>=1);
        for(int x=1;x<=8;x++)for(int z=-8;z<=8;z++)step.blocks.put(new BlockPos(x,62,z),"minecraft:grass_block");
        var terrain=new ObservedTerrainConcepts();DigWorksiteTest.observeAround(terrain,step,1000);
        var local=terrain.cells().stream().filter(c->DigWorksiteNavigation.atFeet(c,new Vec3d(.5,64,.5))).findFirst().orElseThrow();
        assertEquals(0,local.edge());assertTrue(local.elevation()>0);
        var far=new ObservedTerrainConcepts();var cliff=DigWorksiteTest.flat(true);
        var level=pose(-3.5,0,0);far.observe(level,EyeRayPerception.sample(cliff,level,false),1000);
        for(int i=0;i<8;i++){var p=pose(-3.5,i*45,55);far.observe(p,EyeRayPerception.sample(cliff,p,false),1050+i*50);}
        var feet=far.cells().stream().filter(c->DigWorksiteNavigation.atFeet(c,new Vec3d(-3.5,64,.5))).findFirst().orElseThrow();
        assertEquals(0,feet.edge());assertTrue(feet.eligible(),feet.toString());
    }
    @Test void regionalCaveNeedsAnObservedNaturalRoofRatherThanASharedSceneValue() {
        var blocks=new java.util.ArrayList<com.google.gson.JsonObject>();
        var roof=new com.google.gson.JsonObject();roof.addProperty("block","minecraft:stone");roof.addProperty("geological",true);
        var boxes=new JsonArray();var box=new JsonObject();
        box.addProperty("min_x",2);box.addProperty("max_x",3);box.addProperty("min_z",0);box.addProperty("max_z",1);
        box.addProperty("min_y",64);box.addProperty("max_y",65);boxes.add(box);roof.add("collision_boxes",boxes);blocks.add(roof);
        assertTrue(CellCaveConcept.regional(blocks,new Vec3d(2.5,62,.5))>.8);
        assertEquals(0,CellCaveConcept.regional(blocks,new Vec3d(-2.5,62,.5)));
        roof.addProperty("geological",false);roof.addProperty("block","minecraft:oak_leaves");
        assertEquals(0,CellCaveConcept.regional(blocks,new Vec3d(2.5,62,.5)));
    }
    @Test void seenCanopyIsSurfaceEvidenceWhileStoneRoofStillMeansBurial() {
        var canopy=DigWorksiteTest.flat(false);var stone=DigWorksiteTest.flat(false);
        for(int x=-32;x<=32;x++)for(int z=-32;z<=32;z++) {
            canopy.blocks.put(new BlockPos(x,68,z),"minecraft:oak_leaves");
            stone.blocks.put(new BlockPos(x,68,z),"minecraft:stone");
        }
        var p=pose(.5,0,0);var leaves=EyeRayPerception.sample(canopy,p,false).getAsJsonObject("features");
        var rock=EyeRayPerception.sample(stone,p,false).getAsJsonObject("features");
        assertEquals(0,leaves.get("sky").getAsDouble());assertEquals(1,leaves.get("canopy").getAsDouble());
        assertEquals(0,leaves.get("burial").getAsDouble());
        assertTrue(ConceptProbe.score(BlockPos.ORIGIN,leaves).surface()>.7);
        assertTrue(ConceptProbe.score(BlockPos.ORIGIN,rock).surface()<.3);
    }
    @Test void replayStalledActualEyesOffersLowOFFExplorationWithoutScoringDistantWorksites() throws Exception {
        var terrain=new ObservedTerrainConcepts();int exploring=0;double maxSurface=0;var trace=new JsonArray();
        try(var input=getClass().getResourceAsStream("/conceptgrow/worksite-canopy-recorded.json.gz")) {
            var data=JsonParser.parseReader(new InputStreamReader(new GZIPInputStream(input))).getAsJsonObject();
            for(var raw:data.getAsJsonArray("frames")) {
                var frame=raw.getAsJsonObject();var view=frame.getAsJsonObject("view");
                view.add("features",ViewEvidence.measure(view));var eye=view.getAsJsonObject("eye");
                var p=new ViewPose(new Vec3d(eye.get("x").getAsDouble(),eye.get("y").getAsDouble(),eye.get("z").getAsDouble()),
                    view.get("yaw").getAsFloat(),view.get("pitch").getAsFloat(),view.get("vertical_fov").getAsDouble(),view.get("aspect").getAsDouble(),1.62);
                terrain.observe(p,view,frame.get("at").getAsLong());
                if(terrain.heading().canExplore())exploring++;
                for(var c:terrain.cells()) {
                    maxSurface=Math.max(maxSurface,c.surface());
                    if(!DigWorksiteNavigation.atFeet(c,p.eye().add(0,-1.62,0))) {assertEquals(0,c.score());assertFalse(c.eligible());}
                }
                var entry=new JsonObject();entry.addProperty("at",frame.get("at").getAsLong());entry.add("heading",terrain.heading().json());
                entry.addProperty("can_explore",terrain.heading().canExplore());trace.add(entry);
            }
        }
        Files.createDirectories(Path.of("build"));Files.writeString(Path.of("build/worksite-steering-recorded-replay.json"),trace.toString());
        assertTrue(maxSurface>.5,"canopy surface max="+maxSurface);assertTrue(exploring>0,"no low-OFF supported headings");
    }
}
