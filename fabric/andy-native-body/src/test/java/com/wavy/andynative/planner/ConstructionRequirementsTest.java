package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class ConstructionRequirementsTest {
    static final BlockPos P=new BlockPos(1059,73,964), Q=P.east();
    static final ConstructionRequirements.Cell AIR=new ConstructionRequirements.Cell("air",false,true);
    static final ConstructionRequirements.Cell STONE=new ConstructionRequirements.Cell("stone",true,false);
    static final ConstructionRequirements.Cell DIRT=new ConstructionRequirements.Cell("dirt",true,false);
    final Map<BlockPos,ConstructionRequirements.Cell> cells=new HashMap<>();
    final ConstructionRequirements ledger=new ConstructionRequirements();
    JsonObject action(String id,String type,BlockPos target,BlockPos support) {
        var action=new JsonObject(); action.addProperty("id",id); action.addProperty("type",type);
        var f=new JsonObject(); if(target!=null) f.add("result_coord",coord(target));
        if(support!=null) f.add("clicked_block",coord(support)); action.add("fields",f); return action;
    }
    static JsonObject coord(BlockPos p) {
        var c=new JsonObject(); c.addProperty("x",p.getX()); c.addProperty("y",p.getY()); c.addProperty("z",p.getZ()); return c;
    }
    void initialize(JsonObject... actions) {
        var array=new JsonArray(); for(var a:actions) array.add(a); ledger.initialize(array,cells::get);
    }
    @Test void futureScaffoldDoesNotFreezeNaturalStoneOrCreatePrematureRestoration() {
        cells.put(P,STONE); var scaffold=action("future","place_block",P,null); initialize(scaffold);
        assertEquals(0,ledger.restorationCost(P));
        cells.put(P,AIR);
        assertTrue(ledger.repairsBefore(scaffold,cells::get).isEmpty());
        assertTrue(ledger.repairsBefore(null,cells::get).isEmpty());
        cells.put(P,DIRT); ledger.completed(scaffold,cells::get); cells.put(P,AIR);
        assertEquals("dirt",ledger.repairsBefore(null,cells::get).getFirst().block());
    }
    @Test void anyBuiltMaterialCanBeRemovedThenReinstalledBeforeItsConsumer() {
        for(String material:new String[]{"dirt","cobblestone","obsidian","crafting_table"}) {
            ledger.reset(); cells.clear();
            var build=action("build","place_block",P,null); var unrelated=action("other","move",Q,null);
            var consume=action("consume","place_block",Q,P); initialize(build,unrelated,consume);
            cells.put(P,new ConstructionRequirements.Cell(material,true,false)); ledger.completed(build,cells::get);
            long revision=ledger.revision(); var predicted=ledger.predictedRepairs(Set.of(P));
            assertEquals(1,predicted.size()); assertEquals(revision,ledger.revision());
            cells.put(P,AIR);
            assertTrue(ledger.repairsBefore(unrelated,cells::get).isEmpty());
            assertEquals(material,ledger.repairsBefore(consume,cells::get).getFirst().block());
            var restore=action("restore","place_block",P,null);
            restore.getAsJsonObject("fields").addProperty("restores_requirement","build");
            ledger.completed(restore,cells::get); // a completion signal cannot manufacture world success
            assertEquals(1,ledger.repairsBefore(consume,cells::get).size());
            cells.put(P,new ConstructionRequirements.Cell(material,true,false)); ledger.completed(restore,cells::get);
            assertTrue(ledger.repairsBefore(consume,cells::get).isEmpty());
        }
    }
    @Test void supportRequirementCanBeRepairedWithAnotherSuitableMaterial() {
        cells.put(P,STONE); var use=action("use","place_block",Q,P); initialize(use);
        cells.put(P,AIR); assertTrue(ledger.repairsBefore(use,cells::get).getFirst().supportOnly());
        cells.put(P,DIRT); assertTrue(ledger.repairsBefore(use,cells::get).isEmpty());
    }
    @Test void intendedLaterRemovalSupersedesAnOutputButTemporaryClearanceDoesNot() {
        var build=action("build","place_block",P,null); var remove=action("remove","break_block",P,null);
        initialize(build,remove); cells.put(P,STONE); ledger.completed(build,cells::get);
        var temporary=action("temporary","break_block",P,null);
        temporary.getAsJsonObject("fields").addProperty("replay_recovery",true);
        cells.put(P,AIR); ledger.completed(temporary,cells::get);
        assertEquals(1,ledger.repairsBefore(null,cells::get).size());
        assertTrue(ledger.repairsBefore(remove,cells::get).isEmpty());
        ledger.completed(remove,cells::get); assertTrue(ledger.repairsBefore(null,cells::get).isEmpty());
    }
    @Test void completedOutputsAreVerifiedAgainAtTheEndOfTheChain() {
        var build=action("build","place_block",P,null); initialize(build);
        cells.put(P,STONE); ledger.completed(build,cells::get); cells.put(P,DIRT);
        assertEquals("stone",ledger.repairsBefore(null,cells::get).getFirst().block());
        assertEquals(1,ledger.status().get("disturbed").getAsInt());
        ledger.reset(); assertTrue(ledger.repairsBefore(null,cells::get).isEmpty());
    }
    @Test void originalWaterPickupRetiresWaterEvenWhileResidualFlowIsObserved() {
        var water=new ConstructionRequirements.Cell("water",false,false);
        var place=action("place_casting_water","place_fluid",P,null);
        var pickup=action("recover_casting_water","use_bucket",P,null);
        var validate=action("validate_portal","assert_block",P,null);
        initialize(place,pickup,validate);
        cells.put(P,water); ledger.completed(place,cells::get);
        assertEquals(1,ledger.restorationCost(P));
        ledger.completed(pickup,cells::get); // inventory succeeded; fluid has not drained yet
        assertFalse(ledger.isAddedAction(pickup)); assertEquals(0,ledger.restorationCost(P));
        cells.put(P,new ConstructionRequirements.Cell("nether_portal",false,false));
        ledger.completed(validate,cells::get);
        assertTrue(ledger.repairsBefore(null,cells::get).isEmpty(),"must not clear the lit portal to restore water");
    }
    @Test void addedPickupPreservesWaterUntilTheOriginalPickupIntentionallyRemovesIt() {
        var place=action("place_water","place_fluid",P,null);
        var pickup=action("original_pickup","use_bucket",P,null);
        initialize(place,pickup);
        cells.put(P,new ConstructionRequirements.Cell("water",false,false)); ledger.completed(place,cells::get);
        var temporary=action("added_pickup","use_bucket",P,null);
        ledger.registerAdded(temporary,"navigation_recovery");
        assertTrue(ledger.isAddedAction(temporary));
        cells.put(P,AIR); ledger.completed(temporary,cells::get);
        assertEquals("water",ledger.repairsBefore(null,cells::get).getFirst().block());
        ledger.completed(pickup,cells::get);
        assertTrue(ledger.repairsBefore(null,cells::get).isEmpty());
        assertEquals(2,ledger.status().get("original_actions").getAsInt());
        assertEquals(1,ledger.status().get("added_actions").getAsInt());
    }
    @Test void unmarkedAddedClearancePreservesOutputButOriginalRemovalDoesNotRecordResidue() {
        var build=action("build","place_block",P,null);
        var remove=action("original_remove","break_block",P,null);
        initialize(build,remove);
        cells.put(P,STONE); ledger.completed(build,cells::get);
        var inserted=action("added_clearance","break_block",P,null);
        assertTrue(ledger.isAddedAction(inserted)); // absent from the original action IDs
        cells.put(P,AIR); ledger.completed(inserted,cells::get);
        assertEquals("stone",ledger.repairsBefore(null,cells::get).getFirst().block());
        cells.put(P,new ConstructionRequirements.Cell("water",false,false));
        ledger.completed(remove,cells::get);
        cells.put(P,AIR); assertTrue(ledger.repairsBefore(null,cells::get).isEmpty());
        ledger.reset(); assertEquals(0,ledger.status().get("added_actions").getAsInt());
    }
}
