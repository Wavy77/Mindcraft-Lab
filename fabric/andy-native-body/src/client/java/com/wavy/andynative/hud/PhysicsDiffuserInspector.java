package com.wavy.andynative.hud;

import com.google.gson.JsonObject;
import com.wavy.andynative.AndyKeybindings;
import com.wavy.andynative.AndyNativeBodyClient;
import com.wavy.andynative.conceptgrow.DiffuserNodeConcepts;
import com.wavy.andynative.perception.ViewPose;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Locale;
import java.util.function.Consumer;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.world.ClientWorld;
import net.minecraft.util.Identifier;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.RaycastContext;

public final class PhysicsDiffuserInspector {
    private static final int SELECTED_COLOR = 0xFFBE8CFF;
    private JsonObject frame;
    private ClientWorld world;
    private Selection selected;

    private record Selection(JsonObject node, ConceptHudState concepts, double distance, long attempt) {}

    public void register() {
        HudElementRegistry.attachElementBefore(VanillaHudElements.CHAT,
            Identifier.of(AndyNativeBodyClient.MOD_ID, "physics_diffuser_inspector"),
            (context, ticks) -> render(context));
    }

    public ConceptHudState selectedConcepts() {
        return selected == null || MinecraftClient.getInstance().world != world ? null : selected.concepts();
    }

    public void accept(MinecraftClient client, JsonObject result) {
        var graph = result.getAsJsonObject("graph");
        tick(client);
        boolean clear = flag(graph, "clear");
        if (!clear && (client.world == null
            || !graph.get("dimension").getAsString().equals(client.world.getRegistryKey().getValue().toString()))) return;
        if (clear || !flag(result, "slow") || frame == null
            || !frame.get("request_id").equals(result.get("request_id"))) selected = null;
        frame = !clear && flag(result, "slow") ? result : null;
        show(client, graph);
    }

    public void tick(MinecraftClient client) {
        if (world == client.world) return;
        world = client.world;
        frame = null;
        selected = null;
    }

    public void togglePause(MinecraftClient client, Consumer<JsonObject> send) {
        if (client.currentScreen != null || frame == null || !flag(frame, "can_pause") || client.world != world) return;
        var request = new JsonObject();
        request.add("request_id", frame.get("request_id"));
        send.accept(request);
    }

    public boolean click(MinecraftClient client) {
        if (frame == null || client.world != world || client.currentScreen != null || client.options.hudHidden
            || !client.mouse.isCursorLocked() || client.player == null || client.getCameraEntity() == null) return false;
        var camera = client.getCameraEntity();
        Vec3d from = camera.getCameraPosVec(1);
        Vec3d to = from.add(camera.getRotationVec(1).multiply(96));
        var block = client.world.raycast(new RaycastContext(from, to, RaycastContext.ShapeType.COLLIDER,
            RaycastContext.FluidHandling.NONE, camera));
        if (block.getType() == HitResult.Type.BLOCK) to = block.getPos();
        JsonObject graph = frame.getAsJsonObject("graph");
        JsonObject hit = pick(graph, from, to);
        if (hit == null && selected == null) return false;
        if (hit == null || selected != null && id(hit) == id(selected.node())) selected = null;
        else selected = sample(client, hit);
        show(client, graph);
        return true;
    }

    static JsonObject pick(JsonObject graph, Vec3d from, Vec3d to) {
        JsonObject nearest = null;
        double distance = Double.POSITIVE_INFINITY;
        for (var raw : graph.getAsJsonArray("nodes")) {
            var node = raw.getAsJsonObject();
            if (!node.has("inspection")) continue;
            Vec3d feet = point(node);
            // The outline is a one-block cube based at the exact ghost feet position.
            var bounds = new Box(feet.add(-.5, 0, -.5), feet.add(.5, 1, .5));
            var hit = bounds.contains(from) ? from : bounds.raycast(from, to).orElse(null);
            if (hit == null) continue;
            double candidate = from.squaredDistanceTo(hit);
            if (candidate > distance || candidate == distance && (nearest != null && id(node) < id(nearest))) continue;
            distance = candidate;
            nearest = node;
        }
        return nearest;
    }

    private Selection sample(MinecraftClient client, JsonObject node) {
        var data = node.getAsJsonObject("inspection");
        var removed = new HashSet<BlockPos>();
        var placed = new HashSet<BlockPos>();
        for (var raw : data.getAsJsonArray("edits")) {
            var edit = raw.getAsJsonObject();
            var pos = BlockPos.ofFloored(point(edit));
            if (edit.get("action").getAsString().equals("break")) removed.add(pos);
            else placed.add(pos);
        }
        var view = frame.getAsJsonObject("observer");
        double height = view.get("eye_height").getAsDouble();
        var feet = point(node);
        var pose = new ViewPose(feet.add(0, height, 0), data.get("yaw").getAsFloat(),
            view.get("pitch").getAsFloat(), view.get("fov").getAsDouble(), view.get("aspect").getAsDouble(),
            height, view.get("width").getAsDouble(), view.get("height").getAsDouble());
        var meters = new ArrayList<ConceptHudState.Meter>();
        if (data.has("activations")) {
            data.getAsJsonObject("activations").entrySet().forEach(entry -> {
                double value = entry.getValue().getAsDouble();
                if (value > 0) meters.add(new ConceptHudState.Meter(entry.getKey(), entry.getKey(),
                    SELECTED_COLOR, value, 1, true, Long.MAX_VALUE));
            });
        } else {
            var observation = DiffuserNodeConcepts.sample(client, pose, removed, placed);
            observation.activations().forEach((name, value) -> {
                if (value > 0) meters.add(new ConceptHudState.Meter(name, name,
                    SELECTED_COLOR, value, observation.coverage(), true, Long.MAX_VALUE));
            });
        }
        return new Selection(node.deepCopy(), new ConceptHudState(meters, System.nanoTime(), true),
            feet.distanceTo(point(frame.getAsJsonObject("goal"))), frame.get("attempts").getAsLong());
    }

    private void show(MinecraftClient client, JsonObject graph) {
        if (selected != null && graph.has("nodes")) {
            graph = graph.deepCopy();
            for (var raw : graph.getAsJsonArray("nodes")) {
                var node = raw.getAsJsonObject();
                if (node.has("inspection") && id(node) == id(selected.node())) node.addProperty("color", SELECTED_COLOR);
            }
        }
        MacroPlanOverlay.showGraph(client, graph, "Physics diffuser");
    }

    private void render(DrawContext context) {
        var client = MinecraftClient.getInstance();
        if (frame == null || client.world != world || client.player == null || client.options.hudHidden) return;
        String detail = frame.get("decision").getAsString();
        String state = frame.get("state").getAsString();
        long attempt = frame.get("attempts").getAsLong();
        String title = String.format(Locale.ROOT, "Slow physics diffuser · %s · attempt %d", state, attempt);
        int width = Math.min(260, context.getScaledWindowWidth() - 16);
        if (width < 50) return;
        int x = 8, y = 8;
        context.fill(x, y, x + width, y + (selected == null ? 40 : 84), 0xDD181B25);
        row(context, client, title, x, y + 4, width, 0xFFFFD35A);
        String click = selected == null ? "Click a node to inspect" : "Click away or click again to deselect";
        row(context, client, (flag(frame, "can_pause") ? AndyKeybindings.diffuserPauseKey() + " · Pause/resume   " : "") + click,
            x, y + 15, width, 0xFFBBC8E2);
        if (selected == null) {
            row(context, client, detail, x, y + 26, width, 0xFFBBC8E2);
            return;
        }
        var node = selected.node();
        var d = node.getAsJsonObject("inspection");
        var feet = point(node);
        double speed = point(d.getAsJsonObject("velocity")).length() * 20;
        String motor = d.has("next_motor") ? d.get("boundary").getAsString() + " → " + d.get("next_motor").getAsString()
            : d.get("skill").getAsString();
        row(context, client, String.format(Locale.ROOT, "Node %d · %s · attempt %d", id(node), motor,
            selected.attempt()), x, y + 26, width, SELECTED_COLOR);
        row(context, client, String.format(Locale.ROOT, "Feet %.2f, %.2f, %.2f · goal %.2f m", feet.x, feet.y, feet.z,
            selected.distance()), x, y + 37, width, 0xFFFFFFFF);
        row(context, client, String.format(Locale.ROOT, "%s · %.2f m/s · yaw %.1f° · cost %.2f",
            flag(d, "grounded") ? "Grounded" : "Airborne", speed, d.get("yaw").getAsDouble(), d.get("cost").getAsDouble()),
            x, y + 48, width, 0xFFFFFFFF);
        row(context, client, String.format(Locale.ROOT, "%d ticks · %d edits · %d contacts · %d scaffold",
            d.get("route_ticks").getAsInt(), d.getAsJsonArray("edits").size(), d.getAsJsonArray("contacts").size(),
            d.get("scaffold").getAsInt()), x, y + 59, width, 0xFFBBC8E2);
        if (d.has("terrain_cue")) row(context, client, d.get("terrain_cue").getAsString(),
            x, y + 70, width, 0xFFBBC8E2);
    }

    private static void row(DrawContext context, MinecraftClient client, String text, int x, int y, int width, int color) {
        context.drawTextWithShadow(client.textRenderer, client.textRenderer.trimToWidth(text, width - 8), x + 4, y, color);
    }

    private static long id(JsonObject node) {
        return node.getAsJsonObject("inspection").get("id").getAsLong();
    }

    private static boolean flag(JsonObject object, String key) {
        return object.has(key) && object.get(key).getAsBoolean();
    }

    private static Vec3d point(JsonObject object) {
        return new Vec3d(object.get("x").getAsDouble(), object.get("y").getAsDouble(), object.get("z").getAsDouble());
    }
}
