package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.search.BlockSearch;
import java.util.List;
import net.minecraft.util.math.BlockPos;

/** Command-specific pin and terminal boundary, outside normal collection policy. */
public record ResourceApproachTarget(BlockPos block, String blockName, String command) {
    public ResourceApproachTarget {
        block = block.toImmutable();
        if (!isResource(blockName))
            throw new IllegalArgumentException("GETTO_TARGET_NOT_RESOURCE: expected an ore or gravel block");
        if (!List.of("getto", "gettownodes").contains(command)) throw new IllegalArgumentException("Unknown approach command");
    }
    public static boolean isResource(String blockName) {
        var family=BlockSearch.Target.of(blockName,NativeBlockCollector.acceptedBlockPaths(blockName)).family();
        return family==BlockSearch.Family.ORE || family==BlockSearch.Family.GRAVEL;
    }

    public List<BlockSearch.Candidate> pin(List<BlockSearch.Candidate> candidates) {
        return candidates.stream().filter(c -> c.coord().equals(block)).toList();
    }

    public String resourceQuery() {
        String mineral = blockName.replaceFirst("^deepslate_", "").replaceFirst("_ore$", "");
        return NativeBlockCollector.acceptedBlockPaths(mineral).contains(blockName) ? mineral : blockName;
    }

    /** Preserve the existing break program's approach, but intercept before target attack. */
    public JsonObject approachProgram(JsonObject original) {
        JsonObject program = original.deepCopy();
        var actions = program.getAsJsonArray("actions");
        if (actions == null || actions.size() != 1) throw new IllegalArgumentException("Expected single target mining program");
        JsonObject action = actions.get(0).getAsJsonObject(), fields = action.getAsJsonObject("fields");
        JsonObject coord = fields.getAsJsonObject("result_coord");
        if (!"break_block".equals(action.get("type").getAsString()) || coord == null
            || coord.get("x").getAsInt() != block.getX() || coord.get("y").getAsInt() != block.getY()
            || coord.get("z").getAsInt() != block.getZ()) throw new IllegalArgumentException("Mining program switched pinned target");
        fields.addProperty("stop_before_attack", true);
        return program;
    }
}
