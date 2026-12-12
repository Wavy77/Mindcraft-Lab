package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;

/** First-hit eye evidence; temporal history belongs to the observing owner. */
final class WaterConcept {
    static double activation(JsonObject features) { return SpatialConcept.unit(features,"water"); }
    private WaterConcept() {}
}
