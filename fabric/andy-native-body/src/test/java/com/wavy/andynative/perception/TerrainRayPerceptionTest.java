package com.wavy.andynative.perception;

import com.google.gson.JsonObject;
import java.util.HashSet;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class TerrainRayPerceptionTest {
    @Test void castsExactlyTheCenteredGridAndFourForwardRowsInEachDirection() {
        var center = new BlockPos(-10, 63, 20);
        for (var heading : Direction.Type.HORIZONTAL) {
            var origins = new HashSet<Vec3d>();
            var scan = TerrainRayPerception.sample(new TerrainRayPerception.Field() {
                public boolean loaded(BlockPos column) { return true; }
                public TerrainRayPerception.Hit firstHit(Vec3d start, Vec3d end) {
                    assertTrue(origins.add(start));
                    assertEquals(new Vec3d(start.x, 60.5, start.z), end);
                    return null;
                }
            }, center, 63.5, heading);
            var rays = scan.getAsJsonArray("rays");
            assertEquals(61, rays.size());
            assertEquals(61, origins.size());
            assertTrue(scan.get("valid").getAsBoolean());
            for (int index = 0; index < 49; index++) {
                var ray = rays.get(index).getAsJsonObject();
                assertEquals(index % 7 - 3, ray.get("dx").getAsInt());
                assertEquals(index / 7 - 3, ray.get("dz").getAsInt());
            }
            for (int index = 49; index < 61; index++) {
                var ray = rays.get(index).getAsJsonObject();
                int dx = ray.get("dx").getAsInt();
                int dz = ray.get("dz").getAsInt();
                assertEquals(4 + (index - 49) / 3, dx * heading.getOffsetX() + dz * heading.getOffsetZ());
                assertEquals((index - 49) % 3 - 1, dz * heading.getOffsetX() - dx * heading.getOffsetZ());
            }
            assertTrue(origins.contains(new Vec3d(-9.5, 65.5, 20.5)));
        }
    }

    @Test void preservesExactHitDataAndSkipsRaycastsForUnloadedColumns() {
        var center = new BlockPos(0, 64, 0);
        var scan = TerrainRayPerception.sample(new TerrainRayPerception.Field() {
            public boolean loaded(BlockPos column) { return column.getX() != 1; }
            public TerrainRayPerception.Hit firstHit(Vec3d start, Vec3d end) {
                assertNotEquals(1.5, start.x);
                if (start.x != 0.5 || start.z != 0.5) return null;
                var hit = new BlockHitResult(new Vec3d(0.5, 63.5, 0.5), Direction.UP, center.down(), false);
                return new TerrainRayPerception.Hit(hit, "minecraft:stone_slab", "empty");
            }
        }, center, 64, Direction.SOUTH);

        var rays = scan.getAsJsonArray("rays");
        JsonObject hit = rays.get(24).getAsJsonObject();
        assertEquals("block", hit.get("type").getAsString());
        assertEquals("minecraft:stone_slab", hit.get("block").getAsString());
        assertEquals(63, hit.get("y").getAsInt());
        assertEquals(63.5, hit.get("hit_y").getAsDouble());
        assertEquals(2.5, hit.get("distance").getAsDouble());
        assertEquals("up", hit.get("face").getAsString());
        assertEquals("miss", rays.get(23).getAsJsonObject().get("type").getAsString());
        assertEquals("unavailable", rays.get(25).getAsJsonObject().get("type").getAsString());
        assertFalse(rays.get(25).getAsJsonObject().has("block"));
    }

    @Test void looksTowardTheWaypointThenMotionAndKeepsHeadingWhenStill() {
        var center = new BlockPos(2, 64, 3);
        var motion = new Vec3d(0, 0, -0.2);
        assertEquals(Direction.EAST, TerrainRayPerception.travelDirection(center, center.add(2, 0, 2), motion, Direction.SOUTH));
        assertEquals(Direction.NORTH, TerrainRayPerception.travelDirection(center, center.up(), motion, Direction.SOUTH));
        assertEquals(Direction.WEST, TerrainRayPerception.travelDirection(center, null, Vec3d.ZERO, Direction.WEST));
    }

}
