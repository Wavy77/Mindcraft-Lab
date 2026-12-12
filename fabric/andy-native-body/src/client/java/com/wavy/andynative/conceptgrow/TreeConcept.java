package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;

/** Compatibility facade; TREE observation and diffusion use the shared spatial rule. */
final class TreeConcept {
    private static final SpatialConcept RULE=SpatialConcept.named("TREE");
    static final double THRESHOLD=RULE.threshold(),COVERAGE=RULE.minimumCoverage(),PASSIVE=RULE.number("passive_evidence_strength");
    private TreeConcept() {}
    static double value(JsonObject features,String key){return SpatialConcept.unit(features,key);}
    static double activation(JsonObject features){return RULE.activation(features);}
    static boolean qualifies(JsonObject features){return RULE.qualifies(features);}
}
