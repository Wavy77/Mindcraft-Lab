package com.wavy.andynative.hud;

import com.google.gson.JsonObject;
import com.wavy.andynative.protocol.ProtocolEnvelope;

/** Immutable publication across the IPC reader and render threads. */
public final class ConceptActivationTelemetry {
    static final long STALE_NANOS = 1_500_000_000L;
    private record Received(ConceptHudState state, long expiresNanos) {}
    private volatile Received received = new Received(ConceptHudState.UNAVAILABLE, 0);

    public void accept(ProtocolEnvelope envelope) {
        accept(envelope, System.nanoTime(), System.currentTimeMillis());
    }

    void accept(ProtocolEnvelope envelope, long nowNanos, long wallMs) {
        if (!"concept.activation.telemetry".equals(envelope.type())) return;
        try {
            JsonObject payload = envelope.payload();
            if (!payload.has("valid") || !payload.get("valid").getAsBoolean()) {
                received = new Received(ConceptHudState.UNAVAILABLE, 0);
                return;
            }
            long age = wallMs - payload.get("observation_at_ms").getAsLong();
            JsonObject values = payload.getAsJsonObject("values");
            double surface = values.get("SURFACE").getAsDouble();
            double cave = values.get("CAVE").getAsDouble();
            double coverage = payload.get("coverage").getAsDouble();
            if (age < -1000 || age > 1500 || !unit(surface) || !unit(cave) || !unit(coverage) || coverage == 0) {
                received = new Received(ConceptHudState.UNAVAILABLE, 0);
                return;
            }
            double lavaPool = 0;
            boolean lavaAvailable = false;
            long lavaExpires = 0;
            // Invalid optional lava evidence must not invalidate the healthy SURFACE/CAVE feed.
            try {
                JsonObject observations = payload.getAsJsonObject("concept_observations");
                JsonObject lava = observations == null ? null : observations.getAsJsonObject("LAVA_POOL");
                if (lava != null && lava.get("valid").getAsBoolean()) {
                    long lavaAge = wallMs - lava.get("observation_at_ms").getAsLong();
                    lavaPool = values.get("LAVA_POOL").getAsDouble();
                    lavaAvailable = unit(lavaPool) && lavaAge >= -1000 && lavaAge <= 1500;
                    if (lavaAvailable) lavaExpires = nowNanos + (1500 - Math.max(0, lavaAge)) * 1_000_000L;
                }
            } catch (RuntimeException malformedLava) { lavaAvailable = false; lavaPool = 0; }
            received = new Received(new ConceptHudState(surface, cave, coverage, nowNanos, true, lavaPool, lavaAvailable, lavaExpires),
                nowNanos + Math.min(STALE_NANOS, (1500 - Math.max(0, age)) * 1_000_000L));
        } catch (RuntimeException malformed) {
            received = new Received(ConceptHudState.UNAVAILABLE, 0);
        }
    }

    public ConceptHudState snapshot(boolean bodyConnected) {
        return snapshot(bodyConnected, System.nanoTime());
    }

    ConceptHudState snapshot(boolean bodyConnected, long nowNanos) {
        Received latest = received;
        return bodyConnected && latest.state().available() && nowNanos <= latest.expiresNanos()
            ? latest.state() : ConceptHudState.UNAVAILABLE;
    }

    private static boolean unit(double value) { return Double.isFinite(value) && value >= 0 && value <= 1; }
}
