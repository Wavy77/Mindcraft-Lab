package com.wavy.andynative.perception;

import static org.junit.jupiter.api.Assertions.*;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

class ViewRayGridTest {
    @Test void fortyNineNormalizedRaysIncludeTheEyeDirectionAndBothScreenAxes() {
        var rays = ViewRayGrid.directions(0, 0, 90, 16.0 / 9);
        assertEquals(49, rays.size());
        for (Vec3d ray : rays) assertEquals(1, ray.length(), 1e-10);
        assertEquals(new Vec3d(0, 0, 1), rays.get(24));
        assertTrue(rays.get(0).x > 0); assertTrue(rays.get(0).y > 0);
        assertTrue(rays.get(48).x < 0); assertTrue(rays.get(48).y < 0);
    }
    @Test void gridFollowsYawPitchAndRemainsFiniteLookingStraightDown() {
        assertEquals(-1, ViewRayGrid.directions(90, 0, 90, 1).get(24).x, 1e-10);
        var rays = ViewRayGrid.directions(25, 90, 90, 1);
        assertEquals(-1, rays.get(24).y, 1e-10);
        for (Vec3d ray : rays) assertTrue(Double.isFinite(ray.x) && Double.isFinite(ray.y) && Double.isFinite(ray.z));
        assertThrows(IllegalArgumentException.class, () -> ViewRayGrid.directions(0, 0, 90, 0));
    }
}
