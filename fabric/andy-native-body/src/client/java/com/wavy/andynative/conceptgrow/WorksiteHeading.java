package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import java.util.List;
import com.wavy.andynative.perception.SceneGeometry;
import com.wavy.andynative.perception.ViewPose;

/** Sensory field relative to Andy's current heading. No candidate poses, destinations, or world queries. */
public final class WorksiteHeading {
    public record State(double off,double edge,double coverage,double forwardSupport,double steerDegrees,double leftRisk,double rightRisk) {
        static final State UNKNOWN=new State(.7,0,0,0,0,0,0);
        public boolean needsTurn(){return Math.abs(steerDegrees)>=5;}
        public boolean canExplore(){return off<.5&&forwardSupport>=.5;}
        public JsonObject json(){var out=new JsonObject();out.addProperty("OFF",off);out.addProperty("EDGE",edge);
            out.addProperty("coverage",coverage);out.addProperty("forward_support",forwardSupport);
            out.addProperty("steer_yaw_degrees",steerDegrees);out.addProperty("left_risk",leftRisk);out.addProperty("right_risk",rightRisk);
            out.addProperty("source","actual_heading_observed_support");return out;}
    }
    public static State observe(SceneGeometry geometry,ViewPose pose) {return observe(geometry,pose,List.of());}
    public static State observe(SceneGeometry geometry,ViewPose pose,List<ObservedTerrainConcepts.Cell> cells) {
        double y=pose.eye().y-pose.eyeHeight(),edge=0;int known=0,support=0,total=0,nearTotal=0;
        double[] risk=new double[24];
        // Integrate observed drops around the body, weighted by their bearing in the actual view.
        // A drop behind Andy contributes no facing-edge penalty.
        for(int angle=0;angle<360;angle+=15)for(double distance:new double[]{1,2,3,4}) {
            double yaw=Math.toRadians(angle),x=pose.eye().x-Math.sin(yaw)*distance,z=pose.eye().z+Math.cos(yaw)*distance;
            Double height=geometry.observedSupportHeight(x,y,z,32);
            boolean drop=height!=null?height<y-1.25:geometry.observedSupport(x,y-1.25,z).equals("drop");
            boolean hazard=geometry.observedSupport(x,y,z).equals("hazard");
            if(drop||hazard) {
                risk[angle/15]=Math.max(risk[angle/15],CellEdgeConcept.evaluate(distance));
            }
        }
        // Actual lower-ground/cavity cells also contribute, including lateral regions that the
        // current-height support stencil cannot represent. This is a sensory repulsion vector.
        for(var cell:cells) {
            double dx=cell.feet().x-pose.eye().x,dz=cell.feet().z-pose.eye().z,distance=Math.hypot(dx,dz);
            if(distance<.3||distance>=4)continue;
            double strength=Math.max(y-cell.feet().y>1.25?1:0,cell.cave()*.6)*CellEdgeConcept.evaluate(distance);
            int bin=Math.floorMod((int)Math.round(Math.toDegrees(Math.atan2(-dx,dz))/15),24);
            risk[bin]=Math.max(risk[bin],strength);
        }
        double sideways=0,front=0,mass=0,left=0,right=0;
        for(int i=0;i<risk.length;i++) {
            double bearing=Math.toRadians(i*15-pose.yaw()),forward=Math.cos(bearing),lateral=Math.sin(bearing);
            if(forward<-.35)continue;
            double weight=risk[i];mass+=weight;sideways+=weight*lateral;front+=weight*Math.max(0,forward);
            edge=Math.max(edge,weight*Math.max(Math.max(0,forward),.7*Math.abs(lateral)));
            if(lateral<0)left=Math.max(left,weight);else right=Math.max(right,weight);
        }
        sideways/=Math.max(1,mass);front/=Math.max(1,mass);
        double steer=Math.max(-45,Math.min(45,Math.toDegrees(Math.atan2(-sideways,Math.max(.1,1-front)))));
        if(Math.abs(steer)<5&&edge>=.5)steer=left>=right?45:-45;
        for(double offset:new double[]{-20,0,20})for(double distance:new double[]{.5,1,1.5,2}) {
            double yaw=Math.toRadians(pose.yaw()+offset),x=pose.eye().x-Math.sin(yaw)*distance,z=pose.eye().z+Math.cos(yaw)*distance;
            Double height=geometry.observedSupportHeight(x,y,z,32);total++;
            if(height!=null||geometry.observedSupport(x,y-1.25,z).equals("drop"))known++;
            if(distance<=1) {
                nearTotal++;
                if(height!=null&&Math.abs(height-y)<=.6&&!geometry.observedSupport(x,y,z).equals("hazard"))support++;
            }
        }
        double coverage=known/(double)total,forward=support/(double)nearTotal;
        return new State(Math.max(edge,.7*(1-coverage)),edge,coverage,forward,steer,left,right);
    }
    private WorksiteHeading() {}
}
