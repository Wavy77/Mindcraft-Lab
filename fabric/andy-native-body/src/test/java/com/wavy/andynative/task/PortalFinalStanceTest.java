package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.*;
import com.wavy.andynative.planner.*;
import java.util.Set;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;

final class PortalFinalStanceTest {
    @Test void selectedPinSupportIsHandedDirectlyToPlannerWithoutAnyStagingQuery() {
        BlockPos support=new BlockPos(1048,72,959); Set<BlockPos> lava=Set.of(support.east());
        class Planner implements PlannerPort {
            QuantizedStanceGoal goal; int calls;
            public void goTo(Vec3d p,MotorSource source,double radius) { fail("must preserve full stance contract"); }
            public void goToStancePreserving(QuantizedStanceGoal g,MotorSource source,Set<BlockPos> preserved) {
                goal=g; calls++; assertEquals(lava,preserved); assertEquals(MotorSource.AUTONOMOUS,source);
            }
            public void cancel(String why) {}
            public void tick(MinecraftClient client,MotorIntentBus bus,long now) {}
            public JsonObject status() { return new JsonObject(); }
            public RouteProbe probe(MinecraftClient client,Vec3d goal) {
                return fail("must not price an intermediate approach");
            }
        }
        var planner=new Planner(); NativePortalSupportTask.routeSelectedStance(planner,support,lava);
        assertEquals(1,planner.calls); assertEquals(support,planner.goal.requiredSupport());
        assertEquals(support.up(),planner.goal.feet()); assertTrue(planner.goal.forbidSprintJump());
    }
}
