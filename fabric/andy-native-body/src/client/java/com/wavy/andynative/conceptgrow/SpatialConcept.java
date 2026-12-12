package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Shared named predicates for goal-free diffusion. The observer reads these exact rules too. */
public final class SpatialConcept {
    private static final Map<String,SpatialConcept> REGISTRY=load();
    private final JsonObject definition,rule;
    private final ConceptApproachGoal approach,attention;
    private record EvidenceTerm(String feature,double weight) {}
    private final List<EvidenceTerm> evidenceTerms;
    SpatialConcept(JsonObject definition,JsonObject rule) {
        this.definition=definition.deepCopy();this.rule=rule.deepCopy();
        approach=definition.has("approach")?new ConceptApproachGoal(definition.getAsJsonObject("approach")):null;
        var evidence=definition.has("approach")?definition.getAsJsonObject("approach").deepCopy():null;
        if(evidence!=null && definition.has("attention"))definition.getAsJsonObject("attention").entrySet()
            .forEach(e->evidence.add(e.getKey(),e.getValue().deepCopy()));
        attention=evidence==null?null:new ConceptApproachGoal(evidence);
        var terms=new ArrayList<EvidenceTerm>();
        if(provider().equals("view_features")) for(var entry:definition.getAsJsonArray("terms")) {
            var term=entry.getAsJsonObject();var features=term.getAsJsonArray("features");
            if(features.size()==1)terms.add(new EvidenceTerm(features.get(0).getAsString(),number(term.get("weight").getAsString())));
        }
        evidenceTerms=List.copyOf(terms);
    }
    public String id() {return definition.get("id").getAsString();}
    String provider() {return definition.get("provider").getAsString();}
    int observationCost() {return definition.get("observation_cost").getAsInt();}
    boolean latched() {return "latch".equals(definition.get("temporal_mode").getAsString());}
    ConceptApproachGoal approach() {return approach;}
    /** Attended evidence is independent of action-specific interaction geometry. */
    ConceptApproachGoal attention() {
        return attention;
    }
    double attentionNumber(String key,double fallback) {
        var config=definition.getAsJsonObject("attention");
        return config!=null&&config.has(key)?config.get(key).getAsDouble():fallback;
    }
    double fieldContext(JsonObject view) { return evidenceTerms.isEmpty()&&view.has("features")?activation(view.getAsJsonObject("features")):1; }
    double relatedWeight(JsonObject hit) {
        double total=0;
        for(var term:evidenceTerms) if(com.wavy.andynative.perception.ViewEvidence.supports(hit,term.feature()))total+=term.weight();
        return evidenceTerms.isEmpty()&&attention!=null&&attention.matches(hit)?1:total;
    }
    JsonArray supportConnections(JsonObject hit) {
        var connections=new JsonArray();
        for(var term:evidenceTerms)if(com.wavy.andynative.perception.ViewEvidence.supports(hit,term.feature())) {
            var connection=new JsonObject();connection.addProperty("source",term.feature().toUpperCase(Locale.ROOT));
            connection.addProperty("target",id());connection.addProperty("weight",term.weight());
            connection.addProperty("pooling","presence-max across world cells before concept weighting");connections.add(connection);
        }
        return connections;
    }
    static List<SpatialConcept> all() {return List.copyOf(REGISTRY.values());}
    static SpatialConcept optional(String name) {return REGISTRY.get(normalize(name));}
    public double threshold() {return number("walk_threshold");}
    double minimumCoverage() {return number("minimum_coverage");}
    double number(String key) {return rule.get(key).getAsDouble();}
    double activation(JsonObject features) {
        double sum=0;
        for(var entry:definition.getAsJsonArray("terms")) {
            var term=entry.getAsJsonObject();double value=number(term.get("weight").getAsString());
            for(var key:term.getAsJsonArray("features"))value*=unit(features,key.getAsString());
            if(definition.has("round_contributions")&&definition.get("round_contributions").getAsBoolean())value=Math.round(value*1000)/1000.0;
            sum+=value;
        }
        return Math.max(0,Math.min(1,sum));
    }
    boolean qualifies(JsonObject features) {
        return unit(features,definition.get("coverage_feature").getAsString())>=minimumCoverage() && activation(features)>=threshold();
    }
    static double unit(JsonObject features,String key) {
        if(!features.has(key)||!features.get(key).isJsonPrimitive()||!features.getAsJsonPrimitive(key).isNumber())return 0;
        double value=features.get(key).getAsDouble();return Double.isFinite(value)?Math.max(0,Math.min(1,value)):0;
    }
    public static SpatialConcept named(String name) {
        var found=REGISTRY.get(normalize(name));
        if(found==null)throw new IllegalArgumentException("Unknown or non-spatial concept '"+name+"'; supported: "+String.join(", ",REGISTRY.values().stream().map(SpatialConcept::id).toList()));
        return found;
    }
    private static String normalize(String name) {return name.trim().toUpperCase(Locale.ROOT).replaceAll("[\\s_-]","");}
    private static Map<String,SpatialConcept> load() {
        var result=new LinkedHashMap<String,SpatialConcept>();
        for(var entry:read("diffusion_concepts.json").getAsJsonArray("concepts")) {
            var definition=entry.getAsJsonObject();String file=definition.get("rule_file").getAsString();
            if(!file.matches("[a-z_]+_concept\\.json"))throw new IllegalStateException("Invalid spatial rule resource");
            var concept=new SpatialConcept(definition,read(file));
            if(!Double.isFinite(concept.threshold())||!Double.isFinite(concept.minimumCoverage())||concept.threshold()<=0||concept.threshold()>1||concept.minimumCoverage()<=0||concept.minimumCoverage()>1
                ||result.putIfAbsent(normalize(concept.id()),concept)!=null)throw new IllegalStateException("Invalid/duplicate spatial concept: "+concept.id());
        }
        return Collections.unmodifiableMap(result);
    }
    private static JsonObject read(String name) {
        var input=SpatialConcept.class.getResourceAsStream("/andy/"+name);
        if(input==null)throw new IllegalStateException("Missing shared concept resource: "+name);
        try(var reader=new InputStreamReader(input,StandardCharsets.UTF_8)){return JsonParser.parseReader(reader).getAsJsonObject();}
        catch(java.io.IOException error){throw new IllegalStateException(error);}
    }
}
