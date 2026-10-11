package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptWorld;
import com.wavy.andynative.conceptpath.MinecraftConceptWorld;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.Heightmap;

/** Raw surface-height perception for growing hypotheses; legacy adapter is unchanged. */
final class MinecraftGrowWorld implements ConceptWorld {
    private final MinecraftClient client;
    private final MinecraftConceptWorld delegate;
    MinecraftGrowWorld(MinecraftClient client) { this.client=client; delegate=new MinecraftConceptWorld(client); }
    boolean available() { return delegate.available(); }
    public boolean known(BlockPos p) { return delegate.known(p); }
    public boolean passable(BlockPos p) { return delegate.passable(p); }
    public boolean support(BlockPos p) { return delegate.support(p); }
    public boolean dry(BlockPos p) { return delegate.dry(p); }
    public double breakCost(BlockPos p) { return delegate.breakCost(p); }
    public JsonObject features(BlockPos p) { return delegate.features(p); }
    public BlockPos surface(int x,int z) {
        if(!available() || !client.world.isChunkLoaded(new BlockPos(x,client.player.getBlockY(),z))) return null;
        return new BlockPos(x,client.world.getTopY(Heightmap.Type.MOTION_BLOCKING_NO_LEAVES,x,z),z);
    }
}
