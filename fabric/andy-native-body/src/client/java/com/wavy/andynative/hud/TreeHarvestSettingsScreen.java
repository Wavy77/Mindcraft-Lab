package com.wavy.andynative.hud;
import com.google.gson.JsonObject;
import java.util.function.*;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.*;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.text.Text;
/** Live BODY settings; sliders do not take movement ownership or alter recognition. */
public final class TreeHarvestSettingsScreen extends Screen {
    private final Supplier<JsonObject> snapshot;private final Consumer<JsonObject> update;private final DoubleSupplier close;
    private ThresholdSlider search,arrival;private boolean ready;
    public TreeHarvestSettingsScreen(Supplier<JsonObject> snapshot,Consumer<JsonObject> update,DoubleSupplier close){super(Text.literal("Tree harvest — CLOSE controls"));this.snapshot=snapshot;this.update=update;this.close=close;}
    @Override protected void init(){
        var current=snapshot.get();ready=current!=null;
        search=addDrawableChild(new ThresholdSlider(width/2-150,height/2-35,"Start regional search","search_threshold",ready?current.get("search_threshold").getAsDouble():.65));
        arrival=addDrawableChild(new ThresholdSlider(width/2-150,height/2,"Learned Close arrival","learned_arrival_threshold",learnedThreshold(current)));
        search.active=arrival.active=ready;
        addDrawableChild(ButtonWidget.builder(Text.literal("Done"),b->close()).dimensions(width/2-50,height/2+65,100,20).build());
    }
    private static double learnedThreshold(JsonObject settings) {
        return settings != null && settings.has("learned_arrival_threshold") ? settings.get("learned_arrival_threshold").getAsDouble() : .40;
    }
    @Override public void tick(){if(!ready){var current=snapshot.get();if(current!=null){ready=true;search.sync(current.get("search_threshold").getAsDouble());arrival.sync(learnedThreshold(current));search.active=arrival.active=true;}}}
    @Override public void render(DrawContext context,int mouseX,int mouseY,float delta){
        super.render(context,mouseX,mouseY,delta);
        context.drawCenteredTextWithShadow(textRenderer,title,width/2,height/2-80,0xFFFFFFFF);
        context.drawCenteredTextWithShadow(textRenderer,Text.literal(ready?String.format(java.util.Locale.ROOT,"Regional search CLOSE(TREE): %.3f",close.getAsDouble()):"Waiting for BODY settings…"),width/2,height/2-60,0xFF7FD5E8);
        context.drawCenteredTextWithShadow(textRenderer,Text.literal("Arrival requires two fresh scores for the selected target."),width/2,height/2+37,0xFFCCD6E8);
    }
    @Override public boolean shouldPause(){return false;}
    private final class ThresholdSlider extends SliderWidget {
        final String label,key;
        ThresholdSlider(int x,int y,String label,String key,double threshold){super(x,y,300,20,Text.empty(),(threshold-.05)/.94);this.label=label;this.key=key;updateMessage();}
        void sync(double threshold){value=(threshold-.05)/.94;updateMessage();}
        double threshold(){return Math.round((.05+.94*value)*100)/100.0;}
        @Override protected void updateMessage(){setMessage(Text.literal(label+": "+String.format(java.util.Locale.ROOT,"%.2f",threshold())));}
        @Override protected void applyValue(){if(!ready)return;var p=new JsonObject();p.addProperty(key,threshold());update.accept(p);}
    }
}
