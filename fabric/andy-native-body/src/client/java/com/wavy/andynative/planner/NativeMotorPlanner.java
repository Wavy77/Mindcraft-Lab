package com.wavy.andynative.planner;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MouseCountScaler;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeInventoryAutomation;
import com.wavy.andynative.control.NativeLookController;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;

/**
 * Player-input-only voxel navigator. Classical A* produces walk, jump-step,
 * bounded drop, and conservative dig transitions; execution remains ordinary
 * camera, key, attack, and hotbar input through MotorIntentBus.
 */
public final class NativeMotorPlanner implements PlannerPort {
    private static final double MAX_MOUSE_COUNTS_PER_TICK = 20.0;
    private static final double WAYPOINT_RADIUS = 0.24;
    private static final double SETTLED_HORIZONTAL_SPEED = 0.025;
    private static final int SETTLED_TICKS_REQUIRED = 3;
    private static final long STUCK_TIMEOUT_NANOS = Duration.ofSeconds(4).toNanos();
    private static final int MAX_REPLANS = 4;
    private static final Set<String> PROTECTED_BLOCKS = Set.of(
        "bedrock", "barrier", "chest", "trapped_chest", "barrel",
        "crafting_table", "furnace", "blast_furnace", "smoker", "anvil",
        "enchanting_table", "brewing_stand", "respawn_anchor", "nether_portal",
        "end_portal", "end_portal_frame"
    );
    private static final Set<String> HAZARDS = Set.of(
        "fire", "soul_fire", "cactus", "sweet_berry_bush", "powder_snow",
        "magma_block", "campfire", "soul_campfire"
    );

    private final NativeInventoryAutomation inventoryAutomation = new NativeInventoryAutomation();
    private Vec3d goal;
    private List<VoxelRoutePlanner.RouteStep> route = List.of();
    private int waypointIndex;
    private String state = "idle";
    private String detail = "";
    private String routeMove = "";
    private double remaining;
    private MotorSource motorSource = MotorSource.AUTONOMOUS;
    private double arrivalRadius = 0.65;
    private int settledTicks;
    private int expanded;
    private int plannedBreaks;
    private int completedBreaks;
    private int replans;
    private long planningMillis;
    private long lastProgressNanos;
    private double bestWaypointDistance = Double.POSITIVE_INFINITY;
    private BlockPos diggingBlock;

    @Override
    public synchronized void goTo(Vec3d nextGoal, MotorSource source, double requestedArrivalRadius) {
        goal = nextGoal;
        motorSource = source;
        arrivalRadius = MathHelper.clamp(requestedArrivalRadius, 0.05, 2.0);
        route = List.of();
        waypointIndex = 0;
        settledTicks = 0;
        expanded = 0;
        plannedBreaks = 0;
        completedBreaks = 0;
        replans = 0;
        planningMillis = 0L;
        routeMove = "";
        diggingBlock = null;
        inventoryAutomation.reset();
        state = "planning";
        detail = "route_requested";
    }

    @Override
    public synchronized void cancel(String reason) {
        goal = null;
        route = List.of();
        waypointIndex = 0;
        state = "cancelled";
        detail = reason;
        routeMove = "";
        diggingBlock = null;
        inventoryAutomation.reset();
    }

    @Override
    public synchronized void cancel(MinecraftClient client, String reason) {
        inventoryAutomation.closeOpenedScreen(client);
        cancel(reason);
    }

    @Override
    public synchronized void tick(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        if (goal == null || client.player == null || client.world == null) return;
        if ("planning".equals(state)) {
            plan(client, bus, nowNanos);
            return;
        }
        if ("settling".equals(state)) {
            settle(client, bus, nowNanos);
            return;
        }
        if ("running".equals(state)) navigate(client, bus, nowNanos);
    }

    @Override
    public synchronized RouteProbe probe(MinecraftClient client, Vec3d probeGoal) {
        if (client.player == null || client.world == null) {
            return new RouteProbe(false, 0, 0, Double.POSITIVE_INFINITY, "BODY_NOT_IN_WORLD");
        }
        VoxelRoutePlanner.Result result = VoxelRoutePlanner.findRoute(
            new MinecraftTerrain(client), playerFeet(client), BlockPos.ofFloored(probeGoal)
        );
        return new RouteProbe(
            result.found(), result.steps().size(), result.expanded(), result.cost(), result.reason()
        );
    }

    private void plan(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        long started = System.nanoTime();
        VoxelRoutePlanner.Result result = VoxelRoutePlanner.findRoute(
            new MinecraftTerrain(client), playerFeet(client), BlockPos.ofFloored(goal)
        );
        planningMillis = Math.max(0L, (System.nanoTime() - started) / 1_000_000L);
        expanded = result.expanded();
        if (!result.found()) {
            fail(bus, nowNanos, "route_" + result.status().name().toLowerCase() + ":" + result.reason());
            return;
        }
        route = result.steps();
        waypointIndex = Math.min(1, route.size());
        plannedBreaks = route.stream().mapToInt(step -> step.blocksToBreak().size()).sum();
        completedBreaks = 0;
        bestWaypointDistance = Double.POSITIVE_INFINITY;
        lastProgressNanos = nowNanos;
        detail = "route_found";
        state = route.size() <= 1 ? "settling" : "running";
    }

    private void navigate(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        if (waypointIndex >= route.size()) {
            state = "settling";
            detail = "route_complete_settling";
            settle(client, bus, nowNanos);
            return;
        }
        VoxelRoutePlanner.RouteStep waypoint = route.get(waypointIndex);
        routeMove = waypoint.move().name().toLowerCase();
        BlockPos obstruction = firstObstruction(client, waypoint.blocksToBreak());
        if (obstruction != null) {
            dig(client, bus, obstruction, nowNanos);
            return;
        }
        if (!isBodyClear(client, waypoint.feet())) {
            replanOrFail(client, bus, nowNanos, "route_changed_before_waypoint");
            return;
        }

        Vec3d waypointCenter = Vec3d.ofBottomCenter(waypoint.feet());
        double dx = waypointCenter.x - client.player.getX();
        double dz = waypointCenter.z - client.player.getZ();
        double dy = waypointCenter.y - client.player.getY();
        double horizontal = Math.hypot(dx, dz);
        remaining = horizontalDistanceToGoal(client);
        if (horizontal <= WAYPOINT_RADIUS && Math.abs(dy) <= 0.72) {
            waypointIndex++;
            bestWaypointDistance = Double.POSITIVE_INFINITY;
            lastProgressNanos = nowNanos;
            diggingBlock = null;
            inventoryAutomation.reset();
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
            return;
        }

        double waypointDistance = Math.sqrt(horizontal * horizontal + dy * dy);
        if (waypointDistance + 0.035 < bestWaypointDistance) {
            bestWaypointDistance = waypointDistance;
            lastProgressNanos = nowNanos;
        } else if (nowNanos - lastProgressNanos > STUCK_TIMEOUT_NANOS) {
            replanOrFail(client, bus, nowNanos, "waypoint_progress_timeout");
            return;
        }

        float desiredYaw = (float) Math.toDegrees(Math.atan2(-dx, dz));
        float yawError = MathHelper.wrapDegrees(desiredYaw - client.player.getYaw());
        double rawDx = MouseCountScaler.rawCountsForDegrees(yawError, client.options.getMouseSensitivity().getValue());
        rawDx = MathHelper.clamp(rawDx, -MAX_MOUSE_COUNTS_PER_TICK, MAX_MOUSE_COUNTS_PER_TICK);
        boolean aligned = Math.abs(yawError) < 32.0;
        boolean jump = (waypoint.move() == VoxelRoutePlanner.Move.STEP_UP
            || waypoint.move() == VoxelRoutePlanner.Move.DIG_UP)
            || (client.player.horizontalCollision && client.player.isOnGround());
        boolean sprint = aligned && waypoint.move() == VoxelRoutePlanner.Move.WALK && straightRunLength() >= 4;
        detail = "following_route";
        bus.submit(motorSource, new MotorSnapshot(
            aligned, false, false, false, jump, sprint, false, false, false,
            -1, rawDx, 0.0
        ), nowNanos);
    }

    private void dig(MinecraftClient client, MotorIntentBus bus, BlockPos block, long nowNanos) {
        if (!block.equals(diggingBlock)) {
            diggingBlock = block.toImmutable();
            inventoryAutomation.reset();
            lastProgressNanos = nowNanos;
        }
        if (nowNanos - lastProgressNanos > STUCK_TIMEOUT_NANOS * 4) {
            replanOrFail(client, bus, nowNanos, "dig_progress_timeout");
            return;
        }
        BlockState targetState = client.world.getBlockState(block);
        if (isPassable(client, block)) {
            completedBreaks++;
            diggingBlock = null;
            inventoryAutomation.reset();
            lastProgressNanos = nowNanos;
            return;
        }
        String tool = bestToolItem(client, targetState);
        if (targetState.isToolRequired() && tool.isBlank()) {
            fail(bus, nowNanos, "route_tool_required:" + blockId(targetState));
            return;
        }
        int hotbar = -1;
        if (!tool.isBlank()) {
            NativeInventoryAutomation.Outcome outcome = inventoryAutomation.ensureHotbar(client, tool);
            if (outcome == NativeInventoryAutomation.Outcome.WAITING) {
                detail = "selecting_route_tool";
                bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
                return;
            }
            if (outcome == NativeInventoryAutomation.Outcome.FAILED) {
                fail(bus, nowNanos, "route_tool_selection_failed:" + inventoryAutomation.reason());
                return;
            }
            hotbar = inventoryAutomation.readyHotbarSlot();
        }
        NativeLookController.Aim aim = NativeLookController.aimAt(client, Vec3d.ofCenter(block));
        boolean raycastMatches = client.crosshairTarget instanceof BlockHitResult hit
            && hit.getBlockPos().equals(block);
        boolean attack = aim.aligned(3.0) && raycastMatches;
        detail = attack ? "digging_route" : "aligning_route_dig";
        bus.submit(motorSource, new MotorSnapshot(
            false, false, false, false, false, false, false,
            attack, false, hotbar, aim.mouseDx(), aim.mouseDy()
        ), nowNanos);
    }

    private void settle(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        remaining = horizontalDistanceToGoal(client);
        double dy = goal.y - client.player.getY();
        if (Math.abs(dy) > 1.25 || remaining > 1.25) {
            replanOrFail(client, bus, nowNanos, "settle_position_drifted");
            return;
        }
        // A* resolves integer feet voxels, while interaction stances use a much
        // tighter radius around the voxel center. Once the correct voxel is
        // reached, finish that sub-block approach with ordinary look/forward
        // input instead of asking A* for the same one-node route forever.
        if (remaining > arrivalRadius) {
            if (remaining + 0.01 < bestWaypointDistance) {
                bestWaypointDistance = remaining;
                lastProgressNanos = nowNanos;
            } else if (nowNanos - lastProgressNanos > STUCK_TIMEOUT_NANOS) {
                replanOrFail(client, bus, nowNanos, "fine_approach_progress_timeout");
                return;
            }
            double dx = goal.x - client.player.getX();
            double dz = goal.z - client.player.getZ();
            float desiredYaw = (float) Math.toDegrees(Math.atan2(-dx, dz));
            float yawError = MathHelper.wrapDegrees(desiredYaw - client.player.getYaw());
            double rawDx = MouseCountScaler.rawCountsForDegrees(
                yawError,
                client.options.getMouseSensitivity().getValue()
            );
            rawDx = MathHelper.clamp(rawDx, -MAX_MOUSE_COUNTS_PER_TICK, MAX_MOUSE_COUNTS_PER_TICK);
            boolean aligned = Math.abs(yawError) < 18.0;
            settledTicks = 0;
            detail = "fine_approach_to_goal";
            bus.submit(motorSource, new MotorSnapshot(
                aligned, false, false, false, false, false, false, false, false,
                -1, rawDx, 0.0
            ), nowNanos);
            return;
        }
        bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
        double speed = Math.hypot(client.player.getVelocity().x, client.player.getVelocity().z);
        settledTicks = speed <= SETTLED_HORIZONTAL_SPEED ? settledTicks + 1 : 0;
        detail = "settling_at_goal";
        if (settledTicks >= SETTLED_TICKS_REQUIRED) {
            finishMotorIntent(bus, nowNanos);
            goal = null;
            state = "succeeded";
            detail = "arrived_and_settled";
            routeMove = "";
        }
    }

    private void replanOrFail(MinecraftClient client, MotorIntentBus bus, long nowNanos, String why) {
        if (replans >= MAX_REPLANS) {
            fail(bus, nowNanos, "replan_limit:" + why);
            return;
        }
        replans++;
        inventoryAutomation.closeOpenedScreen(client);
        inventoryAutomation.reset();
        route = List.of();
        waypointIndex = 0;
        settledTicks = 0;
        bestWaypointDistance = Double.POSITIVE_INFINITY;
        lastProgressNanos = nowNanos;
        diggingBlock = null;
        state = "planning";
        detail = "replanning:" + why;
        bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
    }

    private void fail(MotorIntentBus bus, long nowNanos, String why) {
        finishMotorIntent(bus, nowNanos);
        goal = null;
        state = "failed";
        detail = why;
        routeMove = "";
        diggingBlock = null;
        inventoryAutomation.reset();
    }

    private BlockPos firstObstruction(MinecraftClient client, List<BlockPos> blocks) {
        for (BlockPos block : blocks) if (!isPassable(client, block)) return block;
        return null;
    }

    private int straightRunLength() {
        if (waypointIndex <= 0 || waypointIndex >= route.size()) return 0;
        int count = 0;
        int lastDx = 0;
        int lastDz = 0;
        BlockPos previous = route.get(waypointIndex - 1).feet();
        for (int index = waypointIndex; index < route.size(); index++) {
            VoxelRoutePlanner.RouteStep step = route.get(index);
            if (step.move() != VoxelRoutePlanner.Move.WALK || !step.blocksToBreak().isEmpty()) break;
            int dx = step.feet().getX() - previous.getX();
            int dz = step.feet().getZ() - previous.getZ();
            if (count > 0 && (dx != lastDx || dz != lastDz)) break;
            lastDx = dx;
            lastDz = dz;
            previous = step.feet();
            count++;
        }
        return count;
    }

    private double horizontalDistanceToGoal(MinecraftClient client) {
        return Math.hypot(goal.x - client.player.getX(), goal.z - client.player.getZ());
    }

    private void finishMotorIntent(MotorIntentBus bus, long nowNanos) {
        if (motorSource == MotorSource.REPLAY) {
            bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, nowNanos);
        } else {
            bus.release(motorSource);
        }
    }

    @Override
    public synchronized JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("implementation", "native_voxel_astar_v1");
        result.addProperty("state", state);
        result.addProperty("detail", detail);
        result.addProperty("remaining", remaining);
        result.addProperty("arrival_radius", arrivalRadius);
        result.addProperty("motor_source", motorSource.name());
        result.addProperty("route_nodes", route.size());
        result.addProperty("waypoint_index", waypointIndex);
        result.addProperty("route_move", routeMove);
        result.addProperty("expanded_nodes", expanded);
        result.addProperty("planned_breaks", plannedBreaks);
        result.addProperty("completed_breaks", completedBreaks);
        result.addProperty("replans", replans);
        result.addProperty("planning_ms", planningMillis);
        if (diggingBlock != null) result.add("digging_block", coordinate(diggingBlock));
        if (goal != null) {
            JsonObject goalJson = new JsonObject();
            goalJson.addProperty("x", goal.x);
            goalJson.addProperty("y", goal.y);
            goalJson.addProperty("z", goal.z);
            result.add("goal", goalJson);
        }
        if (!route.isEmpty()) {
            JsonArray preview = new JsonArray();
            for (int index = waypointIndex; index < Math.min(route.size(), waypointIndex + 8); index++) {
                VoxelRoutePlanner.RouteStep step = route.get(index);
                JsonObject item = coordinate(step.feet());
                item.addProperty("move", step.move().name().toLowerCase());
                item.addProperty("breaks", step.blocksToBreak().size());
                preview.add(item);
            }
            result.add("route_preview", preview);
        }
        return result;
    }

    private static BlockPos playerFeet(MinecraftClient client) {
        return BlockPos.ofFloored(client.player.getX(), client.player.getY() + 0.01, client.player.getZ());
    }

    private static boolean isBodyClear(MinecraftClient client, BlockPos feet) {
        return isPassable(client, feet) && isPassable(client, feet.up());
    }

    private static boolean isPassable(MinecraftClient client, BlockPos pos) {
        BlockState state = client.world.getBlockState(pos);
        return state.getFluidState().isEmpty()
            && !HAZARDS.contains(blockId(state))
            && state.getCollisionShape(client.world, pos).isEmpty();
    }

    private static String bestToolItem(MinecraftClient client, BlockState state) {
        float bestSpeed = 1.0F;
        String best = "";
        for (int slot = 0; slot < 36; slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty()) continue;
            if (state.isToolRequired() && !stack.isSuitableFor(state)) continue;
            float speed = stack.getMiningSpeedMultiplier(state);
            if (speed > bestSpeed) {
                bestSpeed = speed;
                best = Registries.ITEM.getId(stack.getItem()).getPath();
            }
        }
        return best;
    }

    private static String blockId(BlockState state) {
        return Registries.BLOCK.getId(state.getBlock()).getPath();
    }

    private static JsonObject coordinate(BlockPos pos) {
        JsonObject result = new JsonObject();
        result.addProperty("x", pos.getX());
        result.addProperty("y", pos.getY());
        result.addProperty("z", pos.getZ());
        return result;
    }

    private static final class MinecraftTerrain implements VoxelRoutePlanner.Terrain {
        private final MinecraftClient client;

        private MinecraftTerrain(MinecraftClient client) {
            this.client = client;
        }

        @Override
        public boolean isPassable(BlockPos pos) {
            return NativeMotorPlanner.isPassable(client, pos);
        }

        @Override
        public boolean hasSupport(BlockPos pos) {
            BlockState state = client.world.getBlockState(pos);
            return state.getFluidState().isEmpty()
                && !HAZARDS.contains(blockId(state))
                && !state.getCollisionShape(client.world, pos).isEmpty();
        }

        @Override
        public double breakCost(BlockPos pos) {
            if (isPassable(pos)) return 0.0;
            BlockState state = client.world.getBlockState(pos);
            String path = blockId(state);
            if (!state.getFluidState().isEmpty()
                || HAZARDS.contains(path)
                || PROTECTED_BLOCKS.contains(path)
                || client.world.getBlockEntity(pos) != null) {
                return Double.POSITIVE_INFINITY;
            }
            float hardness = state.getHardness(client.world, pos);
            if (hardness < 0.0F) return Double.POSITIVE_INFINITY;
            boolean natural = state.isIn(BlockTags.PICKAXE_MINEABLE)
                || state.isIn(BlockTags.SHOVEL_MINEABLE)
                || state.isIn(BlockTags.AXE_MINEABLE)
                || state.isIn(BlockTags.LOGS)
                || state.isIn(BlockTags.LEAVES);
            if (!natural) return Double.POSITIVE_INFINITY;
            String tool = bestToolItem(client, state);
            if (state.isToolRequired() && tool.isBlank()) return Double.POSITIVE_INFINITY;
            float speed = 1.0F;
            if (!tool.isBlank()) {
                for (int slot = 0; slot < 36; slot++) {
                    ItemStack stack = client.player.getInventory().getStack(slot);
                    if (!stack.isEmpty() && Registries.ITEM.getId(stack.getItem()).getPath().equals(tool)) {
                        speed = Math.max(speed, stack.getMiningSpeedMultiplier(state));
                    }
                }
            }
            return 4.0 + Math.max(0.0, hardness) * 5.0 / Math.max(1.0, speed);
        }
    }
}
