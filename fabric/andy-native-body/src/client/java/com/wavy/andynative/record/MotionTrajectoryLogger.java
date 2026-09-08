package com.wavy.andynative.record;

import java.io.BufferedWriter;
import java.io.Closeable;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Writes one exact, per-client-tick pose stream for each command execution. */
public final class MotionTrajectoryLogger implements Closeable {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/motion_trajectory_log");
    private static final int MAX_FILE_COMMAND_LENGTH = 72;

    private final Path directory;
    private final Map<String, ActiveLog> active = new LinkedHashMap<>();

    public MotionTrajectoryLogger(Path directory) {
        this.directory = directory;
    }

    public synchronized Path start(String executionId, String command) throws IOException {
        if (executionId == null || executionId.isBlank()) {
            throw new IllegalArgumentException("trajectory execution_id is required");
        }
        stop(executionId);
        Files.createDirectories(directory);
        String timestamp = DateTimeFormatter.ISO_INSTANT.format(Instant.now()).replace(':', '-');
        String idPart = safeFilePart(executionId, 12);
        String commandPart = safeFilePart(command, MAX_FILE_COMMAND_LENGTH);
        Path path = directory.resolve(
            "trajectory_" + commandPart + "_" + timestamp + "_" + idPart + ".txt"
        );
        BufferedWriter writer = Files.newBufferedWriter(
            path,
            StandardCharsets.UTF_8,
            StandardOpenOption.CREATE_NEW,
            StandardOpenOption.WRITE
        );
        writer.write("[command] " + oneLine(command) + "\n");
        writer.write("[ticks] x y z yaw pitch\n");
        writer.flush();
        active.put(executionId, new ActiveLog(path, writer));
        LOGGER.info("Started Andy motion trajectory {}", path);
        return path;
    }

    public synchronized void record(
        long clientTick,
        double x,
        double y,
        double z,
        float yaw,
        float pitch
    ) {
        Iterator<Map.Entry<String, ActiveLog>> iterator = active.entrySet().iterator();
        while (iterator.hasNext()) {
            Map.Entry<String, ActiveLog> entry = iterator.next();
            ActiveLog log = entry.getValue();
            try {
                log.writer.write(String.format(
                    Locale.ROOT,
                    "[%dt] x=%.2f y=%.2f z=%.2f yaw=%.2f pitch=%.2f%n",
                    clientTick,
                    x,
                    y,
                    z,
                    yaw,
                    pitch
                ));
                log.writer.flush();
            } catch (IOException error) {
                LOGGER.warn("Could not append Andy motion trajectory {}", log.path, error);
                closeQuietly(log);
                iterator.remove();
            }
        }
    }

    public synchronized Path stop(String executionId) {
        ActiveLog log = active.remove(executionId);
        if (log == null) return null;
        closeQuietly(log);
        LOGGER.info("Completed Andy motion trajectory {}", log.path);
        return log.path;
    }

    public synchronized int activeCount() {
        return active.size();
    }

    @Override
    public synchronized void close() {
        for (ActiveLog log : active.values()) closeQuietly(log);
        active.clear();
    }

    private static void closeQuietly(ActiveLog log) {
        try {
            log.writer.flush();
            log.writer.close();
        } catch (IOException error) {
            LOGGER.warn("Could not close Andy motion trajectory {}", log.path, error);
        }
    }

    private static String safeFilePart(String value, int maxLength) {
        String normalized = oneLine(value)
            .toLowerCase(Locale.ROOT)
            .replaceAll("[^a-z0-9]+", "_")
            .replaceAll("^_+|_+$", "");
        if (normalized.isBlank()) normalized = "command";
        return normalized.substring(0, Math.min(maxLength, normalized.length()));
    }

    private static String oneLine(String value) {
        return String.valueOf(value == null ? "" : value)
            .replaceAll("[\\r\\n]+", " ")
            .replaceAll("\\s+", " ")
            .trim();
    }

    private record ActiveLog(Path path, BufferedWriter writer) {
    }
}
