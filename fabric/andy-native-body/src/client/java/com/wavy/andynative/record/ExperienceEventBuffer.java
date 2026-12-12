package com.wavy.andynative.record;

import com.google.gson.*;
import java.util.*;

/** Always-on factual lifecycle events. No concepts, control acquisition, or file I/O on the tick thread. */
public final class ExperienceEventBuffer {
    private final String streamId = UUID.randomUUID().toString();
    private final ArrayDeque<JsonObject> events = new ArrayDeque<>();
    private final Map<String, JsonObject> statuses = new HashMap<>();
    private JsonObject previous = new JsonObject();
    private JsonObject context = new JsonObject();
    private String contextKey = "";
    private long sequence, tick, nanos, time, lastSample;
    private boolean dangerPending;
    private String dangerEventId;

    public void begin(JsonObject frame, long nowMs) {
        tick = number(frame, "client_tick"); nanos = number(frame, "monotonic_nanos"); time = nowMs;
        String key = frame.get("connected_to_world") + ":" + frame.get("world_id") + ":" + frame.get("world_session_id") + ":"
            + frame.get("player_uuid") + ":" + frame.get("dimension");
        if (!key.equals(contextKey)) {
            if (!contextKey.isEmpty()) emit("context.ended", "body", new JsonObject());
            contextKey = key; previous = new JsonObject(); statuses.clear(); lastSample = 0; dangerPending = false;
            context = select(frame, "world_id", "world_session_id", "player_uuid", "dimension", "connected_to_world");
            context.addProperty("context_id", UUID.randomUUID().toString());
            emit("context.started", "body", context);
        }
    }

    public void capture(JsonObject frame, long nowMs) {
        begin(frame,nowMs);
        if (!bool(frame, "connected_to_world")) return;
        if (previous.has("health") && decimal(previous,"health") <= 0 && decimal(frame,"health") > 0) {
            emit("context.ended","body",new JsonObject());
            context.addProperty("context_id",UUID.randomUUID().toString()); previous = new JsonObject(); statuses.clear(); dangerPending = false;
            emit("context.started","body",context);
        }
        JsonObject motor = select(frame, "motor_source", "motor", "raycast");
        if (motor.has("raycast")) motor.add("raycast",select(object(frame,"raycast"),"type","x","y","z","block","face"));
        // Ignore mouse/view changes while no interaction is held.
        if (!bool(object(frame, "motor"), "attack") && !bool(object(frame, "motor"), "use")) motor.remove("raycast");
        JsonObject oldMotor = object(previous, "applied");
        if (!motor.equals(oldMotor)) {
            JsonObject applied=motor.deepCopy();applied.add("position",select(frame,"x","y","z"));
            emit("motor.applied", "motor", applied);
        }
        if (previous.has("health") && decimal(frame,"health") < decimal(previous,"health"))
            emit("body.damage_observed", "body", select(frame,"health","air","submerged_in_water"));
        boolean danger = bool(frame,"submerged_in_water") && frame.has("air") && decimal(frame,"air") <= 60;
        if (danger) dangerPending = true;
        if (danger && !bool(previous,"low_air")) {
            emit("body.low_air", "body", select(frame,"air","submerged_in_water"));
            dangerEventId=streamId+":"+sequence;
        }
        if (dangerPending && !bool(frame,"submerged_in_water") && frame.has("air") && decimal(frame,"air") > 60
            && decimal(frame,"health") > 0 && decimal(frame,"air") > decimal(previous,"air")) {
            JsonObject recovery=select(frame,"air","submerged_in_water");
            recovery.addProperty("danger_event_id",dangerEventId);
            emit("body.breathing_recovered", "body", recovery);
            dangerPending = false;
        }
        if (frame.has("health") && decimal(frame,"health") <= 0 && (!previous.has("health") || decimal(previous,"health") > 0))
            emit("body.died", "body", select(frame,"health"));
        for (String field : List.of("inventory_counts", "selected_item", "current_screen"))
            if (frame.has(field) && !Objects.equals(frame.get(field), previous.get(field)))
                emit(field + ".changed", "body", select(frame,field));
        if (nowMs-lastSample >= 500 || lastSample == 0) {
            emit("body.sample", "body", select(frame,"x","y","z","on_ground","horizontal_collision",
                "submerged_in_water","air","health","fall_distance","water_safety_active","client_interaction","raycast","motor_source","motor"));
            lastSample = nowMs;
        }
        boolean lowAir = danger || bool(previous,"low_air") && bool(frame,"submerged_in_water");
        previous = select(frame,"health","air","inventory_counts","selected_item","current_screen");
        previous.add("applied",motor); previous.addProperty("low_air",lowAir);
    }

    public void status(String source, JsonObject status) {
        if (source.equals("water_safety") && bool(status,"active")) dangerPending = true;
        if (status.has("schema") && "native_task_set_status_v1".equals(status.get("schema").getAsString())) {
            for (var entry : status.entrySet()) if (entry.getValue().isJsonObject()) status(source+":"+entry.getKey(),entry.getValue().getAsJsonObject());
            return;
        }
        if (status.has("task")) source = "task:"+status.get("task").getAsString();
        JsonObject clean = select(status,"task","state","phase","reason","detail","goal","target","target_block",
            "requested","collected","crafted","smelted","result_inventory_observed","execution_id","request_id",
            "active","escape_goal","completed_breaks","completed_placements","replans","waypoint_index","route_move",
            "inventory_owner","inventory_phase","inventory_requested_item","function_log");
        JsonObject old = statuses.put(source,clean.deepCopy());
        if (!clean.equals(old)) {
            clean.add("previous", old == null ? new JsonObject() : old);
            emit(source.equals("water_safety") ? "safety.changed" : "system.changed",source,clean);
            if (source.equals("water_safety") && bool(status,"active") && (old==null || !bool(old,"active")))
                dangerEventId=streamId+":"+sequence;
        }
    }

    public void emit(String type, String source, JsonObject data) {
        JsonObject event = new JsonObject(); event.addProperty("schema","andy_experience_event_v1");
        event.addProperty("stream_id",streamId); event.addProperty("sequence",++sequence);
        event.addProperty("id",streamId+":"+sequence); event.addProperty("type",type); event.addProperty("source",source);
        event.addProperty("client_tick",tick); event.addProperty("monotonic_nanos",Long.toString(nanos));
        event.addProperty("observed_at_ms",time); event.add("context",context.deepCopy()); event.add("data",data.deepCopy());
        events.addLast(event); while (events.size()>2048) events.removeFirst();
    }

    public long sequence() { return sequence; }
    public JsonObject since(long after) {
        JsonObject batch = new JsonObject(); batch.addProperty("schema","andy_experience_batch_v1");
        batch.addProperty("stream_id",streamId); batch.addProperty("last_sequence",sequence);
        batch.addProperty("first_available_sequence",events.isEmpty()?sequence+1:events.getFirst().get("sequence").getAsLong());
        batch.addProperty("gap", !events.isEmpty() && after < events.getFirst().get("sequence").getAsLong()-1);
        JsonArray records = new JsonArray(); for (JsonObject event:events) if(event.get("sequence").getAsLong()>after && records.size()<256) records.add(event.deepCopy());
        batch.add("events",records); return batch;
    }
    private static JsonObject select(JsonObject source,String... fields) {
        JsonObject out=new JsonObject(); for(String key:fields) if(source.has(key)) out.add(key,source.get(key).deepCopy()); return out;
    }
    private static JsonObject object(JsonObject source,String key) { return source.has(key)&&source.get(key).isJsonObject()?source.getAsJsonObject(key):new JsonObject(); }
    private static boolean bool(JsonObject source,String key) { return source.has(key)&&source.get(key).isJsonPrimitive()&&source.get(key).getAsJsonPrimitive().isBoolean()&&source.get(key).getAsBoolean(); }
    private static long number(JsonObject source,String key) { return source.has(key)?source.get(key).getAsLong():0; }
    private static double decimal(JsonObject source,String key) { return source.has(key)?source.get(key).getAsDouble():0; }
}
