package com.wavy.andynative.protocol;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.util.UUID;

public record ProtocolEnvelope(
    int protocolVersion,
    String sessionId,
    long sequence,
    String correlationId,
    long sourceNanos,
    String type,
    JsonObject payload
) {
    public static final int CURRENT_VERSION = 1;
    private static final Gson GSON = new Gson();

    public static ProtocolEnvelope create(long sequence, String type, JsonObject payload) {
        return new ProtocolEnvelope(
            CURRENT_VERSION,
            "local",
            sequence,
            UUID.randomUUID().toString(),
            System.nanoTime(),
            type,
            payload == null ? new JsonObject() : payload
        );
    }

    public String encode() {
        JsonObject object = new JsonObject();
        object.addProperty("protocol_version", protocolVersion);
        object.addProperty("session_id", sessionId);
        object.addProperty("sequence", sequence);
        object.addProperty("correlation_id", correlationId);
        object.addProperty("source_nanos", sourceNanos);
        object.addProperty("type", type);
        object.add("payload", payload == null ? new JsonObject() : payload);
        return GSON.toJson(object);
    }

    public static ProtocolEnvelope decode(String line) {
        JsonObject object = JsonParser.parseString(line).getAsJsonObject();
        return new ProtocolEnvelope(
            requiredInt(object, "protocol_version"),
            requiredString(object, "session_id"),
            requiredLong(object, "sequence"),
            requiredString(object, "correlation_id"),
            requiredLong(object, "source_nanos"),
            requiredString(object, "type"),
            object.has("payload") && object.get("payload").isJsonObject()
                ? object.getAsJsonObject("payload")
                : new JsonObject()
        );
    }

    public JsonObject acknowledgement(String status, long acceptedTick, String errorCode) {
        JsonObject payload = new JsonObject();
        payload.addProperty("ack_sequence", sequence);
        payload.addProperty("status", status);
        payload.addProperty("accepted_tick", acceptedTick);
        if (errorCode != null) {
            payload.addProperty("error_code", errorCode);
        }
        return payload;
    }

    private static String requiredString(JsonObject object, String key) {
        if (!object.has(key) || object.get(key).isJsonNull()) {
            throw new IllegalArgumentException("Missing protocol field " + key);
        }
        return object.get(key).getAsString();
    }

    private static int requiredInt(JsonObject object, String key) {
        if (!object.has(key)) {
            throw new IllegalArgumentException("Missing protocol field " + key);
        }
        return object.get(key).getAsInt();
    }

    private static long requiredLong(JsonObject object, String key) {
        if (!object.has(key)) {
            throw new IllegalArgumentException("Missing protocol field " + key);
        }
        return object.get(key).getAsLong();
    }
}
