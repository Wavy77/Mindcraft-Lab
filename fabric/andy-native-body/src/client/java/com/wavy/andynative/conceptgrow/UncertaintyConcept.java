package com.wavy.andynative.conceptgrow;

/** Shared by route hypotheses and Andy's actual body observer. */
final class UncertaintyConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("UNCERTAINTY",c -> new RouteConcepts.Value(1-c.confidence(),2*(1-c.confidence()),"concept confidence"),null);
    }
    private UncertaintyConcept() {}
}
