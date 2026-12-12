package com.wavy.andynative.diffuser;

import com.wavy.andynative.planner.BlockSupportChecks;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import net.minecraft.block.BlockState;
import net.minecraft.block.FallingBlock;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.ClientPlayerEntity;
import net.minecraft.client.world.ClientWorld;
import net.minecraft.entity.EntityPose;
import net.minecraft.entity.attribute.EntityAttributes;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.shape.VoxelShapes;

final class MinecraftGhostTerrain implements GhostPhysics.Terrain {
    private static final Set<String> HAZARDS = Set.of("fire", "soul_fire", "cactus", "magma_block",
        "campfire", "soul_campfire", "sweet_berry_bush", "powder_snow", "nether_portal",
        "end_portal", "end_gateway", "cobweb", "honey_block", "slime_block",
        "pointed_dripstone", "scaffolding", "ladder", "vine", "twisting_vines", "weeping_vines");
    private static final GhostPhysics.Cell UNAVAILABLE = new GhostPhysics.Cell(
        VoxelShapes.empty(), .6, 1, 1, false, -1, false);

    private record Observation(BlockState state, GhostPhysics.Cell cell) {}
    private final ClientWorld world;
    private final ClientPlayerEntity player;
    private final Set<BlockPos> protectedBlocks;
    private final boolean allowDigging, allowPlacement;
    private final Map<BlockPos, Observation> observed = new HashMap<>();
    private final Map<BlockState, Double> toolSpeeds = new HashMap<>();

    MinecraftGhostTerrain(ClientWorld world, ClientPlayerEntity player) {
        this(world, player, Set.of(), true, true);
    }

    MinecraftGhostTerrain(ClientWorld world, ClientPlayerEntity player, Set<BlockPos> protectedBlocks,
        boolean allowDigging, boolean allowPlacement) {
        this.world = world;
        this.player = player;
        this.protectedBlocks = Set.copyOf(protectedBlocks);
        this.allowDigging = allowDigging;
        this.allowPlacement = allowPlacement;
    }

    static boolean supportedPose(ClientPlayerEntity player) {
        return player.isAlive() && player.getPose() == EntityPose.STANDING && !player.hasVehicle()
            && !player.isInLava() && !player.isClimbing()
            && !player.getAbilities().flying && !player.hasNoGravity() && !player.isSpectator();
    }

    static GhostPhysics.Body body(ClientPlayerEntity player) {
        return new GhostPhysics.Body(player.getWidth(), player.getHeight(), player.getEyeY() - player.getY(),
            player.getAttributeValue(EntityAttributes.MOVEMENT_SPEED) / (player.isSprinting() ? 1.3 : 1),
            player.getAttributeValue(EntityAttributes.JUMP_STRENGTH),
            player.getAttributeValue(EntityAttributes.GRAVITY), player.getStepHeight());
    }

    static int scaffold(MinecraftClient client) {
        int count = 0;
        for (int slot = 0; slot < 36; slot++) {
            var stack = client.player.getInventory().getStack(slot);
            if (BlockSupportChecks.isDiffuserScaffold(client, stack))
                count += stack.getCount();
        }
        return count;
    }

    @Override
    public GhostPhysics.Cell cell(BlockPos pos) {
        return observed.computeIfAbsent(pos.toImmutable(), this::observe).cell();
    }

    private BlockState state(BlockPos pos) {
        return world.isInBuildLimit(pos) && world.isChunkLoaded(pos.getX() >> 4, pos.getZ() >> 4)
            && world.getWorldBorder().contains(pos) ? world.getBlockState(pos) : null;
    }

    private Observation observe(BlockPos pos) {
        BlockState state = state(pos);
        if (state == null) return new Observation(null, UNAVAILABLE);
        var block = state.getBlock();
        String id = Registries.BLOCK.getId(block).getPath();
        boolean water = state.getFluidState().isIn(net.minecraft.registry.tag.FluidTags.WATER)
            && state.getFluidState().isStill() && state.getCollisionShape(world, pos).isEmpty();
        boolean safe = (water || state.getFluidState().isEmpty()) && !HAZARDS.contains(id) && !state.isIn(BlockTags.CLIMBABLE);
        int breakTicks = -1;
        var shape = state.getCollisionShape(world, pos);
        if (allowDigging && safe && !protectedBlocks.contains(pos) && !shape.isEmpty() && !state.hasBlockEntity() && !(block instanceof FallingBlock)
            && !(world.getBlockState(pos.up()).getBlock() instanceof FallingBlock) && canClearDry(pos)) {
            double speed = toolSpeeds.computeIfAbsent(state, this::toolSpeed);
            float hardness = state.getHardness(world, pos);
            if (speed > 0 && hardness >= 0) breakTicks = Math.max(1, (int) Math.ceil(30 * hardness / speed));
        }
        return new Observation(state, new GhostPhysics.Cell(shape, block.getSlipperiness(),
            block.getJumpVelocityMultiplier(), block.getVelocityMultiplier(), safe, breakTicks, allowPlacement && !protectedBlocks.contains(pos) && state.isReplaceable(), water, id.equals("dirt")
                || id.equals("grass_block") && player.getMainHandStack().isEmpty()));
    }

    private double toolSpeed(BlockState block) {
        double best = block.isToolRequired() ? 0 : 1;
        for (int slot = 0; slot < 36; slot++) {
            var stack = player.getInventory().getStack(slot);
            if (!stack.isEmpty() && (!block.isToolRequired() || stack.isSuitableFor(block)))
                best = Math.max(best, stack.getMiningSpeedMultiplier(block));
        }
        return best;
    }

    private boolean canClearDry(BlockPos pos) {
        for (Direction direction : Direction.values()) {
            var neighbor = state(pos.offset(direction));
            if (neighbor == null || !neighbor.getFluidState().isEmpty()) return false;
        }
        return true;
    }

    Iterator<BlockPos> fingerprint() { return java.util.List.copyOf(observed.keySet()).iterator(); }

    boolean unchanged(BlockPos pos) {
        var prior = observed.get(pos);
        return prior.state() == state(pos) && (prior.cell().breakTicks() <= 0
            || canClearDry(pos) && !(world.getBlockState(pos.up()).getBlock() instanceof FallingBlock));
    }
}
