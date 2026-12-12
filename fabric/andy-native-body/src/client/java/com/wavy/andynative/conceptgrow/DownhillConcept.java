package com.wavy.andynative.conceptgrow;

/** Shared by route hypotheses and Andy's actual body observer. */
final class DownhillConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("DOWNHILL",c -> RouteConcepts.slope(c.downhillLength(),.01*c.edge().descent(),"descending travel episode"),null);
    }
    private DownhillConcept() {}
}
