package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;

/** First-hit eye evidence; temporal history belongs to the observing owner. */
final class LeavesConcept {
    static double activation(JsonObject features) { return SpatialConcept.unit(features,"leaves"); }
    private LeavesConcept() {}
}
