package com.wavy.andynative.task;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;

public final class NativeCommandPrograms {
    private static final List<Direction> CARDINAL_DIRECTIONS = List.of(
        Direction.NORTH,
        Direction.SOUTH,
        Direction.WEST,
        Direction.EAST
    );

    private NativeCommandPrograms() {
    }

    public static JsonObject breakBlock(BlockPos target, String sourceText) {
        JsonObject fields = new JsonObject();
        fields.add("result_coord", coordinate(target));
        return singleAction("break_block", fields, sourceText);
    }

    /** Planner already arrived; acquire the real ray without choosing another destination. */
    public static JsonObject breakBlockFromCurrentPosition(BlockPos target, Vec3d aim, String sourceText) {
        JsonObject fields = new JsonObject();
        fields.add("result_coord", coordinate(target));
        fields.add("aim_point", vector(aim));
        fields.addProperty("mining_approach_arrived", true);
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

    /** Carry the verified current viewpoint through replay acquisition, which
     * otherwise regenerates side-only stances and loses the downward view. */
    public static void bindCurrentSupportViewpoint(JsonObject program, Vec3d position, BlockPos support) {
        JsonObject fields = program.getAsJsonArray("actions").get(0).getAsJsonObject().getAsJsonObject("fields");
        fields.add("player_pos", vector(position));
        fields.add("standing_on", coordinate(support));
        fields.addProperty("clicked_face", "up");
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

        // Replay uses this same neighboring-face generator when the recorded
        // attachment is missing; the requested destination remains unchanged.
        var attachments = PlacementAttachments.candidates(target, null,
            candidate -> NativeTargeting.isPlacementSupport(client, candidate));
        if (attachments.isEmpty()) {
            throw new IllegalStateException("NO_PLACEMENT_SUPPORT");
        }
        var selected = attachments.getFirst();
        return placeBlockAt(target, selected.block(), selected.face(), item, false, sourceText);
    }

    /**
     * Builds a temporary work-block placement without inventing a remote
     * interaction stance. First use a floor face that Andy can click from his
     * current eye. If none exists, carve one adjacent two-high floor alcove
     * from the same viewpoint and retain its floor as the placement support.
     */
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
        Vec3d playerPosition = new Vec3d(
            client.player.getX(),
            client.player.getY(),
            client.player.getZ()
        );
        BlockPos standingSupport = origin.down().toImmutable();

        // A usable current-eye ray is already a complete placement plan. Keep
        // that exact sub-block viewpoint instead of asking replay to generate
        // and route to a different stance.
        for (BlockPos target : placementCandidates(origin, 4)) {
            Vec3d visibleAim = clearFloorPlacementAim(client, target).orElse(null);
            if (visibleAim == null) continue;
            return currentEyeFloorPlacementProgram(
                item,
                sourceText,
                target,
                visibleAim,
                playerPosition,
                standingSupport
            );
        }

        // The fallback remains deliberately local. Each candidate is the
        // cardinal cell next to Andy, so clearing its head and body exposes a
        // floor face without starting another long generic stance search.
        if (!client.player.isOnGround() || !isRetainedFloorSupport(client, standingSupport)) {
            throw new IllegalStateException("NO_GROUNDED_LOCAL_PLACEMENT_STANCE");
        }
        for (Direction direction : CARDINAL_DIRECTIONS) {
            BlockPos target = origin.offset(direction).toImmutable();
            BlockPos head = target.up().toImmutable();
            BlockPos support = target.down().toImmutable();
            if (!client.world.isChunkLoaded(target)
                || !client.world.isChunkLoaded(head)
                || !client.world.isChunkLoaded(support)
                || !isRetainedFloorSupport(client, support)) {
                continue;
            }
            boolean headClear = client.world.getBlockState(head).isAir();
            boolean targetClear = client.world.getBlockState(target).isAir();
            if (!headClear && !NativeTargeting.isSafeNaturalBreakable(client, head)) continue;
            if (!targetClear && !NativeTargeting.isSafeNaturalBreakable(client, target)) continue;

            List<BlockPos> clearance = localAlcoveBreakOrder(target, headClear, targetClear);
            if (clearance.isEmpty()) continue;
            Direction exposedFace = direction.getOpposite();
            Vec3d firstAim = faceAim(clearance.getFirst(), exposedFace);
            Vec3d verifiedFirstAim = NativeTargeting.findVisibleAimPointFromCurrentEye(
                client,
                clearance.getFirst(),
                firstAim,
                exposedFace
            ).orElse(null);
            if (verifiedFirstAim == null) continue;
            double reach = client.player.getBlockInteractionRange();
            if (clearance.stream().map(block -> faceAim(block, exposedFace))
                .anyMatch(aim -> client.player.getEyePos().distanceTo(aim) > reach)
                || client.player.getEyePos().distanceTo(
                    Vec3d.ofCenter(support).add(0.0, 0.499, 0.0)
                ) > reach) {
                continue;
            }
            return localFloorAlcovePlacementProgram(
                item,
                sourceText,
                target,
                clearance,
                exposedFace,
                verifiedFirstAim,
                playerPosition,
                standingSupport
            );
        }
        throw new IllegalStateException("NO_LOCAL_PLACEMENT_TARGET");
    }

    static Optional<Vec3d> clearFloorPlacementAim(MinecraftClient client, BlockPos target) {
        if (!hasClearFloorPlacementSpace(client, target)) return Optional.empty();
        BlockPos floor = target.down();
        return NativeTargeting.findVisibleAimPointFromCurrentEye(
            client, floor, Vec3d.ofCenter(floor).add(0.0, 0.499, 0.0), Direction.UP
        );
    }

    static boolean hasClearFloorPlacementSpace(MinecraftClient client, BlockPos target) {
        return client.world.isChunkLoaded(target)
            && client.world.getBlockState(target).isAir()
            && client.world.getBlockState(target.up()).isAir()
            && isRetainedFloorSupport(client, target.down());
    }

    private static boolean isRetainedFloorSupport(MinecraftClient client, BlockPos support) {
        var state = client.world.getBlockState(support);
        return state.getFluidState().isEmpty()
            && client.world.getBlockEntity(support) == null
            && !state.getCollisionShape(client.world, support).isEmpty();
    }

    static List<BlockPos> localAlcoveBreakOrder(
        BlockPos target,
        boolean headClear,
        boolean targetClear
    ) {
        List<BlockPos> result = new ArrayList<>(2);
        if (!headClear) result.add(target.up().toImmutable());
        if (!targetClear) result.add(target.toImmutable());
        return List.copyOf(result);
    }

    static PlacementProgram currentEyeFloorPlacementProgram(
        String itemIdentifier,
        String sourceText,
        BlockPos target,
        Vec3d aimPoint,
        Vec3d playerPosition,
        BlockPos standingSupport
    ) {
        String item = stripNamespace(itemIdentifier);
        JsonObject fields = placementFields(item, target, target.down(), Direction.UP);
        bindCurrentViewpoint(
            fields,
            BlockPos.ofFloored(playerPosition),
            aimPoint,
            playerPosition,
            standingSupport
        );
        fields.addProperty("primitive_action", "place");
        fields.addProperty("primitive_role", "place_result");
        fields.addProperty("placement_strategy", "current_eye_support");
        return new PlacementProgram(
            program(List.of(action(0, "place_block", fields, sourceText))),
            target.toImmutable()
        );
    }

    static PlacementProgram localFloorAlcovePlacementProgram(
        String itemIdentifier,
        String sourceText,
        BlockPos target,
        List<BlockPos> clearance,
        Direction exposedFace,
        Vec3d verifiedFirstAim,
        Vec3d playerPosition,
        BlockPos standingSupport
    ) {
        String item = stripNamespace(itemIdentifier);
        List<JsonObject> actions = new ArrayList<>(clearance.size() + 1);
        for (BlockPos block : clearance) {
            JsonObject fields = new JsonObject();
            fields.add("result_coord", coordinate(block));
            bindCurrentViewpoint(
                fields,
                BlockPos.ofFloored(playerPosition),
                actions.isEmpty() ? verifiedFirstAim : faceAim(block, exposedFace),
                playerPosition,
                standingSupport
            );
            fields.addProperty("clicked_face", exposedFace.asString());
            fields.addProperty("primitive_action", "digside");
            fields.addProperty("primitive_role", block.equals(target.up())
                ? "clear_head"
                : "clear_target");
            fields.addProperty("placement_strategy", "local_floor_alcove");
            actions.add(action(
                actions.size(),
                "break_block",
                fields,
                sourceText + (block.equals(target.up()) ? " clear alcove head" : " clear alcove target")
            ));
        }

        JsonObject placeFields = placementFields(item, target, target.down(), Direction.UP);
        bindCurrentViewpoint(
            placeFields,
            BlockPos.ofFloored(playerPosition),
            Vec3d.ofCenter(target.down()).add(0.0, 0.499, 0.0),
            playerPosition,
            standingSupport
        );
        placeFields.addProperty("primitive_action", "place");
        placeFields.addProperty("primitive_role", "place_result");
        placeFields.addProperty("placement_strategy", "local_floor_alcove");
        actions.add(action(actions.size(), "place_block", placeFields, sourceText));
        return new PlacementProgram(program(actions), target.toImmutable());
    }

    private static JsonObject placementFields(
        String item,
        BlockPos target,
        BlockPos clicked,
        Direction clickedFace
    ) {
        JsonObject fields = new JsonObject();
        fields.addProperty("item", item);
        fields.addProperty("result_block", placedBlockForItem(item));
        fields.add("result_coord", coordinate(target));
        fields.add("clicked_block", coordinate(clicked));
        fields.addProperty("clicked_face", clickedFace.asString());
        return fields;
    }

    private static void bindCurrentViewpoint(
        JsonObject fields,
        BlockPos feet,
        Vec3d aimPoint,
        Vec3d playerPosition,
        BlockPos standingSupport
    ) {
        fields.add("preferred_stance", coordinate(feet));
        fields.add("aim_point", vector(aimPoint));
        fields.add("player_pos", vector(playerPosition));
        fields.add("standing_on", coordinate(standingSupport));
    }

    private static Vec3d faceAim(BlockPos block, Direction face) {
        return Vec3d.ofCenter(block).add(
            face.getOffsetX() * 0.499,
            face.getOffsetY() * 0.499,
            face.getOffsetZ() * 0.499
        );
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
        return program(List.of(action(0, type, fields, sourceText)));
    }

    private static JsonObject action(int index, String type, JsonObject fields, String sourceText) {
        JsonObject action = new JsonObject();
        action.addProperty("index", index);
        action.addProperty("source_line", index + 1);
        action.addProperty("source_text", sourceText);
        action.addProperty("type", type);
        action.add("fields", fields);
        return action;
    }

    private static JsonObject program(List<JsonObject> actionList) {
        JsonArray actions = new JsonArray();
        actionList.forEach(actions::add);
        JsonObject program = new JsonObject();
        program.addProperty("schema", "motor_program_v1");
        program.addProperty("fail_stop", true);
        program.add("actions", actions);
        program.add("semantic_markers", new JsonArray());
        return program;
    }

    public static JsonObject coordinate(BlockPos pos) {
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
        /** Keep the grounded clearance actions, leaving the final placement to its own task. */
        Optional<JsonObject> clearanceProgram() {
            if (program.getAsJsonArray("actions").size() == 1) return Optional.empty();
            JsonObject clearance = program.deepCopy();
            JsonArray actions = clearance.getAsJsonArray("actions");
            actions.remove(actions.size() - 1);
            return Optional.of(clearance);
        }
    }
}
