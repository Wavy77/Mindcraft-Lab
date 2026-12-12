package com.wavy.andynative.perception;

import com.google.gson.JsonObject;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.Heightmap;
import net.minecraft.registry.tag.BlockTags;

/** Bounded world measurements only; no concept scoring or raycasts. */
public final class LocalEnvironmentPerception {
    public static final long INTERVAL_NANOS = 500_000_000L;
    private Object world;
    private Object player;
    private long sampledNanos;
    private long sequence;
    private long context;
    private JsonObject cached;
    private final VisibleBlockPerception visible = new VisibleBlockPerception();

    public void tick(MinecraftClient client) { visible.tick(client); }

    public long observationContext(MinecraftClient client) {
        return client.world == world && client.player == player ? context : -1;
    }

    /** Tick-rate body concepts must use this eye pose, not the cached 500 ms environment. */
    public JsonObject liveView(MinecraftClient client) {
        return visible.sample(client, sequence, client.world!=null && client.player!=null);
    }

    public interface Field {
        boolean loaded(int x, int z);
        boolean sky(int x, int y, int z);
        int top(int x, int z);
        /** 0 = free space, 1 = blocking material, 2 = blocking geological material. */
        int material(int x, int y, int z);
    }

    public JsonObject snapshot(MinecraftClient client) {
        long now = System.nanoTime();
        if (client.world != world || client.player != player) {
            world = client.world;
            player = client.player;
            cached = null;
            context++;
        }
        if (cached != null && now - sampledNanos < INTERVAL_NANOS) return cached.deepCopy();
        sampledNanos = now;
        cached = new JsonObject();
        cached.addProperty("schema", "andy_local_environment_v1");
        cached.addProperty("sample_id", ++sequence);
        cached.addProperty("context_id", context);
        cached.addProperty("observed_at_ms", System.currentTimeMillis());
        boolean valid = client.world != null && client.player != null
            && client.world.getRegistryKey().getValue().toString().equals("minecraft:overworld");
        cached.addProperty("valid", valid);
        if (!valid) {
            cached.add("view", visible.sample(client, sequence, false));
            return cached.deepCopy();
        }
        BlockPos feet = client.player.getBlockPos();
        Field field = new Field() {
            public boolean loaded(int x, int z) {
                return client.world.isChunkLoaded(new BlockPos(x, feet.getY(), z));
            }
            public boolean sky(int x, int y, int z) {
                return client.world.isSkyVisible(new BlockPos(x, y, z));
            }
            public int top(int x, int z) {
                return client.world.getTopY(Heightmap.Type.MOTION_BLOCKING_NO_LEAVES, x, z);
            }
            public int material(int x, int y, int z) {
                BlockPos p = new BlockPos(x, y, z);
                var state = client.world.getBlockState(p);
                if (state.getCollisionShape(client.world, p).isEmpty()) return 0;
                return state.isIn(BlockTags.BASE_STONE_OVERWORLD) ? 2 : 1;
            }
        };
        JsonObject features = measure(field, feet.getX(), feet.getY(), feet.getZ());
        features.addProperty("submerged", client.player.isSubmergedInWater() ? 1 : 0);
        cached.add("features", features);
        cached.addProperty("coverage", features.get("coverage").getAsDouble());
        cached.add("view", visible.sample(client, sequence, true));
        return cached.deepCopy();
    }

    /** Nine columns plus at most fifteen enclosure probes. Missing samples stay unknown. */
    public static JsonObject measure(Field field, int x, int y, int z) {
        int columns = 0, sky = 0, close = 0;
        double burial = 0;
        for (int dx = -1; dx <= 1; dx++) for (int dz = -1; dz <= 1; dz++) {
            if (!field.loaded(x + dx, z + dz)) continue;
            columns++;
            if (field.sky(x + dx, y + 1, z + dz)) sky++;
            int height = field.top(x + dx, z + dz);
            if (Math.abs(height - y) <= 3) close++;
            burial += clamp((height - y - 3) / 12.0);
        }
        int directions = 0, blocked = 0, geological = 0;
        int[][] offsets = {{1,0,0}, {-1,0,0}, {0,0,1}, {0,0,-1}, {0,1,0}};
        for (int[] d : offsets) {
            boolean known = true;
            int hit = 0;
            for (int distance = 1; distance <= 3; distance++) {
                int px = x + d[0] * distance, pz = z + d[2] * distance;
                if (!field.loaded(px, pz)) { known = false; break; }
                hit = field.material(px, y + 1 + d[1] * distance, pz);
                if (hit != 0) break;
            }
            if (!known) continue;
            directions++;
            if (hit != 0) blocked++;
            if (hit == 2) geological++;
        }
        JsonObject result = new JsonObject();
        if (field.loaded(x, z)) result.addProperty("sky", field.sky(x, y + 1, z) ? 1 : 0);
        if (columns > 0) {
            result.addProperty("neighbor_sky", sky / (double) columns);
            result.addProperty("terrain", close / (double) columns);
            result.addProperty("burial", burial / columns);
        }
        if (directions > 0) result.addProperty("enclosure", blocked / (double) directions);
        result.addProperty("geology", blocked > 0 ? geological / (double) blocked : 0);
        result.addProperty("coverage", Math.min(columns / 9.0, directions / 5.0));
        return result;
    }

    private static double clamp(double value) { return Math.max(0, Math.min(1, value)); }
}
