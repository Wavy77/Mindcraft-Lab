package com.wavy.andynative.record;

import com.google.gson.JsonObject;
import java.io.BufferedWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** Passive replay evidence. One shared daemon drains bounded queues, never the planning thread. */
public final class ConceptSearchJournal implements AutoCloseable {
    private static final Set<ConceptSearchJournal> ACTIVE = ConcurrentHashMap.newKeySet();
    static {
        var worker = Executors.newSingleThreadScheduledExecutor(r -> {
            var thread = new Thread(r, "andy-concept-replay-writer"); thread.setDaemon(true); return thread;
        });
        worker.scheduleWithFixedDelay(() -> ACTIVE.forEach(ConceptSearchJournal::drain), 0, 50, TimeUnit.MILLISECONDS);
    }
    private final ArrayBlockingQueue<String> queue = new ArrayBlockingQueue<>(4096);
    private final CountDownLatch completed = new CountDownLatch(1);
    private final String session = UUID.randomUUID().toString();
    private final Path path;
    private final JsonObject context;
    private final long clockNanos = System.nanoTime();
    private final Instant clockUtc = Instant.now();
    private BufferedWriter writer;
    private volatile boolean closed;
    private volatile String terminal;
    private volatile JsonObject selectedViewCapture,selectedViewArtifact;
    private long sequence, dropped;

    public ConceptSearchJournal(Path directory, JsonObject context) {
        this.context = context.deepCopy();
        path = directory.resolve(Instant.now().toString().replace(':', '-') + "_concept_search_" + session.substring(0, 8) + ".jsonl");
        // A bounded registry also limits abandoned query recorders. Logging failure never cancels a planner.
        if (ACTIVE.size() >= 256) { closed = true; completed.countDown(); return; }
        ACTIVE.add(this);
        event("request_started", 0, context);
    }
    public Path path() { return path; }
    public boolean closed() { return closed; }
    /** Reserve one frozen selection-time view. PNG/JSON I/O happens on the journal worker. */
    public synchronized JsonObject captureSelectedView(long searchTick,JsonObject selection) {
        if(selectedViewArtifact!=null) return selectedViewArtifact.deepCopy();
        if(closed || !selection.has("view")) {
            var unavailable=new JsonObject();unavailable.addProperty("state","unavailable");return unavailable;
        }
        var capture=new JsonObject();capture.addProperty("schema","andy_selected_diffuser_view_v1");
        capture.addProperty("session_id",session);capture.addProperty("search_tick",searchTick);
        capture.addProperty("selected_at",Instant.now().toString());capture.add("context",context.deepCopy());
        capture.add("selection",selection.deepCopy());
        selectedViewArtifact=SelectedDiffuserViewCapture.descriptor(path,selection);
        selectedViewCapture=capture;
        return selectedViewArtifact.deepCopy();
    }
    public JsonObject selectedViewArtifact() { var value=selectedViewArtifact;return value==null ? null : value.deepCopy(); }
    public synchronized void event(String type, long searchTick, JsonObject data) {
        eventAt(type, searchTick, data, System.nanoTime());
    }
    public synchronized void eventAt(String type, long searchTick, JsonObject data, long observedNanos) {
        if (closed) return;
        JsonObject row = new JsonObject(); row.addProperty("schema", "concept_search_event_v1");
        row.addProperty("session_id", session); row.addProperty("seq", ++sequence);
        row.addProperty("monotonic_nanos", Long.toString(observedNanos));
        row.addProperty("timestamp", clockUtc.plusNanos(observedNanos - clockNanos).toString());
        row.addProperty("search_tick", searchTick); row.addProperty("event", type);
        row.add("context", context); row.add("data", data);
        if (dropped > 0) row.addProperty("dropped_before", dropped);
        if (type.equals("request_finished")) { terminal = row.toString(); closed = true; }
        else if (queue.offer(row.toString())) dropped = 0;
        else dropped++;
    }
    @Override public void close() { event("request_finished", 0, new JsonObject()); }
    public boolean awaitWrites() throws InterruptedException { return completed.await(5, TimeUnit.SECONDS); }

    private void drain() {
        try {
            if (writer == null) {
                Files.createDirectories(path.getParent());
                writer = Files.newBufferedWriter(path, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
            }
            for (int n = 0; n < 512; n++) {
                String line = queue.poll(); if (line == null) break;
                writer.write(line); writer.newLine();
            }
            var capture=selectedViewCapture;
            if(capture!=null) {
                selectedViewCapture=null;
                try { selectedViewArtifact=SelectedDiffuserViewCapture.write(capture,selectedViewArtifact); }
                catch(Exception error) {
                    var failed=selectedViewArtifact.deepCopy();failed.addProperty("state","failed");
                    failed.addProperty("error",error.toString());selectedViewArtifact=failed;
                    org.slf4j.LoggerFactory.getLogger(getClass()).warn("Selected diffuser view capture unavailable {}",path,error);
                }
            }
            if (closed && queue.isEmpty() && selectedViewCapture==null) {
                if (terminal != null) { writer.write(terminal); writer.newLine(); }
                writer.close(); ACTIVE.remove(this); completed.countDown();
            } else writer.flush();
        } catch (Exception error) {
            closed = true; ACTIVE.remove(this); completed.countDown();
            if (writer != null) try { writer.close(); } catch (Exception ignored) { }
            org.slf4j.LoggerFactory.getLogger(getClass()).warn("Concept replay journal unavailable {}", path, error);
        }
    }
}
