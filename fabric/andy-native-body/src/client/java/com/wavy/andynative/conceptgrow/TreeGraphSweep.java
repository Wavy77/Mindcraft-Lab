package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeLookController;
import java.util.LinkedHashMap;
import java.util.Map;
import net.minecraft.block.Block;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.Registries;
import net.minecraft.util.math.BlockPos;

/** A stationary turn using only the fresh first-hit cells of the real 7×7 eye. */
final class TreeGraphSweep {
    private static final double TURN_DEGREES = 360;
    private static final double STEP_DEGREES = 6;
    private static final double REPORT_DEGREES = 12;
    private static final double LEVEL_TOLERANCE = 5;
    private static final long TIMEOUT_NANOS = 12_000_000_000L;

    private final BlockPos origin;
    private final JsonArray palette;
    private final Map<String, Integer> materials = new LinkedHashMap<>();
    private final Map<BlockPos, Integer> observed = new LinkedHashMap<>();
    private long started;
    private long revision;
    private int views;
    private double previousYaw, turned;
    private double reported = -REPORT_DEGREES;

    TreeGraphSweep(BlockPos origin, Map<Block, Integer> materials, long revision, long now) {
        this.origin = origin.toImmutable();
        this.revision = revision;
        this.started = now;
        this.palette = TreeGraphScan.palette(materials);
        materials.forEach((block, index) -> this.materials.put(Registries.BLOCK.getId(block).toString(), index));
    }

    void tick(MinecraftClient client, EmbodiedConceptObserver observer, MotorIntentBus bus, long now) {
        if (observer.observationRevision() != revision && observer.fresh(System.currentTimeMillis())) {
            record(observer.currentView(), observer.observationRevision());
        }
        if (complete()) {
            bus.clearIntent(MotorSource.AUTONOMOUS);
            return;
        }
        double pitchError = -client.player.getPitch();
        // Wait at an angle until a fresh observation confirms it before turning farther.
        double yaw = views > 0 && Math.abs(pitchError) <= LEVEL_TOLERANCE
            ? NativeLookController.shortestYawError(previousYaw + Math.min(STEP_DEGREES, TURN_DEGREES - turned),
                client.player.getYaw())
            : 0;
        bus.clearIntent(MotorSource.AUTONOMOUS);
        bus.submit(MotorSource.AUTONOMOUS, MotorSnapshot.NEUTRAL.withMouseDelta(
            NativeLookController.yawCounts(client, Math.max(0, yaw)),
            NativeLookController.pitchCounts(client, pitchError)), now);
    }

    private void record(JsonObject view, long nextRevision) {
        revision = nextRevision;
        if (!view.has("grid_width") || view.get("grid_width").getAsInt() != 7
            || !view.has("ray_count") || view.get("ray_count").getAsInt() != 49
            || !view.has("hypothetical") || view.get("hypothetical").getAsBoolean()) return;
        if (Math.abs(view.get("pitch").getAsDouble()) > LEVEL_TOLERANCE) return;
        double yaw = view.get("yaw").getAsDouble();
        if (views > 0) turned = accumulateTurn(turned, previousYaw, yaw);
        previousYaw = yaw;
        views++;
        for (var entry : view.getAsJsonArray("blocks")) {
            var hit = entry.getAsJsonObject();
            var material = materials.get(hit.get("block").getAsString());
            if (material != null) observed.put(ConceptCellAttribution.position(hit), material);
        }
    }

    static double accumulateTurn(double turned, double previousYaw, double yaw) {
        return Math.max(0, turned + NativeLookController.shortestYawError(yaw, previousYaw));
    }

    void pause(long elapsed) { started += elapsed; }
    boolean timedOut(long now) { return !complete() && now - started >= TIMEOUT_NANOS; }
    boolean complete() { return turned >= TURN_DEGREES - .5; }
    double turned() { return Math.min(TURN_DEGREES, turned); }
    boolean ready() { return views > 0 && (complete() || turned - reported >= REPORT_DEGREES); }

    JsonObject snapshot() {
        var cells = new JsonArray(observed.size());
        observed.forEach((pos, material) -> cells.add(TreeGraphScan.cell(pos.getX(), pos.getY(), pos.getZ(), material)));
        var sample = TreeGraphScan.snapshot(origin, palette, cells);
        sample.addProperty("sweep_complete", complete());
        sample.addProperty("sweep_degrees", turned());
        sample.addProperty("views", views);
        reported = turned;
        return sample;
    }
}
