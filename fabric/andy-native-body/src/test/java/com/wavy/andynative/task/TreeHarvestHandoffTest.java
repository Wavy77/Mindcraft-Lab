package com.wavy.andynative.task;
import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.search.*;
import com.wavy.andynative.control.*;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.replay.MotorProgramReplay;
import com.wavy.andynative.record.RankingDecisionLogger;
import java.util.*;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class TreeHarvestHandoffTest {
    @Test void distantCandidatesStayCachedWithoutAnySearchStanceQueryOrTravel(@org.junit.jupiter.api.io.TempDir java.nio.file.Path logs) throws Exception {
        var calls=new ArrayList<String>();
        var planner=(PlannerPort)java.lang.reflect.Proxy.newProxyInstance(getClass().getClassLoader(),new Class[]{PlannerPort.class},(p,m,a)->{calls.add(m.getName());return null;});
        var bus=new MotorIntentBus();var replay=new MotorProgramReplay();
        try(var ranking=new RankingDecisionLogger(logs)) {
            var collector=new NativeBlockCollector(ranking);collector.startLocalHarvest(3,planner,replay,bus);calls.clear();
            var p=new BlockPos(0,72,-8);
            var candidate=new BlockSearch.Candidate(p,"oak_log",BlockSearch.Family.LOG,.5,1,0,List.of("vertical_stack"),1,"vertical_trace",Map.of("patch_id","tree"));
            collector.offerLocalHarvestCandidates(List.of(candidate));collector.offerLocalHarvestCandidates(List.of(candidate));
            var cache=NativeBlockCollector.class.getDeclaredField("allSearchCandidates");cache.setAccessible(true);
            assertEquals(List.of(candidate),cache.get(collector),"Repeated visual evidence updates one cache entry");
            var search=NativeBlockCollector.class.getDeclaredMethod("search",net.minecraft.client.MinecraftClient.class,PlannerPort.class,MotorProgramReplay.class,MotorIntentBus.class,long.class);
            search.setAccessible(true);
            for(int tick=0;tick<100;tick++)search.invoke(collector,null,planner,replay,bus,System.nanoTime());
            assertTrue(calls.isEmpty(),"A far log must never request a stance, route or motor");
            assertEquals("running",collector.status().get("state").getAsString());
            assertFalse(collector.localHarvestInteractionActive(),"Steering retains movement until current-eye acquisition");
            var pending=NativeBlockCollector.class.getDeclaredField("pendingSearch");pending.setAccessible(true);assertNull(pending.get(collector));
            collector.offerLocalHarvestCandidates(List.of());search.invoke(collector,null,planner,replay,bus,System.nanoTime());
            assertTrue(calls.isEmpty());
        }
    }
    @Test void localHarvestModeDoesNotLeakIntoOtherResourceTasks(@org.junit.jupiter.api.io.TempDir java.nio.file.Path logs) throws Exception {
        var planner=(PlannerPort)java.lang.reflect.Proxy.newProxyInstance(getClass().getClassLoader(),new Class[]{PlannerPort.class},(p,m,a)->null);
        var bus=new MotorIntentBus();var replay=new MotorProgramReplay();
        try(var ranking=new RankingDecisionLogger(logs)) {
            var collector=new NativeBlockCollector(ranking);collector.startLocalHarvest(3,planner,replay,bus);
            assertTrue(collector.status().get("local_harvest_only").getAsBoolean());
            collector.start("stone",3,planner,replay,bus);
            assertFalse(collector.status().get("local_harvest_only").getAsBoolean());
            assertEquals("stone",collector.status().get("block").getAsString());
        }
    }
}
