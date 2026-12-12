package com.wavy.andynative.conceptpath;

import com.google.gson.JsonObject;
import net.minecraft.util.math.BlockPos;

/** Read-only V1 observations. A perception/memory provider can replace the world adapter. */
public interface ConceptWorld {
    boolean known(BlockPos p);
    boolean passable(BlockPos p);
    boolean support(BlockPos p);
    boolean dry(BlockPos p);
    default boolean placeable(BlockPos p) { return known(p) && passable(p) && dry(p); }
    double breakCost(BlockPos p);
    default double restorationCost(BlockPos p) { return 0; }
    default com.google.gson.JsonArray predictedRepairs(java.util.Set<BlockPos> removed) { return new com.google.gson.JsonArray(); }
    BlockPos surface(int x, int z);
    default int featureObservationCost() { return 96; }
    JsonObject features(BlockPos p);
    default com.wavy.andynative.perception.ViewSensor vision() { return null; }
}
