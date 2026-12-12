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
    List<String> names() { return definitions.stream().map(Definition::name).toList(); }
    ConceptModel withVisualNames() {
        var result=this;
        var names=new ArrayList<>(List.of("LOG","LEAVES","WATER"));SpatialConcept.all().forEach(c->names.add(c.id()));
        for(String name:names) if(!result.names().contains(name))
            result=result.with(new Definition(name,c -> new RouteConcepts.Value(0,0,"no viewpoint observation"),null));
        return result;
    }
    ConceptModel withAttention() {
        return with(CloseConcept.definition()).with(OffConcept.definition());
    }
    ConceptModel observing(DiffuserPerception.Trace trace) {
        if(trace.states().isEmpty()) return this;
        return observing(p -> {
            var state=trace.at(p);
            if(state==null)return null;
            var v=state.values();var values=new LinkedHashMap<>(state.spatialValues());
            values.put("SURFACE",v.surface());values.put("CAVE",v.cave());
            values.put("LOG",v.log());values.put("LEAVES",v.leaves());values.put("WATER",v.water());
            return new ConceptObservation(state.view(),values,state.attention());
        });
    }
    ConceptModel observing(Function<net.minecraft.util.math.BlockPos,ConceptObservation> observation) {
        var list=new ArrayList<Definition>();
        for(var d:definitions) {
            if(!ConceptObservation.handles(d.name())) {list.add(d);continue;}
            list.add(new Definition(d.name(),c -> {
                var state=observation.apply(c.edge().to());
                return state==null?new RouteConcepts.Value(0,0,"view unavailable"):state.evaluate(d.name(),c);
            },d.motor()));
        }
        return new ConceptModel(list);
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
            SurfaceConcept.definition(),
            CaveConcept.definition(),
            DownhillConcept.definition(),
            UphillConcept.definition(),
            GoingUpConcept.definition(),
            DigDownConcept.definition(),
            DigSideConcept.definition(),
            BridgeConcept.definition(),
            TunnelingConcept.definition(),
            OffDirectionConcept.definition(),
            SwitchMotorConcept.definition(),
            UncertaintyConcept.definition()
        ));
    }
}
