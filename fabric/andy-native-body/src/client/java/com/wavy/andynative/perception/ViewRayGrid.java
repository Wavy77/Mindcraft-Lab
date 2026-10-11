package com.wavy.andynative.perception;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.util.math.Vec3d;

/** 49 bounded eye rays spanning the view; independent of world state. */
public final class ViewRayGrid {
    public static final int WIDTH = 7;
    public static final double RANGE = 32;
    private static volatile float renderedFov = Float.NaN;
    public static void recordRenderedFov(float value) { if (Float.isFinite(value) && value > 0) renderedFov = value; }
    public static double renderedFov(double fallback) { return Float.isFinite(renderedFov) ? renderedFov : fallback; }
    public static List<Vec3d> directions(float yaw, float pitch, double verticalFov, double aspect) {
        if (!Double.isFinite(verticalFov) || !Double.isFinite(aspect) || aspect <= 0)
            throw new IllegalArgumentException("finite view projection required");
        double y = Math.toRadians(yaw), p = Math.toRadians(pitch);
        Vec3d forward = new Vec3d(-Math.sin(y) * Math.cos(p), -Math.sin(p), Math.cos(y) * Math.cos(p));
        Vec3d right = new Vec3d(-Math.cos(y), 0, -Math.sin(y));
        Vec3d up = right.crossProduct(forward);
        double tangent = Math.tan(Math.toRadians(Math.max(1, Math.min(170, verticalFov))) / 2);
        List<Vec3d> rays = new ArrayList<>(WIDTH * WIDTH);
        for (int row = 0; row < WIDTH; row++) for (int column = 0; column < WIDTH; column++) {
            // Cell centers avoid sampling exactly on the frustum boundary.
            double horizontal = ((column + .5) / WIDTH * 2 - 1) * tangent * aspect;
            double vertical = (1 - (row + .5) / WIDTH * 2) * tangent;
            rays.add(forward.add(right.multiply(horizontal)).add(up.multiply(vertical)).normalize());
        }
        return List.copyOf(rays);
    }
    private ViewRayGrid() {}
}
