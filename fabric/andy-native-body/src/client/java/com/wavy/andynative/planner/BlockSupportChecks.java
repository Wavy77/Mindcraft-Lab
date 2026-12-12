package com.wavy.andynative.planner;

import java.util.Set;
import net.minecraft.block.BlockState;
import net.minecraft.block.FallingBlock;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.BlockItem;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.util.math.BlockPos;

/** One authoritative classification for standing support and scaffold blocks. */
public final class BlockSupportChecks {
    private static final Set<String> HAZARDS = Set.of(
        "fire", "soul_fire", "cactus", "sweet_berry_bush", "powder_snow",
        "magma_block", "campfire", "soul_campfire"
    );

    public record Properties(
        boolean solidSupport,
        boolean gravityAffected,
        boolean flammable,
        boolean hazardous
    ) {
        public boolean satisfies(ScaffoldRequirement requirement) {
            return (!requirement.requireSolidSupport() || solidSupport)
                && (requirement.allowGravity() || !gravityAffected)
                && (requirement.allowFlammable() || !flammable)
                && !hazardous;
        }
    }

    public static Properties classify(MinecraftClient client, BlockPos position) {
        return classify(client, position, client.world.getBlockState(position));
    }

    public static Properties classify(
        MinecraftClient client,
        BlockPos position,
        BlockState state
    ) {
        String id = Registries.BLOCK.getId(state.getBlock()).getPath();
        boolean hazardous = HAZARDS.contains(id);
        boolean solidSupport = state.getFluidState().isEmpty()
            && !hazardous
            && !state.getCollisionShape(client.world, position).isEmpty();
        return new Properties(
            solidSupport,
            state.getBlock() instanceof FallingBlock,
            state.isBurnable(),
            hazardous
        );
    }

    public static boolean isSafeSolidSupport(MinecraftClient client, BlockPos position) {
        return classify(client, position).solidSupport();
    }

    public static boolean isDiffuserScaffold(MinecraftClient client, ItemStack stack) {
        if (!(stack.getItem() instanceof BlockItem item) || stack.isEmpty()) return false;
        var state = item.getBlock().getDefaultState();
        var pos = client.player.getBlockPos();
        var properties = classify(client, pos, state);
        var block = item.getBlock();
        return properties.solidSupport() && !properties.gravityAffected() && !state.hasBlockEntity()
            && state.isFullCube(client.world, pos) && block.getSlipperiness() == .6f
            && block.getJumpVelocityMultiplier() == 1 && block.getVelocityMultiplier() == 1;
    }

    public static boolean satisfies(
        MinecraftClient client,
        BlockPos position,
        ScaffoldRequirement requirement
    ) {
        return classify(client, position).satisfies(requirement);
    }

    private BlockSupportChecks() {}
}
