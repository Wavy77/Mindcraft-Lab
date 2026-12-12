package com.wavy.observationprobe;

import com.wavy.andynative.AndyNativeBodyClient;
import com.wavy.andynative.AndyKeybindings;
import com.wavy.andynative.OperatorController;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import net.minecraft.client.input.KeyInput;
import net.minecraft.client.util.ScreenshotRecorder;
import net.minecraft.client.gui.screen.TitleScreen;
import net.minecraft.text.Text;
import java.nio.file.Path;
import org.slf4j.LoggerFactory;

public final class ObservationProbe implements ClientModInitializer {
    private volatile long heartbeat=System.nanoTime();private long started=System.nanoTime(),phaseAt;
    private boolean booted,joined;private int phase;private long hiddenReceived;
    private final boolean reboot=Boolean.getBoolean("andy.observation.probe.reboot");
    private Path directory;
    public void onInitializeClient() {
        directory=FabricLoader.getInstance().getGameDir().toAbsolutePath().normalize();
        if(!Boolean.getBoolean("andy.observation.probe") || !directory.startsWith(Path.of("/private/tmp/andy-observation-hud-validation")))throw new IllegalStateException("Isolated profile required");
        ClientTickEvents.END_CLIENT_TICK.register(client->{heartbeat=System.nanoTime();try{tick(client);}catch(Throwable error){LoggerFactory.getLogger("observation_probe").error("OBSERVATION_PROBE FAIL",error);client.scheduleStop();phase=99;}});
        Thread.ofPlatform().daemon(true).name("observation-probe-watchdog").start(()->{for(;;){try{Thread.sleep(1000);}catch(InterruptedException e){return;}
            if(System.nanoTime()-heartbeat>30_000_000_000L || System.nanoTime()-started>150_000_000_000L){System.err.println("OBSERVATION_PROBE FAIL timeout");Runtime.getRuntime().halt(42);}}});
    }
    private static void check(boolean value,String message){if(!value)throw new AssertionError(message);}
    private OperatorController operator() throws ReflectiveOperationException {var field=AndyNativeBodyClient.class.getDeclaredField("operator");field.setAccessible(true);return (OperatorController)field.get(null);}
    private static void press(){KeyBinding.onKeyPressed(InputUtil.fromKeyCode(new KeyInput(InputUtil.GLFW_KEY_U,0,0)));}
    private boolean elapsed(double seconds){return System.nanoTime()-phaseAt>=seconds*1e9;}
    private void next(){phase++;phaseAt=System.nanoTime();}
    private void screenshot(MinecraftClient client,String name){ScreenshotRecorder.saveScreenshot(directory.toFile(),name,client.getFramebuffer(),1,text->System.out.println(text.getString()));}
    private void tick(MinecraftClient client) throws Exception {
        if(phase==99)return;
        if(Boolean.getBoolean("andy.observation.probe.body")){tickBody(client);return;}
        var op=operator();if(op==null)return;
        if(!booted && client.currentScreen!=null) {
            booted=true;
            if(reboot){check(op.conceptHudMode()==com.wavy.andynative.hud.ConceptHudMode.TOP_FOUR,"Top 4 preference must survive a new JVM");System.out.println("OBSERVATION_PROBE PASS persisted Top 4 mode after reboot");client.scheduleStop();phase=99;return;}
            check(op.isConceptHudVisible(),"starts visible");
            var binding=AndyKeybindings.class.getDeclaredField("CONCEPT_HUD");binding.setAccessible(true);var key=(KeyBinding)binding.get(null);
            check(key.getBoundKeyTranslationKey().equals("key.keyboard.u"),"U should be available");
            check(java.util.Arrays.stream(client.options.allKeys).noneMatch(k->k!=key&&k.getBoundKeyTranslationKey().equals("key.keyboard.u")),"no U collision");
            client.options.getViewDistance().setValue(2);client.options.pauseOnLostFocus=false;
            var info=new net.minecraft.world.level.LevelInfo("Observation HUD disposable test",net.minecraft.world.GameMode.CREATIVE,false,net.minecraft.world.Difficulty.PEACEFUL,true,
                new net.minecraft.world.rule.GameRules(net.minecraft.resource.featuretoggle.FeatureFlags.DEFAULT_ENABLED_FEATURES),net.minecraft.resource.DataConfiguration.SAFE_MODE);
            String name="hud-probe-world";
            if(java.nio.file.Files.exists(directory.resolve("saves/"+name+"/level.dat")))client.createIntegratedServerLoader().start(name,()->{});
            else client.createIntegratedServerLoader().createAndStart(name,info,net.minecraft.world.gen.GeneratorOptions.createTestWorld(),net.minecraft.world.gen.WorldPresets::createTestOptions,new TitleScreen());
            return;
        }
        if(client.world==null||client.player==null){if(phase==7&&elapsed(1)){System.out.println("OBSERVATION_PROBE PASS full / Top 4 / Off / live reordering / scoring while hidden");client.scheduleStop();phase=99;}return;}
        if(!joined){joined=true;phaseAt=System.nanoTime();client.player.setPitch(25);}
        // Keep the toggle's transient vanilla action-bar message out of route-layout captures.
        if(phase>=1 && phase<=7)client.inGameHud.setOverlayMessage(Text.empty(),false);
        if(phase==0&&elapsed(3)) {
            var state=op.conceptHudState();System.out.println("HUD_PROBE_STATE rows="+state.meters().size()+" available="+state.available());
            check(state.meters().size()>=30,"startup-discovered concept must reach Java HUD");
            for(String id:java.util.List.of("SAFESTAND","CLOSENESS","PERCEPTION_UNCERTAINTY","EDGE","GAP","HEADROOM","LANDING","OCCLUDED","APPROACHING","STUCK","REPETITION"))
                check(state.meters().stream().anyMatch(m->m.id().equals(id)&&m.group().equals("observed")),"scene HUD row "+id);
            for(String id:java.util.List.of("SAFESTAND","CLOSENESS","HEADROOM","LANDING","STUCK","REPETITION"))
                check(state.meters().stream().anyMatch(m->m.id().equals(id)&&m.available()&&m.value()>.5),"perception ignites "+id);
            check(state.meters().stream().anyMatch(m->m.id().equals("FUTURE_SAMPLE")&&m.available()&&m.value()>.8),"future concept score");
            for(String id:java.util.List.of("FEAR","FRUSTRATION","RELIEF","SATISFACTION"))
                check(state.meters().stream().anyMatch(m->m.id().equals(id)&&m.group().equals("internal")&&m.available()),"internal HUD row "+id);
            check(state.meters().stream().anyMatch(m->m.id().equals("FEAR")&&m.value()>.8),"experience ignites FEAR");
            var columns=com.wavy.andynative.hud.ConceptHudLayout.columns(state.meters(),20);
            check(columns.stream().anyMatch(c->c.group().equals("internal")&&c.meters().size()==4),"separate internal column");
            screenshot(client,"01-visible.png");java.nio.file.Files.writeString(directory.getParent().resolve("ranking-fixture"),"a");press();next();
        } else if(phase==1&&elapsed(1)) {
            check(op.conceptHudMode()==com.wavy.andynative.hud.ConceptHudMode.TOP_FOUR,"second U mode is Top 4");
            var top=com.wavy.andynative.hud.ConceptHudRanking.topFour(op.conceptHudState(),System.nanoTime());
            check(top.size()==4 && top.getFirst().id().equals("FEAR"),"global Top 4 includes leading internal concept");
            screenshot(client,"02-top-four.png");java.nio.file.Files.writeString(directory.getParent().resolve("ranking-fixture"),"b");next();
        } else if(phase==2&&elapsed(1)) {
            var top=com.wavy.andynative.hud.ConceptHudRanking.topFour(op.conceptHudState(),System.nanoTime());
            check(top.size()==4 && top.getFirst().id().equals("CAVE"),"new activation reorders Top 4 live");
            screenshot(client,"03-reordered.png");press();next();
        } else if(phase==3&&elapsed(1)) {
            check(!op.isConceptHudVisible(),"next U hides HUD");hiddenReceived=op.conceptHudState().receivedNanos();
            screenshot(client,"04-hidden.png");next();
        } else if(phase==4&&elapsed(1)) {
            check(op.conceptHudState().receivedNanos()>hiddenReceived,"scoring remains live while hidden");press();next();
        } else if(phase==5&&elapsed(1)) {
            check(op.conceptHudMode()==com.wavy.andynative.hud.ConceptHudMode.ALL,"U restores full catalog after Off");
            screenshot(client,"05-restored.png");routeFixture(client,true);next();
        } else if(phase==6&&elapsed(1)) {
            screenshot(client,"06-getto-full.png");routeFixture(client,false);press();next();
        } else if(phase==7&&elapsed(1)) {
            check(op.conceptHudMode()==com.wavy.andynative.hud.ConceptHudMode.TOP_FOUR,"compact HUD visible alongside conceptgrow");
            screenshot(client,"07-conceptgrow-top-four.png");client.disconnect(Text.literal("HUD probe completed"));
        }
    }
    private void routeFixture(MinecraftClient client,boolean getto) {
        var p=new com.google.gson.JsonObject();p.addProperty("state",getto?"succeeded":"preview");
        p.addProperty("seed",42);p.addProperty("active",16);p.addProperty("reserve",0);p.addProperty("pruned",0);
        p.addProperty("display_cost",1.6);p.addProperty("attempts",25);p.addProperty("last_decision","selected concept view confirmed");
        if(getto) {p.addProperty("resource","conceptgrow_navigation");p.addProperty("approach_phase","succeeded");
            p.addProperty("reason","selected concept view confirmed");var execution=new com.google.gson.JsonObject();execution.addProperty("waypoint",4);p.add("execution",execution);}
        var score=new com.google.gson.JsonObject();
        for(String id:java.util.List.of("SURFACE","CAVE","DOWNHILL","UPHILL","GOINGUP","DIGDOWN","DIGSIDE","BRIDGE","TUNNELING","OFFDIRECTION","SWITCHMOTOR","UNCERTAINTY","LOG","LEAVES","TREE","LAVA_POOL")) {
            var v=new com.google.gson.JsonObject();v.addProperty("activation",id.equals("SURFACE")?.91:id.equals("TREE")?.49:0);
            v.addProperty("charged_cost",id.equals("SURFACE")?.1:0);score.add(id,v);
        }
        var step=new com.google.gson.JsonObject();step.add("concepts",score);var steps=new com.google.gson.JsonArray();steps.add(step);p.add("steps",steps);
        com.wavy.andynative.hud.ConceptGrowHud.accept(client,p);
    }
    private void tickBody(MinecraftClient client) throws Exception {
        if(!booted && client.currentScreen!=null) {
            booted=true;check(AndyNativeBodyClient.isBodyClient(),"real BODY role");
            client.options.getViewDistance().setValue(2);client.options.pauseOnLostFocus=false;
            var info=new net.minecraft.world.level.LevelInfo("Sensory RPC disposable test",net.minecraft.world.GameMode.CREATIVE,false,net.minecraft.world.Difficulty.PEACEFUL,true,
                new net.minecraft.world.rule.GameRules(net.minecraft.resource.featuretoggle.FeatureFlags.DEFAULT_ENABLED_FEATURES),net.minecraft.resource.DataConfiguration.SAFE_MODE);
            String name="sensory-rpc-world";
            if(java.nio.file.Files.exists(directory.resolve("saves/"+name+"/level.dat")))client.createIntegratedServerLoader().start(name,()->{});
            else client.createIntegratedServerLoader().createAndStart(name,info,net.minecraft.world.gen.GeneratorOptions.createTestWorld(),net.minecraft.world.gen.WorldPresets::createTestOptions,new TitleScreen());
            return;
        }
        if(client.world!=null && java.nio.file.Files.exists(directory.getParent().resolve("body-rpc-result.json"))) {
            System.out.println("OBSERVATION_PROBE PASS BODY sensory RPC without cognition/scorers");
            client.disconnect(Text.literal("Sensory RPC probe completed"));client.scheduleStop();phase=99;
        }
    }

}
