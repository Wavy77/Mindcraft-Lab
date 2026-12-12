package com.wavy.andynative.hud;

import java.util.List;
import java.util.Map;
import java.util.ArrayList;
import java.util.LinkedHashMap;

/** Dynamic catalog rows, each carrying its own observation lifetime. */
public record ConceptHudState(List<Meter> meters, long receivedNanos, boolean available) {
    public record Meter(String id,String label,int color,double value,double coverage,boolean available,long expiresNanos,String group) {
        public Meter(String id,String label,int color,double value,double coverage,boolean available,long expiresNanos) {
            this(id,label,color,value,coverage,available,expiresNanos,"observed");
        }
        public boolean fresh(long now) {return available && now<=expiresNanos;}
    }
    public ConceptHudState { meters=List.copyOf(meters); }
    public static final ConceptHudState UNAVAILABLE=new ConceptHudState(List.of(),0,false);
    public ConceptHudState(double surface,double cave,double coverage,long receivedNanos,boolean available) {
        this(surface,cave,coverage,receivedNanos,available,0,false,0,Map.of());
    }
    public ConceptHudState(double surface,double cave,double coverage,long receivedNanos,boolean available,
        double lavaPool,boolean lavaAvailable,long lavaExpiresNanos) {
        this(surface,cave,coverage,receivedNanos,available,lavaPool,lavaAvailable,lavaExpiresNanos,Map.of());
    }
    public ConceptHudState(double surface,double cave,double coverage,long receivedNanos,boolean available,
        double lavaPool,boolean lavaAvailable,long lavaExpiresNanos,Map<String,Double> scenarios) {
        this(legacy(surface,cave,coverage,available,lavaPool,lavaAvailable,lavaExpiresNanos,scenarios),receivedNanos,available);
    }
    private static List<Meter> legacy(double surface,double cave,double coverage,boolean available,
        double lavaPool,boolean lavaAvailable,long lavaExpires,Map<String,Double> scenarios) {
        var rows=new ArrayList<Meter>();
        rows.add(new Meter("SURFACE","SURFACE",0xFF5DCB82,surface,coverage,available,Long.MAX_VALUE));
        rows.add(new Meter("CAVE","CAVE",0xFFB09BDF,cave,coverage,available,Long.MAX_VALUE));
        rows.add(new Meter("LAVA_POOL","LAVA POOL",0xFFFF9C48,lavaPool,1,lavaAvailable,lavaExpires));
        scenarios.forEach((id,value)->rows.add(new Meter(id,id,0xFFFFC070,value,1,lavaAvailable,lavaExpires)));
        return rows;
    }
    private Meter find(String id) {return meters.stream().filter(m->m.id().equals(id)).findFirst().orElse(new Meter(id,id,0,0,0,false,0));}
    public double surface() {return find("SURFACE").value();}
    public double cave() {return find("CAVE").value();}
    public double coverage() {return find("SURFACE").coverage();}
    public double lavaPool() {return find("LAVA_POOL").value();}
    public boolean lavaAvailable() {return find("LAVA_POOL").available();}
    public long lavaExpiresNanos() {return find("LAVA_POOL").expiresNanos();}
    public boolean lavaFresh(long now) {return available && find("LAVA_POOL").fresh(now);}
    public Map<String,Double> lavaScenarios() {
        var result=new LinkedHashMap<String,Double>();
        for(var m:meters)if(m.available() && java.util.Set.of("SURFACEPOOL","BURIEDPOOL","OPEN","WALL","FLOWDANGER","ISOLATED").contains(m.id()))result.put(m.id(),m.value());
        return Map.copyOf(result);
    }
}
