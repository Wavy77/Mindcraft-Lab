package com.wavy.andynative.perception;

import com.google.gson.*;
import java.util.*;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import net.minecraft.util.math.Vec3d;

/** Bounded geometry of already observed first hits and known ray segments. Never queries a world. */
public final class SceneGeometry {
    private static final JsonObject PARAMETERS=parameters();
    private static JsonObject parameters() {
        try(var input=SceneGeometry.class.getResourceAsStream("/andy/scene_concept.json")) {
            if(input==null)throw new IllegalStateException("scene_concept.json missing");
            return JsonParser.parseReader(new InputStreamReader(input,StandardCharsets.UTF_8)).getAsJsonObject().getAsJsonObject("parameters");
        }catch(java.io.IOException error){throw new IllegalStateException(error);}
    }
    private static double parameter(String key){return PARAMETERS.get(key).getAsDouble();}
    private record Box(double x0,double y0,double z0,double x1,double y1,double z1,boolean hazard) {
        boolean covers(double x,double z){return x>=x0-1e-6&&x<=x1+1e-6&&z>=z0-1e-6&&z<=z1+1e-6;}
    }
    private record Ray(Vec3d direction,double reach) {}
    private final List<Box> boxes=new ArrayList<>();
    private final List<Ray> rays=new ArrayList<>();
    private final Vec3d eye;
    private final double tolerance;
    public SceneGeometry(JsonObject view) {this(view,parameter("ray_tolerance"));}
    public SceneGeometry(JsonObject view,double tolerance) {
        this.eye=point(view.getAsJsonObject("eye"));this.tolerance=tolerance;
        var hits=new HashMap<String,JsonObject>();
        for(var entry:view.getAsJsonArray("blocks")) {
            var hit=entry.getAsJsonObject();hits.put(key(hit),hit);
            if(!hit.has("collision_boxes"))continue;
            boolean hazard=hazard(hit);
            for(var raw:hit.getAsJsonArray("collision_boxes")) {
                var b=raw.getAsJsonObject();boxes.add(new Box(n(b,"min_x"),n(b,"min_y"),n(b,"min_z"),n(b,"max_x"),n(b,"max_y"),n(b,"max_z"),hazard));
            }
        }
        for(var entry:view.getAsJsonArray("rays")) {
            var ray=entry.getAsJsonObject();String type=ray.get("type").getAsString();
            if(type.equals("unavailable"))continue;
            var direction=point(ray.getAsJsonObject("direction"));
            var hit=ray.has("block")?hits.get(key(ray.getAsJsonObject("block"))):null;
            double reach=ray.has("distance")?n(ray,"distance"):type.equals("miss")?n(view,"range"):0;
            if(reach>0)rays.add(new Ray(direction,reach));
        }
    }
    private boolean knownAir(Vec3d p) {
        var offset=p.subtract(eye);
        for(var ray:rays) {
            double along=offset.dotProduct(ray.direction());
            if(along<0||along>ray.reach()-.025)continue;
            if(offset.subtract(ray.direction().multiply(along)).lengthSquared()<=tolerance*tolerance)return true;
        }
        return false;
    }
    private String floor(double x,double y,double z) {
        for(var b:boxes)if(b.covers(x,z)&&Math.abs(b.y1()-y)<=parameter("support_tolerance"))return b.hazard()?"hazard":"support";
        return knownAir(new Vec3d(x,y-.04,z))?"drop":"unknown";
    }
    public String observedSupport(double x,double y,double z){return floor(x,y,z);}
    /** Height comes only from boxes in already observed blocks, never a heightmap/world lookup. */
    public Double observedSupportHeight(double x,double nearY,double z,double maxDifference) {
        Double best=null;double difference=Double.POSITIVE_INFINITY;
        for(var b:boxes)if(!b.hazard()&&b.covers(x,z)&&Math.abs(b.y1()-nearY)<=maxDifference&&Math.abs(b.y1()-nearY)<difference) {
            best=b.y1();difference=Math.abs(b.y1()-nearY);
        }
        return best;
    }
    private String clear(double x,double y,double z) {
        for(var b:boxes)if(b.covers(x,z)&&y>b.y0()+1e-5&&y<b.y1()-1e-5)return "blocked";
        return knownAir(new Vec3d(x,y,z))?"clear":"unknown";
    }
    public JsonObject measure(ViewPose pose) {
        double x=pose.eye().x,y=pose.eye().y-pose.eyeHeight(),z=pose.eye().z;
        double half=pose.bodyWidth()*.45;var result=new JsonObject();
        result.addProperty("schema","andy_observed_scene_geometry_v1");
        result.add("feet",EyeRayPerception.vector(new Vec3d(x,y,z)));
        result.addProperty("body_width",pose.bodyWidth());result.addProperty("body_height",pose.bodyHeight());
        var floor=new JsonArray();var head=new JsonArray();var body=new JsonArray();
        for(double dx:new double[]{-half,0,half})for(double dz:new double[]{-half,0,half}) {
            floor.add(floor(x+dx,y,z+dz));head.add(clear(x+dx,y+pose.bodyHeight()+parameter("head_margin"),z+dz));
            for(double h:new double[]{.2,pose.bodyHeight()*.5,pose.bodyHeight()-.05})body.add(clear(x+dx,y+h,z+dz));
        }
        result.add("floor",floor);result.add("head",head);result.add("body",body);
        var forward=new JsonArray();double yaw=Math.toRadians(pose.yaw());
        for(int i=1;i<=8;i++){var sample=new JsonObject();sample.addProperty("distance",i*.5);
            sample.addProperty("state",floor(x-Math.sin(yaw)*i*.5,y,z+Math.cos(yaw)*i*.5));forward.add(sample);}
        result.add("forward",forward);
        var landings=new JsonArray();
        for(var b:boxes) {
            if(landings.size()>=16)break;
            double cx=(b.x0()+b.x1())/2,cz=(b.z0()+b.z1())/2;
            if(b.hazard()||y-b.y1()<-.5||y-b.y1()>parameter("landing_drop")||Math.hypot(cx-x,cz-z)>parameter("landing_radius")||Math.hypot(cx-x,cz-z)<pose.bodyWidth())continue;
            double capacity=Math.min(1,Math.min(b.x1()-b.x0(),b.z1()-b.z0())/pose.bodyWidth());
            int clearCount=0,knownCount=0;boolean blocked=false;
            for(double dx:new double[]{-half,0,half})for(double dz:new double[]{-half,0,half})for(double h:new double[]{.2,pose.bodyHeight()*.5,pose.bodyHeight()+parameter("head_margin")}) {
                String state=clear(cx+dx,b.y1()+h,cz+dz);if(!state.equals("unknown"))knownCount++;
                if(state.equals("clear"))clearCount++;if(state.equals("blocked"))blocked=true;
            }
            var landing=new JsonObject();landing.add("position",EyeRayPerception.vector(new Vec3d(cx,b.y1(),cz)));
            landing.addProperty("capacity",capacity);landing.addProperty("clearance_known",knownCount/27.0);
            landing.addProperty("clearance_clear",clearCount/27.0);landing.addProperty("blocked",blocked);landings.add(landing);
        }
        result.add("landings",landings);return result;
    }
    private static boolean hazard(JsonObject hit) {
        String name=hit.has("block")?hit.get("block").getAsString():"";
        String fluid=hit.has("fluid")?hit.get("fluid").getAsString():"";
        return fluid.contains("lava")||Set.of("minecraft:fire","minecraft:soul_fire","minecraft:magma_block","minecraft:cactus","minecraft:campfire","minecraft:soul_campfire").contains(name);
    }
    private static double n(JsonObject o,String key){return o.get(key).getAsDouble();}
    private static Vec3d point(JsonObject p){return new Vec3d(n(p,"x"),n(p,"y"),n(p,"z"));}
    private static String key(JsonObject p){return p.get("x")+","+p.get("y")+","+p.get("z");}
}
