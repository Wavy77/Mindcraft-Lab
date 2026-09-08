package com.wavy.andynative.task;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;

public final class NativeCommandPrograms {
    private NativeCommandPrograms() {
    }

    public static JsonObject breakBlock(BlockPos target, String sourceText) {
        JsonObject fields = new JsonObject();
        fields.add("result_coord", coordinate(target));
        return singleAction("break_block", fields, sourceText);
    }

    public static JsonObject breakBlock(
        BlockPos target,
        NativeTargeting.InteractionStance stance,
        boolean allowWaterStance,
        String sourceText
    ) {
        JsonObject fields = new JsonObject();
        fields.add("result_coord", coordinate(target));
        fields.add("preferred_stance", coordinate(stance.feet()));
        fields.add("aim_point", vector(stance.aimPoint()));
        fields.addProperty("allow_water_stance", allowWaterStance);
        fields.addProperty("require_swimming_stance", allowWaterStance);
        return singleAction("break_block", fields, sourceText);
    }

    public static JsonObject placeBlockAt(
        BlockPos target,
        BlockPos clicked,
        Direction clickedFace,
        String itemIdentifier,
        boolean allowWaterStance,
        String sourceText
    ) {
        String item = stripNamespace(itemIdentifier);
        JsonObject fields = new JsonObject();
        fields.addProperty("item", item);
        fields.addProperty("result_block", placedBlockForItem(item));
        fields.add("result_coord", coordinate(target));
        fields.add("clicked_block", coordinate(clicked));
        fields.addProperty("clicked_face", clickedFace.asString());
        fields.addProperty("allow_water_stance", allowWaterStance);
        return singleAction("place_block", fields, sourceText);
    }

    /** Right-clicks an existing utility block without requiring or selecting an item. */
    public static JsonObject useBlock(BlockPos target, String sourceText) {
        JsonObject fields = new JsonObject();
        fields.add("result_coord", coordinate(target));
        fields.add("clicked_block", coordinate(target));
        return singleAction("use_item_on_block", fields, sourceText);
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

    /** Finds an ordinary, visible placement square near Andy for temporary work blocks. */
    public static PlacementProgram placeNearPlayer(
        MinecraftClient client,
        String itemIdentifier,
        String sourceText
    ) {
        if (client.player == null || client.world == null) {
            throw new IllegalStateException("BODY_NOT_IN_WORLD");
        }
        String item = stripNamespace(itemIdentifier);
        BlockPos origin = client.player.getBlockPos().toImmutable();
        for (BlockPos target : placementCandidates(origin, 4)) {
            // Auto-placement deliberately requires actual air. Replaceable plants such
            // as short grass can intercept the preflight raycast to the support block.
            if (!client.world.getBlockState(target).isAir()) continue;
            if (!client.world.getBlockState(target.up()).getCollisionShape(client.world, target.up()).isEmpty()) continue;
            BlockPos clicked = target.down();
            if (client.world.getBlockState(clicked).getCollisionShape(client.world, clicked).isEmpty()) continue;
            Vec3d aimPoint = Vec3d.ofCenter(clicked).add(0.0, 0.499, 0.0);
            if (NativeTargeting.findInteractionStance(client, clicked, aimPoint, target).isEmpty()) continue;

            JsonObject fields = new JsonObject();
            fields.addProperty("item", item);
            fields.addProperty("result_block", placedBlockForItem(item));
            fields.add("result_coord", coordinate(target));
            fields.add("clicked_block", coordinate(clicked));
            fields.addProperty("clicked_face", Direction.UP.asString());
            return new PlacementProgram(singleAction("place_block", fields, sourceText), target.toImmutable());
        }
        throw new IllegalStateException("NO_REACHABLE_PLACEMENT_TARGET");
    }

    static List<BlockPos> placementCandidates(BlockPos origin, int radius) {
        List<BlockPos> result = new ArrayList<>();
        for (int dx = -radius; dx <= radius; dx++) {
            for (int dz = -radius; dz <= radius; dz++) {
                if (dx == 0 && dz == 0) continue;
                result.add(origin.add(dx, 0, dz).toImmutable());
            }
        }
        result.sort(Comparator
            .comparingInt((BlockPos pos) -> horizontalSquaredDistance(origin, pos))
            .thenComparingInt(BlockPos::getX)
            .thenComparingInt(BlockPos::getZ));
        return List.copyOf(result);
    }

    private static int horizontalSquaredDistance(BlockPos origin, BlockPos candidate) {
        int dx = candidate.getX() - origin.getX();
        int dz = candidate.getZ() - origin.getZ();
        return dx * dx + dz * dz;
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

    private static JsonObject vector(Vec3d value) {
        JsonObject result = new JsonObject();
        result.addProperty("x", value.x);
        result.addProperty("y", value.y);
        result.addProperty("z", value.z);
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

    public record PlacementProgram(JsonObject program, BlockPos target) {
    }
}
