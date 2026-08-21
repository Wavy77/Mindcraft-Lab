package com.wavy.andynative.task;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;

public final class NativeCommandPrograms {
    private NativeCommandPrograms() {
    }

    public static JsonObject breakBlock(BlockPos target, String sourceText) {
        JsonObject fields = new JsonObject();
        fields.add("result_coord", coordinate(target));
        return singleAction("break_block", fields, sourceText);
    }

    public static JsonObject placeHere(MinecraftClient client, String itemIdentifier, String sourceText) {
        if (client.player == null || client.world == null) {
            throw new IllegalStateException("BODY_NOT_IN_WORLD");
        }
        String item = stripNamespace(itemIdentifier);
        BlockPos target = client.player.getBlockPos().toImmutable();
        if (!client.world.getBlockState(target).isReplaceable()) {
            throw new IllegalStateException("PLAYER_FEET_TARGET_NOT_REPLACEABLE");
        }

        BlockPos clicked = null;
        Direction clickedFace = null;
        Direction[] supportDirections = {
            Direction.DOWN,
            Direction.NORTH,
            Direction.SOUTH,
            Direction.WEST,
            Direction.EAST,
            Direction.UP,
        };
        for (Direction fromTarget : supportDirections) {
            BlockPos candidate = target.offset(fromTarget);
            if (!client.world.getBlockState(candidate).isReplaceable()) {
                clicked = candidate.toImmutable();
                clickedFace = fromTarget.getOpposite();
                break;
            }
        }
        if (clicked == null || clickedFace == null) {
            throw new IllegalStateException("NO_PLACEMENT_SUPPORT");
        }

        JsonObject fields = new JsonObject();
        fields.addProperty("item", item);
        fields.addProperty("result_block", placedBlockForItem(item));
        fields.add("result_coord", coordinate(target));
        fields.add("clicked_block", coordinate(clicked));
        fields.addProperty("clicked_face", clickedFace.asString());
        return singleAction("place_block", fields, sourceText);
    }

    private static JsonObject singleAction(String type, JsonObject fields, String sourceText) {
        JsonObject action = new JsonObject();
        action.addProperty("index", 0);
        action.addProperty("source_line", 1);
        action.addProperty("source_text", sourceText);
        action.addProperty("type", type);
        action.add("fields", fields);

        JsonArray actions = new JsonArray();
        actions.add(action);
        JsonObject program = new JsonObject();
        program.addProperty("schema", "motor_program_v1");
        program.addProperty("fail_stop", true);
        program.add("actions", actions);
        program.add("semantic_markers", new JsonArray());
        return program;
    }

    private static JsonObject coordinate(BlockPos pos) {
        JsonObject result = new JsonObject();
        result.addProperty("x", pos.getX());
        result.addProperty("y", pos.getY());
        result.addProperty("z", pos.getZ());
        return result;
    }

    public static String placedBlockForItem(String item) {
        return switch (stripNamespace(item)) {
            case "redstone" -> "redstone_wire";
            case "water_bucket" -> "water";
            case "lava_bucket" -> "lava";
            default -> stripNamespace(item);
        };
    }

    private static String stripNamespace(String identifier) {
        int separator = identifier.indexOf(':');
        return separator < 0 ? identifier : identifier.substring(separator + 1);
    }
}
