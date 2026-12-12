package com.wavy.andynative.perception;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.minecraft.block.ShapeContext;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.world.ClientWorld;
import net.minecraft.registry.Registries;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.RaycastContext;

/** Raw, body-local downward outline/fluid rays. Runs on the BODY client thread. */
public final class TerrainRayPerception {
    private static final int RADIUS = 3;
    private static final int LOOKAHEAD_WIDTH = 3;
    private static final int LOOKAHEAD_LENGTH = 4;
    private static final double ABOVE_FEET = 2;
    private static final double BELOW_FEET = 3;

    private Object world;
    private Object player;
    private long contextId;
    private long sampleId;
    private double referenceFeetY = Double.NaN;
    private Direction heading = Direction.SOUTH;

    interface Field {
        boolean loaded(BlockPos column);
        Hit firstHit(Vec3d start, Vec3d end);
    }

    record Hit(BlockHitResult result, String block, String fluid) {}

    public boolean updateContext(MinecraftClient client) {
        if (world == client.world && player == client.player) return false;
        world = client.world;
        player = client.player;
        contextId++;
        referenceFeetY = Double.NaN;
        heading = Direction.SOUTH;
        return true;
    }

    public JsonObject tick(MinecraftClient client, long tick, BlockPos nextWaypoint) {
        var currentWorld = client.world;
        var currentPlayer = client.player;
        if (currentWorld == null || currentPlayer == null) return null;

        double feetY = currentPlayer.getY();
        if (currentPlayer.isOnGround() || !Double.isFinite(referenceFeetY)
            || feetY > referenceFeetY + ABOVE_FEET || feetY < referenceFeetY - BELOW_FEET) {
            referenceFeetY = feetY;
        }
        if (tick % 2 != 0) return null;

        BlockPos center = currentPlayer.getBlockPos();
        heading = travelDirection(center, nextWaypoint, currentPlayer.getVelocity(), heading);
        JsonObject snapshot = sample(new ClientField(currentWorld), center, referenceFeetY, heading);
        snapshot.addProperty("schema", "andy_terrain_rays_v1");
        snapshot.addProperty("client_tick", tick);
        snapshot.addProperty("observed_at_ms", System.currentTimeMillis());
        snapshot.addProperty("sample_id", ++sampleId);
        snapshot.addProperty("context_id", contextId);
        snapshot.addProperty("player_uuid", currentPlayer.getUuidAsString());
        snapshot.addProperty("dimension", currentWorld.getRegistryKey().getValue().toString());
        return snapshot;
    }

    static Direction travelDirection(BlockPos center, BlockPos target, Vec3d velocity, Direction previous) {
        if (target != null) {
            int dx = target.getX() - center.getX();
            int dz = target.getZ() - center.getZ();
            if (dx != 0 || dz != 0) return cardinal(dx, dz);
        }
        return velocity.horizontalLengthSquared() >= 0.0001 ? cardinal(velocity.x, velocity.z) : previous;
    }

    private static Direction cardinal(double dx, double dz) {
        if (Math.abs(dx) >= Math.abs(dz)) return dx > 0 ? Direction.EAST : Direction.WEST;
        return dz > 0 ? Direction.SOUTH : Direction.NORTH;
    }

    static JsonObject sample(Field field, BlockPos center, double feetY, Direction heading) {
        long started = System.nanoTime();
        double startY = feetY + ABOVE_FEET;
        double endY = feetY - BELOW_FEET;
        var rays = new JsonArray();
        boolean valid = false;
        for (int dz = -RADIUS; dz <= RADIUS; dz++) {
            for (int dx = -RADIUS; dx <= RADIUS; dx++) {
                valid |= appendRay(field, rays, center, dx, dz, startY, endY);
            }
        }
        int alongX = heading.getOffsetX();
        int alongZ = heading.getOffsetZ();
        for (int forward = RADIUS + 1; forward <= RADIUS + LOOKAHEAD_LENGTH; forward++) {
            for (int lateral = -LOOKAHEAD_WIDTH / 2; lateral <= LOOKAHEAD_WIDTH / 2; lateral++) {
                int dx = alongX * forward - alongZ * lateral;
                int dz = alongZ * forward + alongX * lateral;
                valid |= appendRay(field, rays, center, dx, dz, startY, endY);
            }
        }

        var snapshot = new JsonObject();
        snapshot.addProperty("valid", valid);
        snapshot.addProperty("center_x", center.getX());
        snapshot.addProperty("center_z", center.getZ());
        snapshot.addProperty("reference_feet_y", feetY);
        snapshot.addProperty("start_y", startY);
        snapshot.addProperty("end_y", endY);
        snapshot.addProperty("grid_width", RADIUS * 2 + 1);
        snapshot.addProperty("lookahead_width", LOOKAHEAD_WIDTH);
        snapshot.addProperty("lookahead_length", LOOKAHEAD_LENGTH);
        snapshot.addProperty("lookahead_direction", heading.asString());
        snapshot.addProperty("sampling_elapsed_us", (System.nanoTime() - started) / 1000);
        snapshot.add("rays", rays);
        return snapshot;
    }

    private static boolean appendRay(Field field, JsonArray rays, BlockPos center, int dx, int dz,
                                     double startY, double endY) {
        BlockPos column = center.add(dx, 0, dz);
        var ray = new JsonObject();
        rays.add(ray);
        ray.addProperty("dx", dx);
        ray.addProperty("dz", dz);
        if (!field.loaded(column)) {
            ray.addProperty("type", "unavailable");
            return false;
        }

        var start = new Vec3d(column.getX() + 0.5, startY, column.getZ() + 0.5);
        var end = new Vec3d(start.x, endY, start.z);
        Hit hit = field.firstHit(start, end);
        if (hit == null) {
            ray.addProperty("type", "miss");
            return true;
        }

        ray.addProperty("type", "block");
        BlockPos pos = hit.result().getBlockPos();
        Vec3d point = hit.result().getPos();
        ray.addProperty("block", hit.block());
        ray.addProperty("fluid", hit.fluid());
        ray.addProperty("x", pos.getX());
        ray.addProperty("y", pos.getY());
        ray.addProperty("z", pos.getZ());
        ray.addProperty("hit_x", point.x);
        ray.addProperty("hit_y", point.y);
        ray.addProperty("hit_z", point.z);
        ray.addProperty("distance", start.distanceTo(point));
        ray.addProperty("face", hit.result().getSide().asString());
        ray.addProperty("inside_block", hit.result().isInsideBlock());
        return true;
    }

    private record ClientField(ClientWorld world) implements Field {
        @Override public boolean loaded(BlockPos column) { return world.isChunkLoaded(column); }

        @Override public Hit firstHit(Vec3d start, Vec3d end) {
            var result = world.raycast(new RaycastContext(start, end, RaycastContext.ShapeType.OUTLINE,
                RaycastContext.FluidHandling.ANY, ShapeContext.absent()));
            if (result.getType() != HitResult.Type.BLOCK) return null;
            var state = world.getBlockState(result.getBlockPos());
            var fluid = state.getFluidState();
            return new Hit(result, Registries.BLOCK.getId(state.getBlock()).toString(),
                fluid.isEmpty() ? "empty" : Registries.FLUID.getId(fluid.getFluid()).toString());
        }
    }
}
