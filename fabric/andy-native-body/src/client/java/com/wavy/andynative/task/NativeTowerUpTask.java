package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.motor.TowerUpFunction;
import java.util.function.BooleanSupplier;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;

/** Native adapter only supplies column alignment and look; it never inspects inventory or placement. */
public final class NativeTowerUpTask {
    private TowerUpFunction.Execution execution;
    private String state = "idle", reason = "";
    private int startY, endY, currentY, cost;
    private boolean signalDriven, statusChanged;
    private BlockPos column;
    public synchronized void start(int start, int end) {
        var definition = TowerUpFunction.towerUp(start, end); var bound = definition.bind();
        execution = definition.begin(); startY = bound.startY(); endY = bound.endY(); cost = bound.cost(); begin(false);
    }
    public synchronized void startWhile(BooleanSupplier signal) {
        execution = TowerUpFunction.towerUpWhile(signal).begin(); startY = endY = 0; cost = -1; begin(true);
    }
    private void begin(boolean signal) { signalDriven = signal; currentY = startY; column = null; state = "running"; reason = ""; statusChanged = true; }
    public synchronized void tick(MinecraftClient client, MotorIntentBus bus) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) { cancel(bus, "BODY_NOT_IN_WORLD"); return; }
        currentY = client.player.getBlockPos().getY();
        if (column == null) { column = client.player.getBlockPos().toImmutable(); if (signalDriven) startY = currentY; }
        var alignment = NativeColumnAlignment.observe(client, column, execution.latched(), false);
        boolean aligned = alignment.centered() && alignment.verticalAim().aligned(2.5);
        var d = execution.tick(new TowerUpFunction.Observation(currentY, aligned, alignment.moveTowardCenter(),
            alignment.aim().mouseDx(), alignment.aim().mouseDy()));
        reason = d.detail(); statusChanged = true;
        if (d.completed()) { if (signalDriven) cost = execution.result(); state = "succeeded"; bus.release(MotorSource.AUTONOMOUS); return; }
        bus.submit(MotorSource.AUTONOMOUS, new MotorSnapshot(d.forward(), false, false, false,
            d.jump(), false, false, false, d.use(), -1, d.mouseDx(), d.mouseDy()), System.nanoTime());
    }
    public synchronized void cancel(MotorIntentBus bus, String why) {
        if (!"running".equals(state)) return; execution.cancel(); bus.release(MotorSource.AUTONOMOUS);
        state = "cancelled"; reason = why; statusChanged = true;
    }
    public synchronized boolean isRunningWhileSignal() { return signalDriven && "running".equals(state); }
    public synchronized boolean consumeStatusChanged() { boolean value = statusChanged; statusChanged = false; return value; }
    public synchronized JsonObject status() {
        JsonObject o = new JsonObject(); o.addProperty("schema", "native_task_status_v1"); o.addProperty("task", "towerup");
        o.addProperty("state", state); o.addProperty("reason", reason); o.addProperty("start_y", startY);
        o.addProperty("end_y", endY); o.addProperty("current_y", currentY); o.addProperty("cost", cost);
        o.addProperty("mode", signalDriven ? "while_signal" : "until_y"); return o;
    }
}
