package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import java.util.*;
import net.minecraft.util.math.*;

/** Bounded evidence aggregation over an existing view only. No world/sensor references. */
final class ConceptField {
    record Hit(BlockPos block,double weight,double distance,int rays) {}
    record Region(List<BlockPos> blocks,Box bounds,Vec3d center,double mass,double activation) {
        Region { blocks=List.copyOf(blocks); }
        BlockPos marker() { return BlockPos.ofFloored(center); }
        boolean overlaps(Region other) { return other!=null && bounds.expand(3).intersects(other.bounds); }
        JsonObject json() {
            var out=new JsonObject();out.add("center",com.wavy.andynative.perception.EyeRayPerception.vector(center));
            out.addProperty("contributing_blocks",blocks.size());out.addProperty("weighted_evidence",mass);
            out.addProperty("activation",activation);var cells=new JsonArray();
            for(var block:blocks)cells.add(com.wavy.andynative.conceptpath.ConceptPlan.coord(block));
            out.add("blocks",cells);return out;
        }
    }
    static Region strongest(SpatialConcept concept,JsonObject view) {
        return regions(concept,view).stream().max(Comparator.comparingDouble(Region::activation)).orElse(null);
    }
    static List<Region> regions(SpatialConcept concept,JsonObject view) {
        if(view==null || !view.has("blocks"))return List.of();
        var rays=new HashMap<BlockPos,Integer>();
        if(view.has("rays"))for(var entry:view.getAsJsonArray("rays")) {
            var ray=entry.getAsJsonObject();if(ray.has("block"))rays.merge(position(ray.getAsJsonObject("block")),1,Integer::sum);
        }
        int rayCount=view.has("ray_count")?Math.max(1,view.get("ray_count").getAsInt()):49;
        var unique=new LinkedHashMap<BlockPos,Hit>();double context=concept.fieldContext(view);
        for(var entry:view.getAsJsonArray("blocks")) {
            if(unique.size()>=49)break;
            var hit=entry.getAsJsonObject();double weight=concept.relatedWeight(hit)*context;
            if(weight<=0 || !hit.has("distance"))continue;
            double distance=hit.get("distance").getAsDouble();if(!Double.isFinite(distance)||distance<0)continue;
            var p=position(hit);unique.putIfAbsent(p,new Hit(p,weight,distance,Math.min(rayCount,rays.getOrDefault(p,0))));
        }
        var hits=new ArrayList<>(unique.values());int n=hits.size();if(n==0)return List.of();
        int[] group=new int[n];for(int i=0;i<n;i++)group[i]=i;
        double link=concept.attentionNumber("region_link_distance",3);
        for(int i=0;i<n;i++)for(int j=0;j<i;j++)if(hits.get(i).block().getSquaredDistance(hits.get(j).block())<=link*link)
            group[root(group,i)]=root(group,j);
        var clusters=new LinkedHashMap<Integer,List<Hit>>();
        for(int i=0;i<n;i++)clusters.computeIfAbsent(root(group,i),k->new ArrayList<>()).add(hits.get(i));
        double scale=concept.attentionNumber("locality_scale",3),gain=concept.attentionNumber("evidence_gain",2);
        var regions=new ArrayList<Region>();
        for(var cluster:clusters.values()) {
            double mass=0,x=0,y=0,z=0;Box bounds=null;var cells=new ArrayList<BlockPos>();
            for(var hit:cluster) {
                double contribution=contribution(hit.weight(),hit.distance(),hit.rays(),rayCount,scale);
                mass+=contribution;x+=contribution*(hit.block().getX()+.5);y+=contribution*(hit.block().getY()+.5);z+=contribution*(hit.block().getZ()+.5);
                var box=new Box(hit.block());bounds=bounds==null?box:bounds.union(box);cells.add(hit.block());
            }
            if(mass<=0)continue;
            double coverage=view.has("coverage")?SpatialConcept.unit(view,"coverage"):0;
            var region=new Region(cells,bounds,new Vec3d(x/mass,y/mass,z/mass),mass,coverage*(-Math.expm1(-gain*mass)));
            regions.add(region);
        }
        return List.copyOf(regions);
    }
    static double contribution(double weight,double distance,int rays,int rayCount,double scale) {
        double ratio=distance/scale,square=ratio*ratio;
        return weight/(1+square*square)*(.5+.5*Math.sqrt(Math.min(rayCount,rays)/(double)rayCount));
    }
    private static int root(int[] parents,int i) { while(parents[i]!=i){parents[i]=parents[parents[i]];i=parents[i];}return i; }
    private static BlockPos position(JsonObject p) { return new BlockPos(p.get("x").getAsInt(),p.get("y").getAsInt(),p.get("z").getAsInt()); }
    private ConceptField() {}
}
