package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.*;
import com.wavy.andynative.motor.AlignFunction;
import com.wavy.andynative.motor.IsAlignedFunction;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;

public final class NativeAlignTask {
    private AlignFunction.Execution execution;
    private BlockPos column;
    private String state = "idle", reason = "";
    private long started;
    private boolean changed;
    public void start(MinecraftClient client) {
        column = client.player.getBlockPos().toImmutable(); execution = AlignFunction.align();
        state = "running"; reason = "aligning_to_column_center"; started = System.nanoTime(); changed = true;
    }
    public void tick(MinecraftClient client, MotorIntentBus bus, long now) {
        if (!state.equals("running")) return;
        if (client.player == null || client.world == null || now - started > 4_000_000_000L) {
            state = "failed"; reason = "ALIGNMENT_UNAVAILABLE_OR_TIMEOUT"; changed = true; bus.release(MotorSource.AUTONOMOUS); return;
        }
        var a = NativeColumnAlignment.observe(client, column, false, false);
        var d = execution.tick(new AlignFunction.Observation(a.centered(), a.moveTowardCenter(), a.aim().mouseDx(), a.aim().mouseDy()));
        if (d.completed()) { state = "succeeded"; reason = "centered"; changed = true; bus.release(MotorSource.AUTONOMOUS); return; }
        bus.submit(MotorSource.AUTONOMOUS, new MotorSnapshot(d.forward(), false, false, false,
            false, false, false, false, false, -1, d.mouseDx(), d.mouseDy()), now);
    }
    public void cancel(MotorIntentBus bus, String why) {
        if (!state.equals("running")) return;
        state = "cancelled"; reason = why; changed = true; bus.release(MotorSource.AUTONOMOUS);
    }
    public void pauseForSafety(long elapsed) { started += elapsed; }
    public boolean consumeStatusChanged() { boolean value = changed; changed = false; return value; }
    public JsonObject status() {
        var o = new JsonObject(); o.addProperty("task", "align"); o.addProperty("state", state); o.addProperty("reason", reason); return o;
    }
    public static boolean isAligned(MinecraftClient client) {
        return client.player != null && IsAlignedFunction.isAligned(client.player.getBoundingBox(), client.player.getBlockPos());
    }
}
