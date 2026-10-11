package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.*;
import com.wavy.andynative.motor.DigSideFunction;
import com.wavy.andynative.motor.SideMiningMotor;
import java.util.function.BooleanSupplier;
import net.minecraft.client.MinecraftClient;
import net.minecraft.block.BlockState;
import net.minecraft.item.ItemStack;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/** Observes the two cells ahead and supplies aim/tool feedback to the input-only muscle. */
public final class NativeDigSideTask {
    private DigSideFunction.Execution execution;
    private String state = "idle", reason = "";
    private boolean signalDriven, centered, statusChanged;
    private int distance, cost, minedBlocks, toolSlot = -1;
    private BlockPos start, target;
    private SideTunnelGeometry.Heading heading;
    private double progress;

    public synchronized void start(int distance) {
        var definition = DigSideFunction.digSide(distance);
        execution = definition.begin(); this.distance = definition.bind(); cost = definition.cost(); begin(false);
    }
    public synchronized void startWhile(BooleanSupplier signal) {
        execution = DigSideFunction.digSideWhile(signal).begin(); distance = -1; cost = -1; begin(true);
    }
    private void begin(boolean signal) {
        signalDriven = signal; centered = false; start = target = null; heading = null;
        progress = 0; minedBlocks = 0; toolSlot = -1; state = "running"; reason = ""; statusChanged = true;
    }
    public synchronized void tick(MinecraftClient client, MotorIntentBus bus) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) { cancel(bus, "BODY_NOT_IN_WORLD"); return; }
        if (start == null) {
            start = client.player.getBlockPos().toImmutable();
            heading = SideTunnelGeometry.heading(client.player.getYaw());
        }
        progress = centered ? SideTunnelGeometry.progress(start, heading, client.player.getX(), client.player.getZ()) : 0;
        var alignment = NativeColumnAlignment.observe(client, start, false, false);
        if (!centered && alignment.centered()) centered = true;

        boolean targetGone = target != null && !blocked(client, target);
        if (targetGone) { minedBlocks++; target = null; }
        // A bounded call never mines beyond its requested destination column.
        int first = Math.max(0, (int) Math.floor(progress + 0.5));
        int last = signalDriven ? first + 2 : Math.min(distance, first + 2);
        if (centered) target = SideTunnelGeometry.obstruction(start, heading, first, last, target,
            position -> blocked(client, position));

        Vec3d point = target == null
            ? new Vec3d(start.getX() + 0.5 + heading.dx() * (Math.max(1, first) + 2),
                client.player.getEyeY(), start.getZ() + 0.5 + heading.dz() * (Math.max(1, first) + 2))
            : Vec3d.ofCenter(target);
        var aim = centered ? NativeLookController.aimAt(client, point) : alignment.aim();
        boolean hit = target != null && client.crosshairTarget instanceof BlockHitResult blockHit
            && blockHit.getType() == HitResult.Type.BLOCK && blockHit.getBlockPos().equals(target);
        boolean ready = centered && aim.aligned(2.5) && (target == null || hit);
        boolean forward = centered
            ? Math.abs(aim.yawError()) <= 10.0
            : alignment.moveTowardCenter();
        toolSlot = target == null ? -1 : bestTool(client, client.world.getBlockState(target));
        var d = execution.tick(new DigSideFunction.Observation(progress,
            new SideMiningMotor.Observation(ready, forward, toolSlot, aim.mouseDx(), aim.mouseDy()), minedBlocks));
        if (!reason.equals(d.detail())) { reason = d.detail(); statusChanged = true; }
        if (d.completed()) {
            if (signalDriven) cost = execution.result();
            state = "succeeded"; bus.release(MotorSource.AUTONOMOUS); statusChanged = true; return;
        }
        var m = d.motor();
        bus.submit(MotorSource.AUTONOMOUS, new MotorSnapshot(m.forward(), false, false, false,
            false, false, false, m.attack(), false, m.hotbarSlot(), m.mouseDx(), m.mouseDy()), System.nanoTime());
    }
    private static boolean blocked(MinecraftClient client, BlockPos position) {
        return !client.world.getBlockState(position).getCollisionShape(client.world, position).isEmpty();
    }
    private static int bestTool(MinecraftClient client, BlockState state) {
        float speed = 1; int best = -1;
        for (int slot = 0; slot < 9; slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty() || state.isToolRequired() && !stack.isSuitableFor(state)) continue;
            float candidate = stack.getMiningSpeedMultiplier(state);
            if (candidate > speed) { speed = candidate; best = slot; }
        }
        return best;
    }
    public synchronized void cancel(MotorIntentBus bus, String why) {
        if (!"running".equals(state)) return;
        execution.cancel(); bus.release(MotorSource.AUTONOMOUS); state = "cancelled"; reason = why; statusChanged = true;
    }
    public synchronized boolean isRunningWhileSignal() { return signalDriven && "running".equals(state); }
    public synchronized boolean consumeStatusChanged() { boolean changed = statusChanged; statusChanged = false; return changed; }
    public synchronized JsonObject status() {
        JsonObject o = new JsonObject(); o.addProperty("schema", "native_task_status_v1"); o.addProperty("task", "digside");
        o.addProperty("state", state); o.addProperty("reason", reason); o.addProperty("distance", distance);
        o.addProperty("progress", progress); o.addProperty("cost", cost); o.addProperty("mined_blocks", minedBlocks);
        o.addProperty("mode", signalDriven ? "while_signal" : "until_distance"); o.addProperty("body_centered", centered);
        o.addProperty("tool_slot", toolSlot);
        if (heading != null) o.addProperty("target_yaw", heading.yaw());
        if (target != null) { o.addProperty("target_x", target.getX()); o.addProperty("target_y", target.getY()); o.addProperty("target_z", target.getZ()); }
        return o;
    }
}
