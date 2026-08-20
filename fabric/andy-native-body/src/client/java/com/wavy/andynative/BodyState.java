package com.wavy.andynative;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorExecutor;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.EntityHitResult;
import net.minecraft.util.hit.HitResult;

public final class BodyState {
    private BodyState() {
    }

    public static JsonObject snapshot(MinecraftClient client, MotorExecutor executor, long tick, int peers) {
        JsonObject state = new JsonObject();
        state.addProperty("schema", "andy_body_state_v1");
        state.addProperty("client_tick", tick);
        state.addProperty("monotonic_nanos", System.nanoTime());
        state.addProperty("ipc_peer_count", peers);
        state.addProperty("motor_source", executor.lastSource().name());
        state.add("motor", executor.lastSnapshot().toJson());
        state.addProperty("window_focused", client.isWindowFocused());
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
        state.addProperty("velocity_x", client.player.getVelocity().x);
        state.addProperty("velocity_y", client.player.getVelocity().y);
        state.addProperty("velocity_z", client.player.getVelocity().z);
        state.addProperty("on_ground", client.player.isOnGround());
        state.addProperty("horizontal_collision", client.player.horizontalCollision);
        state.addProperty("health", client.player.getHealth());
        state.addProperty("food", client.player.getHungerManager().getFoodLevel());
        state.addProperty("hotbar_slot", client.player.getInventory().getSelectedSlot());
        state.addProperty("dimension", client.world.getRegistryKey().getValue().toString());
        state.add("hotbar", hotbar(client));
        state.add("raycast", raycast(client.crosshairTarget));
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

    private static JsonObject raycast(HitResult hit) {
        JsonObject result = new JsonObject();
        if (hit == null || hit.getType() == HitResult.Type.MISS) {
            result.addProperty("type", "miss");
            return result;
        }
        if (hit instanceof BlockHitResult block) {
            result.addProperty("type", "block");
            result.addProperty("x", block.getBlockPos().getX());
            result.addProperty("y", block.getBlockPos().getY());
            result.addProperty("z", block.getBlockPos().getZ());
            result.addProperty("face", block.getSide().asString());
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
}
