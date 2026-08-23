package com.wavy.andynative.replay;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MouseCountScaler;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.control.NativeInventoryAutomation;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.task.NativeTargeting;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;

public final class MotorProgramReplay {
    private static final long ACTION_TIMEOUT_NANOS = 240_000_000_000L;
    private static final double MAX_MOUSE_COUNTS = 20.0;
    // Vanilla movement advances in discrete, momentum-bearing steps. Requiring
    // an eight-centimetre center lock makes the body orbit a stance after a
    // perfectly ordinary final step; eighteen centimetres is still precise
    // enough for the prevalidated four-block interaction raycast.
    private static final double INTERACTION_ARRIVAL_RADIUS = 0.18;

    private JsonObject program;
    private JsonArray actions = new JsonArray();
    private int actionIndex;
    private long actionStartedNanos;
    private String state = "empty";
    private String reason = "";
    private String preState = "";
    private String observedState = "";
    private String phase = "idle";
    private NativeTargeting.InteractionStance interactionStance;
    private boolean interactionNavigationStarted;
    private boolean interactionStanceReached;
    private final NativeInventoryAutomation inventoryAutomation = new NativeInventoryAutomation();
    private boolean statusChanged;

    public synchronized void load(JsonObject nextProgram) {
        if (!nextProgram.has("schema") || !"motor_program_v1".equals(nextProgram.get("schema").getAsString())) {
            throw new IllegalArgumentException("Unsupported motor program schema");
        }
        if (!nextProgram.has("actions") || !nextProgram.get("actions").isJsonArray()) {
            throw new IllegalArgumentException("Motor program has no actions");
        }
        program = nextProgram.deepCopy();
        actions = program.getAsJsonArray("actions");
        actionIndex = 0;
        actionStartedNanos = 0L;
        state = "loaded";
        reason = "";
        preState = "";
        observedState = "";
        setPhase("loaded");
        interactionStance = null;
        interactionNavigationStarted = false;
        interactionStanceReached = false;
        inventoryAutomation.reset();
        statusChanged = true;
    }

    public synchronized void start(MotorIntentBus bus) {
        if (program == null) throw new IllegalStateException("No motor program loaded");
        if (actions.isEmpty()) {
            state = "succeeded";
            return;
        }
        bus.setReplayActive(true);
        bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, System.nanoTime());
        state = "running";
        setPhase("starting");
        actionStartedNanos = 0L;
    }

    public synchronized void cancel(MotorIntentBus bus, PlannerPort planner, String why) {
        planner.cancel(why);
        inventoryAutomation.reset();
        bus.release(MotorSource.REPLAY);
        if ("running".equals(state)) {
            state = "interrupted";
            reason = why;
            setPhase("interrupted");
            statusChanged = true;
        }
    }

    public synchronized void cancel(
        MinecraftClient client,
        MotorIntentBus bus,
        PlannerPort planner,
        String why
    ) {
        inventoryAutomation.closeOpenedScreen(client);
        planner.cancel(client, why);
        inventoryAutomation.reset();
        bus.release(MotorSource.REPLAY);
        if ("running".equals(state)) {
            state = "interrupted";
            reason = why;
            setPhase("interrupted");
            statusChanged = true;
        }
    }

    public synchronized void tick(
        MinecraftClient client,
        MotorIntentBus bus,
        PlannerPort planner,
        long nowNanos
    ) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) {
            planner.cancel("replay_body_not_in_world");
            fail(bus, "BODY_NOT_IN_WORLD", "");
            return;
        }
        JsonObject action = actions.get(actionIndex).getAsJsonObject();
        if (actionStartedNanos == 0L) {
            actionStartedNanos = nowNanos;
            BlockPos initialTarget = outcomeTarget(action);
            preState = initialTarget == null ? "" : blockId(client, initialTarget);
            setPhase("resolving_target");
            interactionStance = null;
            interactionNavigationStarted = false;
            interactionStanceReached = false;
            inventoryAutomation.reset();
        }
        if (nowNanos - actionStartedNanos > ACTION_TIMEOUT_NANOS) {
            planner.cancel("replay_action_timeout");
            fail(bus, "ACTION_TIMEOUT", observedState);
            return;
        }
        if (action.has("condition") && !action.get("condition").isJsonNull()) {
            if (!action.get("condition").isJsonObject()) {
                fail(bus, "INVALID_CONDITION", action.get("condition").toString());
                return;
            }
            if (!conditionSatisfied(client, action.getAsJsonObject("condition"))) {
                succeedAction(bus);
                return;
            }
        }

        String type = action.get("type").getAsString();
        switch (type) {
            case "move", "jump_to" -> tickMovement(client, bus, action, type.equals("jump_to"), nowNanos);
            case "break_block" -> tickInteraction(client, bus, planner, action, true, nowNanos);
            case "place_block", "place_fluid", "use_bucket", "use_item_on_block" ->
                tickInteraction(client, bus, planner, action, false, nowNanos);
            default -> fail(bus, "UNSUPPORTED_ACTION", type);
        }
    }

    private void tickMovement(MinecraftClient client, MotorIntentBus bus, JsonObject action, boolean jump, long now) {
        BlockPos target = actionCoord(action, "result_coord", "to_coord");
        if (target == null) {
            fail(bus, "MISSING_TARGET_COORDINATE", "");
            return;
        }
        Vec3d goal = Vec3d.ofBottomCenter(target);
        double dx = goal.x - client.player.getX();
        double dz = goal.z - client.player.getZ();
        double distance = Math.hypot(dx, dz);
        if (distance <= 0.65 && Math.abs(goal.y - client.player.getY()) <= 1.25) {
            succeedAction(bus);
            return;
        }
        bus.submit(MotorSource.REPLAY, movementToward(client, dx, dz, jump), now);
    }

    private void tickInteraction(
        MinecraftClient client,
        MotorIntentBus bus,
        PlannerPort planner,
        JsonObject action,
        boolean breaking,
        long now
    ) {
        BlockPos outcomeTarget = outcomeTarget(action);
        BlockPos aimTarget = actionCoord(action, "clicked_block", "result_coord");
        if (outcomeTarget == null || aimTarget == null) {
            fail(bus, "MISSING_TARGET_COORDINATE", "");
            return;
        }
        observedState = blockId(client, outcomeTarget);
        if (breaking && (client.world.getBlockState(outcomeTarget).isAir()
            || !client.world.getBlockState(outcomeTarget).getFluidState().isEmpty())) {
            planner.cancel("replay_interaction_complete");
            succeedAction(bus);
            return;
        }
        if (!breaking && placementSatisfied(client, outcomeTarget, action)) {
            planner.cancel("replay_interaction_complete");
            succeedAction(bus);
            return;
        }

        int hotbar;
        if (breaking) {
            BlockState targetState = client.world.getBlockState(outcomeTarget);
            String tool = bestToolItem(client, targetState);
            if (targetState.isToolRequired() && tool.isBlank()) {
                planner.cancel("replay_suitable_tool_missing");
                fail(bus, "SUITABLE_TOOL_NOT_AVAILABLE", observedState);
                return;
            }
            hotbar = ensureHotbar(client, bus, tool, now);
        } else {
            String required = requiredItem(action);
            if (required.isBlank()) {
                fail(bus, "MISSING_REQUIRED_ITEM", observedState);
                return;
            }
            hotbar = ensureHotbar(client, bus, required, now);
        }
        if (hotbar == Integer.MIN_VALUE) return;
        if (hotbar < -1) {
            planner.cancel("replay_inventory_selection_failed");
            fail(bus, inventoryAutomation.reason(), breaking ? observedState : requiredItem(action));
            return;
        }

        if (interactionStance == null) {
            Vec3d aimPoint = interactionAimPoint(action, aimTarget);
            interactionStance = NativeTargeting.findInteractionStance(
                client,
                aimTarget,
                aimPoint,
                breaking ? null : outcomeTarget
            ).orElse(null);
            if (interactionStance == null) {
                planner.cancel("replay_no_interaction_stance");
                fail(bus, "NO_REACHABLE_INTERACTION_STANCE", observedState);
                return;
            }
        }
        Vec3d stanceGoal = Vec3d.ofBottomCenter(interactionStance.feet());
        if (!interactionStanceReached) {
            if (!interactionNavigationStarted) {
                planner.goTo(stanceGoal, MotorSource.REPLAY, INTERACTION_ARRIVAL_RADIUS);
                interactionNavigationStarted = true;
            }
            String plannerState = planner.status().has("state")
                ? planner.status().get("state").getAsString()
                : "unknown";
            if (!"succeeded".equals(plannerState)) {
                setPhase("navigating_to_interaction_stance");
                if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
                    String plannerDetail = planner.status().has("detail")
                        ? planner.status().get("detail").getAsString()
                        : "unknown";
                    fail(
                        bus,
                        "INTERACTION_NAVIGATION_" + plannerState.toUpperCase() + ":" + plannerDetail,
                        observedState
                    );
                }
                return;
            }
            planner.cancel("replay_interaction_stance_reached");
            interactionNavigationStarted = false;
            interactionStanceReached = true;
        }

        // A collision or another entity can displace Andy after the planner reports
        // success. Reacquire the precise stance instead of aiming through an occluding
        // neighboring block or allowing an attack against the wrong raycast target.
        double stanceDistance = new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ())
            .distanceTo(stanceGoal);
        if (stanceDistance > INTERACTION_ARRIVAL_RADIUS + 0.04) {
            interactionStanceReached = false;
            interactionNavigationStarted = false;
            planner.goTo(stanceGoal, MotorSource.REPLAY, INTERACTION_ARRIVAL_RADIUS);
            interactionNavigationStarted = true;
            setPhase("reacquiring_interaction_stance");
            return;
        }

        NativeLookController.Aim look = NativeLookController.aimAt(client, interactionStance.aimPoint());
        boolean raycastMatches = client.crosshairTarget instanceof BlockHitResult hit
            && hit.getBlockPos().equals(aimTarget)
            && expectedFace(action).map(face -> hit.getSide() == face).orElse(true);
        boolean aligned = look.aligned(3.0) && raycastMatches;
        setPhase(aligned ? (breaking ? "holding_attack" : "holding_use") : "aligning_raycast");
        bus.submit(MotorSource.REPLAY, new MotorSnapshot(
            false, false, false, false, false, false, false,
            breaking && aligned,
            !breaking && aligned,
            hotbar,
            look.mouseDx(),
            look.mouseDy()
        ), now);
    }

    private MotorSnapshot movementToward(MinecraftClient client, double dx, double dz, boolean jump) {
        float desiredYaw = (float) Math.toDegrees(Math.atan2(-dx, dz));
        float yawError = MathHelper.wrapDegrees(desiredYaw - client.player.getYaw());
        double mouseDx = rawCounts(client, yawError);
        boolean aligned = Math.abs(yawError) < 28.0;
        return new MotorSnapshot(
            aligned, false, false, false,
            jump && client.player.horizontalCollision && client.player.isOnGround(),
            aligned && Math.hypot(dx, dz) > 4.0,
            false, false, false, -1, mouseDx, 0.0
        );
    }

    private double rawCounts(MinecraftClient client, double degrees) {
        return MathHelper.clamp(
            MouseCountScaler.rawCountsForDegrees(degrees, client.options.getMouseSensitivity().getValue()),
            -MAX_MOUSE_COUNTS,
            MAX_MOUSE_COUNTS
        );
    }

    private boolean placementSatisfied(MinecraftClient client, BlockPos target, JsonObject action) {
        String type = action.get("type").getAsString();
        BlockState stateAtTarget = client.world.getBlockState(target);
        if ("place_fluid".equals(type) || "use_bucket".equals(type)) {
            return !stateAtTarget.getFluidState().isEmpty();
        }
        String required = requiredItem(action);
        if (required.isBlank() || "use_item_on_block".equals(type)) return false;
        JsonObject fields = action.getAsJsonObject("fields");
        String expected = fields != null && fields.has("result_block")
            ? fields.get("result_block").getAsString()
            : required;
        String block = Registries.BLOCK.getId(stateAtTarget.getBlock()).getPath();
        return block.equals(stripNamespace(expected));
    }

    private int ensureHotbar(MinecraftClient client, MotorIntentBus bus, String item, long now) {
        if (item.isBlank()) return -1;
        NativeInventoryAutomation.Outcome outcome = inventoryAutomation.ensureHotbar(client, item);
        if (outcome == NativeInventoryAutomation.Outcome.WAITING) {
            setPhase("selecting_hotbar_item");
            bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, now);
            return Integer.MIN_VALUE;
        }
        if (outcome == NativeInventoryAutomation.Outcome.FAILED) {
            inventoryAutomation.closeOpenedScreen(client);
            return -2;
        }
        return inventoryAutomation.readyHotbarSlot();
    }

    private String bestToolItem(MinecraftClient client, BlockState state) {
        float bestSpeed = 1.0F;
        String best = "";
        for (int slot = 0; slot < 36; slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty()) continue;
            if (state.isToolRequired() && !stack.isSuitableFor(state)) continue;
            float speed = stack.getMiningSpeedMultiplier(state);
            if (speed > bestSpeed) {
                bestSpeed = speed;
                best = Registries.ITEM.getId(stack.getItem()).toString();
            }
        }
        return best;
    }

    private Vec3d interactionAimPoint(JsonObject action, BlockPos clickedBlock) {
        Direction face = expectedFace(action).orElse(null);
        Vec3d center = Vec3d.ofCenter(clickedBlock);
        // Keep the endpoint just inside the clicked block.  An endpoint just
        // outside the face can make the stance preflight raycast report MISS,
        // even though the same camera direction would visibly target the face.
        return face == null ? center : center.add(
            face.getOffsetX() * 0.499,
            face.getOffsetY() * 0.499,
            face.getOffsetZ() * 0.499
        );
    }

    private java.util.Optional<Direction> expectedFace(JsonObject action) {
        JsonObject fields = action.getAsJsonObject("fields");
        if (fields == null || !fields.has("clicked_face")) return java.util.Optional.empty();
        return java.util.Optional.ofNullable(Direction.byId(fields.get("clicked_face").getAsString()));
    }

    private boolean conditionSatisfied(MinecraftClient client, JsonObject condition) {
        String type = condition.get("type").getAsString();
        boolean matched;
        if ("block".equals(type)) {
            JsonObject coord = condition.getAsJsonObject("coord");
            BlockPos pos = new BlockPos(coord.get("x").getAsInt(), coord.get("y").getAsInt(), coord.get("z").getAsInt());
            String actual = Registries.BLOCK.getId(client.world.getBlockState(pos).getBlock()).getPath();
            matched = actual.equals(stripNamespace(condition.get("value").getAsString()));
        } else if ("item".equals(type)) {
            String expected = stripNamespace(condition.get("value").getAsString());
            matched = false;
            for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
                ItemStack stack = client.player.getInventory().getStack(slot);
                if (!stack.isEmpty() && Registries.ITEM.getId(stack.getItem()).getPath().equals(expected)) {
                    matched = true;
                    break;
                }
            }
        } else {
            throw new IllegalArgumentException("Unknown condition type " + type);
        }
        return condition.has("negated") && condition.get("negated").getAsBoolean() ? !matched : matched;
    }

    private String requiredItem(JsonObject action) {
        JsonObject fields = action.getAsJsonObject("fields");
        return fields != null && fields.has("item") ? fields.get("item").getAsString() : "";
    }

    private BlockPos outcomeTarget(JsonObject action) {
        return actionCoord(action, "result_coord", "clicked_block", "to_coord");
    }

    private BlockPos actionCoord(JsonObject action, String... keys) {
        JsonObject fields = action.getAsJsonObject("fields");
        if (fields == null) return null;
        for (String key : keys) {
            if (!fields.has(key) || !fields.get(key).isJsonObject()) continue;
            JsonObject coord = fields.getAsJsonObject(key);
            return new BlockPos(coord.get("x").getAsInt(), coord.get("y").getAsInt(), coord.get("z").getAsInt());
        }
        return null;
    }

    private String blockId(MinecraftClient client, BlockPos pos) {
        return Registries.BLOCK.getId(client.world.getBlockState(pos).getBlock()).toString();
    }

    private void succeedAction(MotorIntentBus bus) {
        bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, System.nanoTime());
        actionIndex++;
        actionStartedNanos = 0L;
        preState = "";
        observedState = "";
        setPhase("action_complete");
        interactionStance = null;
        interactionNavigationStarted = false;
        interactionStanceReached = false;
        inventoryAutomation.reset();
        if (actionIndex >= actions.size()) {
            bus.release(MotorSource.REPLAY);
            state = "succeeded";
            reason = "program_complete";
            statusChanged = true;
        }
    }

    private void fail(MotorIntentBus bus, String why, String observed) {
        bus.release(MotorSource.REPLAY);
        state = "failed";
        reason = why;
        observedState = observed;
        setPhase("failed");
        statusChanged = true;
    }

    public synchronized JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "motor_program_status_v1");
        result.addProperty("state", state);
        result.addProperty("action_index", actionIndex);
        result.addProperty("reason", reason);
        result.addProperty("phase", phase);
        result.addProperty("pre_state", preState);
        result.addProperty("observed_state", observedState);
        if (actionIndex < actions.size()) {
            JsonObject action = actions.get(actionIndex).getAsJsonObject();
            if (action.has("source_line")) result.addProperty("source_line", action.get("source_line").getAsInt());
            if (action.has("source_text")) result.addProperty("source_text", action.get("source_text").getAsString());
        }
        if (interactionStance != null) {
            JsonObject stance = new JsonObject();
            stance.addProperty("x", interactionStance.feet().getX());
            stance.addProperty("y", interactionStance.feet().getY());
            stance.addProperty("z", interactionStance.feet().getZ());
            result.add("interaction_stance", stance);
        }
        return result;
    }

    public synchronized boolean consumeStatusChanged() {
        boolean changed = statusChanged;
        statusChanged = false;
        return changed;
    }

    private void setPhase(String nextPhase) {
        if (!nextPhase.equals(phase)) {
            phase = nextPhase;
            statusChanged = true;
        }
    }

    private static String stripNamespace(String identifier) {
        int separator = identifier.indexOf(':');
        return separator < 0 ? identifier : identifier.substring(separator + 1);
    }

}
