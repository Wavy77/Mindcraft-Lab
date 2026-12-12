package com.wavy.andynative.record;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.ipc.InboundCommand;
import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.Screen;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.entity.player.PlayerInventory;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.EntityHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class MotorEpisodeRecorder {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/recorder");
    private static final Gson GSON = new Gson();

    private BufferedWriter writer;
    private MessageDigest digest;
    private Path episodePath;
    private MotorSnapshot previousMotor = MotorSnapshot.NEUTRAL;
    private String previousRaycast = "";
    private String previousInventory = "";
    private String previousScreen = "";
    private long lastPoseTick = Long.MIN_VALUE;
    private long eventCount;

    public synchronized boolean isRecording() {
        return writer != null;
    }

    public synchronized Path start(MinecraftClient client, String trigger) throws IOException {
        if (isRecording()) {
            return episodePath;
        }
        Path directory = client.runDirectory.toPath().resolve("andy-native").resolve("episodes");
        Files.createDirectories(directory);
        String timestamp = DateTimeFormatter.ISO_INSTANT.format(Instant.now()).replace(':', '-');
        episodePath = directory.resolve("motor_episode_" + timestamp + ".partial.jsonl");
        writer = Files.newBufferedWriter(episodePath, StandardCharsets.UTF_8);
        try {
            digest = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
        previousMotor = MotorSnapshot.NEUTRAL;
        previousRaycast = "";
        previousInventory = "";
        previousScreen = screenIdentity(client.currentScreen);
        lastPoseTick = Long.MIN_VALUE;
        eventCount = 0;

        JsonObject header = baseEvent("episode.header", 0L);
        header.addProperty("schema", "raw_motor_episode_v1");
        header.addProperty("trigger", trigger);
        header.addProperty("minecraft_version", client.getGameVersion());
        header.addProperty("fabric_loader_version", FabricLoader.getInstance()
            .getModContainer("fabricloader").map(container -> container.getMetadata().getVersion().getFriendlyString()).orElse("unknown"));
        header.addProperty("mod_version", FabricLoader.getInstance()
            .getModContainer("andy_native_body").map(container -> container.getMetadata().getVersion().getFriendlyString()).orElse("unknown"));
        header.addProperty("protocol_version", 1);
        header.addProperty("player", client.getSession().getUsername());
        header.addProperty("mouse_sensitivity", client.options.getMouseSensitivity().getValue());
        header.addProperty("dimension", client.world == null ? "not_joined" : client.world.getRegistryKey().getValue().toString());
        header.addProperty("started_at", Instant.now().toString());
        header.addProperty("initial_screen", previousScreen);
        header.addProperty("semantic_event_version", 1);
        append(header, true);
        LOGGER.info("Started motor episode {}", episodePath);
        return episodePath;
    }

    public synchronized Path stop(String reason) {
        if (!isRecording()) {
            return null;
        }
        Path partial = episodePath;
        Path completed = Path.of(partial.toString().replace(".partial.jsonl", ".jsonl"));
        try {
            String contentHash = HexFormat.of().formatHex(digest.digest());
            JsonObject footer = baseEvent("episode.footer", 0L);
            footer.addProperty("stopped_at", Instant.now().toString());
            footer.addProperty("termination_reason", reason);
            footer.addProperty("event_count", eventCount);
            footer.addProperty("content_sha256", contentHash);
            append(footer, false);
            writer.flush();
            writer.close();
            try {
                Files.move(partial, completed, StandardCopyOption.ATOMIC_MOVE);
            } catch (IOException atomicMoveUnavailable) {
                Files.move(partial, completed);
            }
        } catch (IOException error) {
            LOGGER.warn("Could not finalize motor episode {}", episodePath, error);
        } finally {
            writer = null;
            digest = null;
            episodePath = null;
        }
        LOGGER.info("Stopped motor episode {}", completed);
        return completed;
    }

    public synchronized void recordApplied(
        MinecraftClient client,
        long clientTick,
        MotorSource source,
        MotorSnapshot motor
    ) {
        if (!isRecording()) {
            return;
        }
        try {
            if (!motor.withoutMouseDelta().equals(previousMotor.withoutMouseDelta())
                || motor.mouseDx() != 0.0 || motor.mouseDy() != 0.0) {
                JsonObject event = baseEvent("motor.applied", clientTick);
                event.addProperty("source", source.name());
                event.add("motor", motor.toJson());
                append(event, true);
                previousMotor = motor;
            }

            if (client.player != null && (clientTick - lastPoseTick >= 1 || clientTick % 10 == 0)) {
                JsonObject pose = baseEvent("body.pose", clientTick);
                pose.addProperty("x", client.player.getX());
                pose.addProperty("y", client.player.getY());
                pose.addProperty("z", client.player.getZ());
                pose.addProperty("yaw", client.player.getYaw());
                pose.addProperty("pitch", client.player.getPitch());
                Vec3d velocity = client.player.getVelocity();
                pose.addProperty("velocity_x", velocity.x);
                pose.addProperty("velocity_y", velocity.y);
                pose.addProperty("velocity_z", velocity.z);
                pose.addProperty("on_ground", client.player.isOnGround());
                if (client.player.isOnGround()) client.player.supportingBlockPos.ifPresent(support -> {
                    JsonObject block = new JsonObject();
                    block.addProperty("x", support.getX()); block.addProperty("y", support.getY()); block.addProperty("z", support.getZ());
                    pose.add("supporting_block", block);
                });
                pose.addProperty("horizontal_collision", client.player.horizontalCollision);
                pose.addProperty("health", client.player.getHealth());
                pose.addProperty("food", client.player.getHungerManager().getFoodLevel());
                pose.addProperty("hotbar_slot", client.player.getInventory().getSelectedSlot());
                append(pose, true);
                lastPoseTick = clientTick;
            }

            String raycast = raycastSignature(client, client.crosshairTarget);
            if (!raycast.equals(previousRaycast)) {
                JsonObject event = baseEvent("raycast.changed", clientTick);
                event.addProperty("target", raycast);
                append(event, true);
                previousRaycast = raycast;
            }

            if (client.player != null) {
                String inventory = inventorySignature(client.player.getInventory());
                if (!inventory.equals(previousInventory)) {
                    JsonObject event = baseEvent("inventory.changed", clientTick);
                    event.addProperty("signature", inventory);
                    event.add("hotbar", hotbarJson(client.player.getInventory()));
                    append(event, true);
                    previousInventory = inventory;
                }
            }
        } catch (IOException error) {
            LOGGER.warn("Motor episode write failed; closing recorder", error);
            stop("write_error");
        }
    }

    public synchronized void recordIngress(InboundCommand command, long clientTick) {
        if (!isRecording()) return;
        String type = command.envelope().type();
        if (!"motor.state".equals(type) && !"camera.delta".equals(type)
            && !"hotbar.select".equals(type) && !"local.instruction".equals(type)) {
            return;
        }
        try {
            JsonObject event = baseEvent("input.ingress", clientTick);
            event.addProperty("message_type", type);
            event.addProperty("peer_role", command.peer().role());
            event.addProperty("sequence", command.envelope().sequence());
            event.addProperty("correlation_id", command.envelope().correlationId());
            event.addProperty("source_nanos", command.envelope().sourceNanos());
            event.addProperty("body_receipt_nanos", command.receivedNanos());
            event.add("payload", command.envelope().payload().deepCopy());
            append(event, true);
        } catch (IOException error) {
            LOGGER.warn("Motor episode ingress write failed; closing recorder", error);
            stop("write_error");
        }
    }

    public synchronized void recordScreenChanged(Screen screen, long clientTick) {
        if (!isRecording()) return;
        String current = screenIdentity(screen);
        if (current.equals(previousScreen)) return;
        try {
            JsonObject event = baseEvent("screen.changed", clientTick);
            event.addProperty("screen", current);
            event.addProperty("open", screen != null);
            if (screen != null) {
                event.addProperty("title", screen.getTitle().getString());
            }
            append(event, true);
            previousScreen = current;
        } catch (IOException error) {
            LOGGER.warn("Motor episode screen-event write failed; closing recorder", error);
            stop("write_error");
        }
    }

    public synchronized void recordSemantic(String type, JsonObject payload, long clientTick) {
        if (!isRecording()) return;
        try {
            JsonObject event = baseEvent(type, clientTick);
            if (payload != null) {
                for (String key : payload.keySet()) {
                    event.add(key, payload.get(key).deepCopy());
                }
            }
            append(event, true);
        } catch (IOException error) {
            LOGGER.warn("Motor episode semantic-event write failed; closing recorder", error);
            stop("write_error");
        }
    }

    private JsonObject baseEvent(String type, long clientTick) {
        JsonObject object = new JsonObject();
        object.addProperty("type", type);
        object.addProperty("monotonic_nanos", System.nanoTime());
        object.addProperty("wall_time", Instant.now().toString());
        object.addProperty("client_tick", clientTick);
        return object;
    }

    private void append(JsonObject event, boolean includeInDigest) throws IOException {
        String line = GSON.toJson(event) + "\n";
        writer.write(line);
        writer.flush();
        if (includeInDigest) {
            digest.update(line.getBytes(StandardCharsets.UTF_8));
        }
        eventCount++;
    }

    private static String raycastSignature(MinecraftClient client, HitResult hit) {
        if (hit == null || hit.getType() == HitResult.Type.MISS) {
            return "miss";
        }
        if (hit instanceof BlockHitResult block) {
            String blockId = client.world == null
                ? "unknown"
                : Registries.BLOCK.getId(client.world.getBlockState(block.getBlockPos()).getBlock()).toString();
            String fluid = client.world == null || client.world.getFluidState(block.getBlockPos()).isEmpty()
                ? "empty"
                : Registries.FLUID.getId(client.world.getFluidState(block.getBlockPos()).getFluid()).toString();
            return "block:" + block.getBlockPos().toShortString() + ":" + block.getSide().asString()
                + ":" + blockId + ":fluid=" + fluid;
        }
        if (hit instanceof EntityHitResult entity) {
            return "entity:" + entity.getEntity().getUuidAsString();
        }
        return hit.getType().name().toLowerCase();
    }

    private static String inventorySignature(PlayerInventory inventory) {
        StringBuilder builder = new StringBuilder();
        for (int index = 0; index < inventory.size(); index++) {
            ItemStack stack = inventory.getStack(index);
            if (!stack.isEmpty()) {
                builder.append(index)
                    .append(':')
                    .append(Registries.ITEM.getId(stack.getItem()))
                    .append(':')
                    .append(stack.getCount())
                    .append('|');
            }
        }
        return builder.toString();
    }

    private static JsonArray hotbarJson(PlayerInventory inventory) {
        JsonArray hotbar = new JsonArray();
        for (int index = 0; index < 9; index++) {
            ItemStack stack = inventory.getStack(index);
            JsonObject item = new JsonObject();
            item.addProperty("slot", index);
            item.addProperty("item", stack.isEmpty() ? "air" : Registries.ITEM.getId(stack.getItem()).toString());
            item.addProperty("count", stack.getCount());
            hotbar.add(item);
        }
        return hotbar;
    }

    private static String screenIdentity(Screen screen) {
        return screen == null ? "world" : screen.getClass().getName();
    }
}
