package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.motor.AdaptiveTowerUpFunction;
import com.wavy.andynative.motor.TowerRhythmMotor.Rhythm;
import com.wavy.andynative.perception.SelfVelocitySensation;
import com.wavy.andynative.record.LearningSessionJournal;
import java.nio.file.Path;
import java.util.SplittableRandom;
import java.util.function.BooleanSupplier;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;

public final class NativeAdaptiveTowerUpTask {
    private AdaptiveTowerUpFunction.Execution execution;
    private String state = "idle", reason = "";
    private int startY, endY, currentY, cost;
    private boolean signalDriven, statusChanged;
    private BlockPos column;
    private final Path logDirectory;
    private final SelfVelocitySensation sensations;
    private LearningSessionJournal journal;
    private MotorSnapshot requested;
    private long tick;
    public NativeAdaptiveTowerUpTask(Path logDirectory, SelfVelocitySensation sensations) {
        this.logDirectory = logDirectory; this.sensations = sensations;
    }
    private SplittableRandom openSession() {
        finish("superseded"); long seed = new SplittableRandom().nextLong();
        journal = new LearningSessionJournal(logDirectory, "adaptive_towerup", seed);
        sensations.boost(true); return new SplittableRandom(seed);
    }

    public synchronized void start(int start, int end) {
        var definition = AdaptiveTowerUpFunction.adaptiveTowerUp(start, end); var bound = definition.bind();
        var random = openSession(); execution = definition.begin(random, journal);
        startY = bound.startY(); endY = bound.endY(); cost = bound.cost(); begin(false);
    }
    public synchronized void startWhile(BooleanSupplier signal) {
        var random = openSession(); execution = AdaptiveTowerUpFunction.adaptiveTowerUpWhile(signal).begin(random, journal);
        startY = endY = 0; cost = -1; begin(true);
    }
    private void begin(boolean signal) {
        signalDriven = signal; column = null; currentY = startY; state = "running"; reason = ""; statusChanged = true;
        requested = null;
        JsonObject p = new JsonObject(); p.addProperty("mode", signal ? "while_signal" : "until_y");
        p.addProperty("start_y", startY); p.addProperty("end_y", endY); journal.event("task_bound", p);
    }
    public synchronized void tick(MinecraftClient client, MotorIntentBus bus, long clientTick) {
        if (!"running".equals(state)) return;
        tick = clientTick; journal.tick(tick);
        if (client.player == null || client.world == null) { cancel(bus, "BODY_NOT_IN_WORLD"); return; }
        currentY = client.player.getBlockPos().getY();
        if (column == null) { column = client.player.getBlockPos().toImmutable(); if (signalDriven) startY = currentY; }
        var alignment = NativeColumnAlignment.observe(client, column, false, false); // reuse shared centering/look
        var feedback = NativeTowerFeedback.observe(client);
        var d = execution.tick(new AdaptiveTowerUpFunction.Observation(feedback != null,
            alignment.centered() && alignment.verticalAim().aligned(2.5), alignment.moveTowardCenter(),
            alignment.aim().mouseDx(), alignment.aim().mouseDy(), feedback));
        reason = d.detail(); statusChanged = true;
        if (d.completed()) {
            if (signalDriven) cost = execution.result(); state = "succeeded"; bus.release(MotorSource.AUTONOMOUS);
            finish(reason); return;
        }
        requested = new MotorSnapshot(d.forward(), false, false, false,
            d.jump(), false, false, false, d.use(), -1, d.mouseDx(), d.mouseDy());
        JsonObject p = context(); p.add("input", requested.toJson()); p.addProperty("motor_phase", reason);
        journal.event("action_requested", p);
        bus.submit(MotorSource.AUTONOMOUS, requested, System.nanoTime());
    }
    public synchronized void cancel(MotorIntentBus bus, String why) {
        if (!"running".equals(state)) return;
        execution.cancel(); bus.release(MotorSource.AUTONOMOUS); state = "cancelled"; reason = why; statusChanged = true;
        finish(why);
    }
    public synchronized void recordApplied(long clientTick, MotorSource source, MotorSnapshot actual) {
        if (!"running".equals(state) || journal == null) return;
        tick = clientTick; journal.tick(tick);
        JsonObject p = context(); p.add("input", actual.toJson()); p.addProperty("source", String.valueOf(source));
        journal.event("action_applied", p);
        if (requested == null || source != MotorSource.AUTONOMOUS
            || actual.jump() != requested.jump() || actual.use() != requested.use()
            || actual.forward() != requested.forward()) {
            execution.pause(); journal.event("execution_interrupted", p);
        }
        requested = null;
    }
    public synchronized void recordSensation(JsonObject sample) {
        if (!"running".equals(state) || journal == null) return;
        JsonObject p = sample.deepCopy(); p.add("rhythm_context", context()); journal.sensation(p);
    }
    private JsonObject context() {
        JsonObject p = new JsonObject(); var s = execution.learningStatus();
        p.addProperty("cycle", s.trials() + 1); p.addProperty("cycle_tick", s.cycleTick());
        p.addProperty("policy_revision", s.revision()); p.addProperty("motor_phase", reason);
        p.addProperty("feedback_source_tick", tick - 1); return p;
    }
    private void finish(String why) {
        sensations.boost(false);
        if (journal != null && !journal.status().get("closed").getAsBoolean()) {
            JsonObject p = new JsonObject(); p.addProperty("state", state); p.addProperty("current_y", currentY);
            p.addProperty("cost", cost); p.addProperty("reason", why); journal.event("task_finished", p);
            journal.finish(why);
        }
        requested = null;
    }
    public synchronized void close() {
        finish("body_shutdown");
        if (journal != null) try { journal.awaitWrites(); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }
    public synchronized boolean isRunningWhileSignal() { return signalDriven && "running".equals(state); }
    public synchronized boolean consumeStatusChanged() { boolean changed = statusChanged; statusChanged = false; return changed; }
    public synchronized JsonObject status() {
        JsonObject o = new JsonObject(); o.addProperty("schema", "native_task_status_v1"); o.addProperty("task", "adaptive_towerup");
        o.addProperty("state", state); o.addProperty("reason", reason); o.addProperty("start_y", startY);
        o.addProperty("end_y", endY); o.addProperty("current_y", currentY); o.addProperty("cost", cost);
        o.addProperty("mode", signalDriven ? "while_signal" : "until_y");
        if (execution != null) {
            var s = execution.learningStatus();
            JsonObject learning = new JsonObject(); learning.addProperty("mode", s.mode().name().toLowerCase(java.util.Locale.ROOT));
            learning.add("rhythm", rhythm(s.rhythm())); learning.addProperty("trials", s.trials());
            learning.addProperty("stable_cycles", s.stableCycles()); learning.addProperty("bad_cycles", s.badCycles());
            learning.addProperty("policy_revision", s.revision()); learning.addProperty("correction", s.correction());
            learning.addProperty("motion", s.motion().name().toLowerCase(java.util.Locale.ROOT));
            o.add("learning", learning);
        }
        if (journal != null) o.add("journal", journal.status());
        return o;
    }
    private static JsonObject rhythm(Rhythm r) {
        JsonObject o = new JsonObject(); o.addProperty("jump_ticks", r.jumpTicks()); o.addProperty("delay_ticks", r.delayTicks());
        o.addProperty("use_ticks", r.useTicks()); o.addProperty("rest_ticks", r.restTicks()); o.addProperty("period_ticks", r.periodTicks());
        return o;
    }
}
