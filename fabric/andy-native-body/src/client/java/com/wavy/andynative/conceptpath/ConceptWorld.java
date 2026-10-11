package com.wavy.andynative.conceptpath;

import com.google.gson.JsonObject;
import net.minecraft.util.math.BlockPos;

/** Read-only V1 observations. A perception/memory provider can replace the world adapter. */
public interface ConceptWorld {
    boolean known(BlockPos p);
    boolean passable(BlockPos p);
    boolean support(BlockPos p);
    boolean dry(BlockPos p);
    double breakCost(BlockPos p);
    BlockPos surface(int x, int z);
    JsonObject features(BlockPos p);
}
