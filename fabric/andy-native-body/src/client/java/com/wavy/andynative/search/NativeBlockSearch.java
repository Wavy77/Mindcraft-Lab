package com.wavy.andynative.search;

import com.wavy.andynative.search.BlockSearch.Context;
import com.wavy.andynative.search.BlockSearch.Observation;
import com.wavy.andynative.search.BlockSearch.Options;
import com.wavy.andynative.search.BlockSearch.Result;
import com.wavy.andynative.search.BlockSearch.Target;
import com.wavy.andynative.search.BlockSearch.WorldView;
import java.util.ArrayDeque;
import java.util.List;
import java.util.Queue;
import java.util.concurrent.CompletableFuture;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.util.math.BlockPos;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Incremental native implementation. Minecraft world reads happen only from tick(). */
public final class NativeBlockSearch implements BlockSearch {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/block_search");
    private static final List<BlockPos> NEIGHBORS = List.of(
        new BlockPos(1, 0, 0), new BlockPos(-1, 0, 0),
        new BlockPos(0, 1, 0), new BlockPos(0, -1, 0),
        new BlockPos(0, 0, 1), new BlockPos(0, 0, -1)
    );

    private com.google.gson.JsonObject lastStatistics=new com.google.gson.JsonObject();
    public com.google.gson.JsonObject statistics(){return lastStatistics.deepCopy();}
    private final Queue<QueuedJob> jobs = new ArrayDeque<>();

    @Override
    public CompletableFuture<Result> findCandidates(Target target, Context context, Options options) {
        if (target == null) throw new IllegalArgumentException("target is required");
        if (context == null) throw new IllegalArgumentException("context is required");
        if (options == null) throw new IllegalArgumentException("options are required");
        CompletableFuture<Result> future = new CompletableFuture<>();
        jobs.add(new QueuedJob(new BlockSearchEngine.Job(target, context, options), future));
        return future;
    }

    @Override
    public void tick() {
        QueuedJob queued = jobs.peek();
        if (queued == null) return;
        if (queued.future().isCancelled()) {
            jobs.remove();
            return;
        }
        try {
            Result result = queued.job().step(System.nanoTime()+2_000_000L);
            if (result == null) return;
            jobs.remove();
            lastStatistics=queued.job().statistics();
            LOGGER.info("[BLOCK_SEARCH_WORK] {}",lastStatistics);
            queued.future().complete(result);
            logResult(result);
        } catch (RuntimeException error) {
            jobs.remove();
            queued.future().completeExceptionally(error);
            LOGGER.warn("[BLOCK_SEARCH] failed", error);
        }
    }

    /** A supplied resource block enters the ordinary search-result pipeline. */
    public CompletableFuture<Result> findPinnedCandidate(Target target, Context context, Options options, BlockPos pinned) {
        CompletableFuture<Result> future = new CompletableFuture<>();
        jobs.add(new QueuedJob(new BlockSearchEngine.Job(target, context, options, pinned), future));
        return future;
    }

    /** Hint-bound discovery stops at its first matching seed, then reuses connected patch enrichment/ranking. */
    public CompletableFuture<Result> findInRegion(Target target,Context context,Options options,net.minecraft.util.math.BlockBox bounds) {
        var future=new CompletableFuture<Result>();jobs.add(new QueuedJob(new BlockSearchEngine.Job(target,context,options,bounds),future));return future;
    }
    public static Context context(MinecraftClient client) {
        if (client.player == null || client.world == null) {
            throw new IllegalStateException("BODY_NOT_IN_WORLD");
        }
        return new Context(new MinecraftWorldView(client), client.player.getBlockPos());
    }

    private static void logResult(Result result) {
        LOGGER.info(
            "[BLOCK_SEARCH] target={} radius={} raw={} retained={} ranked={} patches={} strategy={} ticks={}",
            result.target().query(), result.radius(), result.rawCount(), result.retainedCount(),
            result.candidates().size(), result.patches().size(), result.strategy(), result.ticks()
        );
        for (int index = 0; index < Math.min(3, result.candidates().size()); index++) {
            BlockSearch.Candidate candidate = result.candidates().get(index);
            LOGGER.info(
                "[BLOCK_SEARCH_TOP] #{} coord=[{},{},{}] score={} reasons={} cluster={}",
                index + 1, candidate.coord().getX(), candidate.coord().getY(), candidate.coord().getZ(),
                candidate.score(), String.join(",", candidate.reasons()), candidate.clusterSize()
            );
        }
        LOGGER.debug("[BLOCK_SEARCH_DEBUG] candidates={}", result.candidates());
    }

    private record QueuedJob(BlockSearchEngine.Job job, CompletableFuture<Result> future) {
    }

    private static final class MinecraftWorldView implements WorldView {
        private final MinecraftClient client;

        private MinecraftWorldView(MinecraftClient client) {
            this.client = client;
        }

        @Override public boolean sectionSearchAvailable(){return true;}
        @Override public boolean mayContain(BlockPos origin,Target target) {
            if(client.world==null||!isLoaded(origin))return false;
            var chunk=client.world.getChunkManager().getChunk(origin.getX()>>4,origin.getZ()>>4,net.minecraft.world.chunk.ChunkStatus.FULL,false);
            if(chunk==null)return false;
            int index=client.world.sectionCoordToIndex(origin.getY()>>4);
            var sections=chunk.getSectionArray();
            return index>=0&&index<sections.length&&sections[index].hasAny(state->target.matches(identity(origin,state)));
        }
        @Override
        public boolean isLoaded(BlockPos position) {
            return client.world != null
                && client.world.isInHeightLimit(position.getY())
                && client.world.isChunkLoaded(position.getX() >> 4, position.getZ() >> 4);
        }

        @Override
        public Observation observe(BlockPos position) {
            if (client.world == null) return null;
            return identity(position,client.world.getBlockState(position));
        }
        private static Observation identity(BlockPos position,BlockState state) {
            var fluid = state.getFluidState();
            String fluidName = fluid.isIn(FluidTags.WATER) ? "water"
                : fluid.isIn(FluidTags.LAVA) ? "lava" : "";
            String blockName = Registries.BLOCK.getId(state.getBlock()).getPath();
            return new Observation(
                position, blockName, state.isIn(BlockTags.LOGS), oreFamily(state, blockName), fluidName,
                !fluid.isEmpty() && fluid.isStill(), fluid.isEmpty() ? 0 : fluid.getLevel(),
                0, 0, 0, 0
            );
        }

        @Override
        public Observation enrich(Observation observation) {
            if (client.world == null) return observation;
            BlockPos position = observation.position();
            int airNeighbors = 0;
            int solidNeighbors = 0;
            int stoneNeighbors = 0;
            int fluidNeighbors = 0;
            for (BlockPos direction : NEIGHBORS) {
                BlockPos neighbor = position.add(direction);
                if (!isLoaded(neighbor)) continue;
                BlockState neighborState = client.world.getBlockState(neighbor);
                if (neighborState.isAir()) airNeighbors++;
                if (!neighborState.getCollisionShape(client.world, neighbor).isEmpty()) solidNeighbors++;
                if (neighborState.isIn(BlockTags.BASE_STONE_OVERWORLD)) stoneNeighbors++;
                if (!neighborState.getFluidState().isEmpty()) fluidNeighbors++;
            }
            return new Observation(
                position,
                observation.blockName(),
                observation.log(),
                observation.oreFamily(),
                observation.fluidName(),
                observation.sourceFluid(),
                observation.fluidLevel(),
                airNeighbors,
                solidNeighbors,
                stoneNeighbors,
                fluidNeighbors
            );
        }

        private static String oreFamily(BlockState state, String blockName) {
            if (state.isIn(BlockTags.COAL_ORES)) return "coal";
            if (state.isIn(BlockTags.IRON_ORES)) return "iron";
            if (state.isIn(BlockTags.COPPER_ORES)) return "copper";
            if (state.isIn(BlockTags.GOLD_ORES)) return "gold";
            if (state.isIn(BlockTags.REDSTONE_ORES)) return "redstone";
            if (state.isIn(BlockTags.EMERALD_ORES)) return "emerald";
            if (state.isIn(BlockTags.LAPIS_ORES)) return "lapis";
            if (state.isIn(BlockTags.DIAMOND_ORES)) return "diamond";
            if (blockName.endsWith("_ore")) return blockName.replaceFirst("^deepslate_", "").replaceFirst("_ore$", "");
            return "";
        }
    }
}
