package com.wavy.andynative.perception;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.LinkedHashMap;
import java.util.Set;
import net.minecraft.block.Blocks;
import net.minecraft.block.BlockState;
import net.minecraft.block.ShapeContext;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.client.MinecraftClient;
import net.minecraft.fluid.FluidState;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.BlockView;
import net.minecraft.world.RaycastContext;

/** The one 7x7 first-hit sensor used by live Andy and hypothetical branch eyes. No HUD/control side effects. */
public final class EyeRayPerception {
    public interface Field {
        boolean known(BlockPos p);
        default String eyeFluid(Vec3d eye) { return "empty"; }
        /** First outline/fluid hit; null means a known miss. */
        JsonObject hit(Vec3d eye,Vec3d end);
    }
    private EyeRayPerception() {}
    public static ViewPose livePose(MinecraftClient client) {
        double height=client.player.getEyeY()-client.player.getY();
        return new ViewPose(client.player.getEyePos(),client.player.getYaw(),client.player.getPitch(),
            ViewRayGrid.renderedFov(client.options.getFov().getValue()),
            client.getWindow().getFramebufferWidth()/(double)Math.max(1,client.getWindow().getFramebufferHeight()),height,
            client.player.getWidth(),client.player.getHeight());
    }
    public static Field minecraft(MinecraftClient client,Set<BlockPos> removed,Set<BlockPos> placed) {
        BlockView view=new BlockView() {
            public int getHeight() { return client.world.getHeight(); }
            public int getBottomY() { return client.world.getBottomY(); }
            public BlockEntity getBlockEntity(BlockPos p) { return removed.contains(p)||placed.contains(p) ? null : client.world.getBlockEntity(p); }
            public BlockState getBlockState(BlockPos p) { return removed.contains(p) ? Blocks.AIR.getDefaultState()
                : placed.contains(p) ? Blocks.STONE.getDefaultState() : client.world.getBlockState(p); }
            public FluidState getFluidState(BlockPos p) { return getBlockState(p).getFluidState(); }
        };
        return new Field() {
            public boolean known(BlockPos p) { return !client.world.isOutOfHeightLimit(p) && client.world.isChunkLoaded(p); }
            public String eyeFluid(Vec3d eye) {
                BlockPos p=BlockPos.ofFloored(eye);if(!known(p)) return "unknown";
                var fluid=view.getFluidState(p);return fluid.isEmpty() ? "empty" : Registries.FLUID.getId(fluid.getFluid()).toString();
            }
            public JsonObject hit(Vec3d eye,Vec3d end) {
                var hit=view.raycast(new RaycastContext(eye,end,RaycastContext.ShapeType.OUTLINE,
                    RaycastContext.FluidHandling.ANY,ShapeContext.absent()));
                if(hit.getType()!=HitResult.Type.BLOCK || !known(hit.getBlockPos())) return null;
                BlockPos p=hit.getBlockPos(); var state=view.getBlockState(p); var fluid=state.getFluidState();
                var observed=coordinate(p);
                observed.addProperty("block",placed.contains(p) ? "andy:predicted_support" : Registries.BLOCK.getId(state.getBlock()).toString());
                observed.addProperty("block_state",state.toString());
                observed.addProperty("fluid",fluid.isEmpty() ? "empty" : Registries.FLUID.getId(fluid.getFluid()).toString());
                observed.addProperty("source_fluid",!fluid.isEmpty() && fluid.isStill());
                observed.addProperty("blocking",!state.getCollisionShape(view,p).isEmpty());
                var boxes=new JsonArray();
                for(var box:state.getCollisionShape(view,p).getBoundingBoxes()) {
                    if(boxes.size()>=32)break;
                    var geometry=new JsonObject();
                    geometry.addProperty("min_x",p.getX()+box.minX);geometry.addProperty("min_y",p.getY()+box.minY);geometry.addProperty("min_z",p.getZ()+box.minZ);
                    geometry.addProperty("max_x",p.getX()+box.maxX);geometry.addProperty("max_y",p.getY()+box.maxY);geometry.addProperty("max_z",p.getZ()+box.maxZ);boxes.add(geometry);
                }
                observed.add("collision_boxes",boxes);
                observed.addProperty("geological",!placed.contains(p) && state.isIn(BlockTags.BASE_STONE_OVERWORLD));
                observed.addProperty("face",hit.getSide().asString()); observed.add("hit",vector(hit.getPos()));
                observed.addProperty("distance",eye.distanceTo(hit.getPos())); return observed;
            }
        };
    }
    public static JsonObject sample(Field field,ViewPose pose,boolean hypothetical) {
        long started=System.nanoTime(); var result=new JsonObject();
        result.addProperty("source",hypothetical ? "hypothetical_world_raycast" : "world_raycast");
        result.addProperty("hypothetical",hypothetical); result.addProperty("visibility_model","outline_first_hit_with_fluids");
        result.addProperty("grid_width",7); result.addProperty("range",ViewRayGrid.RANGE);
        result.addProperty("valid",true); result.addProperty("observed_at_ms",System.currentTimeMillis());
        result.add("eye",vector(pose.eye())); result.addProperty("yaw",pose.yaw()); result.addProperty("pitch",pose.pitch());
        result.addProperty("vertical_fov",pose.fov()); result.addProperty("aspect",pose.aspect());
        var rays=new JsonArray(); var unique=new LinkedHashMap<BlockPos,JsonObject>(); int known=0;
        for(Vec3d direction:ViewRayGrid.directions(pose.yaw(),pose.pitch(),pose.fov(),pose.aspect())) {
            double reach=ViewRayGrid.RANGE; boolean clipped=false;
            for(double distance=0;distance<=ViewRayGrid.RANGE;distance+=.5)
                if(!field.known(BlockPos.ofFloored(pose.eye().add(direction.multiply(distance))))) {
                    reach=Math.max(0,distance-.5); clipped=true; break;
                }
            var hit=clipped && reach==0 ? null : field.hit(pose.eye(),pose.eye().add(direction.multiply(reach)));
            var ray=new JsonObject(); ray.add("direction",vector(direction));
            int cellIndex=rays.size();ray.addProperty("view_cell_id",cellIndex);
            ray.addProperty("row",cellIndex/7);ray.addProperty("column",cellIndex%7);
            ray.addProperty("type",hit!=null ? "block" : clipped ? "unavailable" : "miss");
            if(hit!=null) {
                var p=new BlockPos(hit.get("x").getAsInt(),hit.get("y").getAsInt(),hit.get("z").getAsInt());
                unique.putIfAbsent(p,hit); ray.add("block",coordinate(p));
                double distance=hit.get("distance").getAsDouble();ray.addProperty("distance",distance);
                ray.add("hit",hit.has("hit")?hit.get("hit").deepCopy():vector(pose.eye().add(direction.multiply(distance))));
                known++;
            } else if(!clipped) known++;
            rays.add(ray);
        }
        var blocks=new JsonArray(); unique.values().forEach(blocks::add);
        result.add("rays",rays); result.add("blocks",blocks); result.addProperty("ray_count",rays.size());
        result.addProperty("coverage",known/49.0);result.addProperty("eye_fluid",field.eyeFluid(pose.eye()));
        result.add("features",ViewEvidence.measure(result));
        result.add("scene",new SceneGeometry(result).measure(pose));
        result.addProperty("features_source","eye_ray_grid_v1");
        result.addProperty("sampling_elapsed_us",(System.nanoTime()-started)/1000); return result;
    }
    public static JsonObject coordinate(BlockPos p) {
        var json=new JsonObject(); json.addProperty("x",p.getX());json.addProperty("y",p.getY());json.addProperty("z",p.getZ());return json;
    }
    public static JsonObject vector(Vec3d p) {
        var json=new JsonObject();json.addProperty("x",p.x);json.addProperty("y",p.y);json.addProperty("z",p.z);return json;
    }
    public static JsonObject fingerprint(JsonObject sample) {
        var result=sample.deepCopy(); result.remove("observed_at_ms"); result.remove("sampling_elapsed_us"); result.remove("sample_id"); return result;
    }
}
