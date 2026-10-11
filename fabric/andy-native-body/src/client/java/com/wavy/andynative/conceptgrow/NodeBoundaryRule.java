package com.wavy.andynative.conceptgrow;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

/** One rule for every present/future activation channel, independent of cost dominance. */
final class NodeBoundaryRule {
    static final double SIGNIFICANT=.30, ACTIVATE=.20, DEACTIVATE=.10;
    private final Map<String,Double> reference=new LinkedHashMap<>();
    private final Map<String,Boolean> active=new LinkedHashMap<>();
    private String motor;
    List<String> observe(String requestedMotor,Map<String,RouteConcepts.Value> values) {
        if(motor==null) { motor=requestedMotor; anchor(values); return List.of(); }
        List<String> reasons=new ArrayList<>();
        if(!motor.equals(requestedMotor)) reasons.add("motor intent: "+motor+" -> "+requestedMotor);
        var names=new LinkedHashSet<>(reference.keySet()); names.addAll(values.keySet());
        for(String name:names) {
            double before=reference.getOrDefault(name,0.0), now=values.containsKey(name) ? values.get(name).activation() : 0;
            boolean was=active.getOrDefault(name,false);
            if(!was && now>=ACTIVATE) reasons.add("concept activated: "+name);
            else if(was && now<=DEACTIVATE) reasons.add("concept deactivated: "+name);
            else if(Math.abs(now-before)>=SIGNIFICANT-1e-9) reasons.add("concept update: "+name);
        }
        // Latching avoids repeated onset/off events around a threshold. The reference changes
        // only at a decision, so cumulative small changes can still become significant.
        for(String name:names) {
            double now=values.containsKey(name) ? values.get(name).activation() : 0;
            if(now>=ACTIVATE) active.put(name,true); else if(now<=DEACTIVATE) active.put(name,false);
        }
        if(!reasons.isEmpty()) { motor=requestedMotor; anchor(values); }
        return List.copyOf(reasons);
    }
    private void anchor(Map<String,RouteConcepts.Value> values) {
        reference.clear(); values.forEach((name,value) -> {
            reference.put(name,value.activation());
            active.putIfAbsent(name,value.activation()>=ACTIVATE);
        });
    }
    static String motor(GrowEdge edge) {
        return edge.skill().name()+(edge.direction().isEmpty() ? "" : "@"+edge.direction());
    }
}
