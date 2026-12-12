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
        context(client);
        boolean valid=environmentValid && client.world!=null && client.player!=null;
        JsonObject result;
        if(valid) result=EyeRayPerception.sample(EyeRayPerception.minecraft(client,java.util.Set.of(),java.util.Set.of()),
            EyeRayPerception.livePose(client),false);
        else {
            result=new JsonObject(); result.addProperty("valid",false);
            result.add("blocks",new JsonArray()); result.add("rays",new JsonArray());
        }
        result.addProperty("sample_id",sampleId);
        result.addProperty("observed_at_ms",System.currentTimeMillis());
        if(!valid) { PerceptionView.publish(client,sampleId,List.of(),false);return result; }
        var unique=new LinkedHashMap<BlockPos,JsonObject>();
        for(var entry:result.getAsJsonArray("blocks")) {
            var observed=entry.getAsJsonObject();
            unique.put(new BlockPos(observed.get("x").getAsInt(),observed.get("y").getAsInt(),observed.get("z").getAsInt()),observed);
        }
        int knownRays=(int)Math.round(result.get("coverage").getAsDouble()*49);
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
