package com.wavy.andynative.perception;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.hud.PerceptionView;
import java.util.LinkedHashMap;
import java.util.List;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.RaycastContext;

/** Geometric first-hit observations, plus explicitly privileged lava-patch measurements. */
public final class VisibleBlockPerception {
    private Object world;
    private Object player;
    private BlockPos seed;
    private BlockPos requestedSeed;
    private LavaPatchMeasurement.Probe pending;
    private JsonObject lava;
    private java.util.Set<BlockPos> measuredBlocks = java.util.Set.of();
    private long lastProbeMs;
    private static final int WORK_PER_TICK = 64, MAX_PATCH = 512;

    private void context(MinecraftClient client) {
        if (world != client.world || player != client.player) {
            world = client.world; player = client.player; seed = null; requestedSeed = null; pending = null; lava = null;
            lastProbeMs = 0;
            measuredBlocks = java.util.Set.of();
        }
    }
    public void tick(MinecraftClient client) {
        context(client);
        if (client.world == null || client.player == null) return;
        long now = System.currentTimeMillis();
        if (seed != null && client.player.getEyePos().squaredDistanceTo(seed.toCenterPos()) > ViewRayGrid.RANGE * ViewRayGrid.RANGE) {
            seed = null; requestedSeed = null; pending = null; lava = null; measuredBlocks = java.util.Set.of();
        }
        if (seed != null && pending == null && now - lastProbeMs >= 500) pending = new LavaPatchMeasurement.Probe(seed, MAX_PATCH);
        if (pending == null) return;
        pending.step(new LavaPatchMeasurement.Field() {
            public boolean known(BlockPos p) { return client.world.isChunkLoaded(p); }
            public boolean sourceLava(BlockPos p) {
                var fluid = client.world.getFluidState(p); return fluid.isIn(FluidTags.LAVA) && fluid.isStill();
            }
        }, WORK_PER_TICK);
        if (!pending.done()) return;
        var measured = pending.result();
        measuredBlocks = java.util.Set.copyOf(measured.blocks());
        lava = new JsonObject();
        lava.addProperty("source", "privileged_world_probe");
        lava.addProperty("scope", "same_layer_source_lava");
        lava.add("seed", coordinate(seed));
        lava.addProperty("observed_at_ms", now);
        lava.addProperty("valid", !measured.unknown());
        lava.addProperty("complete", measured.complete());
        lava.addProperty("limited", measured.limited());
        lava.addProperty("examined", measured.examined());
        lava.addProperty("source_blocks", measured.blocks().size());
        lava.addProperty("span_x", measured.spanX());
        lava.addProperty("span_z", measured.spanZ());
        pending = null; lastProbeMs = now;
        if (requestedSeed != null && !requestedSeed.equals(seed) && !measuredBlocks.contains(requestedSeed)
            && client.player.getEyePos().squaredDistanceTo(requestedSeed.toCenterPos()) <= ViewRayGrid.RANGE * ViewRayGrid.RANGE) {
            seed = requestedSeed; pending = new LavaPatchMeasurement.Probe(seed, MAX_PATCH); lava = null;
        }
        requestedSeed = null;
    }

    public JsonObject sample(MinecraftClient client, long sampleId, boolean environmentValid) {
        long startedNanos = System.nanoTime();
        context(client);
        JsonObject result = new JsonObject();
        result.addProperty("source", "world_raycast");
        result.addProperty("visibility_model", "outline_first_hit_with_fluids");
        result.addProperty("sample_id", sampleId);
        result.addProperty("observed_at_ms", System.currentTimeMillis());
        result.addProperty("grid_width", ViewRayGrid.WIDTH);
        result.addProperty("range", ViewRayGrid.RANGE);
        boolean valid = environmentValid && client.world != null && client.player != null;
        result.addProperty("valid", valid);
        JsonArray hits = new JsonArray(), rays = new JsonArray();
        result.add("blocks", hits); result.add("rays", rays);
        if (!valid) { PerceptionView.publish(client, sampleId, List.of(), false); return result; }
        Vec3d eye = client.player.getEyePos();
        float yaw = client.player.getYaw(), pitch = client.player.getPitch();
        // Use the most recently rendered dynamic FOV, observed without calling private client methods.
        double fov = ViewRayGrid.renderedFov(client.options.getFov().getValue());
        double aspect = client.getWindow().getFramebufferWidth() / (double) Math.max(1, client.getWindow().getFramebufferHeight());
        result.add("eye", vector(eye)); result.addProperty("yaw", yaw); result.addProperty("pitch", pitch);
        result.addProperty("vertical_fov", fov); result.addProperty("aspect", aspect);
        var unique = new LinkedHashMap<BlockPos, JsonObject>();
        int knownRays = 0;
        for (Vec3d direction : ViewRayGrid.directions(yaw, pitch, fov, aspect)) {
            double reach = ViewRayGrid.RANGE;
            boolean clipped = false;
            for (double distance = 0; distance <= ViewRayGrid.RANGE; distance += .5) {
                if (!client.world.isChunkLoaded(BlockPos.ofFloored(eye.add(direction.multiply(distance))))) {
                    reach = Math.max(0, distance - .5); clipped = true; break;
                }
            }
            var hit = client.world.raycast(new RaycastContext(eye, eye.add(direction.multiply(reach)),
                RaycastContext.ShapeType.OUTLINE, RaycastContext.FluidHandling.ANY, client.player));
            JsonObject ray = new JsonObject(); ray.add("direction", vector(direction));
            ray.addProperty("type", hit.getType() == HitResult.Type.BLOCK ? "block" : clipped ? "unavailable" : "miss");
            if (hit.getType() == HitResult.Type.BLOCK && client.world.isChunkLoaded(hit.getBlockPos())) {
                BlockPos position = hit.getBlockPos().toImmutable();
                var state = client.world.getBlockState(position); var fluid = state.getFluidState();
                JsonObject observed = coordinate(position);
                observed.addProperty("block", Registries.BLOCK.getId(state.getBlock()).toString());
                observed.addProperty("fluid", fluid.isEmpty() ? "empty" : Registries.FLUID.getId(fluid.getFluid()).toString());
                observed.addProperty("source_fluid", !fluid.isEmpty() && fluid.isStill());
                observed.addProperty("face", hit.getSide().asString());
                observed.add("hit", vector(hit.getPos())); observed.addProperty("distance", eye.distanceTo(hit.getPos()));
                unique.putIfAbsent(position, observed);
                ray.add("block", coordinate(position)); knownRays++;
            } else if (!clipped) knownRays++;
            rays.add(ray);
        }
        for (JsonObject observed : unique.values()) hits.add(observed);
        result.addProperty("coverage", knownRays / 49.0);
        // Any lava observation can seed a cycle; source hits take precedence over flowing-only hits.
        var lavaHit = unique.entrySet().stream().filter(e -> e.getValue().get("fluid").getAsString().contains("lava"))
            .min(java.util.Comparator.<java.util.Map.Entry<BlockPos, JsonObject>, Boolean>comparing(
                e -> !e.getValue().get("source_fluid").getAsBoolean())
                .thenComparingDouble(e -> e.getValue().get("distance").getAsDouble())).orElse(null);
        if (lavaHit != null && (seed == null || !seed.equals(lavaHit.getKey()) && !measuredBlocks.contains(lavaHit.getKey()))) {
            if (pending != null) requestedSeed = lavaHit.getKey();
            else { seed = lavaHit.getKey(); pending = new LavaPatchMeasurement.Probe(seed, MAX_PATCH); lava = null; }
        }
        JsonObject assessment = lava == null ? new JsonObject() : lava.deepCopy();
        if (lava == null) {
            assessment.addProperty("valid", seed == null && knownRays == 49);
            assessment.addProperty("observed_at_ms", System.currentTimeMillis());
            assessment.addProperty("source_blocks", 0); assessment.addProperty("span_x", 0); assessment.addProperty("span_z", 0);
            assessment.addProperty("source", "world_raycast");
            assessment.addProperty("state", seed == null ? "no_lava_observed" : "probe_pending");
        }
        result.add("lava_patch", assessment);
        result.addProperty("ray_count", rays.size());
        result.addProperty("sampling_elapsed_us", (System.nanoTime() - startedNanos) / 1000);
        PerceptionView.publish(client, sampleId, List.copyOf(unique.keySet()), true);
        return result;
    }
    static JsonObject coordinate(BlockPos p) {
        JsonObject result = new JsonObject(); result.addProperty("x", p.getX()); result.addProperty("y", p.getY()); result.addProperty("z", p.getZ()); return result;
    }
    private static JsonObject vector(Vec3d p) {
        JsonObject result = new JsonObject(); result.addProperty("x", p.x); result.addProperty("y", p.y); result.addProperty("z", p.z); return result;
    }
}
