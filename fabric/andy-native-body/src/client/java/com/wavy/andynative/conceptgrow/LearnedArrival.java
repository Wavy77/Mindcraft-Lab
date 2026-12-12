package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptPlan;
import java.util.Objects;
import java.util.UUID;
import net.minecraft.util.math.BlockPos;

/** Two distinct, fresh samples for one target selected by the current navigation run. */
final class LearnedArrival {
    private static final long MAX_AGE_MS = 1500;
    private BlockPos anchor;
    private JsonArray cells;
    private String binding;
    private Sample previous, latest;

    record Sample(long id, long at, double activation, String geometry) {
        boolean fresh(long now) { return now - at >= -1000 && now - at <= MAX_AGE_MS; }
    }

    void target(BlockPos next, JsonArray graph) {
        if (Objects.equals(anchor, next) && cells == graph) return;
        anchor = next == null ? null : next.toImmutable();
        cells = graph;
        binding = anchor == null ? null : UUID.randomUUID().toString();
        previous = latest = null;
    }

    JsonObject target() {
        if (anchor == null) return null;
        var target = new JsonObject();
        target.addProperty("binding", binding);
        target.add("anchor", ConceptPlan.coord(anchor));
        if (cells != null) target.add("cells", cells);
        return target;
    }

    void accept(JsonObject reading) {
        if (binding == null || reading == null || !reading.has("binding")
            || !binding.equals(reading.get("binding").getAsString())) return;
        if (!reading.has("activation")) {
            previous = latest = null;
            return;
        }
        double activation = reading.get("activation").getAsDouble();
        long sample = reading.get("sample_id").getAsLong();
        long at = reading.get("observation_at_ms").getAsLong();
        if (!Double.isFinite(activation) || activation < 0 || activation > 1
            || latest != null && (sample == latest.id() || at <= latest.at())) return;
        previous = latest;
        latest = new Sample(sample, at, activation, reading.get("geometry").getAsString());
    }

    boolean reached(long now, double threshold) {
        return previous != null && previous.fresh(now) && previous.activation() >= threshold
            && latest.fresh(now) && latest.activation() >= threshold;
    }

    Sample current(long now) { return latest != null && latest.fresh(now) ? latest : null; }

    JsonObject status(long now, double threshold) {
        var status = new JsonObject();
        status.addProperty("threshold", threshold);
        status.addProperty("reached", reached(now, threshold));
        if (anchor != null) status.add("anchor", ConceptPlan.coord(anchor));
        var sample = current(now);
        if (sample != null) {
            status.addProperty("activation", sample.activation());
            status.addProperty("geometry", sample.geometry());
        }
        return status;
    }
}
