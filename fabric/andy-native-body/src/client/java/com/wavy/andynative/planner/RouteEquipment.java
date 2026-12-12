package com.wavy.andynative.planner;

import com.wavy.andynative.control.NativeInventoryAutomation;
import net.minecraft.client.MinecraftClient;
import net.minecraft.block.BlockState;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.util.math.BlockPos;

/** Equipment choice and hotbar acquisition, shared by route motors; owns no path search. */
public final class RouteEquipment {
    private final ScaffoldMaterialService scaffoldMaterials;
    private final NativeInventoryAutomation inventory;
    public RouteEquipment(ScaffoldMaterialService materials, NativeInventoryAutomation inventory) {
        this.scaffoldMaterials = materials; this.inventory = inventory;
    }
    public NativeInventoryAutomation.Outcome equip(MinecraftClient client, String item) {
        return inventory.ensureHotbar(client, item);
    }
    public String placementItem(MinecraftClient client, BlockPos support) {
        return placementItem(client, support, false);
    }

    String placementItem(MinecraftClient client, BlockPos support, boolean diffuserRoute) {
        // Keep the choice until its initial allowance is spent. New inventory
        // does not trigger repeated scoring. An invalid falling support must reselect.
        var choice = scaffoldMaterials.selectForPlacement(
            client,
            BlockSupportChecks.isSafeSolidSupport(client, support.down()),
            nearHeat(client, support), diffuserRoute
        );
        return choice == null ? "" : choice.item();
    }

    public static boolean nearHeat(MinecraftClient client, BlockPos pos) {
        for (BlockPos nearby : BlockPos.iterate(pos.add(-2, -1, -2), pos.add(2, 1, 2))) {
            BlockState state = client.world.getBlockState(nearby);
            if (state.getFluidState().isIn(FluidTags.LAVA) || blockId(state).contains("fire")) return true;
        }
        return false;
    }


    public static String bestToolItem(MinecraftClient client, BlockState state) {
        float bestSpeed = 1.0F;
        String best = "";
        for (int slot = 0; slot < 36; slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty()) continue;
            if (state.isToolRequired() && !stack.isSuitableFor(state)) continue;
            float speed = stack.getMiningSpeedMultiplier(state);
            if (speed > bestSpeed) {
                bestSpeed = speed;
                best = Registries.ITEM.getId(stack.getItem()).getPath();
            }
        }
        return best;
    }

    private static String blockId(BlockState state) { return Registries.BLOCK.getId(state.getBlock()).getPath(); }
}
