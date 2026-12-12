package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;

/** Preview motor/postcondition contract. No controls are dispatched by this class. */
final class TravelIntent {
    enum Progress { MOVING, REACHED, PASSED, STALLED }
    private TravelIntent() {}
    static Progress progress(double startX,double startZ,double targetX,double targetZ,
        double x,double z,boolean stopped) {
        double dx=targetX-startX,dz=targetZ-startZ,length=Math.hypot(dx,dz);
        if(Math.hypot(x-targetX,z-targetZ)<=.75) return Progress.REACHED;
        if(length>0 && (x-targetX)*dx+(z-targetZ)*dz>=0
            && Math.abs((x-startX)*dz-(z-startZ)*dx)/length<=.75) return Progress.PASSED;
        return stopped ? Progress.STALLED : Progress.MOVING;
    }
    static JsonObject json(GrowEdge edge) {
        JsonObject result=new JsonObject(); JsonArray held=new JsonArray();
        MotorAssociations.held(edge.skill()).forEach(held::add);
        if(edge.skill()==GrowEdge.Skill.BRIDGE) {
            result.add("held",held); result.addProperty("face","opposite travel bearing, pitch 80 degrees down");
            result.addProperty("completion","grounded near endpoint with solid support; every placement verified");
            result.addProperty("placement_ray_checked",true); result.addProperty("visit_intermediate_blocks",true);
            return result;
        }
        result.add("held",held); result.addProperty("face","horizontal target bearing");
        result.addProperty("completion","reach horizontal waypoint radius or pass it along intended bearing");
        result.addProperty("radius",.75); result.addProperty("stopped_without_arrival","stalled; replan");
        result.addProperty("visit_intermediate_blocks",false); result.addProperty("terrain_safety_checked",false);
        result.addProperty("body_corridor_checked",true);
        return result;
    }
}
