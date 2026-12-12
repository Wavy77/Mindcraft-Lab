package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import com.wavy.andynative.conceptcore.AlignmentPolicy;
import com.wavy.andynative.perception.*;
import java.nio.file.*;
import java.util.*;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class PlaceCellAlignmentTest {
    static final SpatialConcept TREE=SpatialConcept.named("TREE");
    static final ViewPose POSE=new ViewPose(new Vec3d(.5,65.62,.5),0,0,90,1.5,1.62);
    static JsonObject view(double x,double z) {
        var field=new EyeRayPerceptionTest.Field();
        for(int y=64;y<=67;y++)field.blocks.put(new BlockPos((int)x,y,(int)z),"minecraft:oak_log");
        field.blocks.put(new BlockPos((int)x,68,(int)z),"minecraft:oak_leaves");
        var view=EyeRayPerception.sample(field,POSE,false);view.addProperty("sample_id",1);return view;
    }
    static JsonObject synthetic(double... xs) {
        var view=DiffuserVisionTest.view(.65,0);var blocks=new JsonArray();var rays=new JsonArray();
        view.add("eye",EyeRayPerception.vector(POSE.eye()));view.addProperty("hypothetical",false);
        for(double x:xs) {
            var p=new BlockPos((int)x,65,8);var hit=ConceptApproachGoalTest.hit("minecraft:oak_log",p.getX(),65,8,8);
            var point=new Vec3d(x+.5,65.62,8.0);hit.add("hit",EyeRayPerception.vector(point));blocks.add(hit);
            var ray=new JsonObject();ray.addProperty("type","block");ray.add("block",EyeRayPerception.coordinate(p));
            ray.add("hit",EyeRayPerception.vector(point));ray.add("direction",EyeRayPerception.vector(point.subtract(POSE.eye()).normalize()));rays.add(ray);
        }
        view.add("blocks",blocks);view.add("rays",rays);view.addProperty("ray_count",rays.size());return view;
    }
    @Test void viewSlotsLinkToOneWorldCellWithoutDuplicatingBlockVotes() {
        var sample=synthetic(2,2,2);var original=sample.deepCopy();
        var region=ConceptField.strongest(TREE,sample);
        var result=ConceptCellAttribution.publish(sample,"world:dimension:session",region,TREE);
        assertEquals(original,sample);assertEquals(3,result.getAsJsonArray("view_cells").size());
        assertEquals(1,result.getAsJsonArray("world_cells").size());
        var block=result.getAsJsonArray("world_cells").get(0).getAsJsonObject();
        assertEquals(3,block.getAsJsonArray("view_cells").size());assertEquals(1,region.blocks().size());
        for(var entry:result.getAsJsonArray("view_cells")) {
            var c=entry.getAsJsonObject();assertEquals("world:dimension:session:2,65,8",c.get("world_cell_id").getAsString());
            assertEquals(.35,c.getAsJsonObject("support").get("TREE").getAsDouble());
            assertEquals(1,c.getAsJsonObject("support").get("LOG").getAsDouble());
        }
        var mass=block.getAsJsonObject("regional_mass_support").get("TREE").getAsDouble();
        assertEquals(region.mass(),mass,1e-12);
        assertEquals(TREE.activation(sample.getAsJsonObject("features")),TREE.activation(original.getAsJsonObject("features")));
        assertTrue(ConceptCellAttribution.publish(sample,"other-session",region,TREE).toString().contains("other-session:2,65,8"));
    }
    @Test void leftAndRightEvidenceChangesCorrectionButNotRecognition() {
        var a=synthetic(-3);var b=synthetic(3);var tracker=new GoalCellAttention();
        double recognition=TREE.activation(a.getAsJsonObject("features"));
        assertEquals(recognition,TREE.activation(b.getAsJsonObject("features")));
        var left=tracker.observe(TREE,POSE,a,.4,1000,"");tracker.reset();
        var right=tracker.observe(TREE,POSE,b,.4,1000,"");
        assertTrue(left.alignment().yawError()>0);assertTrue(right.alignment().yawError()<0);
        assertTrue(left.alignment().off()>.4);assertEquals(recognition,TREE.activation(a.getAsJsonObject("features")));
        var centered=new ViewPose(POSE.eye(),(float)left.yaw(),(float)left.pitch(),90,1.5,1.62);
        var aligned=tracker.observe(TREE,centered,a,.4,1050,"");assertEquals(.4,aligned.alignment().off(),1e-6);
        assertEquals(left.cell(),aligned.cell());
    }
    @Test void spatialIdentitySurvivesAViewCellChangeAndRepeatedFramesDoNotAccumulateEvidence() {
        var sample=synthetic(2);var tracker=new GoalCellAttention();
        var a=tracker.observe(TREE,POSE,sample,.4,1000,"");
        var first=ConceptCellAttribution.publish(sample,"session",a.region(),TREE);
        var shifted=sample.deepCopy();var shiftedRays=new JsonArray();
        for(int i=0;i<10;i++)shiftedRays.add(new JsonObject());
        shiftedRays.add(sample.getAsJsonArray("rays").get(0).deepCopy());
        shifted.add("rays",shiftedRays);
        var b=tracker.observe(TREE,POSE,shifted,.4,1100,"");
        var second=ConceptCellAttribution.publish(shifted,"session",b.region(),TREE);
        assertEquals(first.getAsJsonArray("view_cells").get(0).getAsJsonObject().get("world_cell_id"),
            second.getAsJsonArray("view_cells").get(10).getAsJsonObject().get("world_cell_id"));
        assertEquals(a.cell(),b.cell());assertEquals(a.yaw(),b.yaw());
        for(int i=0;i<20;i++) {
            var next=tracker.observe(TREE,POSE,sample,.4,1200+i*50L,"");
            assertEquals(a.region().activation(),next.region().activation());assertEquals(a.cell(),next.cell());
        }
    }
    @Test void separateTreesAreNeverAveragedIntoTheEmptyGap() {
        var tracker=new GoalCellAttention();var sample=synthetic(-6,6);
        assertEquals(2,ConceptField.regions(TREE,sample).size());
        var aim=tracker.observe(TREE,POSE,sample,.5,1000,"");
        assertNotNull(aim);assertTrue(Math.abs(aim.point().x)>.5);
        assertEquals(1,aim.region().blocks().size());assertEquals(0,aim.switches());
        var again=tracker.observe(TREE,POSE,sample,.5,1400,"");assertEquals(aim.cell(),again.cell());
    }
    @Test void missingOrLowCoverageEvidenceHasNoAlignmentAndCannotFinishFromMemory() {
        var tracker=new GoalCellAttention();var sample=synthetic(-2);
        assertNotNull(tracker.observe(TREE,POSE,sample,.5,1000,""));
        var missing=synthetic();assertNull(tracker.observe(TREE,POSE,missing,.8,1100,""));
        sample.addProperty("coverage",.2);assertNull(tracker.observe(TREE,POSE,sample,.8,1200,""));
        var body=new EmbodiedConceptObserver();body.goal("TREE");
        body.observeEdge(EmbodiedConceptTest.edge(GrowEdge.Skill.RUN,ConceptGrowSearchTest.START,ConceptGrowSearchTest.START),POSE,missing,1300);
        assertEquals(0,EmbodiedConceptTest.value(body,"CLOSE"));assertFalse(body.reached());
    }
    @Test void aStrongerSecondTreeMustPersistBeforeTheAttendedRegionSwitches() {
        var tracker=new GoalCellAttention();var sample=synthetic(-6,6);
        var original=tracker.observe(TREE,POSE,sample,.4,1000,"");
        BlockPos other=null;
        for(var entry:sample.getAsJsonArray("blocks")) {
            var hit=entry.getAsJsonObject();var p=ConceptCellAttribution.position(hit);
            if(!p.equals(original.cell())){hit.addProperty("distance",2);other=p;}
        }
        assertNotNull(other);
        assertEquals(original.cell(),tracker.observe(TREE,POSE,sample,.4,1100,"").cell());
        assertEquals(original.cell(),tracker.observe(TREE,POSE,sample,.4,1400,"").cell());
        var switched=tracker.observe(TREE,POSE,sample,.4,1500,"");
        assertEquals(other,switched.cell());assertEquals(1,switched.switches());
    }
    @Test void safetyOwnsTheLookAndAlignmentDoesNotInflateRecognitionOrClose() {
        var tracker=new GoalCellAttention();var sample=synthetic(-3);
        var aim=tracker.observe(TREE,POSE,sample,.4,1000,"safety");
        assertEquals(.4,aim.alignment().off());assertEquals(0,aim.alignment().penalty());assertEquals("safety",aim.owner());
        var a=new EmbodiedConceptObserver();var b=new EmbodiedConceptObserver();a.goal("TREE");b.goal("TREE");b.alignmentEnabled(false);
        var edge=EmbodiedConceptTest.edge(GrowEdge.Skill.RUN,ConceptGrowSearchTest.START,ConceptGrowSearchTest.START);
        a.observeEdge(edge,POSE,sample,1000);b.observeEdge(edge,POSE,sample,1000);
        assertEquals(EmbodiedConceptTest.value(a,"TREE"),EmbodiedConceptTest.value(b,"TREE"));
        assertEquals(EmbodiedConceptTest.value(a,"CLOSE"),EmbodiedConceptTest.value(b,"CLOSE"));
        assertTrue(EmbodiedConceptTest.value(a,"OFF")>EmbodiedConceptTest.value(b,"OFF"));
        a.interruptionOwner("safety");a.observeEdge(edge,POSE,sample,1050);
        assertEquals(EmbodiedConceptTest.value(b,"OFF"),EmbodiedConceptTest.value(a,"OFF"),1e-9);
    }
    @Test void continuousCorridorUsesBodyWidthAndRejectsCliffsWaterWallsAndUnknown() {
        var world=new ConceptGrowSearchTest.World();var feet=new Vec3d(.5,63,.5);
        assertTrue(EmbodiedConceptNavigation.safeFlatCorridor(world,feet,-23,.6,1.8,.7));
        world.blocks.put(new BlockPos(1,63,1),"protected");
        assertFalse(EmbodiedConceptNavigation.safeFlatCorridor(world,feet,-45,.6,1.8,.7));
        world.blocks.clear();world.blocks.put(new BlockPos(0,62,1),"air");
        assertFalse(EmbodiedConceptNavigation.safeFlatCorridor(world,feet,0,.6,1.8,.7));
        var wet=new ConceptGrowSearchTest.World(){public boolean dry(BlockPos p){return p.getZ()<1;}};
        assertFalse(EmbodiedConceptNavigation.safeFlatCorridor(wet,feet,0,.6,1.8,.7));
        var unknown=new ConceptGrowSearchTest.World(){public boolean known(BlockPos p){return p.getZ()<1;}};
        assertFalse(EmbodiedConceptNavigation.safeFlatCorridor(unknown,feet,0,.6,1.8,.7));
    }
    @Test void boundedAlignmentIsMonotonicAndCannotCreateACompletionSignal() {
        double previous=.3;
        for(int error=0;error<=180;error++) {
            var signal=AlignmentPolicy.evaluate(.3,1,error,0,true,false);
            assertTrue(signal.off()>=previous-1e-10);assertTrue(signal.off()<=1);previous=signal.off();
        }
        assertEquals(.3,AlignmentPolicy.evaluate(.3,1,90,0,false,false).off());
        assertEquals(.3,AlignmentPolicy.evaluate(.3,1,90,0,true,true).off());
        assertEquals(.3,AlignmentPolicy.evaluate(.3,0,90,0,true,false).off());
    }
    @Test void capturedRayFixtureExportsInspectableAttributionWithoutChangingClose() throws Exception {
        JsonObject fixture;
        try(var input=getClass().getResourceAsStream("/conceptgrow/tree-field-recorded-views.json")) {
            fixture=JsonParser.parseReader(new java.io.InputStreamReader(Objects.requireNonNull(input))).getAsJsonObject();
        }
        var frames=new JsonArray();var observer=new EmbodiedConceptObserver();observer.goal("TREE");
        int time=1000;
        for(String id:List.of("far","canopy_stall","near")) {
            var sample=fixture.getAsJsonObject(id).deepCopy();
            // Saved geometry predates the validity/timestamp envelope. Replay supplies it explicitly.
            sample.addProperty("valid",true);sample.addProperty("observed_at_ms",time+1000);
            var eye=ConceptCellAttribution.vector(sample.getAsJsonObject("eye"));
            var pose=new ViewPose(eye,sample.get("yaw").getAsFloat(),sample.get("pitch").getAsFloat(),
                sample.get("vertical_fov").getAsDouble(),sample.get("aspect").getAsDouble(),1.62);
            var expected=ConceptAttention.observe(observer.attention(),TREE,pose,sample,1000);
            observer.observeEdge(EmbodiedConceptTest.edge(GrowEdge.Skill.RUN,ConceptGrowSearchTest.START,ConceptGrowSearchTest.START),pose,sample,time+=1000);
            assertEquals(expected.close(),EmbodiedConceptTest.value(observer,"CLOSE"),1e-12);
            var frame=observer.snapshot();frame.addProperty("fixture",id);frames.add(frame);
        }
        var file=Path.of("build/place-cell-recorded-frames.json");Files.writeString(file,frames.toString());
        assertTrue(observer.reached());
    }
    @Test void fullRecordedInWorldViewProducesAnObservedAimAndHeatmap() throws Exception {
        JsonObject fixture;
        try(var input=getClass().getResourceAsStream("/conceptgrow/place-cell-recorded-actual.json")) {
            fixture=JsonParser.parseReader(new java.io.InputStreamReader(Objects.requireNonNull(input))).getAsJsonObject();
        }
        var sample=fixture.getAsJsonObject("view");
        var pose=new ViewPose(ConceptCellAttribution.vector(sample.getAsJsonObject("eye")),sample.get("yaw").getAsFloat(),
            sample.get("pitch").getAsFloat(),sample.get("vertical_fov").getAsDouble(),sample.get("aspect").getAsDouble(),1.62);
        var observer=new EmbodiedConceptObserver();observer.goal("TREE");
        observer.observe("recorded-world:overworld:20261112-session",BlockPos.ofFloored(pose.eye().add(0,-pose.eyeHeight(),0)),
            pose,sample,com.wavy.andynative.control.MotorSnapshot.NEUTRAL,sample.get("observed_at_ms").getAsLong());
        assertNotNull(observer.aim());assertEquals(49,observer.snapshot().getAsJsonObject("cell_attribution").getAsJsonArray("view_cells").size());
        assertTrue(observer.aim().region().blocks().contains(observer.aim().cell()));
        assertEquals(ConceptField.strongest(TREE,sample).activation(),EmbodiedConceptTest.value(observer,"CLOSE"),1e-12);
        var result=observer.snapshot();result.addProperty("fixture_source",fixture.get("source").getAsString());
        Files.writeString(Path.of("build/place-cell-recorded-full-frame.json"),result.toString());
    }
    @Test void syntheticClosedLoopFollowsAnObservedTreeWithoutGridHeadingSnapping() throws Exception {
        var field=new EyeRayPerceptionTest.Field();var terrain=new ConceptGrowSearchTest.World(){public BlockPos surface(int x,int z){return new BlockPos(x,64,z);}};
        for(int y=64;y<=68;y++) {
            var block=new BlockPos(-3,y,-9);field.blocks.put(block,"minecraft:oak_log");terrain.blocks.put(block,"protected");
        }
        for(int x=-4;x<=-2;x++)for(int z=-10;z<=-8;z++)field.blocks.put(new BlockPos(x,69,z),"minecraft:oak_leaves");
        var observer=new EmbodiedConceptObserver();observer.goal("TREE");
        Vec3d position=new Vec3d(15.55,64,3.03),start=position;float yaw=122.6f,pitch=0;
        double path=0;int turns=0,steps=0;var trace=new JsonArray();
        for(int tick=0;tick<400;tick++) {
            var pose=new ViewPose(position.add(0,1.62,0),yaw,pitch,90,1.5,1.62);
            var sample=EyeRayPerception.sample(field,pose,false);
            observer.observe("synthetic:session",BlockPos.ofFloored(position),pose,sample,com.wavy.andynative.control.MotorSnapshot.NEUTRAL,1000+tick*50L);
            var record=new JsonObject();record.add("feet",EyeRayPerception.vector(position));record.addProperty("tick",tick);
            record.addProperty("CLOSE",EmbodiedConceptTest.value(observer,"CLOSE"));record.addProperty("OFF",observer.goalOff());trace.add(record);
            if(observer.reached())break;
            var aim=observer.aim();assertNotNull(aim,"Synthetic open visible-tree fixture must retain actual support at tick "+tick+" position "+position+" yaw "+yaw+" pitch "+pitch);
            double yawError=AlignmentPolicy.wrap(aim.yaw()-yaw),pitchError=aim.pitch()-pitch;
            double turn=Math.abs(yawError)<=3?0:Math.max(-15,Math.min(15,yawError));
            if(Math.abs(turn)>10)turns++;
            yaw+=turn;pitch+=Math.abs(pitchError)<=3?0:Math.max(-10,Math.min(10,pitchError));
            if(Math.abs(yawError)<=15) {
                assertTrue(EmbodiedConceptNavigation.safeFlatCorridor(terrain,position,aim.yaw(),.6,1.8,.7));
                var next=position.add(-Math.sin(Math.toRadians(yaw))*.21,0,Math.cos(Math.toRadians(yaw))*.21);
                path+=position.distanceTo(next);position=next;steps++;
            }
        }
        assertTrue(observer.reached(),"Fresh CLOSE must finish the synthetic approach");
        double direct=position.distanceTo(start);assertTrue(path/direct<1.15,"Open visible-tree approach should remain nearly direct");
        var report=new JsonObject();report.addProperty("source","synthetic eye-ray/body-observer loop; not a Minecraft run or full motor integration");
        report.addProperty("path_blocks",path);report.addProperty("straight_displacement",direct);report.addProperty("path_ratio",path/direct);
        report.addProperty("movement_steps",steps);report.addProperty("large_turn_ticks",turns);report.add("trace",trace);
        Files.writeString(Path.of("build/place-cell-synthetic-approach.json"),report.toString());
    }
}
