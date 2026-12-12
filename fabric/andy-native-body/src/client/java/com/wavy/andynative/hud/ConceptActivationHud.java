package com.wavy.andynative.hud;

import com.wavy.andynative.AndyNativeBodyClient;
import java.util.*;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.util.Identifier;

/** Catalog-driven observational meters, independently visible and without row backplates. */
public final class ConceptActivationHud {
    private record Transition(double from,double target,long start) {
        double value(long now) {return from+(target-from)*Math.max(0,Math.min(1,(now-start)/500_000_000.0));}
    }
    private final Map<String,Transition> transitions=new HashMap<>();
    private long lastReceived=-1;
    private final ConceptHudRanking ranking=new ConceptHudRanking();
    private ConceptHudMode lastMode=ConceptHudMode.OFF;
    private boolean inspecting;
    public static void register(Supplier<ConceptHudState> provider) {register(provider,()->true);}
    public static void register(Supplier<ConceptHudState> provider,BooleanSupplier visible) {
        registerModes(provider,()->visible.getAsBoolean() ? ConceptHudMode.ALL : ConceptHudMode.OFF);
    }
    public static void registerModes(Supplier<ConceptHudState> provider,Supplier<ConceptHudMode> mode) {
        registerModes(provider, mode, () -> null);
    }

    public static void registerModes(Supplier<ConceptHudState> provider, Supplier<ConceptHudMode> mode,
                                     Supplier<ConceptHudState> inspected) {
        var hud = new ConceptActivationHud();
        HudElementRegistry.attachElementBefore(VanillaHudElements.CHAT, Identifier.of(AndyNativeBodyClient.MOD_ID, "concept_activation_operator"),
            (context, ticks) -> {
                var node = inspected.get();
                if (node != null) hud.render(context, node, ConceptHudMode.TOP_FOUR, true);
                else {
                    var current = mode.get();
                    if (current != ConceptHudMode.OFF) hud.render(context, provider.get(), current, false);
                }
            });
    }
    private void render(DrawContext context,ConceptHudState state,ConceptHudMode mode,boolean inspect) {
        var client=MinecraftClient.getInstance();
        if(client.player==null||client.options.hudHidden)return;
        long now=System.nanoTime();
        if(mode!=lastMode || inspecting!=inspect){ranking.clear();lastMode=mode;inspecting=inspect;}
        boolean ranked=mode==ConceptHudMode.TOP_FOUR;
        var shown=ranked ? ConceptHudRanking.topFour(state,now) : state.meters();
        ranking.retain(shown);
        if(lastReceived!=state.receivedNanos()) {
            var ids=new HashSet<String>();
            for(var meter:state.meters()) {
                ids.add(meter.id());var before=transitions.get(meter.id());
                transitions.put(meter.id(),new Transition(before==null?meter.value():before.value(now),meter.value(),now));
            }
            transitions.keySet().retainAll(ids);lastReceived=state.receivedNanos();
        }
        int heartRows=Math.max(1,(int)Math.ceil((client.player.getMaxHealth()+client.player.getAbsorptionAmount())/20.0));
        int occupied=(heartRows-1)*Math.max(3,10-(heartRows-2))+(client.player.getArmor()>0?10:0);
        if(client.player.isSubmergedInWater()||client.player.getAir()<client.player.getMaxAir())occupied=Math.max(occupied,10);
        int bottom=context.getScaledWindowHeight()-44-occupied;
        int maxLabel=shown.stream().mapToInt(m->client.textRenderer.getWidth((ranked?"4. ":"")+m.label())).max().orElse(0);
        int reserved=ConceptGrowHud.reservedBottom(context.getScaledWindowWidth(),context.getScaledWindowHeight());
        if(ranked && shown.isEmpty()) {
            String message=inspect ? "DIFFUSER NODE · no visible activations" : "TOP 4 CONCEPTS · awaiting fresh data";
            if(bottom-11>=Math.max(15,reserved+8)) context.drawTextWithShadow(client.textRenderer,message,
                Math.max(3,(context.getScaledWindowWidth()-client.textRenderer.getWidth(message))/2),bottom-11,0xFFAAAAAA);
            return;
        }
        var placement=ranked
            ? ConceptHudLayout.fitTopFour(shown,context.getScaledWindowWidth(),bottom,Math.max(15,reserved+8),maxLabel)
            : ConceptHudLayout.fit(shown,context.getScaledWindowWidth(),bottom,Math.max(15,reserved+8),maxLabel);
        var layout=placement.columns();int columns=layout.size(),width=placement.width(),x=placement.x(),top=placement.top(),rowHeight=11;
        var matrices=context.getMatrices();matrices.pushMatrix();matrices.scale(placement.scale(),placement.scale());
        try {
        for(int column=0;column<columns;column++) {
            var group=layout.get(column);
            context.drawTextWithShadow(client.textRenderer,inspect ? "DIFFUSER NODE · TOP 4" : group.group().toUpperCase(Locale.ROOT),x+column*width,top-12,
                group.group().equals("internal")?0xFFE9A8CE:0xFF8FA7EC);
            for(int i=0;i<group.meters().size();i++) {
                var meter=group.meters().get(i);var transition=transitions.get(meter.id());
                double slot=ranked ? ranking.slot(meter.id(),i,now) : i;
                row(context,meter,x+column*width,top+(int)Math.round(slot*rowHeight),width,maxLabel,
                    ranked || transition==null ? meter.value() : transition.value(now),meter.fresh(now),
                    (ranked ? (i+1)+". " : "")+meter.label(),ranked);
            }
        }
        }finally{matrices.popMatrix();}
    }
    private void row(DrawContext context,ConceptHudState.Meter meter,int x,int y,int width,int desiredLabelWidth,double value,boolean available,String label,boolean ranked) {
        var text=MinecraftClient.getInstance().textRenderer;
        int labelWidth=Math.max(8,Math.min(desiredLabelWidth,width-58)),start=x+labelWidth+4;
        int barWidth=Math.max(4,width-labelWidth-(width>=100?36:8));
        // Transparent row background; only the actual track/fill/marker are drawn.
        context.drawTextWithShadow(text,text.trimToWidth(label,labelWidth),x,y+1,ranked && meter.group().equals("internal") ? 0xFFE9A8CE : 0xFFFFFFFF);
        context.fill(start,y+3,start+barWidth,y+8,0xFF454545);
        if(available) {
            int marker=start+(int)Math.round(Math.max(0,Math.min(1,value))*(barWidth-1));
            context.fill(start,y+3,marker+1,y+8,meter.color());context.fill(marker,y+1,marker+2,y+10,0xFFFFFFFF);
        }
        String number=available?String.format(Locale.ROOT,"%.2f%s",value,meter.coverage()<1?"*":""):"--";
        if(width>=100)context.drawTextWithShadow(text,number,start+barWidth+5,y+1,available?meter.color():0xFFAAAAAA);
    }
}
