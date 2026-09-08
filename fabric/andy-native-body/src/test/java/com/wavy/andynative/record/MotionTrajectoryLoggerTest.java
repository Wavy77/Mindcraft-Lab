package com.wavy.andynative.record;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class MotionTrajectoryLoggerTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void recordsEverySuppliedTickWithExactlyTwoDecimalPlaces() throws Exception {
        MotionTrajectoryLogger logger = new MotionTrajectoryLogger(temporaryDirectory);
        Path path = logger.start("execution-1", "!goToCoordinates(12, 64, -7, 1)");
        logger.record(394, -389.425, 64.0, 230.494, 327.4f, 17.0f);
        logger.record(395, -389.4, 64.125, 230.5, -2.345f, 0.0f);
        logger.stop("execution-1");

        assertEquals(List.of(
            "[command] !goToCoordinates(12, 64, -7, 1)",
            "[ticks] x y z yaw pitch",
            "[394t] x=-389.43 y=64.00 z=230.49 yaw=327.40 pitch=17.00",
            "[395t] x=-389.40 y=64.13 z=230.50 yaw=-2.35 pitch=0.00"
        ), Files.readAllLines(path));
    }

    @Test
    void createsIndependentFilesForDistinctCommandExecutions() throws Exception {
        MotionTrajectoryLogger logger = new MotionTrajectoryLogger(temporaryDirectory);
        Path first = logger.start("execution-1", "!state");
        Path second = logger.start("execution-2", "!state");
        logger.record(10, 1.0, 2.0, 3.0, 4.0f, 5.0f);
        logger.stop("execution-1");
        logger.stop("execution-2");

        assertNotEquals(first, second);
        assertEquals(3, Files.readAllLines(first).size());
        assertEquals(3, Files.readAllLines(second).size());
    }
}
