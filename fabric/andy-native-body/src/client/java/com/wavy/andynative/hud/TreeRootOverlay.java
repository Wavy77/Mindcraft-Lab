package com.wavy.andynative.hud;

import com.google.gson.JsonObject;
import com.mojang.blaze3d.pipeline.RenderPipeline;
import com.mojang.blaze3d.platform.DepthTestFunction;
import java.time.Duration;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.rendering.v1.world.WorldRenderEvents;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gl.RenderPipelines;
import net.minecraft.client.network.ServerAddress;
import net.minecraft.client.render.RenderLayer;
import net.minecraft.client.render.RenderSetup;
import net.minecraft.client.render.VertexConsumerProvider;
import net.minecraft.client.render.VertexRendering;
import net.minecraft.client.world.ClientWorld;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.shape.VoxelShapes;
import net.minecraft.util.WorldSavePath;

/** A display-only marker for the root returned by Autoporting's tree matcher. */
public final class TreeRootOverlay {
    public static final String EVENT = "autoporting.tree_root";
    private static final long LIFETIME = Duration.ofSeconds(15).toNanos();
    private static final int VISIBLE_COLOR = 0xFF55E6FF;
    private static final int SELECTED_COLOR = 0xFFFFD740;
    private static final RenderLayer LINES = RenderLayer.of("andy_tree_root", RenderSetup.builder(
        RenderPipeline.builder(RenderPipelines.RENDERTYPE_LINES_SNIPPET)
            .withLocation(Identifier.of("andy_native_body", "pipeline/tree_root"))
            .withDepthTestFunction(DepthTestFunction.NO_DEPTH_TEST)
            .withDepthWrite(false)
            .build()).build());

    private record Marker(ClientWorld world, BlockPos root, int color, long expiresAt) {}
    private static Marker marker;

    public static void register() {
        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (marker != null && (marker.world() != client.world || System.nanoTime() >= marker.expiresAt())) {
                marker = null;
            }
        });
        WorldRenderEvents.END_MAIN.register(context -> {
            var current = marker;
            if (current == null || current.world() != MinecraftClient.getInstance().world
                || System.nanoTime() >= current.expiresAt()
                || !(context.consumers() instanceof VertexConsumerProvider.Immediate consumers)) return;

            var camera = context.worldState().cameraRenderState.pos;
            BlockPos root = current.root();
            VertexRendering.drawOutline(context.matrices(), consumers.getBuffer(LINES), VoxelShapes.fullCube(),
                root.getX() - camera.x, root.getY() - camera.y, root.getZ() - camera.z, current.color(), 3.0F);
            consumers.draw(LINES);
        });
    }

    public static void show(MinecraftClient client, JsonObject payload) {
        if (client.world == null
            || !payload.get("dimension").getAsString().equals(client.world.getRegistryKey().getValue().toString())
            || !sameWorld(client, payload.get("world_id").getAsString())) return;

        var root = payload.getAsJsonObject("root");
        var block = new BlockPos(root.get("x").getAsInt(), root.get("y").getAsInt(), root.get("z").getAsInt());
        int color = payload.get("selected").getAsBoolean() ? SELECTED_COLOR : VISIBLE_COLOR;
        marker = new Marker(client.world, block, color, System.nanoTime() + LIFETIME);
    }

    private static boolean sameWorld(MinecraftClient client, String worldId) {
        var server = client.getCurrentServerEntry();
        if (server != null && worldId.startsWith("server:")) {
            var expected = ServerAddress.parse(worldId.substring("server:".length()));
            var current = ServerAddress.parse(server.address);
            return expected.getPort() == current.getPort()
                && normalizeHost(expected.getAddress()).equalsIgnoreCase(normalizeHost(current.getAddress()));
        }
        var integrated = client.getServer();
        return integrated != null && worldId.equals("local:" + integrated.getSavePath(WorldSavePath.ROOT));
    }

    private static String normalizeHost(String host) {
        return host.equalsIgnoreCase("localhost") ? "127.0.0.1" : host;
    }

    private TreeRootOverlay() {}
}
