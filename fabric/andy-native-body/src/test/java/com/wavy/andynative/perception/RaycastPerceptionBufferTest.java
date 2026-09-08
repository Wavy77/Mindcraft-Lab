package com.wavy.andynative.perception;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;

final class RaycastPerceptionBufferTest {
    @Test
    void retainsOnlyTheMostRecentSevenSeconds() {
        RaycastPerceptionBuffer buffer = new RaycastPerceptionBuffer();
        buffer.observe(1, 1_000_000_000L, raycast("stone"), raycast("water"));
        buffer.observe(2, 7_999_999_999L, raycast("air"), raycast("water"));
        buffer.observe(3, 8_000_000_001L, raycast("water"), raycast("water"));

        JsonObject history = buffer.history(8_000_000_001L);

        assertEquals(2, history.getAsJsonArray("samples").size());
        assertEquals(2, history.getAsJsonArray("samples").get(0).getAsJsonObject().get("client_tick").getAsLong());
        assertEquals(3, history.getAsJsonArray("samples").get(1).getAsJsonObject().get("client_tick").getAsLong());
    }

    @Test
    void channelToggleDoesNotDiscardLocalVisualMemory() {
        RaycastPerceptionBuffer buffer = new RaycastPerceptionBuffer();
        buffer.observe(10, 10_000L, raycast("cobblestone"), raycast("water"));
        assertTrue(buffer.channelEnabled());

        buffer.setChannelEnabled(false);
        buffer.observe(11, 20_000L, raycast("stone"), raycast("lava"));

        assertFalse(buffer.channelEnabled());
        assertEquals(2, buffer.status().get("buffered_samples").getAsInt());
        assertEquals(20, buffer.status().get("sample_rate_hz").getAsInt());
        assertEquals(7, buffer.status().get("retention_seconds").getAsInt());
    }

    @Test
    void observationsAreDefensivelyCopied() {
        RaycastPerceptionBuffer buffer = new RaycastPerceptionBuffer();
        JsonObject input = raycast("stone");
        JsonObject emitted = buffer.observe(1, 1L, input, raycast("water"));
        input.addProperty("block", "dirt");
        emitted.getAsJsonObject("block_raycast").addProperty("block", "sand");

        assertEquals(
            "stone",
            buffer.history(1L).getAsJsonArray("samples").get(0)
                .getAsJsonObject().getAsJsonObject("block_raycast").get("block").getAsString()
        );
    }

    private static JsonObject raycast(String block) {
        JsonObject raycast = new JsonObject();
        raycast.addProperty("type", "block");
        raycast.addProperty("block", block);
        return raycast;
    }
}
