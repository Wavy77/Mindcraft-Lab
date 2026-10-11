package com.wavy.andynative.record;

import com.google.gson.JsonObject;
import java.io.BufferedWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Bounded nonblocking producers; disk I/O never runs in the motor/sensation loops. */
public final class LearningSessionJournal implements LearningTrace, AutoCloseable {
    private record Entry(boolean sensation, String line) {}
    private final ArrayBlockingQueue<Entry> queue = new ArrayBlockingQueue<>(8192);
    private final String session = UUID.randomUUID().toString();
    private final Path learningPath, sensationPath;
    private final Thread writer;
    private volatile boolean closed;
    private volatile String error = "";
    private String terminalLine;
    private long sequence, dropped, clientTick;
    public LearningSessionJournal(Path directory, String algorithm, long seed) {
        learningPath = directory.resolveSibling("learning log").resolve(session + ".jsonl");
        sensationPath = directory.resolveSibling("sensation log").resolve(session + ".jsonl");
        writer = new Thread(this::write, "andy-learning-journal"); writer.setDaemon(true); writer.start();
        JsonObject p = new JsonObject(); p.addProperty("algorithm", algorithm); p.addProperty("random_seed", seed);
        p.addProperty("policy_version", "phase_timing_v1"); p.addProperty("physics_hz", 20);
        p.addProperty("sensation_delivery_hz", 60); event("session_started", p);
    }
    public synchronized void tick(long tick) { clientTick = tick; }
    @Override public void event(String type, JsonObject payload) { enqueue(false, type, payload); }
    public void sensation(JsonObject payload) { enqueue(true, "self_velocity", payload); }
    private synchronized void enqueue(boolean sensation, String type, JsonObject payload) {
        if (closed) return;
        JsonObject o = new JsonObject(); o.addProperty("schema", "online_learning_event_v1");
        o.addProperty("session_id", session); o.addProperty("seq", ++sequence);
        o.addProperty("utc", Instant.now().toString()); o.addProperty("monotonic_nanos", System.nanoTime());
        o.addProperty("client_tick", clientTick); o.addProperty("type", type); o.add("data", payload.deepCopy());
        if (dropped > 0) o.addProperty("dropped_before", dropped);
        if (type.equals("session_finished")) {
            // Reserve the terminal record outside the bounded queue, including its loss count.
            terminalLine = o.toString(); closed = true;
        } else if (queue.offer(new Entry(sensation, o.toString()))) dropped = 0; else dropped++;
    }
    private void write() {
        try {
            Files.createDirectories(learningPath.getParent()); Files.createDirectories(sensationPath.getParent());
            try (BufferedWriter learning = Files.newBufferedWriter(learningPath);
                 BufferedWriter sensations = Files.newBufferedWriter(sensationPath)) {
                while (!closed || !queue.isEmpty()) {
                    Entry e = queue.poll(200, TimeUnit.MILLISECONDS);
                    if (e != null) { var out = e.sensation() ? sensations : learning; out.write(e.line()); out.newLine(); }
                    if (e == null || queue.isEmpty()) { learning.flush(); sensations.flush(); }
                }
                if (terminalLine != null) { learning.write(terminalLine); learning.newLine(); }
            }
        } catch (Exception e) {
            error = e.toString(); org.slf4j.LoggerFactory.getLogger(getClass()).error("Learning journal failed", e);
        }
    }
    public JsonObject status() {
        JsonObject o = new JsonObject(); o.addProperty("session_id", session);
        o.addProperty("learning_path", learningPath.toString()); o.addProperty("sensation_path", sensationPath.toString());
        o.addProperty("error", error); o.addProperty("closed", closed); return o;
    }
    public synchronized void finish(String reason) {
        if (closed) return;
        JsonObject p = new JsonObject(); p.addProperty("reason", reason); p.addProperty("pending_dropped", dropped);
        event("session_finished", p);
    }
    @Override public void close() { finish("closed"); }
    public void awaitWrites() throws InterruptedException { writer.join(5000); }
}
