package com.wavy.andynative.hud;

import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;

/** The active explorer's vector, never a maximum or sum over other routes. */
final class SlowConceptHudModel {
    record Concept(String name,double activation,double chargedCost,boolean dominant) {}
    record Model(List<Concept> concepts,List<String> motors,String motor,String held,String event,String reason,boolean available) {}
    static Model read(JsonObject snapshot) {
        var exploration=snapshot.has("exploration") ? snapshot.getAsJsonObject("exploration") : new JsonObject();
        var values=new LinkedHashMap<String,Concept>();
        if(snapshot.has("concept_names")) for(var name:snapshot.getAsJsonArray("concept_names"))
            values.put(name.getAsString(),new Concept(name.getAsString(),0,0,false));
        if(exploration.has("assessment")) {
            var score=exploration.getAsJsonObject("assessment");
            if(score.has("concepts")) for(var entry:score.getAsJsonObject("concepts").entrySet()) {
                var value=entry.getValue().getAsJsonObject();
                values.put(entry.getKey(),new Concept(entry.getKey(),number(value,"activation"),number(value,"charged_cost"),
                    value.has("dominant") && value.get("dominant").getAsBoolean()));
            }
        }
        String motor=text(exploration,"motor","NONE");
        var motors=new LinkedHashSet<String>();
        if(snapshot.has("motor_names")) for(var name:snapshot.getAsJsonArray("motor_names")) motors.add(name.getAsString());
        if(!motor.equals("NONE")) motors.add(motor);
        var held=new ArrayList<String>(); if(exploration.has("held")) exploration.getAsJsonArray("held").forEach(key -> held.add(key.getAsString()));
        return new Model(List.copyOf(values.values()),List.copyOf(motors),motor,String.join(" + ",held),
            text(exploration,"event",text(snapshot,"state","")),text(exploration,"reason",text(snapshot,"last_decision","")),
            !exploration.has("motor_available") || exploration.get("motor_available").getAsBoolean());
    }
    private static double number(JsonObject value,String name) { return value.has(name) ? value.get(name).getAsDouble() : 0; }
    private static String text(JsonObject value,String name,String fallback) { return value.has(name) ? value.get(name).getAsString() : fallback; }
}
