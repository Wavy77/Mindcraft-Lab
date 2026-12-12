package com.wavy.andynative.perception;

import com.google.gson.JsonObject;

/** Measurements from the sampled rays only. No hidden sky, heightmap or neighbourhood reads, and no concept scores. */
public final class ViewEvidence {
    private static final double PASSIVE=passiveStrength();
    private ViewEvidence() {}
    private static double passiveStrength() {
        try(var input=ViewEvidence.class.getResourceAsStream("/andy/tree_concept.json")) {
            if(input==null) throw new IllegalStateException("missing visual concept parameters");
            return com.google.gson.JsonParser.parseReader(new java.io.InputStreamReader(input,java.nio.charset.StandardCharsets.UTF_8))
                .getAsJsonObject().get("passive_evidence_strength").getAsDouble();
        } catch(java.io.IOException error) { throw new IllegalStateException(error); }
    }
    public static JsonObject measure(JsonObject view) {
        int upper=0,open=0,canopy=0,lower=0,ground=0,near=0,solid=0,stone=0; boolean log=false,leaves=false,water=false;
        var hits=new java.util.HashMap<String,JsonObject>();
        for(var entry:view.getAsJsonArray("blocks")) { var h=entry.getAsJsonObject();hits.put(key(h),h); }
        for(var entry:view.getAsJsonArray("rays")) {
            var ray=entry.getAsJsonObject(); String type=ray.get("type").getAsString();
            if(type.equals("unavailable")) continue;
            double vertical=ray.getAsJsonObject("direction").get("y").getAsDouble();
            var hit=ray.has("block") ? hits.get(key(ray.getAsJsonObject("block"))) : null;
            boolean blocking=hit!=null && hit.has("blocking") && hit.get("blocking").getAsBoolean();
            if(vertical>.1) { upper++; if(type.equals("miss")) open++; else if(hit!=null && supports(hit,"leaves")) canopy++; }
            if(vertical<-.1) { lower++; if(blocking) ground++; }
            if(vertical>=-.1) { near++; if(blocking && !supports(hit,"leaves") && !supports(hit,"log") && hit.get("distance").getAsDouble()<=6) solid++; }
            if(blocking && hit.has("geological") && hit.get("geological").getAsBoolean()) stone++;
            if(hit!=null) {
                String name=hit.get("block").getAsString();
                log|=supports(hit,"log"); leaves|=supports(hit,"leaves");
                water|=hit.has("fluid") && hit.get("fluid").getAsString().contains("water");
            }
        }
        double sky=upper==0 ? 0 : open/(double)upper;
        var f=new JsonObject();f.addProperty("coverage",view.get("coverage").getAsDouble());
        f.addProperty("tree_coverage",view.get("coverage").getAsDouble());
        f.addProperty("sky",sky);f.addProperty("neighbor_sky",sky);f.addProperty("terrain",lower==0 ? 0 : ground/(double)lower);
        f.addProperty("canopy",upper==0 ? 0 : canopy/(double)upper);
        f.addProperty("burial",upper==0 ? 0 : Math.max(0,1-sky-canopy/(double)upper));f.addProperty("enclosure",near==0 ? 0 : solid/(double)near);
        boolean submerged=view.has("eye_fluid") && view.get("eye_fluid").getAsString().contains("water");
        f.addProperty("geology",Math.min(1,stone/49.0));f.addProperty("submerged",submerged ? 1 : 0);
        f.addProperty("log",log ? PASSIVE : 0);f.addProperty("leaves",leaves ? PASSIVE : 0);f.addProperty("water",submerged ? 1 : water ? .8 : 0);
        return f;
    }
    /** Shared hit classification for recognition and attended evidence; never queries the world. */
    public static boolean supports(JsonObject hit,String feature) {
        String name=hit.has("block")?hit.get("block").getAsString():"";
        return switch(feature) {
            case "log" -> name.endsWith("_log")||name.endsWith("_wood")||name.endsWith("_stem")||name.endsWith("_hyphae");
            case "leaves" -> name.endsWith("_leaves");
            case "water" -> hit.has("fluid")&&hit.get("fluid").getAsString().contains("water");
            default -> false;
        };
    }
    private static String key(JsonObject p) { return p.get("x")+","+p.get("y")+","+p.get("z"); }
}
