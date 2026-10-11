package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.planner.VoxelRoutePlanner;
import java.util.List;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class MiningApproachChoiceTest {
    private static final BlockPos ORE = new BlockPos(190, 61, 81);

    @Test void pricedUpperEntryWinsWhenTheDirectTunnelWouldExhaustTools() {
        BlockPos entry = new BlockPos(190, 66, 81);
        var access = new PlannerPort.PatchAccess(entry, route(entry, 30.0));
        var upper = MiningApproachChoice.upperEntry("upper", ORE, access, 80, 2);
        var tunnel = MiningApproachChoice.tunnel("direct", ORE,
            new PlannerPort.TunnelEstimate(700.0, 108, 54), 80, 2);

        assertTrue(upper.isPresent());
        assertTrue(tunnel.isEmpty());
        assertEquals(MiningApproachChoice.Kind.UPPER_ENTRY,
            MiningApproachChoice.cheapest(List.of(upper.orElseThrow())).orElseThrow().kind());
        assertEquals(12, upper.orElseThrow().predictedBreaks());
        assertEquals(16, upper.orElseThrow().breakBudget());
    }

    @Test void routeCostCanSelectTunnelWhenItIsActuallyCheaper() {
        var upper = MiningApproachChoice.upperEntry("upper", ORE,
            new PlannerPort.PatchAccess(new BlockPos(190, 66, 81),
                route(new BlockPos(190, 66, 81), 200.0)), 100, 2).orElseThrow();
        var tunnel = MiningApproachChoice.tunnel("direct", ORE,
            new PlannerPort.TunnelEstimate(35.0, 4, 8), 100, 2).orElseThrow();

        assertEquals(MiningApproachChoice.Kind.TUNNEL,
            MiningApproachChoice.cheapest(List.of(upper, tunnel)).orElseThrow().kind());
    }

    @Test void predictedBreaksNeedDurabilityForTheOreAndReserve() {
        var access = new PlannerPort.PatchAccess(new BlockPos(190, 66, 81),
            route(new BlockPos(190, 66, 81), 20.0));
        assertTrue(MiningApproachChoice.upperEntry("upper", ORE, access, 17, 2).isEmpty());
        assertTrue(MiningApproachChoice.tunnel("direct", ORE,
            new PlannerPort.TunnelEstimate(35.0, 4, 8), 9, 2).isEmpty());
    }

    private static VoxelRoutePlanner.Result route(BlockPos goal, double cost) {
        return new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND,
            List.of(new VoxelRoutePlanner.RouteStep(goal, VoxelRoutePlanner.Move.START,
                List.of(), List.of())), 1, cost, "test");
    }
}
