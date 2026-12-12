package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptPlan;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.block.Block;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;

/** A bounded, tick-sliced sample of the loaded voxels used by the saved TREE graph. */
final class TreeGraphScan {
    private static final int RADIUS = 24;
    private static final int SIDE = 2 * RADIUS + 1;
    private static final int BELOW = 12;
    private static final int ABOVE = 20;
    private static final int MAX_CELLS = 12_000;

    static Map<Block, Integer> materials(JsonArray ids) {
        if (ids == null || ids.isEmpty() || ids.size() > 4) throw new IllegalArgumentException("Invalid TREE graph materials");
        var materials = new HashMap<Block, Integer>();
        for (var entry : ids) {
            var id = Identifier.of(entry.getAsString());
            var block = Registries.BLOCK.getOptionalValue(id).orElseThrow();
            if (block.getDefaultState().isAir() || materials.putIfAbsent(block, materials.size()) != null) {
                throw new IllegalArgumentException("Invalid TREE graph material " + id);
            }
        }
        return Map.copyOf(materials);
    }

    private final BlockPos origin;
    private final BlockPos visibleRoot;
    private final Map<Block, Integer> materials;
    private final JsonArray cells = new JsonArray();
    private int cursor;

    TreeGraphScan(BlockPos origin, BlockPos visibleRoot, Map<Block, Integer> materials) {
        this.origin = origin.toImmutable();
        this.visibleRoot = visibleRoot.toImmutable();
        this.materials = materials;
    }

    JsonObject tick(MinecraftClient client) {
        var world = client.world;
        long deadline = System.nanoTime() + 2_000_000L;
        var pos = new BlockPos.Mutable();
        int volume = SIDE * SIDE * (BELOW + ABOVE + 1);
        int budget = 8192;
        while (cursor < volume && cells.size() < MAX_CELLS && budget-- > 0 && System.nanoTime() < deadline) {
            int column = cursor / (BELOW + ABOVE + 1);
            int y = visibleRoot.getY() - BELOW + cursor % (BELOW + ABOVE + 1);
            cursor++;
            int x = visibleRoot.getX() - RADIUS + column % SIDE;
            int z = visibleRoot.getZ() - RADIUS + column / SIDE;
            if (!world.isInHeightLimit(y) || !world.isChunkLoaded(x >> 4, z >> 4)) continue;
            var material = materials.get(world.getBlockState(pos.set(x, y, z)).getBlock());
            if (material != null) {
                cells.add(cell(x, y, z, material));
            }
        }
        if (cursor < volume && cells.size() < MAX_CELLS) return null;
        var result = snapshot(origin, palette(materials), cells);
        result.add("visible_root", ConceptPlan.coord(visibleRoot));
        result.addProperty("truncated", cursor < volume);
        return result;
    }

    static JsonArray palette(Map<Block, Integer> materials) {
        var types = new JsonObject[materials.size()];
        materials.forEach((block, index) -> {
            var type = new JsonObject();
            type.addProperty("id", Registries.BLOCK.getId(block).toString());
            type.addProperty("log", block.getDefaultState().isIn(BlockTags.LOGS));
            types[index] = type;
        });
        var palette = new JsonArray(types.length);
        for (var type : types) palette.add(type);
        return palette;
    }

    static JsonArray cell(int x, int y, int z, int material) {
        var cell = new JsonArray(4);
        cell.add(x); cell.add(y); cell.add(z); cell.add(material);
        return cell;
    }

    static JsonObject snapshot(BlockPos origin, JsonArray palette, JsonArray cells) {
        var result = new JsonObject();
        result.add("origin", ConceptPlan.coord(origin));
        result.add("materials", palette);
        result.add("cells", cells);
        return result;
    }
}
