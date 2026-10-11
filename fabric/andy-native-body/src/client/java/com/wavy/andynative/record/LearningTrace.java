package com.wavy.andynative.record;
import com.google.gson.JsonObject;
/** Algorithm-neutral evidence/decision journal contract. */
@FunctionalInterface
public interface LearningTrace {
    LearningTrace NONE = (type, payload) -> {};
    void event(String type, JsonObject payload);
}
