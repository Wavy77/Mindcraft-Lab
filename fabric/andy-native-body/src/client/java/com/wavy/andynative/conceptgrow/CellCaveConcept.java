package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import java.util.Collection;
import net.minecraft.util.math.Vec3d;

/** Local natural roof above an observed floor supplies cavity evidence; leaves/trunks do not. */
final class CellCaveConcept {
    static double evaluate(double observedCave){return observedCave;}
    static double regional(Collection<JsonObject> blocks,Vec3d feet) {
        double evidence=0;
        for(var hit:blocks) {
            String name=hit.has("block")?hit.get("block").getAsString():"";
            boolean stone=hit.has("geological")&&hit.get("geological").getAsBoolean();
            boolean natural=stone||name.endsWith(":dirt")||name.endsWith(":grass_block")||name.endsWith(":rooted_dirt");
            if(!natural||!hit.has("collision_boxes"))continue;
            for(var raw:hit.getAsJsonArray("collision_boxes")) {
                var b=raw.getAsJsonObject();double ceiling=b.get("min_y").getAsDouble()-feet.y;
                if(ceiling>=1.8&&ceiling<=8&&feet.x>=b.get("min_x").getAsDouble()&&feet.x<=b.get("max_x").getAsDouble()
                    &&feet.z>=b.get("min_z").getAsDouble()&&feet.z<=b.get("max_z").getAsDouble())evidence=Math.max(evidence,stone?.85:.65);
            }
        }
        return evidence;
    }
    private CellCaveConcept() {}
}
