package com.wavy.andynative.conceptpath;

import com.google.gson.JsonObject;
import com.wavy.andynative.perception.LocalEnvironmentPerception;
import net.minecraft.block.FallingBlock;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.Heightmap;

/** Privileged loaded-world probes for V1, explicitly separate from live perception and navigation. */
public final class MinecraftConceptWorld implements ConceptWorld {
    private final MinecraftClient client;
    public MinecraftConceptWorld(MinecraftClient client) { this.client = client; }
    public boolean available() {
        return client.world != null && client.player != null
            && client.world.getRegistryKey().getValue().toString().equals("minecraft:overworld");
    }
    public boolean known(BlockPos p) {
        return available() && !client.world.isOutOfHeightLimit(p) && client.world.isChunkLoaded(p);
    }
    public boolean passable(BlockPos p) { return known(p) && client.world.getBlockState(p).getCollisionShape(client.world, p).isEmpty(); }
    public boolean placeable(BlockPos p) { return known(p) && client.world.getBlockState(p).isReplaceable(); }
    public boolean support(BlockPos p) {
        return known(p) && dry(p) && client.world.getBlockState(p).isFullCube(client.world, p);
    }
    public boolean dry(BlockPos p) {
        if (!known(p)) return false;
        var state = client.world.getBlockState(p);
        String id = Registries.BLOCK.getId(state.getBlock()).getPath();
        return state.getFluidState().isEmpty() && !java.util.Set.of("fire", "soul_fire", "cactus", "magma_block",
            "campfire", "soul_campfire", "sweet_berry_bush", "powder_snow", "nether_portal").contains(id);
    }
    public double breakCost(BlockPos p) {
        if (!known(p) || !dry(p)) return Double.POSITIVE_INFINITY;
        var state = client.world.getBlockState(p);
        float hardness = state.getHardness(client.world, p);
        if (hardness < 0 || state.hasBlockEntity() || state.getBlock() instanceof FallingBlock) return Double.POSITIVE_INFINITY;
        return passable(p) ? 0 : 1 + hardness;
    }
    public BlockPos surface(int x, int z) {
        if (!available() || !client.world.isChunkLoaded(new BlockPos(x, client.player.getBlockY(), z))) return null;
        BlockPos p = new BlockPos(x, client.world.getTopY(Heightmap.Type.MOTION_BLOCKING_NO_LEAVES, x, z), z);
        return known(p) && passable(p) && passable(p.up()) && dry(p) && dry(p.up()) && support(p.down()) ? p : null;
    }
    public JsonObject features(BlockPos p) {
        // Reuse the existing bounded measurements at a hypothetical coordinate, never mutate its live cache.
        JsonObject features = LocalEnvironmentPerception.measure(new LocalEnvironmentPerception.Field() {
            public boolean loaded(int x, int z) { return known(new BlockPos(x, p.getY(), z)); }
            public boolean sky(int x, int y, int z) { return client.world.isSkyVisible(new BlockPos(x, y, z)); }
            public int top(int x, int z) { return client.world.getTopY(Heightmap.Type.MOTION_BLOCKING_NO_LEAVES, x, z); }
            public int material(int x, int y, int z) {
                BlockPos block = new BlockPos(x, y, z); var state = client.world.getBlockState(block);
                if (state.getCollisionShape(client.world, block).isEmpty()) return 0;
                return state.isIn(BlockTags.BASE_STONE_OVERWORLD) ? 2 : 1;
            }
        }, p.getX(), p.getY(), p.getZ());
        features.addProperty("submerged", dry(p) && dry(p.up()) ? 0 : 1); return features;
    }
}
