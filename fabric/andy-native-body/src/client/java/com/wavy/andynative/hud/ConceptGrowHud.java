package com.wavy.andynative.hud;

import com.google.gson.JsonObject;
import com.wavy.andynative.AndyNativeBodyClient;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.function.Consumer;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;

/** Separate OPERATOR-only preview HUD. No feedback into live behavior. */
public final class ConceptGrowHud {
    private static JsonObject preview;
    private static Object worldContext;
    private static boolean warnedRenderer;
    private static long received;
    private ConceptGrowHud() {}
    public static void register() {
        HudElementRegistry.attachElementBefore(VanillaHudElements.CHAT,
            Identifier.of(AndyNativeBodyClient.MOD_ID,"conceptgrow_preview"),(context,counter)->render(context));
    }
    public static void accept(MinecraftClient client,JsonObject result) {
        if(client.world==null) return;
        String dimension=result.has("dimension") ? result.get("dimension").getAsString() : "";
        if(!dimension.isEmpty() && !dimension.equals(client.world.getRegistryKey().getValue().toString())) return;
        String previousState=preview==null ? "" : text(preview,"state");
        if("cleared".equals(text(result,"state"))) preview=null;
        else { preview=result.deepCopy(); received=System.nanoTime(); }
        worldContext=client.world;
        JsonObject graph=result.getAsJsonObject("graph");
        if(graph==null) return;
        if(FabricLoader.getInstance().getEntrypoints("nodes_and_edges:overlay",Consumer.class).isEmpty()) {
            if(!warnedRenderer && client.player!=null) { warnedRenderer=true;
                client.player.sendMessage(Text.literal("[Conceptgrow] Install/update nodes_and_edges to see branches; the cost HUD remains available."),false); }
            return;
        }
        MacroPlanOverlay.showGraph(client,graph,"Conceptgrow");
        String state=text(result,"state");
        if(!state.equals("growing") && !state.equals("refining") && !state.equals("verifying")
            && !state.equals("running") && !state.equals("planning") && !state.equals(previousState)
            && client.player!=null && !state.equals("cleared")) {
            client.player.sendMessage(Text.literal("[Conceptgrow] "+state+": "+text(result,"reason")),false);
        }
    }
    private static void render(DrawContext context) {
        MinecraftClient client=MinecraftClient.getInstance();
        if(client.world!=worldContext) { preview=null; worldContext=client.world; }
        if(preview==null || client.player==null || client.options.hudHidden) return;
        var p=preview; String state=text(p,"state");
        boolean stale=System.nanoTime()-received>3_000_000_000L && (state.equals("growing") || state.equals("refining") || state.equals("verifying"));
        int width=252, x=Math.max(3,context.getScaledWindowWidth()-width-4), y=6;
        context.fill(x-3,y-3,x+width,y+188,0xC0181B25);
        row(context,x,y,"CONCEPTGROW · "+(stale ? "no fresh BODY update" : state),0xFF7CFF9B);
        row(context,x,y+12,(p.has("trial") ? "Approach trial · seed " : "Preview only · seed ")+text(p,"seed"),0xFFB5C3DC);
        row(context,x,y+24,"active "+text(p,"active")+"  reserve "+text(p,"reserve")+"  pruned "+text(p,"pruned"),0xFFFFFFFF);
        String cost=p.has("display_cost") ? String.format(Locale.ROOT,"%.1f",p.get("display_cost").getAsDouble()) : "--";
        row(context,x,y+36,"route cost "+cost+"  attempts "+text(p,"attempts"),0xFFFFFFFF);
        Map<String,double[]> values=new LinkedHashMap<>();
        if(p.has("steps")) for(var element:p.getAsJsonArray("steps")) {
            JsonObject score=element.getAsJsonObject().getAsJsonObject("concepts");
            if(score==null) continue;
            for(var entry:score.entrySet()) {
                var v=entry.getValue().getAsJsonObject(); var total=values.computeIfAbsent(entry.getKey(),key->new double[2]);
                total[0]=Math.max(total[0],v.get("activation").getAsDouble());
                total[1]+=(v.has("charged_cost") ? v.get("charged_cost") : v.get("cost")).getAsDouble();
            }
        }
        int line=y+50;
        for(var entry:values.entrySet()) {
            row(context,x,line,String.format(Locale.ROOT,"%-13s %.2f   +%.1f",entry.getKey(),entry.getValue()[0],entry.getValue()[1]),
                entry.getKey().equals("OFFDIRECTION") ? 0xFFFFA657 : 0xFFCCD6E8); line+=11;
        }
        row(context,x,y+175,client.textRenderer.trimToWidth(text(p,"last_decision"),width-3),0xFFB5C3DC);
    }
    private static String text(JsonObject p,String key) { return p.has(key) ? p.get(key).getAsString() : ""; }
    private static void row(DrawContext context,int x,int y,String text,int color) {
        context.drawTextWithShadow(MinecraftClient.getInstance().textRenderer,text,x,y,color);
    }
}
