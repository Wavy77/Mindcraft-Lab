package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.motor.DigUpFunction;
import java.util.function.BooleanSupplier;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.ItemStack;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;

public final class NativeDigUpTask {
    private DigUpFunction.Execution execution;
    private String state = "idle", reason = "";
    private int startY, endY, currentY, cost, toolSlot = -1;
    private boolean signalDriven, statusChanged;
    private BlockPos column;

    public synchronized void start(int start, int end) {
        var definition = DigUpFunction.digUp(start, end); var bound = definition.bind();
        execution = definition.begin(); startY = bound.startY(); endY = bound.endY(); cost = bound.cost();
        begin(false);
    }
    public synchronized void startWhile(BooleanSupplier signal) {
        execution = DigUpFunction.digUpWhile(signal).begin(); startY = endY = 0; cost = -1; begin(true);
    }
    private void begin(boolean signal) {
        signalDriven = signal; currentY = startY; toolSlot = -1; column = null;
        state = "running"; reason = ""; statusChanged = true;
    }
    public synchronized void tick(MinecraftClient client, MotorIntentBus bus) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) { cancel(bus, "BODY_NOT_IN_WORLD"); return; }
        currentY = client.player.getBlockPos().getY();
        if (column == null) { column = client.player.getBlockPos().toImmutable(); if (signalDriven) startY = currentY; }
        var alignment = NativeColumnAlignment.observe(client, column, execution.latched(), true);
        BlockHitResult hit = client.crosshairTarget instanceof BlockHitResult blockHit
            && blockHit.getType() == HitResult.Type.BLOCK ? blockHit : null;
        boolean overhead = hit != null && hit.getBlockPos().getX() == column.getX()
            && hit.getBlockPos().getZ() == column.getZ() && hit.getBlockPos().getY() > currentY;
        boolean aligned = alignment.centered() && overhead && alignment.verticalAim().aligned(2.5);
        toolSlot = hit == null ? -1 : bestTool(client, client.world.getBlockState(hit.getBlockPos()));
        var decision = execution.tick(new DigUpFunction.Observation(currentY, aligned,
            alignment.moveTowardCenter(), toolSlot, alignment.aim().mouseDx(), alignment.aim().mouseDy()));
        reason = decision.detail(); statusChanged = true;
        if (decision.completed()) { if (signalDriven) cost = execution.result(); state = "succeeded"; bus.release(MotorSource.AUTONOMOUS); return; }
        bus.submit(MotorSource.AUTONOMOUS, new MotorSnapshot(decision.forward(), false, false, false,
            false, false, false, decision.attack(), false, decision.hotbarSlot(), decision.mouseDx(), decision.mouseDy()), System.nanoTime());
    }
    public synchronized void cancel(MotorIntentBus bus, String why) {
        if (!"running".equals(state)) return; execution.cancel(); bus.release(MotorSource.AUTONOMOUS);
        state = "cancelled"; reason = why; statusChanged = true;
    }
    public synchronized boolean isRunningWhileSignal() { return signalDriven && "running".equals(state); }
    public synchronized boolean consumeStatusChanged() { boolean value = statusChanged; statusChanged = false; return value; }
    public synchronized JsonObject status() {
        JsonObject o = new JsonObject(); o.addProperty("schema", "native_task_status_v1"); o.addProperty("task", "digup");
        o.addProperty("state", state); o.addProperty("reason", reason); o.addProperty("start_y", startY);
        o.addProperty("end_y", endY); o.addProperty("current_y", currentY); o.addProperty("cost", cost);
        o.addProperty("mode", signalDriven ? "while_signal" : "until_y"); o.addProperty("tool_slot", toolSlot); return o;
    }
    private static int bestTool(MinecraftClient client, BlockState state) {
        float speed = 1.0F; int best = -1;
        for (int slot = 0; slot < 9; slot++) { ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty() || state.isToolRequired() && !stack.isSuitableFor(state)) continue;
            float candidate = stack.getMiningSpeedMultiplier(state); if (candidate > speed) { speed = candidate; best = slot; } }
        return best;
    }
}
