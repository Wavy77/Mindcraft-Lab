package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class RecordedPoseSupportTest {
    static final BlockPos STONE = new BlockPos(1048, 72, 960), LAVA = STONE.east();
    static final class Field implements RecordedPoseSupport.Field {
        final Map<BlockPos,List<Box>> boxes = new HashMap<>();
        final Set<BlockPos> fluids = new HashSet<>(), unknown = new HashSet<>();
        void solid(BlockPos p) { boxes.put(p, List.of(new Box(p))); }
        public boolean known(BlockPos p) { return !unknown.contains(p); }
        public boolean fluid(BlockPos p) { return fluids.contains(p); }
        public List<Box> collision(BlockPos p) { return boxes.getOrDefault(p, List.of()); }
    }
    @Test void bothRealFirstPlacementPosesResolveStoneDespiteCenterOverLava() {
        var world = new Field(); world.solid(STONE); world.fluids.add(LAVA);
        for (Vec3d pose : List.of(new Vec3d(1049.2981335523582, 73, 960.5773699473864),
            new Vec3d(1049.259306562894, 73, 960.6857439182987))) {
            assertEquals(LAVA, BlockPos.ofFloored(pose.x, pose.y - .01, pose.z));
            assertEquals(STONE, RecordedPoseSupport.resolve(world, pose, LAVA).orElseThrow());
            assertEquals(STONE, RecordedPoseSupport.resolve(world, pose, null).orElseThrow());
        }
    }
    @Test void noCollisionSupportMeansRejectionEvenForAnExplicitHint() {
        var world = new Field(); world.fluids.add(LAVA);
        assertTrue(RecordedPoseSupport.resolve(world, new Vec3d(1049.5, 73, 960.5), LAVA).isEmpty());
        world.solid(STONE);
        assertTrue(RecordedPoseSupport.resolve(world, new Vec3d(1049.301, 73, 960.5), STONE).isEmpty());
    }
    @Test void resolvesTheOriginalNegativeCoordinateRecordingByItsActualFootprint() {
        var world = new Field(); BlockPos ledge = new BlockPos(-404, 63, 224), fluid = ledge.west();
        world.solid(ledge); world.fluids.add(fluid);
        Vec3d pose = new Vec3d(-404.2981335523581, 64, 224.42263005261358);
        assertEquals(ledge, RecordedPoseSupport.resolve(world, pose, fluid).orElseThrow());
    }
    @Test void checksCollisionTopAndFootprintRatherThanJustTheBlocksIdentity() {
        var world = new Field(); Vec3d pose = new Vec3d(1049.298, 73, 960.5);
        world.boxes.put(STONE, List.of(new Box(1048, 72, 960, 1048.5, 73, 961)));
        assertTrue(RecordedPoseSupport.resolve(world, pose, STONE).isEmpty());
        world.boxes.put(STONE, List.of(new Box(1048, 72, 960, 1049, 72.5, 961)));
        assertTrue(RecordedPoseSupport.resolve(world, pose, STONE).isEmpty());
        world.solid(STONE); world.unknown.add(STONE);
        assertTrue(RecordedPoseSupport.resolve(world, pose, STONE).isEmpty());
    }
    @Test void preservesMeasuredSupportWhenTwoSolidBlocksOverlapTheFootprint() {
        var world = new Field(); world.solid(STONE); world.solid(LAVA);
        var pose = new Vec3d(1049.1, 73, 960.5);
        assertEquals(STONE, RecordedPoseSupport.resolve(world, pose, STONE).orElseThrow());
        assertEquals(LAVA, RecordedPoseSupport.resolve(world, pose, null).orElseThrow());
    }
}
