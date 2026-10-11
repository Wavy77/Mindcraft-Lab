package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.control.TowerToDig;
import com.wavy.andynative.motor.DigUpFunction;
import com.wavy.andynative.motor.MineUpFunction;
import com.wavy.andynative.motor.TowerUpFunction;
import java.util.function.BooleanSupplier;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.ItemStack;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;

/** Column adapter; material choice remains external, mining tool selection matches digUp. */
public final class NativeMineUpTask {
    private MineUpFunction.Execution execution;
    private String state = "idle", reason = "", phase = "WAIT";
    private int startY, endY, currentY, supportedY, cost, toolSlot = -1, switches;
    private int placementSlot;
    private boolean signalDriven, statusChanged, reachable, jumpBlocked;
    private BlockPos column;
    private double supportY;

    public synchronized void start(int start, int end) {
        var definition = MineUpFunction.mineUp(start, end); var bound = definition.bind();
        execution = definition.begin(); startY = bound.startY(); endY = bound.endY(); cost = bound.cost(); begin(false);
    }
    public synchronized void startWhile(BooleanSupplier signal) {
        execution = MineUpFunction.mineUpWhile(signal).begin(); startY = endY = 0; cost = -1; begin(true);
    }
    private void begin(boolean signal) {
        signalDriven = signal; currentY = supportedY = startY; column = null; toolSlot = -1; switches = 0;
        reachable = jumpBlocked = false; phase = "WAIT"; state = "running"; reason = ""; statusChanged = true;
    }
    public synchronized void tick(MinecraftClient client, MotorIntentBus bus) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) { cancel(bus, "BODY_NOT_IN_WORLD"); return; }
        currentY = client.player.getBlockPos().getY();
        if (column == null) {
            column = client.player.getBlockPos().toImmutable(); supportY = client.player.getY();
            // Preserve caller-selected placement slot across automatic mining-tool switches.
            // This neither searches inventory nor chooses a building material.
            placementSlot = client.player.getInventory().getSelectedSlot();
            if (signalDriven) startY = currentY;
        }
        var p = NativeUpwardPerception.observe(client, column, supportY);
        if (p.available()) supportY = p.supportY();
        supportedY = (int) Math.floor(supportY + 1.0e-5);
        // Shared alignment is reused for both directions; same column across every batch.
        var up = NativeColumnAlignment.observe(client, column, false, true,
            NativeLookController.FAST_VERTICAL_PITCH_DEGREES_PER_TICK);
        var down = NativeColumnAlignment.observe(client, column, false, false,
            NativeLookController.FAST_VERTICAL_PITCH_DEGREES_PER_TICK);
        BlockHitResult hit = client.crosshairTarget instanceof BlockHitResult h && h.getType() == HitResult.Type.BLOCK ? h : null;
        reachable = p.target() != null; jumpBlocked = p.nextJumpBlocked();
        boolean miningAligned = up.centered() && reachable && hit != null
            && hit.getBlockPos().equals(p.target().getBlockPos()) && up.verticalAim().aligned(2.5);
        toolSlot = reachable ? bestTool(client, client.world.getBlockState(p.target().getBlockPos())) : -1;
        var d = execution.tick(new MineUpFunction.Observation(
            new TowerToDig.Perception(p.available(), up.centered(), reachable, jumpBlocked),
            new DigUpFunction.Observation(currentY, miningAligned, up.moveTowardCenter(), toolSlot,
                up.aim().mouseDx(), up.aim().mouseDy()),
            new TowerUpFunction.Observation(currentY, down.centered() && down.verticalAim().aligned(2.5),
                down.moveTowardCenter(), down.aim().mouseDx(), down.aim().mouseDy()), supportedY));
        int selectedSlot = d.hotbarSlot();
        if (d.phase() == TowerToDig.Phase.TOWER) {
            if (d.switched()) selectedSlot = placementSlot;
            else placementSlot = client.player.getInventory().getSelectedSlot();
        }
        phase = d.phase().name(); if (d.switched()) switches++;
        reason = d.detail(); statusChanged = true;
        if (d.completed()) {
            if (signalDriven) cost = execution.result();
            state = "succeeded"; bus.release(MotorSource.AUTONOMOUS); return;
        }
        bus.submit(MotorSource.AUTONOMOUS, new MotorSnapshot(d.forward(), false, false, false,
            d.jump(), false, false, d.attack(), d.use(), selectedSlot, d.mouseDx(), d.mouseDy()), System.nanoTime());
    }
    public synchronized void cancel(MotorIntentBus bus, String why) {
        if (!"running".equals(state)) return;
        execution.cancel(); bus.release(MotorSource.AUTONOMOUS); state = "cancelled"; reason = why; statusChanged = true;
    }
    public synchronized boolean isRunningWhileSignal() { return signalDriven && "running".equals(state); }
    public synchronized boolean consumeStatusChanged() { boolean changed = statusChanged; statusChanged = false; return changed; }
    public synchronized JsonObject status() {
        JsonObject o = new JsonObject(); o.addProperty("schema", "native_task_status_v1"); o.addProperty("task", "mineup");
        o.addProperty("state", state); o.addProperty("reason", reason); o.addProperty("phase", phase);
        o.addProperty("start_y", startY); o.addProperty("end_y", endY); o.addProperty("current_y", currentY);
        o.addProperty("supported_y", supportedY); o.addProperty("cost", cost); o.addProperty("phase_switches", switches);
        o.addProperty("mode", signalDriven ? "while_signal" : "until_y"); o.addProperty("tool_slot", toolSlot);
        o.addProperty("reachable_overhead_target", reachable); o.addProperty("next_tower_jump_blocked", jumpBlocked);
        return o;
    }
    private static int bestTool(MinecraftClient client, BlockState state) {
        float speed = 1.0F; int best = -1;
        for (int slot = 0; slot < 9; slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty() || state.isToolRequired() && !stack.isSuitableFor(state)) continue;
            float candidate = stack.getMiningSpeedMultiplier(state);
            if (candidate > speed) { speed = candidate; best = slot; }
        }
        return best;
    }
}
