package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import com.wavy.andynative.conceptcore.DigWorksitePolicy;
import com.wavy.andynative.conceptpath.ConceptProbe;
import com.wavy.andynative.perception.*;
import java.util.*;
import net.minecraft.util.math.*;

/** Always-on spatial concepts over bounded actual eye history. No world access or hidden terrain scans. */
public final class ObservedTerrainConcepts {
    private record Frame(ViewPose pose,JsonObject view,long at) {}
    public record Cell(BlockPos block,Vec3d feet,double surface,double cave,double edge,double elevation,double known,boolean contextKnown,
        double score,boolean eligible,String reason) {
        public JsonObject json() {
            var out=new JsonObject();out.add("block",EyeRayPerception.coordinate(block));out.add("feet",EyeRayPerception.vector(feet));
            var values=new JsonObject();values.addProperty("SURFACE",surface);values.addProperty("CAVE",cave);values.addProperty("EDGE",edge);
            values.addProperty("ELEVATION",elevation);values.addProperty("DIGSITE",score);out.add("values",values);
            out.addProperty("coverage",known);out.addProperty("context_available",contextKnown);
            var coverage=new JsonObject();
            coverage.addProperty("SURFACE",contextKnown?1:0);
            coverage.addProperty("CAVE",cave>0?1:contextKnown?known:0);
            for(String id:List.of("DIGSITE","GOAL"))coverage.addProperty(id,contextKnown?known:0);
            // One positively observed drop/height change is evidence even if other neighbors are unknown.
            coverage.addProperty("EDGE",edge>0?1:known);coverage.addProperty("ELEVATION",elevation>0?1:known);out.add("concept_coverage",coverage);
            out.addProperty("eligible",eligible);out.addProperty("reason",reason);return out;
        }
    }
    private final ArrayDeque<Frame> history=new ArrayDeque<>();
    private List<Cell> cells=List.of();
    private WorksiteHeading.State heading=WorksiteHeading.State.UNKNOWN;
    public WorksiteHeading.State heading(){return heading;}
    public void clear(){history.clear();cells=List.of();heading=WorksiteHeading.State.UNKNOWN;}
    public List<Cell> cells(){return cells;}
    public void observe(ViewPose pose,JsonObject view,long now) {
        if(!view.has("valid")||!view.get("valid").getAsBoolean()){cells=List.of();heading=WorksiteHeading.State.UNKNOWN;return;}
        history.addLast(new Frame(pose,view.deepCopy(),now));
        while(!history.isEmpty()&&(history.size()>50||now-history.getFirst().at()>2500))history.removeFirst();
        var blocks=new LinkedHashMap<BlockPos,JsonObject>();Frame context=null;
        for(var f:history) {
            if(f.pose().eye().squaredDistanceTo(pose.eye())>9)continue;
            if(f.view().has("features")) {
                var features=f.view().getAsJsonObject("features");
                double verticalKnown=0;
                if(f.view().has("rays"))for(var raw:f.view().getAsJsonArray("rays")) {
                    var ray=raw.getAsJsonObject();if(ray.has("direction")&&ray.getAsJsonObject("direction").get("y").getAsDouble()>.1
                        &&ray.has("type")&&!ray.get("type").getAsString().equals("unavailable"))verticalKnown++;
                }
                // The latest usable context wins; a newly seen enclosure invalidates old open sky.
                if(verticalKnown>0 && SpatialConcept.unit(f.view(),"coverage")>=.6)context=f;
            }
            if(f.view().has("blocks"))for(var raw:f.view().getAsJsonArray("blocks")) {
                var hit=raw.getAsJsonObject();if(hit.has("collision_boxes"))blocks.put(ConceptCellAttribution.position(hit),hit);
            }
        }
        while(blocks.size()>256)blocks.remove(blocks.keySet().iterator().next());
        if(blocks.isEmpty()){cells=List.of();heading=WorksiteHeading.State.UNKNOWN;return;}
        var geometryView=view.deepCopy();var merged=new JsonArray();blocks.values().forEach(merged::add);geometryView.add("blocks",merged);
        var geometry=new SceneGeometry(geometryView);
        var score=context==null?null:ConceptProbe.score(BlockPos.ORIGIN,context.view().getAsJsonObject("features"));
        double surface=score==null?0:score.surface(),cave=score==null?0:score.cave();
        double bodyY=pose.eye().y-pose.eyeHeight();var result=new ArrayList<Cell>();
        double nearbyDrop=0;
        for(var hit:blocks.values())if(!hazard(hit)&&hit.has("collision_boxes")) {
            double top=Double.NEGATIVE_INFINITY;
            for(var raw:hit.getAsJsonArray("collision_boxes"))top=Math.max(top,raw.getAsJsonObject().get("max_y").getAsDouble());
            if(bodyY-top>1.25)nearbyDrop=Math.max(nearbyDrop,CellEdgeConcept.evaluate(Math.hypot(
                hit.get("x").getAsDouble()+.5-pose.eye().x,hit.get("z").getAsDouble()+.5-pose.eye().z)));
        }
        for(var entry:blocks.entrySet()) {
            var p=entry.getKey();var hit=entry.getValue();
            if(!hit.has("fluid")||!hit.get("fluid").getAsString().equals("empty")||hazard(hit))continue;
            double top=Double.NEGATIVE_INFINITY;
            for(var raw:hit.getAsJsonArray("collision_boxes"))top=Math.max(top,raw.getAsJsonObject().get("max_y").getAsDouble());
            double x=p.getX()+.5,z=p.getZ()+.5;
            if(!Double.isFinite(top)||top>bodyY+1.01||bodyY-top>16||Math.hypot(x-pose.eye().x,z-pose.eye().z)>12)continue;
            double minimum=top,maximum=top,drop=Double.POSITIVE_INFINITY;int known=0;
            for(int[] offset:new int[][]{{1,0},{-1,0},{0,1},{0,-1}})for(int radius:new int[]{1,2,3,4}) {
                double nx=x+offset[0]*radius,nz=z+offset[1]*radius;
                Double height=geometry.observedSupportHeight(nx,top,nz,32);
                String state=geometry.observedSupport(nx,top,nz);
                if(height!=null){known++;minimum=Math.min(minimum,height);maximum=Math.max(maximum,height);
                    if(height<top-1.25)drop=Math.min(drop,radius);}
                else if(state.equals("hazard")||geometry.observedSupport(nx,top-1.25,nz).equals("drop")){known++;drop=Math.min(drop,radius);}
            }
            double coverage=known/16.0,edge=CellEdgeConcept.evaluate(drop),elevation=CellElevationConcept.evaluate(minimum,maximum,top-bodyY);
            double regionalCave=CellCaveConcept.regional(blocks.values(),new Vec3d(x,top,z));
            double s=CellSurfaceConcept.evaluate(surface,true)*(1-.8*regionalCave),c=regionalCave;
            if(bodyY-top>1.25)edge=1; // Preserve lower visible ground in the place-cell attribution.
            boolean atFeet=p.getX()==(int)Math.floor(pose.eye().x)&&p.getZ()==(int)Math.floor(pose.eye().z)&&Math.abs(top-bodyY)<.15;
            if(atFeet){edge=Math.max(edge,nearbyDrop);c=Math.max(c,cave);}
            var assessment=atFeet?DigWorksitePolicy.evaluate(s,c,edge,elevation,context==null?0:coverage,true)
                :new DigWorksitePolicy.Assessment(0,false,"goal evaluated at actual feet only");
            result.add(new Cell(p,new Vec3d(x,top,z),s,c,edge,elevation,coverage,context!=null,
                assessment.score(),assessment.eligible(),assessment.reason()));
        }
        cells=List.copyOf(result);
        heading=WorksiteHeading.observe(geometry,pose,cells);
    }
    private static boolean hazard(JsonObject hit) {
        String name=hit.has("block")?hit.get("block").getAsString():"";
        return name.contains("leaves")||name.contains("magma")||name.contains("campfire")||name.contains("cactus")||name.contains("fire");
    }
    public JsonObject json() {
        var out=new JsonObject();out.addProperty("source","bounded_actual_eye_history");out.addProperty("history_ms",2500);
        out.addProperty("context_semantics","observed sky/enclosure context attached to each seen supporting region");
        var array=new JsonArray();cells.forEach(c->array.add(c.json()));out.add("cells",array);out.add("heading",heading.json());return out;
    }
}
