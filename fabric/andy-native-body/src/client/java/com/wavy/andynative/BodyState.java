package com.wavy.andynative;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorExecutor;
import com.wavy.andynative.control.BackgroundKeyInputGate;
import com.wavy.andynative.mixin.ClientPlayerInteractionManagerAccessor;
import com.wavy.andynative.mixin.MinecraftClientAccessor;
import java.util.Map;
import java.util.TreeMap;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.entity.EntityPose;
import net.minecraft.fluid.FluidState;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.EntityHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.RaycastContext;

public final class BodyState {
    private BodyState() {
    }

    static String sensoryPose(MinecraftClient client) {
        if (client.player == null || client.world == null) return null;
        return sensoryPose(client.player.getPose(), client.player.isCrawling());
    }

    static String sensoryPose(EntityPose pose, boolean crawling) {
        return switch (pose) {
            case STANDING -> "stand";
            case CROUCHING -> "sneak";
            case SWIMMING -> crawling ? "crawl" : null;
            default -> null;
        };
    }

    public static JsonObject snapshot(MinecraftClient client, MotorExecutor executor, long tick, int peers) {
        JsonObject state = new JsonObject();
        state.addProperty("schema", "andy_body_state_v1");
        state.addProperty("client_tick", tick);
        state.addProperty("monotonic_nanos", System.nanoTime());
        state.addProperty("ipc_peer_count", peers);
        state.addProperty("motor_source", executor.lastSource().name());
        state.add("motor", executor.lastSnapshot().toJson());
        state.add("client_keys", clientKeys(client));
        state.addProperty("window_focused", client.isWindowFocused());
        state.addProperty("cursor_locked", client.mouse.isCursorLocked());
        state.add("vanilla_input_gate", vanillaInputGate(client, executor));
        state.addProperty(
            "current_screen",
            client.currentScreen == null ? "none" : client.currentScreen.getClass().getSimpleName()
        );
        state.addProperty("connected_to_world", client.world != null && client.player != null);
        if (client.player == null) {
            return state;
        }

        state.addProperty("player_name", client.getSession().getUsername());
        state.addProperty("player_uuid", client.player.getUuidAsString());
        state.addProperty("x", client.player.getX());
        state.addProperty("y", client.player.getY());
        state.addProperty("z", client.player.getZ());
        state.addProperty("yaw", client.player.getYaw());
        state.addProperty("pitch", client.player.getPitch());
        Vec3d eye = client.player.getEyePos();
        state.addProperty("eye_x", eye.x);
        state.addProperty("eye_y", eye.y);
        state.addProperty("eye_z", eye.z);
        state.addProperty("velocity_x", client.player.getVelocity().x);
        state.addProperty("velocity_y", client.player.getVelocity().y);
        state.addProperty("velocity_z", client.player.getVelocity().z);
        state.addProperty("on_ground", client.player.isOnGround());
        state.addProperty("horizontal_collision", client.player.horizontalCollision);
        state.addProperty("vertical_collision", client.player.verticalCollision);
        state.addProperty("touching_water", client.player.isTouchingWater());
        state.addProperty("submerged_in_water", client.player.isSubmergedInWater());
        state.addProperty("swimming", client.player.isSwimming());
        state.addProperty("sprinting", client.player.isSprinting());
        state.addProperty("sneaking", client.player.isSneaking());
        state.addProperty("using_item", client.player.isUsingItem());
        state.addProperty("fall_distance", client.player.fallDistance);
        state.addProperty("air", client.player.getAir());
        state.addProperty("health", client.player.getHealth());
        state.addProperty("food", client.player.getHungerManager().getFoodLevel());
        state.addProperty("hotbar_slot", client.player.getInventory().getSelectedSlot());
        state.addProperty("dimension", client.world.getRegistryKey().getValue().toString());
        state.addProperty("world_time", client.world.getTime());
        PlayerListEntry playerEntry = client.player.networkHandler.getPlayerListEntry(client.player.getUuid());
        state.addProperty("latency_ms", playerEntry == null ? -1 : playerEntry.getLatency());
        state.add("hotbar", hotbar(client));
        state.add("inventory", inventory(client));
        state.add("inventory_counts", inventoryCounts(client));
        state.add("selected_item", item(client.player.getMainHandStack()));
        state.add("raycast", raycastSnapshot(client));
        state.add("visual_fluid_raycast", visualFluidRaycastSnapshot(client));
        state.add("client_interaction", clientInteraction(client));
        return state;
    }

    private static JsonArray hotbar(MinecraftClient client) {
        JsonArray result = new JsonArray();
        for (int slot = 0; slot < 9; slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            JsonObject item = new JsonObject();
            item.addProperty("slot", slot);
            item.addProperty("item", stack.isEmpty() ? "air" : Registries.ITEM.getId(stack.getItem()).toString());
            item.addProperty("count", stack.getCount());
            result.add(item);
        }
        return result;
    }

    /** Complete player inventory telemetry for cognition preflight. The hotbar
     * remains as a stable convenience field, while this list prevents P scans
     * from treating slots 9-35 as if they did not exist. */
    private static JsonArray inventory(MinecraftClient client) {
        JsonArray result = new JsonArray();
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty()) continue;
            JsonObject entry = item(stack);
            entry.addProperty("slot", slot);
            if (slot < 36 && client.world != null) entry.addProperty("fuel_ticks", client.world.getFuelRegistry().getFuelTicks(stack));
            result.add(entry);
        }
        return result;
    }

    private static JsonObject inventoryCounts(MinecraftClient client) {
        Map<String, Integer> counts = new TreeMap<>();
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty()) continue;
            String identifier = Registries.ITEM.getId(stack.getItem()).toString();
            counts.merge(identifier, stack.getCount(), Integer::sum);
        }
        JsonObject result = new JsonObject();
        counts.forEach(result::addProperty);
        return result;
    }

    private static JsonObject clientKeys(MinecraftClient client) {
        JsonObject keys = new JsonObject();
        keys.addProperty("forward", client.options.forwardKey.isPressed());
        keys.addProperty("backward", client.options.backKey.isPressed());
        keys.addProperty("left", client.options.leftKey.isPressed());
        keys.addProperty("right", client.options.rightKey.isPressed());
        keys.addProperty("jump", client.options.jumpKey.isPressed());
        keys.addProperty("sprint", client.options.sprintKey.isPressed());
        keys.addProperty("sneak", client.options.sneakKey.isPressed());
        keys.addProperty("attack", client.options.attackKey.isPressed());
        keys.addProperty("use", client.options.useKey.isPressed());
        return keys;
    }

    private static JsonObject vanillaInputGate(MinecraftClient client, MotorExecutor executor) {
        boolean physicalCursorLocked = client.mouse.isCursorLocked();
        boolean backgroundAttackOverride = !physicalCursorLocked && executor.lastSnapshot().attack();
        boolean backgroundUseOverride = !physicalCursorLocked && executor.lastSnapshot().use();
        JsonObject gate = new JsonObject();
        gate.addProperty("physical_cursor_locked", physicalCursorLocked);
        gate.addProperty("background_attack_override", backgroundAttackOverride);
        gate.addProperty("background_use_override", backgroundUseOverride);
        gate.addProperty(
            "effective_world_input_cursor_locked",
            BackgroundKeyInputGate.effectiveCursorLocked(
                physicalCursorLocked,
                backgroundAttackOverride || backgroundUseOverride
            )
        );
        return gate;
    }

    private static JsonObject item(ItemStack stack) {
        JsonObject item = new JsonObject();
        item.addProperty("item", stack.isEmpty() ? "air" : Registries.ITEM.getId(stack.getItem()).toString());
        item.addProperty("count", stack.getCount());
        item.addProperty("damage", stack.getDamage());
        item.addProperty("max_damage", stack.getMaxDamage());
        return item;
    }

    public static JsonObject raycastSnapshot(MinecraftClient client) {
        if (client.player == null || client.world == null) {
            JsonObject unavailable = new JsonObject();
            unavailable.addProperty("type", "unavailable");
            return unavailable;
        }
        return raycast(client, client.crosshairTarget, client.player.getEyePos());
    }

    /** Visual-fluid ray: unlike the ordinary block crosshair, this ray stops at
     * both flowing and source fluid surfaces. */
    public static JsonObject visualFluidRaycastSnapshot(MinecraftClient client) {
        if (client.player == null || client.world == null) {
            JsonObject unavailable = new JsonObject();
            unavailable.addProperty("type", "unavailable");
            return unavailable;
        }
        Vec3d eye = client.player.getEyePos();
        Vec3d end = eye.add(client.player.getRotationVec(1.0F).multiply(
            Math.max(1.0, client.player.getBlockInteractionRange())
        ));
        BlockHitResult hit = client.world.raycast(new RaycastContext(
            eye,
            end,
            RaycastContext.ShapeType.OUTLINE,
            RaycastContext.FluidHandling.ANY,
            client.player
        ));
        return raycast(client, hit, eye);
    }

    private static JsonObject raycast(MinecraftClient client, HitResult hit, Vec3d eye) {
        JsonObject result = new JsonObject();
        if (hit == null || hit.getType() == HitResult.Type.MISS) {
            result.addProperty("type", "miss");
            return result;
        }
        Vec3d hitPos = hit.getPos();
        result.addProperty("hit_x", hitPos.x);
        result.addProperty("hit_y", hitPos.y);
        result.addProperty("hit_z", hitPos.z);
        result.addProperty("distance", eye.distanceTo(hitPos));
        if (hit instanceof BlockHitResult block) {
            BlockPos pos = block.getBlockPos();
            BlockState blockState = client.world.getBlockState(pos);
            FluidState fluidState = blockState.getFluidState();
            result.addProperty("type", "block");
            result.addProperty("x", pos.getX());
            result.addProperty("y", pos.getY());
            result.addProperty("z", pos.getZ());
            result.addProperty("face", block.getSide().asString());
            result.addProperty("inside_block", block.isInsideBlock());
            result.addProperty("block", Registries.BLOCK.getId(blockState.getBlock()).toString());
            result.addProperty("block_state", blockState.toString());
            result.addProperty("fluid", fluidState.isEmpty()
                ? "empty"
                : Registries.FLUID.getId(fluidState.getFluid()).toString());
            result.addProperty("fluid_state", fluidState.toString());
            return result;
        }
        if (hit instanceof EntityHitResult entity) {
            result.addProperty("type", "entity");
            result.addProperty("uuid", entity.getEntity().getUuidAsString());
            result.addProperty("entity_type", Registries.ENTITY_TYPE.getId(entity.getEntity().getType()).toString());
            return result;
        }
        result.addProperty("type", hit.getType().name().toLowerCase());
        return result;
    }

    private static JsonObject clientInteraction(MinecraftClient client) {
        JsonObject result = new JsonObject();
        result.addProperty(
            "attack_cooldown",
            ((MinecraftClientAccessor) client).andyNativeBody$getAttackCooldown()
        );
        if (client.interactionManager == null) return result;
        ClientPlayerInteractionManagerAccessor interaction =
            (ClientPlayerInteractionManagerAccessor) client.interactionManager;
        result.addProperty("breaking_block", interaction.andyNativeBody$isBreakingBlock());
        result.addProperty("breaking_progress", interaction.andyNativeBody$getCurrentBreakingProgress());
        result.addProperty("breaking_cooldown", interaction.andyNativeBody$getBlockBreakingCooldown());
        result.addProperty("breaking_sound_cooldown", interaction.andyNativeBody$getBlockBreakingSoundCooldown());
        BlockPos breakingPos = interaction.andyNativeBody$getCurrentBreakingPos();
        if (breakingPos != null) {
            JsonObject pos = new JsonObject();
            pos.addProperty("x", breakingPos.getX());
            pos.addProperty("y", breakingPos.getY());
            pos.addProperty("z", breakingPos.getZ());
            result.add("breaking_pos", pos);
        }
        return result;
    }
}
