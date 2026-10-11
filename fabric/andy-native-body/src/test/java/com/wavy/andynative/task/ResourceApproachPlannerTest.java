package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.wavy.andynative.planner.PrimitivePathPlanner;
import java.util.List;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class ResourceApproachPlannerTest {
    @Test
    void surfaceRunRanksBeforeNearbyDeepExcavation() {
        BlockPos start = new BlockPos(966, 71, 1220);
        var deep = ResourceApproachPlanner.upperEntry(
            "deep", start, new BlockPos(976, 50, 1224),
            new BlockPos(976, 71, 1224), "deep-water");
        var ocean = ResourceApproachPlanner.direct(
            "ocean", start, new BlockPos(1026, 62, 1220),
            new BlockPos(1026, 71, 1220), "ocean-water");

        var ranked = ResourceApproachPlanner.rank(List.of(deep, ocean), 2);

        assertEquals("ocean", ranked.getFirst().key());
        assertTrue(deep.estimatedCostTenths() > ocean.estimatedCostTenths());
        assertEquals(PrimitivePathPlanner.Skill.DIG_DOWN, deep.localSkill());
    }

    @Test
    void localMacroClassifiesStairAndSideGeometry() {
        BlockPos start = new BlockPos(0, 70, 0);

        assertEquals(PrimitivePathPlanner.Skill.DIG_STAIR_DOWN,
            ResourceApproachPlanner.localMacro(start, new BlockPos(3, 65, 0)).skill());
        assertEquals(PrimitivePathPlanner.Skill.DIG_45_SIDE,
            ResourceApproachPlanner.localMacro(start, new BlockPos(3, 70, 3)).skill());
        assertEquals(PrimitivePathPlanner.Skill.DIG_SIDE,
            ResourceApproachPlanner.localMacro(start, new BlockPos(3, 70, 0)).skill());
    }
}
