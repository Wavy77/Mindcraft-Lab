package com.wavy.andynative.task;

import net.minecraft.util.math.Vec3d;

/** Coordinate-only return contract; no surface classification or height inference. */
public final class DigStartReturn {
    private int groundedTicks;

    public boolean observe(Vec3d start, Vec3d feet, boolean grounded) {
        boolean atStart = start != null
            && Math.hypot(feet.x - start.x, feet.z - start.z) <= 0.3
            && Math.abs(feet.y - start.y) <= 0.1 && grounded;
        groundedTicks = atStart ? groundedTicks + 1 : 0;
        return groundedTicks >= 3;
    }
}
