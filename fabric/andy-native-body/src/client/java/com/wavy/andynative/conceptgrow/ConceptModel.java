package com.wavy.andynative.conceptgrow;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** V1 concept functions and their declared motor associations. Boundary logic has no concept whitelist. */
final class ConceptModel {
    record Definition(String name, Function<RouteConcepts.Context,RouteConcepts.Value> evaluate,
        GrowEdge.Skill motor) {}
    private final List<Definition> definitions;
    ConceptModel(List<Definition> definitions) {
        var names=new java.util.HashSet<String>();
        for(var d:definitions) if(!names.add(d.name())) throw new IllegalArgumentException("duplicate concept: "+d.name());
        this.definitions=List.copyOf(definitions);
    }
    ConceptModel with(Definition definition) {
        var list=new ArrayList<>(definitions); list.add(definition); return new ConceptModel(list);
    }
    Map<String,RouteConcepts.Value> evaluate(RouteConcepts.Context context) {
        Map<String,RouteConcepts.Value> values=new LinkedHashMap<>();
        for(var d:definitions) values.put(d.name(),d.evaluate().apply(context));
        return values;
    }
    GrowEdge.Skill motor(RouteConcepts.Context context,Map<String,RouteConcepts.Value> values) {
        GrowEdge.Skill chosen=context.edge().travel() ? GrowEdge.Skill.RUN : context.edge().skill();
        double activation=0;
        for(var d:definitions) if(d.motor()!=null && values.get(d.name()).activation()>activation) {
            activation=values.get(d.name()).activation(); chosen=d.motor();
        }
        return chosen;
    }
    static ConceptModel defaults() {
        return new ConceptModel(List.of(
            new Definition("SURFACE",c -> RouteConcepts.surface(c.surface(),c.cave(),c.distance()),null),
            new Definition("CAVE",c -> RouteConcepts.cave(c.surface(),c.cave(),c.distance()),null),
            new Definition("DOWNHILL",c -> RouteConcepts.slope(c.downhillLength(),.01*c.edge().descent(),"descending travel episode"),null),
            new Definition("UPHILL",c -> RouteConcepts.slope(c.uphillLength(),.02*c.edge().rise(),"ascending travel episode"),null),
            new Definition("GOINGUP",c -> RouteConcepts.slope(c.uphillLength(),.03*c.edge().rise(),"ascent activation -> ascending motor"),GrowEdge.Skill.ASCENDING),
            new Definition("DIGDOWN",c -> RouteConcepts.digDown(c.edge(),c.previous(),c.distance()),GrowEdge.Skill.DIG_DOWN),
            new Definition("DIGSIDE",c -> RouteConcepts.digSide(c.edge(),c.distance()),GrowEdge.Skill.DIG_SIDE),
            new Definition("TUNNELING",c -> RouteConcepts.tunnelValue(c.tunnel(),c.distance()),null),
            new Definition("OFFDIRECTION",c -> RouteConcepts.offDirection(c.edge().from(),c.edge().to(),c.goal()),null),
            new Definition("SWITCHMOTOR",c -> RouteConcepts.switchMotor(c.edge(),c.previous()),null),
            new Definition("UNCERTAINTY",c -> new RouteConcepts.Value(1-c.confidence(),2*(1-c.confidence()),"concept confidence"),null)
        ));
    }
}
