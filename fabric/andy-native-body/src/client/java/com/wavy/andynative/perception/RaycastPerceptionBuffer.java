package com.wavy.andynative.perception;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;

/**
 * Tick-rate visual memory for ordinary block and visual-fluid rays. Sampling
 * is continuous; channelEnabled controls planner/IPC delivery, not capture.
 */
public final class RaycastPerceptionBuffer {
    public static final int SAMPLE_RATE_HZ = 20;
    public static final long RETENTION_NANOS = Duration.ofSeconds(7).toNanos();

    private final Deque<Sample> samples = new ArrayDeque<>();
    private boolean channelEnabled = true;

    public synchronized JsonObject observe(
        long clientTick,
        long monotonicNanos,
        JsonObject blockRaycast,
        JsonObject visualFluidRaycast
    ) {
        JsonObject event = new JsonObject();
        event.addProperty("schema", "andy_raycast_perception_v1");
        event.addProperty("client_tick", clientTick);
        event.addProperty("monotonic_nanos", monotonicNanos);
        event.add("block_raycast", copyRaycast(blockRaycast));
        event.add("visual_fluid_raycast", copyRaycast(visualFluidRaycast));
        samples.addLast(new Sample(monotonicNanos, event));
        prune(monotonicNanos);
        return event.deepCopy();
    }

    public synchronized void setChannelEnabled(boolean enabled) {
        channelEnabled = enabled;
    }

    public synchronized boolean channelEnabled() {
        return channelEnabled;
    }

    public synchronized JsonObject status() {
        JsonObject status = new JsonObject();
        status.addProperty("schema", "andy_raycast_perception_status_v1");
        status.addProperty("sample_rate_hz", SAMPLE_RATE_HZ);
        status.addProperty("retention_seconds", 7);
        status.addProperty("channel_enabled", channelEnabled);
        status.addProperty("buffered_samples", samples.size());
        if (!samples.isEmpty()) {
            status.addProperty("oldest_monotonic_nanos", samples.getFirst().monotonicNanos());
            status.addProperty("latest_monotonic_nanos", samples.getLast().monotonicNanos());
            status.add("latest", samples.getLast().event().deepCopy());
        }
        return status;
    }

    public synchronized JsonObject history(long nowNanos) {
        prune(nowNanos);
        JsonObject history = status();
        history.addProperty("schema", "andy_raycast_perception_history_v1");
        JsonArray entries = new JsonArray();
        for (Sample sample : samples) entries.add(sample.event().deepCopy());
        history.add("samples", entries);
        return history;
    }

    private void prune(long nowNanos) {
        long oldestAllowed = nowNanos - RETENTION_NANOS;
        while (!samples.isEmpty() && samples.getFirst().monotonicNanos() < oldestAllowed) {
            samples.removeFirst();
        }
    }

    private static JsonObject unavailableRaycast() {
        JsonObject raycast = new JsonObject();
        raycast.addProperty("type", "unavailable");
        return raycast;
    }

    private static JsonObject copyRaycast(JsonObject raycast) {
        return raycast == null ? unavailableRaycast() : raycast.deepCopy();
    }

    private record Sample(long monotonicNanos, JsonObject event) {
    }
}
