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

/** OPERATOR-only Concept preview and live approach HUD. No feedback into live behavior. */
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
        if("cleared".equals(text(result,"state"))) {
            if (preview != null && text(preview,"display_channel").equals(text(result,"display_channel"))) preview=null;
        }
        else { preview=result.deepCopy(); received=System.nanoTime(); }
        worldContext=client.world;
        JsonObject graph=result.getAsJsonObject("graph");
        if(graph==null) return;
        if(FabricLoader.getInstance().getEntrypoints("nodes_and_edges:overlay",Consumer.class).isEmpty()) {
            if(!warnedRenderer && client.player!=null) { warnedRenderer=true;
                client.player.sendMessage(Text.literal("[Conceptgrow] Install/update nodes_and_edges to see branches; the cost HUD remains available."),false); }
            return;
        }
        if(result.has("frozen_exploration_graph"))MacroPlanOverlay.showGraph(client,result.getAsJsonObject("frozen_exploration_graph"),"Frozen diffuser exploration");
        MacroPlanOverlay.showGraph(client,graph,"slowconcept".equals(text(result,"display_mode")) ? "Slowconcept" : result.has("resource") ? "Concept approach" : "Conceptgrow");
        String state=text(result,"state");
        if(!result.has("approach_phase") && !state.equals("growing") && !state.equals("refining") && !state.equals("verifying")
            && !state.equals("running") && !state.equals("planning") && !state.equals(previousState)
            && client.player!=null && !state.equals("cleared")) {
            client.player.sendMessage(Text.literal("[Conceptgrow] "+state+": "+text(result,"reason")),false);
        }
    }
    private static void render(DrawContext context) {
        MinecraftClient client=MinecraftClient.getInstance();
        if(client.world!=worldContext) { preview=null; worldContext=client.world; }
        if(preview==null || client.player==null || client.options.hudHidden) return;
        var layout=layout(context.getScaledWindowWidth(),context.getScaledWindowHeight(),preview);
        var matrices=context.getMatrices();matrices.pushMatrix();
        matrices.translate(layout.x(),layout.y());matrices.scale(layout.scale(),layout.scale());
        try {renderPanel(context,client,layout);}finally{matrices.popMatrix();}
    }
    private static void renderPanel(DrawContext context,MinecraftClient client,ConceptGrowHudLayout layout) {
        var p=preview; String state=text(p,"state");
        if("slowconcept".equals(text(p,"display_mode"))) { renderSlow(context,client,p); return; }
        boolean stale=System.nanoTime()-received>3_000_000_000L && (state.equals("growing") || state.equals("refining") || state.equals("verifying"));
        int width=layout.width(),x=3,y=3;
        context.fill(0,0,x+width,y+layout.height(),0xC0181B25);
        row(context,x,y,client.textRenderer.trimToWidth("CONCEPTGROW · "+(stale ? "no fresh BODY update" : state),width-3),0xFF7CFF9B);
        String description = p.has("resource") ? text(p,"resource").replace("minecraft:","")+" · "+text(p,"approach_phase")
            : "Preview only · seed "+text(p,"seed");
        row(context,x,y+12,client.textRenderer.trimToWidth(description,width-3),0xFFB5C3DC);
        row(context,x,y+24,"active "+text(p,"active")+"  reserve "+text(p,"reserve")+"  pruned "+text(p,"pruned"),0xFFFFFFFF);
        String cost=p.has("display_cost") ? String.format(Locale.ROOT,"%.1f",p.get("display_cost").getAsDouble()) : "--";
        row(context,x,y+36,"route cost "+cost+"  attempts "+text(p,"attempts"),0xFFFFFFFF);
        Map<String,double[]> values=routeValues(p);
        int line=y+50;
        for(var entry:values.entrySet()) {
            String label=entry.getKey().equals("CLOSE") && p.has("attention_concept")
                ? "CLOSE("+text(p,"attention_concept")+")" : entry.getKey();
            row(context,x,line,String.format(Locale.ROOT,"%-13s %.2f   +%.1f",label,entry.getValue()[0],entry.getValue()[1]),
                entry.getKey().equals("OFFDIRECTION") || entry.getKey().equals("OFF") ? 0xFFFFA657 : 0xFFCCD6E8); line+=11;
        }
        String detail = text(p,"last_decision");
        if (p.has("execution")) {
            var execution = p.getAsJsonObject("execution");
            detail = "step "+text(execution,"waypoint")+" · "+text(p,"reason");
        } else if (p.has("approach_phase")) detail = text(p,"reason");
        row(context,x,y+layout.footerY(),client.textRenderer.trimToWidth(detail,width-3),0xFFB5C3DC);
        row(context,x,y+layout.legendY(),"gray active · amber reserve · red pruned",0xFFB5C3DC);
    }
    private static Map<String,double[]> routeValues(JsonObject p) {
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
        return values;
    }
    private static ConceptGrowHudLayout layout(int width,int height,JsonObject p) {
        if(!"slowconcept".equals(text(p,"display_mode")))return ConceptGrowHudLayout.standard(width,height,routeValues(p).size(),MotorStateHud.visible());
        var model=SlowConceptHudModel.read(p);int panelHeight=94+10*model.concepts().size()+10*((model.motors().size()+1)/2);
        return ConceptGrowHudLayout.fit(width,height,286,panelHeight-38,panelHeight-10,panelHeight,MotorStateHud.visible());
    }
    static int reservedBottom(int width,int height) {
        var client=MinecraftClient.getInstance();
        if(preview==null || client.player==null || client.world!=worldContext || client.options.hudHidden)return 0;
        return Math.max(layout(width,height,preview).bottom(),MotorStateHud.visible()?MotorStateHud.bottom():0);
    }
    private static void renderSlow(DrawContext context,MinecraftClient client,JsonObject p) {
        var model=SlowConceptHudModel.read(p);
        int width=286,x=3,y=3;
        int height=94+10*model.concepts().size()+10*((model.motors().size()+1)/2);
        context.fill(x-3,y-3,x+width,y+height,0xDC181B25);
        row(context,x,y,"SLOWCONCEPT · "+text(p,"state"),0xFFFFD35A);
        row(context,x,y+12,"Preview · 350 ms / observation",0xFFB5C3DC);
        String event=model.event().replace('_',' ');
        if(p.has("exploration")) {
            var sample=p.getAsJsonObject("exploration");
            event="#"+text(sample,"display_sequence")+" · "+event;
        }
        row(context,x,y+24,client.textRenderer.trimToWidth(event,width-3),0xFFFFFFFF);
        int line=y+40;
        double pulse=Math.max(0,1-(System.nanoTime()-received)/350_000_000.0);
        for(var concept:model.concepts()) {
            double strength=Math.max(0,Math.min(1,concept.activation()));
            if(strength>0) {
                int alpha=(int)(25+90*strength+35*pulse);
                context.fill(x-1,line-1,x+width-2,line+9,(alpha<<24)|(concept.dominant() ? 0xD39C3F : 0x319778));
                context.fill(x,line+8,x+(int)((width-4)*strength),line+9,concept.dominant() ? 0xFFFFD35A : 0xFF7CFFBE);
            }
            String label=String.format(Locale.ROOT,"%-13s %.2f  +%.2f",concept.name(),concept.activation(),concept.chargedCost());
            row(context,x,line,label,strength>0 ? concept.dominant() ? 0xFFFFD35A : 0xFFAAFFCF : 0xFF657083);
            line+=10;
        }
        line+=6; row(context,x,line,"REQUESTED MOTOR",0xFFB5C3DC); line+=11;
        for(int i=0;i<model.motors().size();i++) {
            String motor=model.motors().get(i);
            int motorX=x+(i%2)*(width/2),motorY=line+(i/2)*10;
            boolean active=motor.equals(model.motor());
            if(active) context.fill(motorX-1,motorY-1,motorX+width/2-2,motorY+9,model.available() ? 0x995D4C22 : 0x996B2929);
            String label=(active ? "> " : "  ")+motor+(active && !model.available() ? " !" : "");
            row(context,motorX,motorY,label,active ? model.available() ? 0xFFFFE48F : 0xFFFF8178 : 0xFF657083);
        }
        line+=((model.motors().size()+1)/2)*10;
        if(!model.held().isEmpty()) row(context,x,line+3,model.held(),0xFFFFE48F);
        row(context,x,line+16,client.textRenderer.trimToWidth(model.reason(),width-3),0xFFB5C3DC);
        row(context,x,line+28,"yellow explorer · purple node boundary",0xFFB5C3DC);
    }
    private static String text(JsonObject p,String key) { return p.has(key) ? p.get(key).getAsString() : ""; }
    private static void row(DrawContext context,int x,int y,String text,int color) {
        context.drawTextWithShadow(MinecraftClient.getInstance().textRenderer,text,x,y,color);
    }
}
