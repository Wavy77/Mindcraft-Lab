package com.wavy.andynative.motor;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonObject;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import net.minecraft.util.math.MathHelper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Persistent timing profile for the closed-loop tower-one-block motor skill. */
public final class TowerTimingMemory {
    public static final int DEFAULT_USE_DELAY_TICKS = 4;
    public static final int MIN_USE_DELAY_TICKS = 2;
    public static final int MAX_USE_DELAY_TICKS = 8;
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/motor_memory");
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();

    private final Path path;
    private StoredMemory stored;

    public TowerTimingMemory(Path path) {
        this.path = path;
        this.stored = read(path);
        normalize();
    }

    public synchronized int preferredUseDelayTicks() {
        return stored.tower_one_block.use_delay_ticks;
    }

    public synchronized void recordTooEarly() {
        stored.tower_one_block.early_feedback++;
        stored.tower_one_block.use_delay_ticks = clamp(stored.tower_one_block.use_delay_ticks + 1);
        persist();
    }

    public synchronized void recordTooLate() {
        stored.tower_one_block.late_feedback++;
        stored.tower_one_block.use_delay_ticks = clamp(stored.tower_one_block.use_delay_ticks - 1);
        persist();
    }

    public synchronized void recordSuccess(int observedDelayTicks) {
        TowerProfile profile = stored.tower_one_block;
        int observed = clamp(observedDelayTicks);
        profile.successes++;
        profile.use_delay_ticks = profile.successes == 1
            ? observed
            : clamp((int) Math.round(profile.use_delay_ticks * 0.75 + observed * 0.25));
        profile.updated_at = Instant.now().toString();
        persist();
    }

    public synchronized JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "andy_native_motor_memory_v1");
        result.addProperty("skill", "tower_one_block");
        result.addProperty("use_delay_ticks", stored.tower_one_block.use_delay_ticks);
        result.addProperty("successes", stored.tower_one_block.successes);
        result.addProperty("early_feedback", stored.tower_one_block.early_feedback);
        result.addProperty("late_feedback", stored.tower_one_block.late_feedback);
        result.addProperty("path", path == null ? "in_memory" : path.toAbsolutePath().toString());
        return result;
    }

    private void normalize() {
        if (stored == null) stored = new StoredMemory();
        if (stored.tower_one_block == null) stored.tower_one_block = new TowerProfile();
        stored.schema = "andy_native_motor_memory_v1";
        stored.tower_one_block.use_delay_ticks = clamp(stored.tower_one_block.use_delay_ticks);
    }

    private void persist() {
        stored.tower_one_block.updated_at = Instant.now().toString();
        if (path == null) return;
        try {
            Files.createDirectories(path.toAbsolutePath().getParent());
            Path temporary = path.resolveSibling(path.getFileName() + ".new");
            Files.writeString(temporary, GSON.toJson(stored) + "\n", StandardCharsets.UTF_8);
            try {
                Files.move(
                    temporary,
                    path,
                    StandardCopyOption.ATOMIC_MOVE,
                    StandardCopyOption.REPLACE_EXISTING
                );
            } catch (AtomicMoveNotSupportedException unsupported) {
                Files.move(temporary, path, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException error) {
            LOGGER.warn("Could not persist tower motor timing to {}", path, error);
        }
    }

    private static StoredMemory read(Path path) {
        if (path == null || !Files.isRegularFile(path)) return new StoredMemory();
        try {
            StoredMemory parsed = GSON.fromJson(Files.readString(path, StandardCharsets.UTF_8), StoredMemory.class);
            return parsed == null ? new StoredMemory() : parsed;
        } catch (Exception error) {
            LOGGER.warn("Ignoring malformed tower motor timing at {}", path, error);
            return new StoredMemory();
        }
    }

    private static int clamp(int value) {
        if (value == 0) return DEFAULT_USE_DELAY_TICKS;
        return MathHelper.clamp(value, MIN_USE_DELAY_TICKS, MAX_USE_DELAY_TICKS);
    }

    private static final class StoredMemory {
        String schema = "andy_native_motor_memory_v1";
        TowerProfile tower_one_block = new TowerProfile();
    }

    private static final class TowerProfile {
        int use_delay_ticks = DEFAULT_USE_DELAY_TICKS;
        int successes;
        int early_feedback;
        int late_feedback;
        String updated_at = "";
    }
}
