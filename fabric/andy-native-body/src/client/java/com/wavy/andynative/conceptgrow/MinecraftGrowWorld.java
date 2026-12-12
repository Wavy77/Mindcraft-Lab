package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptWorld;
import com.wavy.andynative.conceptpath.MinecraftConceptWorld;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.Heightmap;

/** Raw surface-height perception for growing hypotheses; legacy adapter is unchanged. */
final class MinecraftGrowWorld implements ConceptWorld,com.wavy.andynative.perception.ViewSensor {
    private final MinecraftClient client;
    private final MinecraftConceptWorld delegate;
    MinecraftGrowWorld(MinecraftClient client) { this(client, false); }
    MinecraftGrowWorld(MinecraftClient client, boolean treeEvidence) {
        this.client=client; delegate=new MinecraftConceptWorld(client);
    }
    boolean available() { return delegate.available(); }
    public boolean known(BlockPos p) { return delegate.known(p); }
    public boolean passable(BlockPos p) { return delegate.passable(p); }
    public boolean support(BlockPos p) { return delegate.support(p); }
    public boolean dry(BlockPos p) { return delegate.dry(p); }
    public boolean placeable(BlockPos p) { return delegate.placeable(p); }
    public double breakCost(BlockPos p) { return delegate.breakCost(p); }
    public JsonObject features(BlockPos p) { return delegate.features(p); }
    public com.wavy.andynative.perception.ViewSensor vision() { return this; }
    public com.wavy.andynative.perception.ViewPose initialPose(BlockPos feet) {
        return com.wavy.andynative.perception.EyeRayPerception.livePose(client);
    }
    public JsonObject observe(com.wavy.andynative.perception.ViewPose pose,java.util.Set<BlockPos> removed,java.util.Set<BlockPos> placed) {
        var sample=com.wavy.andynative.perception.EyeRayPerception.sample(
            com.wavy.andynative.perception.EyeRayPerception.minecraft(client,removed,placed),pose,true);
        SpatialConceptViews.enrich(sample,new com.wavy.andynative.perception.LavaPatchMeasurement.Field(){
            public boolean known(BlockPos p){return MinecraftGrowWorld.this.known(p);}
            public boolean sourceLava(BlockPos p){
                if(removed.contains(p)||placed.contains(p))return false;
                var fluid=client.world.getFluidState(p);
                return fluid.isIn(net.minecraft.registry.tag.FluidTags.LAVA)&&fluid.isStill();
            }
        });
        return sample;
    }
    public BlockPos surface(int x,int z) {
        if(!available() || !client.world.isChunkLoaded(new BlockPos(x,client.player.getBlockY(),z))) return null;
        return new BlockPos(x,client.world.getTopY(Heightmap.Type.MOTION_BLOCKING_NO_LEAVES,x,z),z);
    }
}
