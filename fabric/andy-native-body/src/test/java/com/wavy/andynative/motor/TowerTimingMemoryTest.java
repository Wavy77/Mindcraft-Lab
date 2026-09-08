package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class TowerTimingMemoryTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void persistsBoundedEarlyLateAndSuccessfulTimingFeedback() throws Exception {
        Path path = temporaryDirectory.resolve("motor_skills.json");
        TowerTimingMemory memory = new TowerTimingMemory(path);

        assertEquals(4, memory.preferredUseDelayTicks());
        memory.recordTooEarly();
        assertEquals(5, memory.preferredUseDelayTicks());
        memory.recordTooLate();
        assertEquals(4, memory.preferredUseDelayTicks());
        memory.recordSuccess(6);

        TowerTimingMemory reloaded = new TowerTimingMemory(path);
        assertEquals(6, reloaded.preferredUseDelayTicks());
        assertEquals(1, reloaded.status().get("successes").getAsInt());
        assertTrue(Files.readString(path).contains("andy_native_motor_memory_v1"));
    }

    @Test
    void clampsRunawayFeedbackToASafeLearningWindow() {
        TowerTimingMemory memory = new TowerTimingMemory(null);
        for (int index = 0; index < 20; index++) memory.recordTooEarly();
        assertEquals(TowerTimingMemory.MAX_USE_DELAY_TICKS, memory.preferredUseDelayTicks());
        for (int index = 0; index < 20; index++) memory.recordTooLate();
        assertEquals(TowerTimingMemory.MIN_USE_DELAY_TICKS, memory.preferredUseDelayTicks());
    }
}
