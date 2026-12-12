package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.wavy.andynative.perception.EyeRayPerceptionTest;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.record.RankingDecisionLogger;
import com.wavy.andynative.replay.MotorProgramReplay;
import com.wavy.andynative.task.NativeBlockCollector;
import java.util.ArrayList;
import org.junit.jupiter.api.Test;

final class TreeHarvestStatusTest {
    @Test void navigationProfilesRoundTrip() {
        var config = JsonParser.parseString("""
            {"version":1,"search":"graph_match","approach":"clearance","pickup":"direct_first"}
            """).getAsJsonObject();
        for (String mode : new String[] { "cell_alignment", "off_steps", "classical_local_astar" }) {
            config.addProperty("navigation", mode);
            var profile = TreeHarvestTask.Profile.parse(config);
            assertEquals(config, profile.json());
            assertEquals(mode.equals("cell_alignment"), profile.alignCells());
            assertEquals(mode.equals("classical_local_astar"), profile.useLocalTraversal());
        }
    }

    @Test void materialBindingsSurviveInventorySuccessChildCancellationAndLaterChildReuse(@org.junit.jupiter.api.io.TempDir java.nio.file.Path logs) throws Exception {
        var bus=new MotorIntentBus();var observer=new EmbodiedConceptObserver();
        var navigation=new EmbodiedConceptNavigation(bus,observer,s->{});var published=new ArrayList<JsonObject>();
        var planner=(PlannerPort)java.lang.reflect.Proxy.newProxyInstance(getClass().getClassLoader(),new Class[]{PlannerPort.class},(p,m,a)->null);
        var replay=new MotorProgramReplay();
        try(var ranking=new RankingDecisionLogger(logs)) {
            var collector=new NativeBlockCollector(ranking);collector.startLocalHarvest(3,planner,replay,bus);
            set(collector,"selectedLogType","birch_log");set(collector,"selectedPlankType","birch_planks");set(collector,"collected",2);
            var harvest=new TreeHarvestTask(navigation,observer,collector,bus,new TreeHarvestSettings(),null,published::add);
            set(harvest,"state","running");set(harvest,"collectorStarted",true);set(harvest,"requested",3);set(harvest,"collected",3);set(harvest,"requestId","parent-request");
            assertEquals("birch_planks",harvest.status().get("selected_plank_type").getAsString());
            collector.cancel(planner,replay,bus,"harvest_inventory_confirmed");
            var finish=TreeHarvestTask.class.getDeclaredMethod("finish",String.class,String.class);finish.setAccessible(true);
            finish.invoke(harvest,"succeeded","requested_blocks_collected");
            var result=published.getLast();
            assertEquals("birch_log",result.get("selected_log_type").getAsString());
            assertEquals("birch_planks",result.get("selected_plank_type").getAsString());
            assertEquals("succeeded",result.get("state").getAsString());assertEquals(3,result.get("collected").getAsInt());
            assertEquals("parent-request",result.get("request_id").getAsString());
            collector.startLocalHarvest(3,planner,replay,bus);set(collector,"selectedLogType","oak_log");set(collector,"selectedPlankType","oak_planks");
            assertEquals("birch_planks",harvest.status().get("selected_plank_type").getAsString(),"Completed harvest output must not follow another task's inventory selection");
            result.addProperty("selected_plank_type","corrupted_copy");
            assertEquals("birch_planks",harvest.status().get("selected_plank_type").getAsString());
        }
    }
    @Test void miningWaitsForTheSharedGetoArrivalCheckThenKeepsTheHandoff(@org.junit.jupiter.api.io.TempDir java.nio.file.Path logs) throws Exception {
        var bus = new MotorIntentBus();
        var observer = new EmbodiedConceptObserver();
        var settings = new TreeHarvestSettings();
        observer.treeSettings(settings);
        observer.goal("TREE");
        var navigation = new EmbodiedConceptNavigation(bus, observer, status -> {});
        set(navigation, "state", "running");
        var config = JsonParser.parseString("""
            {"version":1,"search":"graph_match","navigation":"cell_alignment","approach":"clearance_geto","pickup":"direct_first","close_source":"regional"}
            """).getAsJsonObject();
        var profile = TreeHarvestTask.Profile.parse(config);
        assertTrue(profile.clearObstructions());
        assertEquals(config, profile.json());

        try (var ranking = new RankingDecisionLogger(logs)) {
            var harvest = new TreeHarvestTask(navigation, observer, new NativeBlockCollector(ranking), bus, settings, null, status -> {});
            set(harvest, "state", "running");
            set(harvest, "profile", profile);
            var view = ConceptFieldTest.view(2, 4, 0);
            view.addProperty("valid", true);
            var feet = ConceptGrowSearchTest.START;
            observer.observeEdge(EmbodiedConceptTest.edge(GrowEdge.Skill.RUN, feet, feet), EyeRayPerceptionTest.POSE, view, 1000);
            assertFalse(navigation.arrived(1000));
            assertFalse(harvest.miningHandoffReady(1000));
            assertFalse(harvest.canTickCollector());

            var tuning = new JsonObject();
            tuning.addProperty("arrival_threshold", .45);
            settings.apply(tuning, false);
            assertFalse(navigation.arrived(3000));
            assertFalse(harvest.miningHandoffReady(3000));
            assertFalse(harvest.canTickCollector());

            assertTrue(navigation.arrived(1000));
            assertTrue(harvest.miningHandoffReady(1000));
            assertTrue(harvest.canTickCollector());
            assertTrue(harvest.miningHandoffReady(3000), "An accepted handoff must give mining time to acquire its log");

            for (String oldApproach : new String[] { "clearance", "steer_only" }) {
                config.addProperty("approach", oldApproach);
                config.remove("close_source");
                var oldProfile = TreeHarvestTask.Profile.parse(config);
                assertEquals(config, oldProfile.json());
                set(harvest, "profile", oldProfile);
                set(harvest, "arrivedForMining", false);
                assertTrue(harvest.canTickCollector());
            }
        }
    }

    private static void set(Object target,String name,Object value) throws Exception {
        var field=target.getClass().getDeclaredField(name);field.setAccessible(true);field.set(target,value);
    }
    @Test void inventoryCompletionRemainsAuthoritativeAfterTheDelegatedCollectorStops() throws Exception {
        var bus=new MotorIntentBus();var observer=new EmbodiedConceptObserver();
        var navigation=new EmbodiedConceptNavigation(bus,observer,s->{});
        var published=new ArrayList<JsonObject>();
        var harvest=new TreeHarvestTask(navigation,observer,null,bus,new TreeHarvestSettings(),null,published::add);
        var state=TreeHarvestTask.class.getDeclaredField("state");state.setAccessible(true);state.set(harvest,"running");
        var ownership=TreeHarvestTask.class.getDeclaredField("ownsCollectionStatus");ownership.setAccessible(true);ownership.setBoolean(harvest,true);
        var finish=TreeHarvestTask.class.getDeclaredMethod("finish",String.class,String.class);finish.setAccessible(true);
        finish.invoke(harvest,"succeeded","requested_blocks_collected");
        assertFalse(harvest.active());assertTrue(harvest.ownsCollectionStatus());
        assertEquals("succeeded",published.getLast().get("state").getAsString());
        assertEquals("succeeded",harvest.status().get("state").getAsString());
        harvest.cancel("next_task");assertFalse(harvest.ownsCollectionStatus());
    }
}
