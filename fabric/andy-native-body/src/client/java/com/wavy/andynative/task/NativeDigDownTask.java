package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.motor.DigDownFunction;
import java.util.function.BooleanSupplier;
import java.util.Set;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.ItemStack;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;

/** Minecraft/BODY adapter for the raw {@link DigDownFunction} motor action. */
public final class NativeDigDownTask {
    /** Enough room on every side for a 0.6-wide player to fall through a
     * one-block shaft without remaining supported by a neighboring block. */
    static final double COLUMN_EDGE_CLEARANCE = 0.08;
    static final double CENTERING_YAW_TOLERANCE_DEGREES = 10.0;

    private DigDownFunction.Execution execution;
    private String state = "idle";
    private String phase = "idle";
    private String reason = "";
    private int startY;
    private int endY;
    private int cost;
    private int currentY;
    private int toolSlot = -1;
    private boolean attackLatched;
    private boolean signalDriven;
    private BlockPos targetColumn;
    private boolean bodyCentered;
    private boolean statusChanged;
    private MotorSource motorSource = MotorSource.AUTONOMOUS;
    private Set<BlockPos> plannedBreaks;

    public synchronized void start(int requestedStartY, int requestedEndY) {
        DigDownFunction.Definition definition = DigDownFunction.digdown(requestedStartY, requestedEndY);
        DigDownFunction.Bound bound = definition.bind();
        execution = definition.begin();
        startY = bound.startY();
        endY = bound.endY();
        cost = bound.cost();
        currentY = startY;
        toolSlot = -1;
        attackLatched = false;
        signalDriven = false;
        targetColumn = null;
        bodyCentered = false;
        reason = "";
        state = "running";
        phase = "aligning";
        statusChanged = true;
        motorSource = MotorSource.AUTONOMOUS;
        plannedBreaks = null;
    }

    /** Route-owned bounded call: keep the selected column and exact edit set. */
    public synchronized void startPlanned(BlockPos from, BlockPos to, MotorSource source) {
        if (!to.equals(from.down())) {
            throw new IllegalArgumentException("planned digdown requires one same-column layer");
        }
        startPlannedColumn(from, to, source, Set.of(to.toImmutable()));
    }

    /** Reuse the same muscle for an inspected shaft; never attack its landing support. */
    public synchronized void startPlannedColumn(BlockPos from, BlockPos to, MotorSource source,
        Set<BlockPos> breaks) {
        if (from.getX() != to.getX() || from.getZ() != to.getZ() || from.getY() <= to.getY()
            || breaks.stream().anyMatch(p -> p.getX() != from.getX() || p.getZ() != from.getZ()
                || p.getY() < to.getY() || p.getY() >= from.getY())) {
            throw new IllegalArgumentException("planned digdown requires a bounded same-column shaft");
        }
        start(from.getY(), to.getY());
        targetColumn = from.toImmutable();
        motorSource = java.util.Objects.requireNonNull(source);
        plannedBreaks = Set.copyOf(breaks);
    }

    /** Starts the same motor muscle with a live continuation signal. */
    public synchronized void startWhile(BooleanSupplier signal) {
        execution = DigDownFunction.digdownWhile(signal).begin();
        startY = 0;
        endY = 0;
        cost = -1;
        currentY = 0;
        toolSlot = -1;
        attackLatched = false;
        signalDriven = true;
        targetColumn = null;
        bodyCentered = false;
        reason = "";
        state = "running";
        phase = "aligning";
        statusChanged = true;
        motorSource = MotorSource.AUTONOMOUS;
        plannedBreaks = null;
    }

    public synchronized void tick(MinecraftClient client, MotorIntentBus bus) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) {
            fail(bus, "BODY_NOT_IN_WORLD");
            return;
        }

        currentY = client.player.getBlockPos().getY();
        if (signalDriven && targetColumn == null) {
            startY = currentY;
        }
        BlockPos feet = client.player.getBlockPos();
        if (targetColumn == null) {
            targetColumn = feet.toImmutable();
        }
        bodyCentered = bodyInsideColumn(client.player.getBoundingBox(), targetColumn);

        double centerX = targetColumn.getX() + 0.5;
        double centerZ = targetColumn.getZ() + 0.5;
        double bodyCenterX = (client.player.getBoundingBox().minX + client.player.getBoundingBox().maxX) * 0.5;
        double bodyCenterZ = (client.player.getBoundingBox().minZ + client.player.getBoundingBox().maxZ) * 0.5;
        double centerDx = centerX - bodyCenterX;
        double centerDz = centerZ - bodyCenterZ;
        double centerYaw = Math.toDegrees(Math.atan2(-centerDx, centerDz));
        double centerYawError = NativeLookController.shortestYawError(centerYaw, client.player.getYaw());
        boolean moveTowardCenter = !attackLatched
            && !bodyCentered
            && Math.abs(centerYawError) <= CENTERING_YAW_TOLERANCE_DEGREES;

        Vec3d down = new Vec3d(
            client.player.getX(),
            client.player.getEyeY() - 1.0,
            client.player.getZ()
        );
        NativeLookController.Aim downwardAim = NativeLookController.aimAt(client, down);
        NativeLookController.Aim centeringAim = NativeLookController.aimAt(client, new Vec3d(
            centerX,
            client.player.getEyeY(),
            centerZ
        ));
        NativeLookController.Aim aim = !attackLatched && !bodyCentered ? centeringAim : downwardAim;
        BlockHitResult hit = client.crosshairTarget instanceof BlockHitResult blockHit
            && blockHit.getType() == HitResult.Type.BLOCK ? blockHit : null;
        boolean blockBelow = hit != null
            && hit.getBlockPos().getX() == targetColumn.getX()
            && hit.getBlockPos().getZ() == targetColumn.getZ();
        boolean permittedHit = plannedAttackAllowed(hit == null ? null : hit.getBlockPos(), plannedBreaks,
            hit == null ? null : NativeTargeting.obstructionCell(client, hit.getBlockPos()));
        boolean aligned = bodyCentered && blockBelow && permittedHit && downwardAim.aligned(2.5);
        toolSlot = hit == null ? -1 : bestHotbarTool(client, client.world.getBlockState(hit.getBlockPos()));

        DigDownFunction.Decision decision = execution.tick(new DigDownFunction.Observation(
            currentY,
            aligned,
            moveTowardCenter,
            toolSlot,
            aim.mouseDx(),
            aim.mouseDy()
        ));
        attackLatched = execution.attackLatched();
        updatePhase(execution.phase(), decision.detail());

        if (decision.completed()) {
            if (signalDriven) {
                cost = execution.result();
            }
            state = "succeeded";
            phase = "complete";
            reason = decision.detail();
            bus.clearIntent(motorSource);
            statusChanged = true;
            return;
        }
        if (decision.failed()) {
            fail(bus, decision.detail());
            return;
        }

        bus.submit(motorSource, motorInput(decision, permittedHit), System.nanoTime());
    }

    static MotorSnapshot motorInput(DigDownFunction.Decision decision, boolean permittedHit) {
        return new MotorSnapshot(
            decision.forward(), false, false, false, false, false, false,
            decision.attack() && permittedHit, false, decision.hotbarSlot(), decision.mouseDx(), decision.mouseDy()
        );
    }

    public synchronized void cancel(MotorIntentBus bus, String why) {
        if (!"running".equals(state)) return;
        bus.clearIntent(motorSource);
        cancel(why);
    }

    public synchronized void cancel(String why) {
        if (!"running".equals(state)) return;
        if (execution != null) execution.cancel();
        state = "cancelled";
        phase = "cancelled";
        reason = why;
        statusChanged = true;
    }

    public synchronized JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "native_task_status_v1");
        result.addProperty("task", "digdown");
        result.addProperty("state", state);
        result.addProperty("phase", phase);
        result.addProperty("reason", reason);
        result.addProperty("start_y", startY);
        result.addProperty("end_y", endY);
        result.addProperty("current_y", currentY);
        result.addProperty("cost", cost);
        result.addProperty("mode", signalDriven ? "while_signal" : "until_y");
        result.addProperty("attack_latched", attackLatched);
        result.addProperty("body_centered", bodyCentered);
        if (targetColumn != null) {
            result.addProperty("target_x", targetColumn.getX());
            result.addProperty("target_z", targetColumn.getZ());
        }
        result.addProperty("tool_slot", toolSlot);
        result.addProperty("target_yaw", DigDownFunction.TARGET_YAW_DEGREES);
        result.addProperty("target_pitch", DigDownFunction.TARGET_PITCH_DEGREES);
        return result;
    }

    public synchronized boolean consumeStatusChanged() {
        boolean changed = statusChanged;
        statusChanged = false;
        return changed;
    }

    public synchronized boolean isRunningWhileSignal() {
        return signalDriven && "running".equals(state);
    }

    private void updatePhase(DigDownFunction.Phase next, String detail) {
        String nextPhase = next.name().toLowerCase(java.util.Locale.ROOT);
        if (!nextPhase.equals(phase) || !detail.equals(reason)) {
            phase = nextPhase;
            reason = detail;
            statusChanged = true;
        }
    }

    private void fail(MotorIntentBus bus, String why) {
        bus.clearIntent(motorSource);
        state = "failed";
        phase = "failed";
        reason = why;
        statusChanged = true;
    }

    private static int bestHotbarTool(MinecraftClient client, BlockState state) {
        float bestSpeed = 1.0F;
        int bestSlot = -1;
        for (int slot = 0; slot < 9; slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty()) continue;
            if (state.isToolRequired() && !stack.isSuitableFor(state)) continue;
            float speed = stack.getMiningSpeedMultiplier(state);
            if (speed > bestSpeed) {
                bestSpeed = speed;
                bestSlot = slot;
            }
        }
        return bestSlot;
    }

    static boolean bodyInsideColumn(Box bounds, BlockPos column) {
        return bounds.minX >= column.getX() + COLUMN_EDGE_CLEARANCE
            && bounds.maxX <= column.getX() + 1.0 - COLUMN_EDGE_CLEARANCE
            && bounds.minZ >= column.getZ() + COLUMN_EDGE_CLEARANCE
            && bounds.maxZ <= column.getZ() + 1.0 - COLUMN_EDGE_CLEARANCE;
    }

    static boolean plannedAttackAllowed(BlockPos hit, Set<BlockPos> plannedBreaks) {
        return plannedBreaks == null || hit != null && plannedBreaks.contains(hit);
    }

    static boolean plannedAttackAllowed(BlockPos hit, Set<BlockPos> plannedBreaks,
        DigDownUntilStoneish.Cell cell) {
        if (plannedAttackAllowed(hit, plannedBreaks)) return true;
        // Reuse the original starter dig's plant rule; retain the planned floor and landing support.
        return plannedBreaks.stream().anyMatch(floor -> DigDownUntilStoneish.canAttackDownHit(floor, hit, cell));
    }
}
