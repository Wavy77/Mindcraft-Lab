package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.search.BlockSearch;
import com.wavy.andynative.search.NativeBlockSearch;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.util.math.BlockPos;

/** Incremental native lava-pool scan that emits the portal pin and quarter-turn rotation. */
public final class NativePortalAnchorTask {
    private static final int DEFAULT_RADIUS = 48;
    private static final int DEFAULT_FALLBACK_RADIUS = 72;
    private static final int MAX_POOL_BLOCKS = 512;
    private final NativeBlockSearch blockSearch = new NativeBlockSearch();
    private CompletableFuture<BlockSearch.Result> pendingSearch;
    private String state = "idle";
    private String phase = "idle";
    private String reason = "";
    private int radius = DEFAULT_RADIUS;
    private PortalAnchorSelector.Selection selection;
    private PortalAnchorSelector.Scan scan;
    private PortalAnchorSelector.Candidate selectedCandidate;
    private boolean statusChanged;

    public synchronized void start(int requestedRadius) {
        if (requestedRadius < 1 || requestedRadius > 128) {
            throw new IllegalArgumentException("portal anchor radius must be between 1 and 128");
        }
        cancelPendingSearch();
        radius = requestedRadius;
        selection = null;
        scan = null;
        selectedCandidate = null;
        reason = "";
        state = "running";
        setPhase("searching_source_lava");
    }

    public synchronized void tick(MinecraftClient client) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) {
            fail("BODY_NOT_IN_WORLD");
            return;
        }
        blockSearch.tick();
        if (scan == null && pendingSearch == null) {
            BlockSearch.Options options = BlockSearch.Options.defaults().withRadius(radius).withLimit(256);
            pendingSearch = blockSearch.findCandidates(
                BlockSearch.Target.of("lava", Set.of("lava")),
                NativeBlockSearch.context(client),
                options
            );
            statusChanged = true;
            return;
        }
        if (scan == null) {
            if (!pendingSearch.isDone()) return;
            BlockSearch.Result result;
            try {
                result = pendingSearch.join();
            } catch (CompletionException error) {
                pendingSearch = null;
                fail("PORTAL_LAVA_SEARCH_FAILED:" + rootMessage(error));
                return;
            }
            pendingSearch = null;
            if (result.candidates().isEmpty()) {
                if (radius == DEFAULT_RADIUS) {
                    radius = DEFAULT_FALLBACK_RADIUS;
                    setPhase("expanding_source_lava_search");
                    return;
                }
                fail("NO_SOURCE_LAVA_IN_LOADED_RADIUS");
                return;
            }
            setPhase("scanning_four_source_windows_edge_inward");
            List<BlockPos> seeds = result.candidates().stream().map(BlockSearch.Candidate::coord).toList();
            scan = PortalAnchorSelector.scan(new MinecraftWorldView(client), seeds, MAX_POOL_BLOCKS);
            if (scan.geometricWindows() == 0) {
                selection = PortalAnchorSelector.select(new MinecraftWorldView(client), seeds, MAX_POOL_BLOCKS);
                fail(selection.reason());
                return;
            }
            // Strip recognition is geometry only. Travel is deliberately a
            // later task, so an expensive or temporarily unreachable stance
            // cannot turn an observed four-source line into "no strip".
            selectedCandidate = scan.selectionCandidates().getFirst();
            selection = PortalAnchorSelector.selection(
                selectedCandidate, scan.poolSize(), scan.geometricWindows());
            state = "succeeded";
            reason = selection.reason();
            setPhase("complete");
            statusChanged = true;
            return;
        }
    }

    /** The exact selected source strip, retained across the following support command. */
    public synchronized Set<BlockPos> selectedLavaStrip() {
        return selectedCandidate == null ? Set.of() : Set.copyOf(selectedCandidate.lavaStrip());
    }

    /** Ordered candidates from the active pass. Buried strips are excluded
     * whenever at least one surface strip exists. */
    public synchronized List<PortalAnchorSelector.Candidate> orderedCandidates() {
        return scan == null ? List.of() : scan.selectionCandidates();
    }

    public synchronized void cancel(String why) {
        cancelPendingSearch();
        if ("running".equals(state)) {
            state = "cancelled";
            reason = why;
            setPhase("cancelled");
            statusChanged = true;
        }
    }

    public synchronized JsonObject status() {
        JsonObject status = new JsonObject();
        status.addProperty("schema", "native_portal_anchor_status_v2");
        status.addProperty("task", "find_portal_anchor");
        status.addProperty("state", state);
        status.addProperty("phase", phase);
        status.addProperty("reason", reason);
        status.addProperty("radius", radius);
        if (selection != null) {
            status.addProperty("lava_pool_blocks", selection.poolSize());
            status.addProperty("portal_anchor_geometric_windows", selection.geometricWindows());
            status.addProperty("portal_anchor_edge_depth", selection.edgeDepth());
            status.addProperty("portal_anchor_support_required", selection.supportRequired());
            status.addProperty("portal_anchor_clearance_required", selection.clearanceRequired());
            if (selection.pin() != null) {
                status.addProperty("portal_anchor_x", selection.pin().getX());
                status.addProperty("portal_anchor_y", selection.pin().getY());
                status.addProperty("portal_anchor_z", selection.pin().getZ());
                status.addProperty("portal_anchor_rot", selection.rotation());
                JsonObject pin = new JsonObject();
                pin.addProperty("x", selection.pin().getX());
                pin.addProperty("y", selection.pin().getY());
                pin.addProperty("z", selection.pin().getZ());
                status.add("portal_anchor_pin", pin);
            }
            if (selection.support() != null) {
                status.addProperty("portal_anchor_support_x", selection.support().getX());
                status.addProperty("portal_anchor_support_y", selection.support().getY());
                status.addProperty("portal_anchor_support_z", selection.support().getZ());
                JsonObject support = new JsonObject();
                support.addProperty("x", selection.support().getX());
                support.addProperty("y", selection.support().getY());
                support.addProperty("z", selection.support().getZ());
                status.add("portal_anchor_support", support);
            }
        }
        if (scan != null) {
            status.addProperty("portal_anchor_candidate_sides", scan.candidates().size());
            status.addProperty("portal_anchor_surface_candidate_sides", scan.surfaceCandidateSides());
            status.addProperty("portal_anchor_selection_pass",
                scan.surfaceCandidateSides() > 0 ? "surface" : "buried_fallback");
            status.addProperty("portal_anchor_selection_strategy", "surface_then_edge_inward");
        }
        return status;
    }

    public synchronized boolean consumeStatusChanged() {
        boolean changed = statusChanged;
        statusChanged = false;
        return changed;
    }

    private void fail(String why) {
        state = "failed";
        reason = why;
        setPhase("failed");
        statusChanged = true;
    }

    private void setPhase(String next) {
        if (!next.equals(phase)) {
            phase = next;
            statusChanged = true;
        }
    }

    private void cancelPendingSearch() {
        if (pendingSearch != null) pendingSearch.cancel(false);
        pendingSearch = null;
    }

    private static String rootMessage(Throwable error) {
        Throwable current = error;
        while (current.getCause() != null) current = current.getCause();
        return current.getMessage() == null ? current.getClass().getSimpleName() : current.getMessage();
    }

    private static final class MinecraftWorldView implements PortalAnchorSelector.WorldView {
        private final MinecraftClient client;

        private MinecraftWorldView(MinecraftClient client) {
            this.client = client;
        }

        @Override
        public boolean sourceLava(BlockPos position) {
            if (!loaded(position)) return false;
            var fluid = client.world.getBlockState(position).getFluidState();
            return fluid.isIn(FluidTags.LAVA) && fluid.isStill();
        }

        @Override
        public boolean lava(BlockPos position) {
            if (!loaded(position)) return false;
            return client.world.getBlockState(position).getFluidState().isIn(FluidTags.LAVA);
        }

        @Override
        public boolean airLike(BlockPos position) {
            if (!loaded(position)) return false;
            BlockState state = client.world.getBlockState(position);
            return state.isAir() || state.getCollisionShape(client.world, position).isEmpty()
                && state.getFluidState().isEmpty();
        }

        @Override
        public boolean solidSupport(BlockPos position) {
            if (!loaded(position)) return false;
            BlockState state = client.world.getBlockState(position);
            return state.getFluidState().isEmpty()
                && !state.getCollisionShape(client.world, position).isEmpty();
        }

        @Override
        public boolean hazard(BlockPos position) {
            if (!loaded(position)) return true;
            BlockState state = client.world.getBlockState(position);
            String name = state.getBlock().getName().getString().toLowerCase(java.util.Locale.ROOT);
            return !state.getFluidState().isEmpty() || name.contains("fire") || name.contains("magma");
        }

        private boolean loaded(BlockPos position) {
            return client.world != null
                && client.world.isInHeightLimit(position.getY())
                && client.world.isChunkLoaded(position.getX() >> 4, position.getZ() >> 4);
        }
    }
}
