package com.wavy.andynative.control;
import net.minecraft.client.MinecraftClient;
import net.minecraft.block.BlockState;
/** Shared hotbar tool choice. Adapters own terrain; motors receive only the selected slot. */
public final class HotbarMiningTool {
    public static int best(MinecraftClient client,BlockState state){
        float speed=1;int best=-1;
        for(int slot=0;slot<9;slot++){var stack=client.player.getInventory().getStack(slot);
            if(stack.isEmpty()||state.isToolRequired()&&!stack.isSuitableFor(state))continue;
            float value=stack.getMiningSpeedMultiplier(state);if(value>speed){speed=value;best=slot;}}
        return best;
    }
    private HotbarMiningTool(){}
}
