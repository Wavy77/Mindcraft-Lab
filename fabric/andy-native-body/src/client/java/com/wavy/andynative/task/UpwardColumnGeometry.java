package com.wavy.andynative.task;

import net.minecraft.util.math.Box;

/** Geometry only: normal jump apex relative to a support surface, not each airborne tick. */
final class UpwardColumnGeometry {
    static final double JUMP_RISE = 1.26;
    private static final double EPSILON = 1.0e-5;

    static Box jumpEnvelope(Box body, double supportY) {
        return new Box(body.minX + EPSILON, body.minY + EPSILON, body.minZ + EPSILON,
            body.maxX - EPSILON, Math.max(body.maxY, supportY + body.getLengthY() + JUMP_RISE) - EPSILON,
            body.maxZ - EPSILON);
    }

    static double supportSurface(Box body, Iterable<Box> shapes) {
        double highest = Double.NEGATIVE_INFINITY;
        for (Box shape : shapes) {
            if (shape.maxY <= body.minY + EPSILON && shape.maxY >= body.minY - JUMP_RISE - EPSILON
                && shape.maxX > body.minX && shape.minX < body.maxX
                && shape.maxZ > body.minZ && shape.minZ < body.maxZ) highest = Math.max(highest, shape.maxY);
        }
        return highest;
    }

    static boolean blocked(Box envelope, Iterable<Box> shapes) {
        for (Box shape : shapes) if (shape.intersects(envelope)) return true;
        return false;
    }
}
