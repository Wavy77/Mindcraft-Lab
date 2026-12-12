package com.wavy.andynative.motor;

import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;

/** Loose column check: the body footprint must fit within the selected block. */
public final class IsAlignedFunction {
    private IsAlignedFunction() {}
    public static boolean isAligned(Box body, BlockPos column) { return contained(body, column, 0.005); }
    static boolean contained(Box body, BlockPos column, double margin) {
        return body.minX >= column.getX() + margin && body.maxX <= column.getX() + 1 - margin
            && body.minZ >= column.getZ() + margin && body.maxZ <= column.getZ() + 1 - margin;
    }
}
