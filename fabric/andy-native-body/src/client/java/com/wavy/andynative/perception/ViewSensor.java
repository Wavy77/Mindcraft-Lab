package com.wavy.andynative.perception;

import com.google.gson.JsonObject;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Read-only virtual views; callers own branching, observation clocks and history. */
public interface ViewSensor {
    ViewPose initialPose(BlockPos feet);
    JsonObject observe(ViewPose pose,Set<BlockPos> removed,Set<BlockPos> placed);
}
