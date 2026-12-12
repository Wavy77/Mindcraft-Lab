package com.wavy.andynative.perception;

import com.google.gson.*;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Deque;

/** Explicit sensory projection shared with cognition; never copies planner or concept status. */
public final class SensorySnapshotBuffer {
    public enum Category {
        FULL(null), EXTEROCEPTION("exteroception"), PROPRIOCEPTION("proprioception"), TERRAIN_RAYS("terrain_rays");

        private final String selector;

        Category(String selector) { this.selector = selector; }

        public static Category parse(String selector) {
            return switch (selector) {
                case "exteroception" -> EXTEROCEPTION;
                case "proprioception" -> PROPRIOCEPTION;
                case "terrain_rays" -> TERRAIN_RAYS;
                default -> null;
            };
        }
    }

    private static final JsonObject FIELDS;
    static {
        var resource = SensorySnapshotBuffer.class.getResourceAsStream("/andy/perception_schema.json");
        if (resource == null) throw new IllegalStateException("Missing sensory schema");
        try (var reader = new InputStreamReader(resource, StandardCharsets.UTF_8)) {
            FIELDS = JsonParser.parseReader(reader).getAsJsonObject();
        } catch (java.io.IOException e) { throw new IllegalStateException(e); }
    }
    // Pose and its capture time are stored alongside the original public frame.
    private record Sample(JsonObject snapshot, long capturedAtMs, String pose) {}

    private final Deque<Sample> samples = new ArrayDeque<>();
    private final Deque<Sample> terrainSamples = new ArrayDeque<>();
    private String context;

    private static JsonElement project(JsonElement value, JsonElement shape) {
        if (value == null || value.isJsonNull()) return null;
        if (shape.isJsonPrimitive()) {
            if (!value.isJsonPrimitive()) return null;
            var primitive = value.getAsJsonPrimitive();
            if (primitive.isNumber() && !Double.isFinite(primitive.getAsDouble())) return null;
            if (primitive.isString() && primitive.getAsString().length() > 4096) return null;
            return primitive.deepCopy();
        }
        JsonObject spec = shape.getAsJsonObject();
        if (spec.has("$numericMap")) {
            if (!value.isJsonObject()) return null;
            var result=new JsonObject();int max=spec.get("$max").getAsInt();
            for(var entry:value.getAsJsonObject().entrySet()) {
                if(result.size()>=max)break;
                if(entry.getKey().matches(spec.get("$numericMap").getAsString()) && entry.getValue().isJsonPrimitive()) {
                    var n=entry.getValue().getAsJsonPrimitive();
                    if(n.isNumber() && Double.isFinite(n.getAsDouble()) && n.getAsDouble()>=0)result.add(entry.getKey(),n.deepCopy());
                }
            }
            return result;
        }
        if (spec.has("$items")) {
            if (!value.isJsonArray()) return null;
            var result = new JsonArray(); int max = spec.get("$max").getAsInt();
            for (int i=0;i<Math.min(max,value.getAsJsonArray().size());i++) {
                var child = project(value.getAsJsonArray().get(i),spec.get("$items"));
                if (child != null) result.add(child);
            }
            return result;
        }
        if (!value.isJsonObject()) return null;
        var result = new JsonObject();
        for (var entry : spec.entrySet()) {
            var child = project(value.getAsJsonObject().get(entry.getKey()),entry.getValue());
            if (child != null) result.add(entry.getKey(),child);
        }
        return result;
    }
    public static JsonObject project(JsonObject state, long timestamp) {
        JsonObject result = project(state,FIELDS).getAsJsonObject();
        result.addProperty("schema","andy_sensory_snapshot_v1");
        JsonObject environment = result.has("environment_perception") ? result.getAsJsonObject("environment_perception") : new JsonObject();
        for (String key : new String[]{"sample_id","context_id"}) result.add(key,environment.has(key) ? environment.get(key).deepCopy() : JsonNull.INSTANCE);
        result.addProperty("observed_at_ms",number(environment,"observed_at_ms",timestamp));
        result.addProperty("valid",bool(result,"connected_to_world") && bool(environment,"valid"));
        result.add("coverage",environment.has("coverage") ? environment.get("coverage").deepCopy() : new JsonPrimitive(0));
        var sources = new JsonObject(); sources.addProperty("view","world_raycast");
        sources.addProperty("environment","privileged_world_measurement");sources.addProperty("body","client_state");
        JsonObject view = environment.has("view") ? environment.getAsJsonObject("view") : new JsonObject();
        JsonObject lava = view.has("lava_patch") ? view.getAsJsonObject("lava_patch") : new JsonObject();
        sources.addProperty("lava_patch",lava.has("source") ? lava.get("source").getAsString() : "unavailable");
        result.add("sources",sources);
        return result;
    }
    public JsonObject capture(JsonObject state,long timestamp) {
        return capture(state, timestamp, null);
    }

    public JsonObject capture(JsonObject state, long timestamp, String pose) {
        var sample=project(state,timestamp);
        String next=String.valueOf(sample.get("connected_to_world"))+sample.get("player_uuid")+sample.get("dimension")+sample.get("context_id");
        if (!next.equals(context)) { samples.clear();context=next; }
        if (!samples.isEmpty() && !sample.get("sample_id").isJsonNull()
            && sample.get("sample_id").equals(samples.getLast().snapshot().get("sample_id"))) {
            return samples.getLast().snapshot().deepCopy();
        }
        samples.addLast(new Sample(sample, timestamp, pose));
        prune(samples, timestamp);
        return sample.deepCopy();
    }

    public void captureTerrain(JsonObject snapshot) {
        var projected = project(snapshot, FIELDS.get("terrain_rays")).getAsJsonObject();
        long observedAt = number(projected, "observed_at_ms", 0);
        terrainSamples.addLast(new Sample(projected, observedAt, null));
        prune(terrainSamples, observedAt);
    }

    public void clearTerrain() { terrainSamples.clear(); }

    private static void prune(Deque<Sample> history, long now) {
        while (!history.isEmpty() && (history.size()>20
            || now-number(history.getFirst().snapshot(),"observed_at_ms",0)>10000)) history.removeFirst();
    }
    public JsonObject latest(long now) {
        return latest(now, Category.FULL);
    }

    public JsonObject latest(long now, Category category) {
        var result=new JsonObject(); result.addProperty("schema","andy_sensory_latest_v1");
        if (category != Category.FULL) result.addProperty("category", category.selector);
        var sample = samplesFor(category).peekLast();
        JsonObject latest = sample == null ? null : select(sample, category);
        long age=latest==null ? Long.MAX_VALUE : now-number(latest,"observed_at_ms",0);
        boolean stale=latest==null || age < -1000 || age > 1500;
        result.addProperty("available",!stale && bool(latest,"valid"));result.addProperty("stale",stale);
        result.add("age_ms",latest==null ? JsonNull.INSTANCE : new JsonPrimitive(age));
        result.add("snapshot",latest==null ? JsonNull.INSTANCE : latest);return result;
    }
    public JsonObject history(long now) {
        return history(now, Category.FULL);
    }

    public JsonObject history(long now, Category category) {
        var history = samplesFor(category);
        prune(history, now);var result=new JsonObject();var array=new JsonArray();
        for (var sample : history) array.add(select(sample, category));
        result.addProperty("schema","andy_sensory_history_v1");
        if (category != Category.FULL) result.addProperty("category", category.selector);
        result.add("samples",array);return result;
    }

    private Deque<Sample> samplesFor(Category category) {
        return category == Category.TERRAIN_RAYS ? terrainSamples : samples;
    }

    private static JsonObject select(Sample sample, Category category) {
        JsonObject original = sample.snapshot();
        if (category == Category.FULL || category == Category.TERRAIN_RAYS) return original.deepCopy();

        JsonObject selected;
        if (category == Category.EXTEROCEPTION) {
            var environment = original.getAsJsonObject("environment_perception");
            var view = environment == null ? null : environment.getAsJsonObject("view");
            selected = view == null ? new JsonObject() : view.deepCopy();
            selected.remove("lava_patch");
            selected.addProperty("valid", bool(original, "connected_to_world") && bool(selected, "valid"));
            if (!selected.has("observed_at_ms")) {
                copyFields(original, selected, "observed_at_ms");
            }
        } else {
            selected = new JsonObject();
            var position = vector(original, "");
            var velocity = vector(original, "velocity_");
            selected.add("position", position);
            selected.add("velocity", velocity);
            selected.addProperty("pose", sample.pose());
            selected.addProperty("observed_at_ms", sample.capturedAtMs());
            copyFields(original, selected, "pitch", "yaw", "client_tick");
            selected.addProperty("valid", bool(original, "connected_to_world")
                && !position.isJsonNull() && !velocity.isJsonNull()
                && isNumber(original.get("pitch")) && isNumber(original.get("yaw")));
        }
        copyFields(original, selected, "sample_id", "context_id", "player_uuid", "dimension");
        selected.addProperty("schema", "andy_" + category.selector + "_v1");
        return selected;
    }

    private static JsonElement vector(JsonObject snapshot, String prefix) {
        var vector = new JsonObject();
        for (String axis : new String[]{"x", "y", "z"}) {
            var value = snapshot.get(prefix + axis);
            if (!isNumber(value)) return JsonNull.INSTANCE;
            vector.add(axis, value.deepCopy());
        }
        return vector;
    }

    private static boolean isNumber(JsonElement value) {
        return value != null && value.isJsonPrimitive() && value.getAsJsonPrimitive().isNumber();
    }

    private static void copyFields(JsonObject source, JsonObject target, String... fields) {
        for (String field : fields) {
            if (source.has(field)) target.add(field, source.get(field).deepCopy());
        }
    }
    private static boolean bool(JsonObject object,String key) {return object!=null && object.has(key) && object.get(key).isJsonPrimitive() && object.get(key).getAsBoolean();}
    private static long number(JsonObject object,String key,long fallback) {return object.has(key) && object.get(key).isJsonPrimitive() && object.get(key).getAsJsonPrimitive().isNumber() ? object.get(key).getAsLong() : fallback;}
}
