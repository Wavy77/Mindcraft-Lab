package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import com.wavy.andynative.perception.*;
import com.wavy.andynative.control.MotorSnapshot;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class PrimitiveConceptAttentionTest {
    static JsonObject view(String... names) {
        var out=new JsonObject();out.addProperty("valid",true);out.addProperty("coverage",1);var blocks=new JsonArray();
        for(int i=0;i<names.length;i++)blocks.add(hit(i,names[i],2+i));out.add("blocks",blocks);return out;
    }
    static JsonObject hit(int x,String name,double distance){var h=new JsonObject();h.addProperty("x",x);h.addProperty("y",64);h.addProperty("z",0);h.addProperty("block",name);h.addProperty("distance",distance);h.addProperty("fluid",name.equals("minecraft:water")?"minecraft:water":"empty");return h;}
    static String[] many(){return new String[]{"minecraft:oak_log","minecraft:oak_leaves","minecraft:water","minecraft:dirt","minecraft:stone","minecraft:gravel","minecraft:sand","example:unlabelled_block","minecraft:clay","minecraft:andesite","minecraft:cobblestone"};}
    @Test void zeroDoesNotEvaluatePrimitivesEvenThoughTheCatalogDiscoversUnnamedBlocks(){
        var p=new PrimitiveConceptAttention(new Random(1));p.observe(view(many()),1000);
        assertEquals(0,p.status().get("used_slots").getAsInt());assertEquals(0,p.status().get("feature_evaluations").getAsInt());
        assertEquals(0,p.activation("LOG"));assertFalse(p.active("LOG"));
        assertTrue(p.descriptors().asList().stream().anyMatch(d->d.getAsJsonObject().get("label").getAsString().equals("example:unlabelled_block")));
    }
    @Test void oneFillsOnlySpareSlotsAndTaskRequestsSurviveZero(){
        var p=new PrimitiveConceptAttention(new Random(2));p.task("TREE",1000);p.intensity(1);p.observe(view(many()),1000);
        assertEquals(8,p.status().get("used_slots").getAsInt());assertEquals(6,p.status().get("random_slots").getAsInt());
        assertEquals(1,p.activation("LOG"));assertEquals(1,p.activation("LEAVES"));
        var ids=new HashSet<String>();for(var slot:p.status().getAsJsonArray("slots"))assertTrue(ids.add(slot.getAsJsonObject().get("id").getAsString()));
        p.intensity(0);assertFalse(p.active(ids.stream().filter(id->!id.equals("LOG")&&!id.equals("LEAVES")).findFirst().orElseThrow()));
        p.observe(view(many()),1050);assertEquals(2,p.status().get("used_slots").getAsInt());assertEquals(2,p.status().get("feature_evaluations").getAsInt());
        p.task(null,1100);p.observe(view(many()),1100);assertEquals(0,p.status().get("used_slots").getAsInt());
    }
    @Test void randomSlotsAreProbabilisticBoundedAndNotRedrawnEveryFrame(){
        var p=new PrimitiveConceptAttention(new Random(3));p.intensity(.5);p.observe(view(many()),1000);
        String slots=p.status().getAsJsonArray("slots").toString();p.observe(view(many()),1050);assertEquals(slots.replace("1000","1050"),p.status().getAsJsonArray("slots").toString());
        int sum=0;var selections=new HashSet<String>();
        for(int i=0;i<500;i++){p.observe(view(many()),2000+i*1000L);int n=p.status().get("used_slots").getAsInt();assertTrue(n<=8);sum+=n;
            selections.add(p.status().getAsJsonArray("slots").toString().replaceAll("[0-9]{4,}","time"));}
        assertTrue(sum>1700&&sum<2300,"expected about four slots, got "+sum/500.0);assertTrue(selections.size()>1);
    }
    @Test void waterTaskGetsExistenceAtZeroAndReleasesItWhenDone(){
        var p=new PrimitiveConceptAttention();p.task(null,true,1000);p.observe(view("minecraft:water"),1000);
        assertEquals(1,p.activation("WATER"));assertEquals(1,p.status().get("used_slots").getAsInt());
        p.task(null,false,1050);p.observe(view("minecraft:water"),1050);assertFalse(p.active("WATER"));
    }
    @Test void weightsAreNormalizedLazyAndCountUniqueBlocksRatherThanRayDuplicates(){
        var p=new PrimitiveConceptAttention(new Random(4));var v=view("minecraft:oak_log");v.getAsJsonArray("blocks").add(v.getAsJsonArray("blocks").get(0).deepCopy());
        p.request("test","LOG",0,1,0,4,8,5000);p.observe(v,1000);assertEquals(.5,p.activation("LOG"));assertEquals(1,p.status().get("feature_evaluations").getAsInt());
        p.request("test","LOG",0,0,1,4,8,5000);p.observe(v,1050);assertEquals(.125,p.activation("LOG"));
        p.request("test","LOG",1,1,0,4,8,5000);p.observe(v,1100);assertEquals(.75,p.activation("LOG"));
        p.request("test","LOG",0,0,0,4,8,5000);p.observe(v,1150);assertFalse(p.active("LOG"));assertEquals(0,p.status().get("feature_evaluations").getAsInt());
    }
    @Test void absenceUnknownExpirationAndResetDoNotFabricateFreshEvidence(){
        var p=new PrimitiveConceptAttention(new Random(5));p.request("test","LOG",1,0,0,8,8,1500);p.observe(view("minecraft:stone"),1000);
        assertTrue(p.active("LOG"));assertEquals(0,p.activation("LOG"));
        var unavailable=view();unavailable.addProperty("valid",false);p.observe(unavailable,1100);assertFalse(p.active("LOG"));
        p.observe(view("minecraft:oak_log"),1600);assertFalse(p.active("LOG"));p.resetEvidence();assertEquals(3,p.descriptors().size());
    }
    @Test void rawCatalogIsBoundedStableAndUsesNoSemanticGuessForNewBlocks(){
        var p=new PrimitiveConceptAttention(new Random(6));
        for(int i=0;i<200;i++)p.observe(view("mod:block_"+i),1000+i);
        assertTrue(p.descriptors().size()<=67);for(var entry:p.descriptors())assertTrue(entry.getAsJsonObject().get("id").getAsString().matches("[A-Z][A-Z0-9_]{0,47}"),entry.toString());var d=p.descriptors().get(p.descriptors().size()-1).getAsJsonObject();assertEquals("mod:block_199",d.get("block_id").getAsString());
        var q=new PrimitiveConceptAttention();q.observe(view("mod:block_199"),1000);assertEquals(d.get("id"),q.descriptors().get(3).getAsJsonObject().get("id"));
        assertThrows(IllegalArgumentException.class,()->p.intensity(Double.NaN));assertThrows(IllegalArgumentException.class,()->p.intensity(2));
        assertThrows(IllegalArgumentException.class,()->p.request("bad","LOG",-1,0,0,8,8,2000));
    }
    @Test void explicitRequestsFillTheBudgetBeforeRandomRequests(){
        var p=new PrimitiveConceptAttention(new Random(7));p.observe(view(many()),1000);int i=0;
        for(var d:p.descriptors())if(i++<10)p.request("task:"+i,d.getAsJsonObject().get("id").getAsString(),1,0,0,8,8,5000);
        p.intensity(1);p.observe(view(many()),1100);assertEquals(8,p.status().get("used_slots").getAsInt());assertEquals(0,p.status().get("random_slots").getAsInt());
    }
    @Test void embodiedOwnerPublishesMutedStateThenTaskExistenceAndLeavesSpatialConceptsAlone(){
        var observer=new EmbodiedConceptObserver();var pose=EyeRayPerceptionTest.POSE;var rays=EyeRayPerception.sample(EyeRayPerceptionTest.tree(),pose,false);
        observer.observe("test",net.minecraft.util.math.BlockPos.ORIGIN,pose,rays,MotorSnapshot.NEUTRAL,1000);
        assertEquals(0,observer.snapshot().getAsJsonObject("values").get("LOG").getAsDouble());
        assertEquals("muted",observer.snapshot().getAsJsonObject("concept_observations").getAsJsonObject("LOG").get("state").getAsString());
        observer.goal("TREE");observer.observe("test",net.minecraft.util.math.BlockPos.ORIGIN,pose,rays,MotorSnapshot.NEUTRAL,1050);
        assertEquals(1,observer.snapshot().getAsJsonObject("values").get("LOG").getAsDouble());assertEquals(1,observer.snapshot().getAsJsonObject("values").get("LEAVES").getAsDouble());
        assertEquals(2,observer.snapshot().getAsJsonObject("primitive_attention").get("used_slots").getAsInt());
        observer.goal(null);observer.observe("test",net.minecraft.util.math.BlockPos.ORIGIN,pose,rays,MotorSnapshot.NEUTRAL,1100);assertEquals(0,observer.snapshot().getAsJsonObject("values").get("LOG").getAsDouble());
    }
}
