package com.wavy.andynative.perception;

import com.google.gson.JsonObject;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

/** Only immutable main-thread observations cross into the 60 Hz delivery worker. */
public final class SelfVelocitySensation implements AutoCloseable {
    public enum Phase { GROUNDED, RISING, APEX, FALLING, STATIONARY, UNAVAILABLE }
    public record Sample(long sourceTick, long observedNanos, Phase phase) {}
    private final Consumer<JsonObject> publish;
    private final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "andy-self-velocity"); t.setDaemon(true); return t;
    });
    private volatile Sample latest = new Sample(-1, System.nanoTime(), Phase.UNAVAILABLE);
    private volatile boolean boosted;
    private long lastPublishedTick = -2, sequence;
    public SelfVelocitySensation(Consumer<JsonObject> publish) {
        this.publish = publish;
        worker.scheduleAtFixedRate(() -> { if (boosted) deliver(); }, 0, 16_666_667, TimeUnit.NANOSECONDS);
    }
    public static Phase classify(boolean available, boolean grounded, double velocityY) {
        if (!available) return Phase.UNAVAILABLE;
        if (grounded) return Phase.GROUNDED;
        if (velocityY > .02) return Phase.RISING;
        if (velocityY < -.02) return Phase.FALLING;
        return Phase.APEX;
    }
    public void observe(long tick, boolean available, boolean grounded, double velocityY) {
        latest = new Sample(tick, System.nanoTime(), classify(available, grounded, velocityY));
        if (!boosted) deliver();
    }
    public void boost(boolean enabled) { boosted = enabled; }
    public boolean boosted() { return boosted; }
    public synchronized JsonObject snapshot() {
        Sample s = latest; JsonObject o = new JsonObject();
        o.addProperty("schema", "self_velocity_sensation_v1"); o.addProperty("sample_seq", ++sequence);
        o.addProperty("source_tick", s.sourceTick()); o.addProperty("observed_nanos", s.observedNanos());
        o.addProperty("phase", s.phase().name().toLowerCase(java.util.Locale.ROOT));
        o.addProperty("delivery_hz", boosted ? 60 : 20); o.addProperty("source_hz", 20);
        o.addProperty("fresh_source_tick", lastPublishedTick != s.sourceTick());
        o.addProperty("source_age_nanos", Math.max(0, System.nanoTime() - s.observedNanos()));
        lastPublishedTick = s.sourceTick(); return o;
    }
    private void deliver() {
        try { publish.accept(snapshot()); } catch (RuntimeException e) {
            org.slf4j.LoggerFactory.getLogger(SelfVelocitySensation.class).warn("Self-motion delivery failed", e);
        }
    }
    @Override public void close() { boosted = false; worker.shutdownNow(); }
}
