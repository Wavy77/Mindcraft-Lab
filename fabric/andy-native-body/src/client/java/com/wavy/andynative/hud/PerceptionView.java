package com.wavy.andynative.hud;

import com.wavy.andynative.AndyNativeBodyClient;
import com.wavy.andynative.mixin.PerceptionWorldRendererAccessor;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.fabricmc.fabric.api.client.rendering.v1.world.WorldRenderEvents;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.render.RenderLayers;
import net.minecraft.client.render.BuiltChunkStorage;
import net.minecraft.client.render.VertexRendering;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.shape.VoxelShapes;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** BODY-only display of the exact visible-hit set published in environment_perception.view. */
public final class PerceptionView {
    public enum Mode { OFF, OVERLAY, FILTERED }
    public record Snapshot(long sampleId, Set<BlockPos> blocks, long receivedNanos, boolean valid) {
        public Snapshot { blocks = Set.copyOf(blocks); }
    }
    private static volatile Mode mode = Mode.OFF;
    private static volatile Snapshot snapshot = new Snapshot(0, Set.of(), 0, false);
    private static Object world;
    private record BuildView(boolean filtered, Set<BlockPos> blocks) {}
    private static final ThreadLocal<BuildView> building = new ThreadLocal<>();
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/perception_view");
    private static final int REBUILD_BUDGET = 32;
    // Main-thread-only cursor. A mode change supersedes unfinished invalidation.
    private static BuiltChunkStorage rebuilding;
    private static int rebuildCursor;

    public static void register() {
        WorldRenderEvents.BEFORE_DEBUG_RENDER.register(context -> {
            if (!AndyNativeBodyClient.isBodyClient() || mode != Mode.OVERLAY || context.consumers() == null) return;
            Snapshot current = snapshot;
            if (!fresh(current)) return;
            var camera = context.worldState().cameraRenderState.pos;
            var lines = context.consumers().getBuffer(RenderLayers.linesTranslucent());
            // A single neutral debug color: these outlines encode observations, never semantic identity.
            for (BlockPos p : current.blocks()) VertexRendering.drawOutline(context.matrices(), lines,
                VoxelShapes.fullCube(), p.getX() - camera.x, p.getY() - camera.y, p.getZ() - camera.z, 0xFFE0E0E0, 1.5F);
        });
        HudElementRegistry.attachElementBefore(VanillaHudElements.CHAT, Identifier.of(AndyNativeBodyClient.MOD_ID, "perception_view"),
            (context, ticks) -> {
                if (mode == Mode.OFF || !AndyNativeBodyClient.isBodyClient() || MinecraftClient.getInstance().options.hudHidden) return;
                Snapshot current = snapshot;
                context.drawTextWithShadow(MinecraftClient.getInstance().textRenderer,
                    "Perception " + mode.name().toLowerCase(java.util.Locale.ROOT) + " | sample " + current.sampleId()
                    + " | " + (fresh(current) ? current.blocks().size() + "/49 hits" : "unavailable"), 5, 5, 0xFFFFFFFF);
            });
    }
    public static void cycle(MinecraftClient client) {
        setMode(client, Mode.values()[(mode.ordinal() + 1) % Mode.values().length]);
    }
    public static void setMode(MinecraftClient client, Mode next) {
        if (!AndyNativeBodyClient.isBodyClient()) return;
        Mode previous = mode;
        boolean rebuild = (mode == Mode.FILTERED) != (next == Mode.FILTERED);
        mode = next;
        // reload() replaces storage and waits for the terrain-preparation future on the render thread.
        // Keep storage and GPU buffers alive; let vanilla asynchronously rebuild marked sections.
        if (rebuild) invalidate(client);
        LOGGER.info("Perception view {} -> {}; queued sections={}", previous, next,
            rebuilding == null ? 0 : rebuilding.chunks.length);
        if (client.player != null) client.player.sendMessage(Text.literal("Perception view: " + next.name().toLowerCase(java.util.Locale.ROOT)), true);
    }
    private static BuiltChunkStorage storage(MinecraftClient client) {
        return ((PerceptionWorldRendererAccessor) client.worldRenderer).andy$perceptionChunks();
    }
    private static void invalidate(MinecraftClient client) {
        rebuilding = client.world == null ? null : storage(client);
        rebuildCursor = 0;
    }
    public static void tick(MinecraftClient client) {
        if (rebuilding == null) return;
        if (client.world == null || rebuilding != storage(client)) {
            // A dimension/resource/view-distance reload has replaced the old storage.
            rebuilding = null;
            return;
        }
        for (int work = 0; work < REBUILD_BUDGET && rebuildCursor < rebuilding.chunks.length; work++) {
            rebuilding.chunks[rebuildCursor++].scheduleRebuild(false);
        }
        if (rebuildCursor == rebuilding.chunks.length) rebuilding = null;
    }
    public static void publish(MinecraftClient client, long id, List<BlockPos> blocks, boolean valid) {
        Snapshot previous = snapshot;
        boolean changedWorld = world != client.world;
        world = client.world;
        Snapshot next = new Snapshot(id, Set.copyOf(blocks), System.nanoTime(), valid);
        snapshot = next;
        if (mode != Mode.FILTERED || client.world == null) return;
        if (changedWorld) { invalidate(client); return; }
        Set<BlockPos> changed = new HashSet<>(previous.blocks());
        for (BlockPos p : next.blocks()) if (!changed.remove(p)) changed.add(p);
        Set<BlockPos> sections = new HashSet<>();
        for (BlockPos p : changed) sections.add(new BlockPos(p.getX() >> 4, p.getY() >> 4, p.getZ() >> 4));
        for (BlockPos section : sections) client.worldRenderer.scheduleChunkRender(section.getX(), section.getY(), section.getZ());
    }
    public static boolean filtering() { return AndyNativeBodyClient.isBodyClient() && mode == Mode.FILTERED; }
    public static void beginSection() {
        Snapshot current = snapshot;
        building.set(new BuildView(filtering(), fresh(current) ? current.blocks() : Set.of()));
    }
    public static void endSection() { building.remove(); }
    public static boolean allows(BlockPos position) {
        BuildView view = building.get();
        if (view != null) return !view.filtered() || view.blocks().contains(position);
        if (!filtering()) return true;
        Snapshot current = snapshot;
        return fresh(current) && current.blocks().contains(position);
    }
    static boolean fresh(Snapshot current) { return current.valid() && System.nanoTime() - current.receivedNanos() <= 1_500_000_000L; }
    private PerceptionView() {}
}
