package com.wavy.andynative.replay;

import com.google.gson.JsonObject;

/** The only action consumer of the observational lava scenarios. No world or planner API. */
public final class PortalFlowDangerGate {
    public static final double THRESHOLD = .60;
    private JsonObject latest;
    private JsonObject decision;

    public void accept(JsonObject observation) { latest = observation.deepCopy(); }
    public void reset() { decision = null; }

    public boolean active(JsonObject gate, String player, String dimension, long wallMs) {
        if (!"FLOWDANGER".equals(text(gate,"concept"))
            || !"portal_flow_containment".equals(text(gate,"group")))
            throw new IllegalArgumentException("Unsupported portal activation gate");
        if (decision != null) return decision.get("active").getAsBoolean();
        double threshold = gate.has("threshold") ? gate.get("threshold").getAsDouble() : THRESHOLD;
        if (!Double.isFinite(threshold) || threshold <= 0 || threshold > 1)
            throw new IllegalArgumentException("Invalid portal activation threshold");
        boolean available = false;
        double activation = 0;
        long sample = 0;
        try {
            JsonObject evidence = latest.getAsJsonObject("concept_observations").getAsJsonObject("LAVA_SCENARIOS");
            JsonObject seed = evidence.getAsJsonObject("seed"), anchor = gate.getAsJsonObject("portal_anchor");
            long age = wallMs - evidence.get("observation_at_ms").getAsLong();
            long feedAge = wallMs - latest.get("observation_at_ms").getAsLong();
            activation = latest.getAsJsonObject("values").get("FLOWDANGER").getAsDouble();
            // Bind only to a fresh observed pool near this pin; this is evidence validation,
            // not a new terrain query or an exact classification rule.
            double distance = Math.max(Math.abs(seed.get("x").getAsDouble()-anchor.get("x").getAsDouble()),
                Math.abs(seed.get("z").getAsDouble()-anchor.get("z").getAsDouble()));
            available = latest.get("valid").getAsBoolean() && evidence.get("valid").getAsBoolean()
                && player.equals(text(latest,"player_uuid")) && dimension.equals(text(latest,"dimension"))
                && age >= -1000 && age <= 1500 && feedAge >= -1000 && feedAge <= 1500
                && Double.isFinite(activation) && activation >= 0 && activation <= 1
                && distance <= 8 && Math.abs(seed.get("y").getAsDouble()-anchor.get("y").getAsDouble()) <= 8;
            sample = evidence.get("sample_id").getAsLong();
        } catch (RuntimeException unavailable) { available = false; }
        decision = new JsonObject();
        decision.addProperty("concept", "FLOWDANGER"); decision.addProperty("threshold", threshold);
        decision.addProperty("available", available); decision.addProperty("activation", available ? activation : 0);
        decision.addProperty("active", available && activation >= threshold);
        decision.addProperty("sample_id", sample); decision.addProperty("latched", true);
        decision.addProperty("reason", available ? "fresh_pool_perception" : "unavailable_stale_or_other_pool");
        return decision.get("active").getAsBoolean();
    }
    public JsonObject status() { return decision == null ? new JsonObject() : decision.deepCopy(); }
    private static String text(JsonObject o, String key) {
        return o != null && o.has(key) && o.get(key).isJsonPrimitive() ? o.get(key).getAsString() : "";
    }
}
