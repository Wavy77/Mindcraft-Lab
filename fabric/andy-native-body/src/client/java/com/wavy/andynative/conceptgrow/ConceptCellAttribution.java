package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import com.wavy.andynative.perception.*;
import java.util.*;
import net.minecraft.util.math.*;

/** Observed cell -> shared feature associations -> concept support. Never queries the world. */
final class ConceptCellAttribution {
    static String key(BlockPos p) {return p.getX()+","+p.getY()+","+p.getZ();}
    static BlockPos position(JsonObject p) {return new BlockPos(p.get("x").getAsInt(),p.get("y").getAsInt(),p.get("z").getAsInt());}
    static Vec3d vector(JsonObject p) {return new Vec3d(p.get("x").getAsDouble(),p.get("y").getAsDouble(),p.get("z").getAsDouble());}
    static JsonObject publish(JsonObject view,String scope,ConceptField.Region attended,SpatialConcept goal) {
        return publish(view,scope,attended,goal,List.of(),false);
    }
    static JsonObject publish(JsonObject view,String scope,ConceptField.Region attended,SpatialConcept goal,
        List<ObservedTerrainConcepts.Cell> terrain,boolean worksiteGoal) {return publish(view,scope,attended,goal,terrain,worksiteGoal,null);}
    static JsonObject publish(JsonObject view,String scope,ConceptField.Region attended,SpatialConcept goal,
        List<ObservedTerrainConcepts.Cell> terrain,boolean worksiteGoal,com.wavy.andynative.conceptgrow.PrimitiveConceptAttention primitives) {
        var result=new JsonObject();result.addProperty("schema","andy_concept_cells_v1");result.addProperty("scope",scope);
        result.addProperty("pooling","whole-view presence for recognition; bounded spatial evidence for CLOSE");
        result.addProperty("attribution_kind","support weights; not additive causal activation");
        result.addProperty("grid_width",7);result.addProperty("observation_at_ms",view.has("observed_at_ms")?view.get("observed_at_ms").getAsLong():0);
        result.addProperty("coverage",SpatialConcept.unit(view,"coverage"));
        if(view.has("eye"))result.add("eye",view.get("eye").deepCopy());
        if(goal!=null)result.addProperty("goal_concept",goal.id());
        var blocks=new LinkedHashMap<BlockPos,JsonObject>();var rayIds=new HashMap<BlockPos,List<Integer>>();
        if(view.has("blocks"))for(var entry:view.getAsJsonArray("blocks")) {
            var block=entry.getAsJsonObject();if(blocks.size()<49)blocks.putIfAbsent(position(block),block);
        }
        var cells=new JsonArray();var rays=view.has("rays")?view.getAsJsonArray("rays"):new JsonArray();
        var activePrimitives=primitives==null?List.<String>of():primitives.ids().stream().filter(primitives::active).toList();
        for(int i=0;i<Math.min(49,rays.size());i++) {
            var ray=rays.get(i).getAsJsonObject();var cell=ray.deepCopy();
            cell.addProperty("id",i);cell.addProperty("row",i/7);cell.addProperty("column",i%7);
            var hit=ray.has("block")?blocks.get(position(ray.getAsJsonObject("block"))):null;
            var support=new JsonObject();
            var connections=new JsonArray();var features=new JsonObject();
            if(hit!=null) {
                var p=position(hit);cell.addProperty("world_cell_id",scope+":"+key(p));cell.addProperty("block_type",hit.get("block").getAsString());
                rayIds.computeIfAbsent(p,k->new ArrayList<>()).add(i);
                for(var feature:List.of("log","leaves","water"))if(ViewEvidence.supports(hit,feature)) {
                    support.addProperty(feature.toUpperCase(Locale.ROOT),1);
                    features.addProperty(feature,feature.equals("water")?.8:TreeConcept.PASSIVE);
                }
                for(var concept:SpatialConcept.all()) {
                    double weight=concept.relatedWeight(hit)*concept.fieldContext(view);
                    if(weight>0)support.addProperty(concept.id(),weight);
                    concept.supportConnections(hit).forEach(connections::add);
                }
                cell.addProperty("attended",attended!=null&&attended.blocks().contains(p));
                var region=terrain.stream().filter(c->c.block().equals(p)).findFirst().orElse(null);
                if(region!=null) {
                    var assessment=region.json();cell.add("regional_concepts",assessment);
                    assessment.getAsJsonObject("values").entrySet().forEach(e->support.add(e.getKey(),e.getValue().deepCopy()));
                    if(worksiteGoal)support.addProperty("GOAL",region.eligible()?region.score():0);
                    cell.addProperty("regional_coverage",region.known());
                    cell.add("concept_coverage",assessment.get("concept_coverage").deepCopy());
                    for(String id:List.of("SURFACE","CAVE","EDGE","ELEVATION","DIGSITE")) {
                        var connection=new JsonObject();connection.addProperty("source","observed_region");connection.addProperty("target",id);
                        connection.addProperty("weight",support.get(id).getAsDouble());connections.add(connection);
                    }
                }
            }
            if(primitives!=null&&hit!=null) {
                for(String id:List.of("LOG","LEAVES","WATER"))support.addProperty(id,0);
                for(String id:activePrimitives) {
                    boolean match=primitives.supports(id,key(position(hit)));
                    support.addProperty(id,match?1:0);
                }
                if(support.has("TREE")&&!primitives.active("LOG")&&!primitives.active("LEAVES"))support.addProperty("TREE",0);
            }
            cell.add("features",features);cell.add("connections",connections);
            cell.add("support",support);cells.add(cell);
        }
        var worldCells=new JsonArray();int rayCount=Math.max(1,rays.size());
        for(var entry:blocks.entrySet()) {
            var p=entry.getKey();var hit=entry.getValue();var ids=rayIds.getOrDefault(p,List.of());
            var block=hit.deepCopy();block.addProperty("world_cell_id",scope+":"+key(p));
            var links=new JsonArray();ids.forEach(links::add);block.add("view_cells",links);
            var weights=new JsonObject();
            for(var concept:SpatialConcept.all())if(hit.has("distance")) {
                double weight=concept.relatedWeight(hit)*concept.fieldContext(view);
                weights.addProperty(concept.id(),ConceptField.contribution(weight,hit.get("distance").getAsDouble(),ids.size(),rayCount,
                    concept.attentionNumber("locality_scale",3)));
            }
            block.add("regional_mass_support",weights);block.addProperty("attended",attended!=null&&attended.blocks().contains(p));worldCells.add(block);
            terrain.stream().filter(c->c.block().equals(p)).findFirst().ifPresent(c->block.add("regional_concepts",c.json()));
        }
        result.add("view_cells",cells);result.add("world_cells",worldCells);return result;
    }
    private ConceptCellAttribution() {}
}
