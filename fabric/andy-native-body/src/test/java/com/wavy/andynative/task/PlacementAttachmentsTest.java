package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import org.junit.jupiter.api.Test;

final class PlacementAttachmentsTest {
    @Test void missingRecordedFloorUsesAnotherFaceWithoutChangingPortalDestination() {
        BlockPos target = new BlockPos(997, 59, 1293);
        var recorded = new PlacementAttachments.Attachment(target.down(), Direction.UP);
        var available = Set.of(target.north());
        var candidates = PlacementAttachments.candidates(target, recorded, available::contains);
        assertEquals(1, candidates.size());
        assertEquals(Direction.SOUTH, candidates.getFirst().face());
        assertEquals(target, candidates.getFirst().destination());
    }

    @Test void validRecordedAttachmentRemainsFirstAmongAlternatives() {
        BlockPos target = new BlockPos(4, 64, 2);
        var preferred = new PlacementAttachments.Attachment(target.west(), Direction.EAST);
        var candidates = PlacementAttachments.candidates(target, preferred, ignored -> true);
        assertEquals(6, candidates.size());
        assertEquals(preferred, candidates.getFirst());
        assertTrue(candidates.stream().allMatch(c -> c.destination().equals(target)));
    }

    @Test void missingFloorGetsOneSupportPlacementFromTheExistingLowerBlock() {
        BlockPos target = new BlockPos(0, 64, 0);
        var plan = PlacementAttachments.repair(target, null,
            p -> p.equals(target.down(2)), p -> p.equals(target.down()), 3);
        assertEquals(1, plan.size());
        assertEquals(target.down(), plan.getFirst().target());
        assertEquals(target.down(2), plan.getFirst().attachment().block());
        assertEquals(plan.getFirst().target(), plan.getFirst().attachment().destination());
    }

    @Test void shortSupportChainIsOrderedFromExistingTerrainTowardTheDestination() {
        BlockPos target = new BlockPos(0, 64, 0);
        Set<BlockPos> air = Set.of(target.west(), target.west(2), target.west(3));
        var plan = PlacementAttachments.repair(target, null,
            p -> p.equals(target.west(4)), air::contains, 3);
        assertEquals(List.of(target.west(3), target.west(2), target.west()),
            plan.stream().map(PlacementAttachments.SupportPlacement::target).toList());
        assertTrue(plan.stream().allMatch(p -> p.target().equals(p.attachment().destination())));
        assertTrue(PlacementAttachments.repair(target, null,
            p -> p.equals(target.west(4)), air::contains, 2).isEmpty());
    }

    @Test void protectedOrFluidCellsCannotBeUsedToCreateAnAttachment() {
        BlockPos target = new BlockPos(0, 64, 0);
        assertTrue(PlacementAttachments.repair(target, null,
            p -> p.equals(target.down(2)), ignored -> false, 3).isEmpty());
    }
}
