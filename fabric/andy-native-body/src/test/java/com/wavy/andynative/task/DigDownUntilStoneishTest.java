package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class DigDownUntilStoneishTest {
    private static final BlockPos FEET = new BlockPos(4, 70, 8);
    private static final DigDownUntilStoneish.Cell AIR = cell("air", false, false, true);

    @Test void startingAirborneWaitsThenDigsFromTheActualLandingColumn() {
        var port = new Fake();
        var skill = new DigDownUntilStoneish(16);
        skill.start(FEET, 0);
        port.grounded = false;
        port.feet = FEET.east().down();
        skill.tick(port, 1);
        assertEquals(DigDownUntilStoneish.Outcome.RUNNING, skill.outcome());
        assertEquals("waiting_for_initial_landing", skill.detail());
        assertTrue(port.reads.isEmpty());
        assertNull(port.attacked);
        assertTrue(port.released);

        port.grounded = true;
        port.blocks.put(port.feet.down(), cell("dirt", false, true, true));
        skill.tick(port, 2);
        assertEquals(DigDownUntilStoneish.Phase.BREAK, skill.phase());
        assertEquals(port.feet, port.initialLanding);
        assertEquals(port.feet.down(), port.attacked);
    }

    @Test void alignsBeforeAnySupportAttackAndFinishesTheMotorBeforeDigging() {
        Fake port = firstHole();
        port.aligned = false;
        var skill = new DigDownUntilStoneish(16);
        skill.start(FEET, 0);
        skill.tick(port, 1);
        assertEquals(DigDownUntilStoneish.Phase.ALIGN, skill.phase());
        assertEquals(1, port.alignCalls);
        assertTrue(port.reads.isEmpty());
        assertNull(port.attacked);
        port.aligned = true; // loose check passes before align() finishes
        skill.tick(port, 2);
        assertEquals(DigDownUntilStoneish.Phase.ALIGN, skill.phase());
        assertNull(port.attacked);
        port.alignmentCompleted = true;
        skill.tick(port, 3);
        assertEquals(DigDownUntilStoneish.Phase.BREAK, skill.phase());
        assertEquals(FEET.down(), port.attacked);
        assertEquals(0, skill.depth());
    }

    @Test void alignmentIsBoundedAndSafetyTimeDoesNotConsumeItsDeadline() {
        Fake port = firstHole();
        port.aligned = false;
        var skill = new DigDownUntilStoneish(16);
        skill.start(FEET, 0);
        skill.tick(port, 1);
        skill.pauseForSafety(10_000_000_000L);
        skill.tick(port, 10_000_000_002L);
        assertEquals(DigDownUntilStoneish.Outcome.RUNNING, skill.outcome());
        skill.tick(port, 14_000_000_001L);
        assertEquals("initial_alignment_timeout", skill.detail());
        assertEquals(DigDownUntilStoneish.Outcome.BLOCKED, skill.outcome());
        assertNull(port.attacked);
        assertTrue(port.released);
    }

    @Test void digsCurrentSupportWithoutReadingTheHiddenNextLayer() {
        Fake port = new Fake();
        port.blocks.put(FEET.down(), cell("dirt", false, true, true));
        var skill = new DigDownUntilStoneish(16);
        skill.start(FEET, 0);
        skill.tick(port, 1);
        assertEquals(List.of(FEET.down()), port.reads);
        assertEquals(FEET.down(), port.attacked);
        assertEquals(DigDownUntilStoneish.Phase.BREAK, skill.phase());
        assertEquals(0, port.alignCalls, "already aligned: skip align() entirely");
    }

    @Test void progressesThroughThreeLayersThenHandsOffBeforeMiningStone() {
        Fake port = new Fake();
        for (int i = 1; i <= 3; i++) port.blocks.put(FEET.down(i), cell("dirt", false, true, true));
        port.blocks.put(FEET.down(4), cell("stone", false, true, true));
        var skill = new DigDownUntilStoneish(3);
        skill.start(FEET, 0);
        for (int i = 0; i < 3; i++) {
            skill.tick(port, i * 10 + 1);
            BlockPos removed = port.attacked;
            port.blocks.remove(removed);
            skill.tick(port, i * 10 + 2);
            assertEquals(DigDownUntilStoneish.Phase.SETTLE, skill.phase());
            skill.tick(port, i * 10 + 3); // stale on-ground at the old height
            assertEquals(DigDownUntilStoneish.Phase.SETTLE, skill.phase());
            port.feet = removed;
            skill.tick(port, i * 10 + 4);
        }
        skill.tick(port, 40);
        assertEquals(DigDownUntilStoneish.Outcome.FOUND_STONE, skill.outcome());
        assertEquals(3, skill.depth());
        assertNotEquals(FEET.down(4), port.attacked);
        assertTrue(port.released);
    }

    @Test void alreadyStandingOnStoneishCompletesWithoutDigging() {
        for (String block : List.of("stone", "deepslate", "andesite", "granite", "diorite", "tuff", "calcite")) {
            Fake port = new Fake();
            port.blocks.put(FEET.down(), cell(block, false, true, true));
            var skill = new DigDownUntilStoneish(16);
            skill.start(FEET, 0);
            skill.tick(port, 1);
            assertEquals(DigDownUntilStoneish.Outcome.FOUND_STONE, skill.outcome());
            assertNull(port.attacked);
        }
    }

    @Test void newlyExposedFluidOrOpenDropStopsBeforeAnyFurtherAttack() {
        for (var hazard : List.of(AIR, cell("water", true, false, true), cell("lava", true, false, true))) {
            Fake port = new Fake();
            port.blocks.put(FEET.down(), cell("dirt", false, true, true));
            port.blocks.put(FEET.down(2), hazard);
            var skill = new DigDownUntilStoneish(16);
            skill.start(FEET, 0);
            skill.tick(port, 1);
            assertEquals(1, port.reads.size());
            port.blocks.remove(FEET.down());
            skill.tick(port, 2);
            assertEquals(DigDownUntilStoneish.Outcome.UNSAFE, skill.outcome());
            assertTrue(port.released);
        }
    }

    @Test void depthLimitAndBlockedMaterialAreExplicitTerminalOutcomes() {
        Fake port = new Fake();
        port.blocks.put(FEET.down(), cell("dirt", false, true, true));
        port.blocks.put(FEET.down(2), cell("dirt", false, true, true));
        var skill = new DigDownUntilStoneish(1);
        skill.start(FEET, 0);
        skill.tick(port, 1);
        port.blocks.remove(FEET.down());
        skill.tick(port, 2);
        port.feet = FEET.down();
        skill.tick(port, 3);
        skill.tick(port, 4);
        assertEquals(DigDownUntilStoneish.Outcome.MAX_DEPTH, skill.outcome());
        assertEquals(DigDownUntilStoneish.Outcome.BLOCKED,
            DigDownUntilStoneish.classify(cell("bedrock", false, true, false)));
        assertEquals(DigDownUntilStoneish.Outcome.BLOCKED,
            DigDownUntilStoneish.classify(cell("oak_log", false, true, true)));
    }

    private static DigDownUntilStoneish.Cell cell(String name, boolean fluid, boolean solid, boolean breakable) {
        return new DigDownUntilStoneish.Cell(name, fluid, solid, breakable);
    }

    @Test void clearsVisiblePlantsThenResumesTheSameSupportWithoutCountingAnotherLayer() {
        for (String plant : List.of("short_grass", "tall_grass", "fern", "large_fern",
                "dead_bush", "vine", "glow_lichen")) {
            Fake port = new Fake();
            BlockPos support = FEET.down();
            port.blocks.put(support, cell("dirt", false, true, true));
            var skill = new DigDownUntilStoneish(16);
            skill.start(FEET, 0);
            skill.tick(port, 1);
            assertTrue(DigDownUntilStoneish.canAttackDownHit(skill.target(), FEET,
                cell("minecraft:" + plant, false, false, true)));
            assertTrue(DigDownUntilStoneish.canAttackDownHit(skill.target(), FEET.up(),
                cell(plant, false, false, true)));
            // After the plant disappears, the ray hits the original support.
            skill.tick(port, 2);
            assertTrue(DigDownUntilStoneish.canAttackDownHit(skill.target(), support,
                port.blocks.get(support)));
            assertEquals(support, skill.target());
            assertEquals(0, skill.depth());
            assertEquals(DigDownUntilStoneish.Phase.BREAK, skill.phase());
            skill.tick(port, 30_000_000_002L);
            assertEquals(DigDownUntilStoneish.Outcome.BLOCKED, skill.outcome());
            assertEquals("step_timeout_break", skill.detail());
        }
    }

    @Test void doesNotClearOtherColumnsFluidsSolidBlocksOrUnlistedObstructions() {
        BlockPos support = FEET.down();
        var grass = cell("short_grass", false, false, true);
        for (BlockPos hit : List.of(FEET.east(), FEET.up(2), support.down())) {
            assertFalse(DigDownUntilStoneish.canAttackDownHit(support, hit, grass));
        }
        for (var obstruction : List.of(AIR, cell("water", true, false, true),
                cell("crafting_table", false, true, true), cell("oak_log", false, true, true),
                cell("wheat", false, false, true), cell("short_grass", true, false, true),
                cell("short_grass", false, true, true), cell("short_grass", false, false, false))) {
            assertFalse(DigDownUntilStoneish.canAttackDownHit(support, FEET, obstruction));
        }
    }

    @Test void initialEdgeStallRecoversOnlyAfterGraceAndStopsWhenFalling() {
        Fake port = new Fake();
        port.edge = true;
        for (int i = 1; i <= 3; i++) port.blocks.put(FEET.down(i), cell("dirt", false, true, true));
        var skill = new DigDownUntilStoneish(16);
        skill.start(FEET, 0);
        skill.tick(port, 1);
        assertEquals(0, port.fixes);
        port.blocks.remove(FEET.down());
        skill.tick(port, 2);
        skill.tick(port, 100_000_000L);
        assertEquals(0, port.fixes);
        skill.tick(port, 600_000_000L);
        assertEquals(1, port.fixes);
        assertEquals(FEET.down(), port.fixedHole);
        assertEquals(1, skill.depth());
        port.grounded = false;
        skill.tick(port, 700_000_000L);
        assertTrue(port.released);
        assertEquals(1, port.fixes);
        port.feet = FEET.down();
        port.grounded = true;
        skill.tick(port, 800_000_000L);
        skill.tick(port, 900_000_000L);
        port.blocks.remove(FEET.down(2));
        skill.tick(port, 1_000_000_000L);
        skill.tick(port, 2_000_000_000L);
        assertEquals(2, skill.depth());
        assertEquals(1, port.fixes, "Never recenter subsequent digs, even at an edge");
    }

    @Test void centeredInitialFallDoesNotActivateRecovery() {
        Fake port = firstHole();
        var skill = removedFirstSupport(port);
        skill.tick(port, 600_000_000L);
        assertEquals(0, port.fixes);
    }

    @Test void initialRecoveryIsBoundedAndRechecksSafety() {
        Fake port = firstHole();
        port.edge = true;
        var skill = removedFirstSupport(port);
        skill.tick(port, 600_000_000L);
        skill.tick(port, 4_600_000_000L);
        assertEquals("initial_fall_recenter_timeout", skill.detail());
        assertTrue(port.released);
        for (var changed : List.of(AIR, cell("water", true, false, true))) {
            port = firstHole();
            port.edge = true;
            skill = removedFirstSupport(port);
            port.blocks.put(FEET.down(2), changed);
            skill.tick(port, 600_000_000L);
            assertEquals(DigDownUntilStoneish.Outcome.UNSAFE, skill.outcome());
            assertEquals(0, port.fixes);
        }
        port = firstHole();
        port.edge = true;
        skill = removedFirstSupport(port);
        port.blocks.put(FEET.down(), cell("dirt", false, true, true));
        skill.tick(port, 600_000_000L);
        assertEquals("initial_fall_hole_changed", skill.detail());
        assertEquals(0, port.fixes);
    }

    private static Fake firstHole() {
        Fake port = new Fake();
        port.blocks.put(FEET.down(), cell("dirt", false, true, true));
        port.blocks.put(FEET.down(2), cell("stone", false, true, true));
        return port;
    }

    private static DigDownUntilStoneish removedFirstSupport(Fake port) {
        var skill = new DigDownUntilStoneish(16);
        skill.start(FEET, 0);
        skill.tick(port, 1);
        port.blocks.remove(FEET.down());
        skill.tick(port, 2);
        return skill;
    }

    private static final class Fake implements DigDownUntilStoneish.Port {
        BlockPos feet = FEET;
        BlockPos initialLanding;
        BlockPos attacked;
        boolean released;
        boolean edge;
        boolean grounded = true;
        boolean aligned = true, alignmentCompleted;
        int alignCalls;
        int fixes;
        BlockPos fixedHole;
        final Map<BlockPos, DigDownUntilStoneish.Cell> blocks = new HashMap<>();
        final List<BlockPos> reads = new ArrayList<>();
        public BlockPos feet() { return feet; }
        public boolean grounded() { return grounded; }
        public void recordInitialLanding(BlockPos feet) { initialLanding = feet; }
        public boolean isAligned(BlockPos column) { return aligned; }
        public boolean align(BlockPos column) {
            assertEquals(FEET, column);
            alignCalls++;
            return alignmentCompleted;
        }
        public boolean overlapsColumnEdge(BlockPos column) { return edge; }
        public void fixInitialFall(BlockPos hole) { fixes++; fixedHole = hole; released = false; }
        public boolean immersed() { return false; }
        public DigDownUntilStoneish.Cell observe(BlockPos position) {
            reads.add(position);
            return blocks.getOrDefault(position, AIR);
        }
        public void attackDown(BlockPos target) { attacked = target; released = false; }
        public void release() { released = true; }
    }
}
