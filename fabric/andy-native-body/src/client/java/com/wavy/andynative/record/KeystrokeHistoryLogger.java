package com.wavy.andynative.record;

import com.wavy.andynative.control.MotorSnapshot;
import java.io.BufferedWriter;
import java.io.Closeable;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Records released BODY controls as compact, tick-addressed hold durations. */
public final class KeystrokeHistoryLogger implements Closeable {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/keystroke_log");
    private static final double CLIENT_TICKS_PER_SECOND = 20.0;

    private final Map<Control, Long> pressedAt = new EnumMap<>(Control.class);
    private BufferedWriter writer;
    private Path logPath;
    private long lastTick;

    public KeystrokeHistoryLogger(Path directory) {
        try {
            Files.createDirectories(directory);
            String timestamp = DateTimeFormatter.ISO_INSTANT.format(Instant.now()).replace(':', '-');
            logPath = directory.resolve("keystrokes_" + timestamp + ".txt");
            writer = Files.newBufferedWriter(
                logPath,
                StandardCharsets.UTF_8,
                StandardOpenOption.CREATE_NEW,
                StandardOpenOption.WRITE
            );
            writer.write("[ticks] Keystroke duration held\n");
            writer.flush();
            LOGGER.info("Started Andy keystroke history {}", logPath);
        } catch (IOException error) {
            writer = null;
            logPath = null;
            LOGGER.warn("Could not start Andy keystroke history in {}", directory, error);
        }
    }

    public synchronized void record(long clientTick, MotorSnapshot motor) {
        if (writer == null) return;
        lastTick = Math.max(lastTick, clientTick);
        update(Control.W, motor.forward(), clientTick);
        update(Control.S, motor.backward(), clientTick);
        update(Control.A, motor.left(), clientTick);
        update(Control.D, motor.right(), clientTick);
        update(Control.JUMP, motor.jump(), clientTick);
        update(Control.SPRINT, motor.sprint(), clientTick);
        update(Control.SHIFT, motor.sneak(), clientTick);
        update(Control.LMB, motor.attack(), clientTick);
        update(Control.RMB, motor.use(), clientTick);
    }

    public synchronized Path logPath() {
        return logPath;
    }

    @Override
    public synchronized void close() {
        if (writer == null) return;
        long releaseTick = lastTick + 1;
        for (Control control : Control.values()) {
            release(control, releaseTick);
        }
        if (writer == null) return;
        try {
            writer.flush();
            writer.close();
        } catch (IOException error) {
            LOGGER.warn("Could not close Andy keystroke history {}", logPath, error);
        } finally {
            writer = null;
        }
    }

    private void update(Control control, boolean pressed, long clientTick) {
        if (pressed) {
            pressedAt.putIfAbsent(control, clientTick);
        } else {
            release(control, clientTick);
        }
    }

    private void release(Control control, long clientTick) {
        Long startedAt = pressedAt.remove(control);
        if (startedAt == null) return;
        if (writer == null) return;
        long heldTicks = Math.max(1L, clientTick - startedAt);
        double heldSeconds = heldTicks / CLIENT_TICKS_PER_SECOND;
        try {
            writer.write(String.format(
                Locale.ROOT,
                "[%dt] %s %.1fs%n",
                clientTick,
                control.label,
                heldSeconds
            ));
            writer.flush();
        } catch (IOException error) {
            LOGGER.warn("Could not append Andy keystroke history {}", logPath, error);
            try {
                writer.close();
            } catch (IOException ignored) {
                // The original write failure is the useful diagnostic.
            }
            writer = null;
        }
    }

    private enum Control {
        W("W"),
        S("S"),
        A("A"),
        D("D"),
        JUMP("JUMP"),
        SPRINT("SPRINT"),
        SHIFT("SHIFT"),
        LMB("LMB"),
        RMB("RMB");

        private final String label;

        Control(String label) {
            this.label = label;
        }
    }
}
