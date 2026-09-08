package com.wavy.andynative.record;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.wavy.andynative.control.MotorSnapshot;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class KeystrokeHistoryLoggerTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void recordsTheRequestedTickKeyAndDurationFormat() throws Exception {
        KeystrokeHistoryLogger logger = new KeystrokeHistoryLogger(temporaryDirectory);
        logger.record(388, state(true, false));
        logger.record(394, MotorSnapshot.NEUTRAL);
        logger.close();

        assertEquals(List.of(
            "[ticks] Keystroke duration held",
            "[394t] W 0.3s"
        ), Files.readAllLines(logger.logPath()));
    }

    @Test
    void tracksOverlappingKeysIndependentlyWithoutRepeatingHeldStates() throws Exception {
        KeystrokeHistoryLogger logger = new KeystrokeHistoryLogger(temporaryDirectory);
        logger.record(10, state(true, true));
        logger.record(12, state(true, true));
        logger.record(14, state(false, true));
        logger.record(20, MotorSnapshot.NEUTRAL);
        logger.close();

        assertEquals(List.of(
            "[ticks] Keystroke duration held",
            "[14t] W 0.2s",
            "[20t] LMB 0.5s"
        ), Files.readAllLines(logger.logPath()));
    }

    private static MotorSnapshot state(boolean forward, boolean attack) {
        return new MotorSnapshot(
            forward, false, false, false, false, false, false, attack, false, -1, 0.0, 0.0
        );
    }
}
