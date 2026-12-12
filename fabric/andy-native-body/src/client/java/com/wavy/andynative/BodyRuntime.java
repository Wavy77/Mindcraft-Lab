package com.wavy.andynative;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.config.AndyConfig;
import com.wavy.andynative.control.MotorExecutor;
import com.wavy.andynative.control.DigDownSignalGate;
import com.wavy.andynative.control.HeldMotorAction;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.NativeInventoryAutomation;
import com.wavy.andynative.control.NativeWaterSafetyController;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.TeleoperationOwnership;
import com.wavy.andynative.hud.MotorHudState;
import com.wavy.andynative.hud.MotorHudStateProvider;
import com.wavy.andynative.hud.TreeRootOverlay;
import com.wavy.andynative.ipc.InboundCommand;
import com.wavy.andynative.ipc.LocalIpcServer;
import com.wavy.andynative.record.MotorEpisodeRecorder;
import com.wavy.andynative.record.TeleoperationMemory;
import com.wavy.andynative.record.TeleoperationLearning;
import com.wavy.andynative.record.KeystrokeHistoryLogger;
import com.wavy.andynative.record.MotionTrajectoryLogger;
import com.wavy.andynative.record.PathPlanLogger;
import com.wavy.andynative.record.RouteFunctionLogger;
import com.wavy.andynative.record.RankingDecisionLogger;
import com.wavy.andynative.planner.NativeMotorPlanner;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.planner.ScaffoldMaterialService;
import com.wavy.andynative.perception.RaycastPerceptionBuffer;
import com.wavy.andynative.perception.EyeRayPerception;
import com.wavy.andynative.perception.ViewPose;
import com.wavy.andynative.perception.SensorySnapshotBuffer;
import com.wavy.andynative.perception.TerrainRayPerception;
import com.wavy.andynative.replay.MotorProgramReplay;
import com.wavy.andynative.replay.ActionMotionReplay;
import com.wavy.andynative.task.NativeWoodCollector;
import com.wavy.andynative.task.NativeBlockCollector;
import com.wavy.andynative.task.NativeBlockApproachTask;
import com.wavy.andynative.conceptgrow.TreeHarvestTask;
import com.wavy.andynative.diffuser.PhysicsDiffuserSession;
import com.wavy.andynative.conceptgrow.ParkourTreeMovement;
import com.wavy.andynative.task.NativeCommandPrograms;
import com.wavy.andynative.task.NativeCraftingTask;
import com.wavy.andynative.task.NativeSmeltingTask;
import com.wavy.andynative.task.NativeUseOnTask;
import com.wavy.andynative.task.NativePortalAnchorTask;
import com.wavy.andynative.task.NativePortalSupportTask;
import com.wavy.andynative.task.NativeStarterPackTask;
import com.wavy.andynative.task.NativeDigDownTask;
import com.wavy.andynative.task.NativeDigUpTask;
import com.wavy.andynative.task.NativeDigSideTask;
import com.wavy.andynative.task.NativeTowerUpTask;
import com.wavy.andynative.task.NativeMineUpTask;
import com.wavy.andynative.task.NativeRunTask;
import com.wavy.andynative.task.NativeAdaptiveTowerUpTask;
import java.io.Closeable;
import java.io.IOException;
import java.nio.file.Path;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.GameMenuScreen;
import net.minecraft.client.gui.screen.DeathScreen;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.text.Text;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.block.BlockState;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.util.Hand;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class BodyRuntime implements Closeable, MotorHudStateProvider {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/body");
    private static final long DIG_DOWN_REMOTE_LEASE_NANOS = 750_000_000L;

    private final LocalIpcServer server;
    private final AndyConfig config;
    private final MotorIntentBus bus = new MotorIntentBus();
    private final com.wavy.andynative.conceptgrow.EmbodiedConceptObserver embodiedConcepts =
        new com.wavy.andynative.conceptgrow.EmbodiedConceptObserver();
    private final com.wavy.andynative.conceptgrow.EmbodiedConceptNavigation embodiedNavigation;
    private final com.wavy.andynative.conceptgrow.DigWorksiteNavigation digWorksite;
    private final com.wavy.andynative.conceptgrow.TreeHarvestSettings treeSettings=new com.wavy.andynative.conceptgrow.TreeHarvestSettings();
    private final com.wavy.andynative.conceptgrow.TreeHarvestTask treeHarvest;
    private boolean embodiedNamedNavigation;

    private final TeleoperationOwnership teleoperation = new TeleoperationOwnership();
    private final MotorEpisodeRecorder recorder = new MotorEpisodeRecorder();
    private final TeleoperationMemory teleoperationMemory;
    private final TeleoperationLearning learning;
    private final MotorIntentBus panelBus = new MotorIntentBus();
    private HeldMotorAction panelAction = HeldMotorAction.NONE;
    private long panelRenewed;
    private final KeystrokeHistoryLogger keystrokeHistory;
    private final MotionTrajectoryLogger motionTrajectory;
    private final RankingDecisionLogger rankingDecisions;
    private final PathPlanLogger pathPlans;
    private final RouteFunctionLogger routeFunctions;
    private final MotorExecutor executor;
    private final NativeWaterSafetyController waterSafety;
    private final PlannerPort planner;
    private final NativeMotorPlanner voxelPlanner;
    private final com.wavy.andynative.task.NativeAlignTask alignTask = new com.wavy.andynative.task.NativeAlignTask();
    private final NativeInventoryAutomation placementInventory =
        new NativeInventoryAutomation("placement_owner");
    private final ScaffoldMaterialService scaffoldMaterials = new ScaffoldMaterialService();
    private final com.wavy.andynative.task.NativeBridgeTask bridgeTask =
        new com.wavy.andynative.task.NativeBridgeTask(scaffoldMaterials,placementInventory);
    private final MotorProgramReplay replay;
    private final NativeWoodCollector woodCollector = new NativeWoodCollector();
    private final NativeBlockCollector blockCollector;
    private final NativeBlockApproachTask blockApproach = new NativeBlockApproachTask();
    private final NativeCraftingTask craftingTask = new NativeCraftingTask();
    private final NativeSmeltingTask smeltingTask = new NativeSmeltingTask();
    private final NativeUseOnTask useOnTask;
    private final NativePortalAnchorTask portalAnchorTask = new NativePortalAnchorTask();
    private final NativePortalSupportTask portalSupportTask = new NativePortalSupportTask();
    private final NativeStarterPackTask starterPackTask = new NativeStarterPackTask();
    private final NativeDigDownTask digDownTask = new NativeDigDownTask();
    private final NativeDigUpTask digUpTask = new NativeDigUpTask();
    private final NativeDigSideTask digSideTask = new NativeDigSideTask();
    private final NativeTowerUpTask towerUpTask = new NativeTowerUpTask();
    private final NativeRunTask runTask = new NativeRunTask();
    private final NativeMineUpTask mineUpTask = new NativeMineUpTask();
    private final NativeAdaptiveTowerUpTask adaptiveTowerUpTask;
    private final com.wavy.andynative.perception.SelfVelocitySensation selfVelocity;
    private final DigDownSignalGate digDownSignal = new DigDownSignalGate(DIG_DOWN_REMOTE_LEASE_NANOS);
    private HeldMotorAction activeHeldMotorAction = HeldMotorAction.NONE;
    private final SensorySnapshotBuffer sensoryStream = new SensorySnapshotBuffer();
    private final TerrainRayPerception terrainRays = new TerrainRayPerception();
    private final RaycastPerceptionBuffer raycastPerception = new RaycastPerceptionBuffer();
    private final com.wavy.andynative.perception.LocalEnvironmentPerception environmentPerception =
        new com.wavy.andynative.perception.LocalEnvironmentPerception();
    private final PhysicsDiffuserSession physicsDiffuser;
    private final com.wavy.andynative.conceptgrow.ConceptGrowSession conceptGrow;
    private final com.wavy.andynative.conceptgrow.ConceptApproachTrial conceptApproachTrial;
    private final com.wavy.andynative.conceptgrow.ConceptGrowNavigation conceptGrowNavigation;
    private final com.wavy.andynative.record.ExperienceEventBuffer experience = new com.wavy.andynative.record.ExperienceEventBuffer();
    private final java.util.LinkedHashMap<BlockPos, net.minecraft.block.BlockState> experienceBlocks = new java.util.LinkedHashMap<>();
    private Object experienceWorld;
    private String experienceWorldSession = java.util.UUID.randomUUID().toString();
    private long experienceBroadcastSequence;
    private long clientTick;
    private String mimicReplayWorld;
    private final ActionMotionReplay actionMotion = new ActionMotionReplay();
    private long previousTickNanos;
    private double directMouseDx;
    private double directMouseDy;
    private boolean backgroundInputConfigured;
    private volatile boolean motorHudVisible;
    private static final long STALE_LIVE_INPUT_NANOS = 1_000_000_000L;

    public BodyRuntime(AndyConfig config) throws IOException {
        this.config = config;
        this.motorHudVisible = config.showMotorHud();
        this.server = new LocalIpcServer(config.socketPath(), config.readOrCreateSharedSecret());
        this.server.start();
        this.selfVelocity = new com.wavy.andynative.perception.SelfVelocitySensation(this::publishSelfVelocity);
        this.adaptiveTowerUpTask = new NativeAdaptiveTowerUpTask(config.keystrokeLogDirectory(), selfVelocity);
        this.keystrokeHistory = new KeystrokeHistoryLogger(config.keystrokeLogDirectory());
        this.motionTrajectory = new MotionTrajectoryLogger(config.motionTrajectoryLogDirectory());
        this.rankingDecisions = new RankingDecisionLogger(config.rankingLogDirectory());
        this.pathPlans = new PathPlanLogger(config.pathPlanLogDirectory());
        this.routeFunctions = new RouteFunctionLogger(config.functionLogDirectory());
        this.voxelPlanner = new NativeMotorPlanner(
            config.motorSkillMemoryPath(),
            pathPlans,
            scaffoldMaterials,
            placementInventory,
            routeFunctions
        );
        this.replay = new MotorProgramReplay(scaffoldMaterials, placementInventory);
        this.waterSafety = new NativeWaterSafetyController(
            new NativeMotorPlanner(config.motorSkillMemoryPath(), pathPlans,
                new ScaffoldMaterialService(), new NativeInventoryAutomation("route_planner"), routeFunctions),
            rankingDecisions
        );
        this.blockCollector = new NativeBlockCollector(rankingDecisions);
        this.useOnTask = new NativeUseOnTask(rankingDecisions);
        this.learning = new TeleoperationLearning(server);
        this.teleoperationMemory = new TeleoperationMemory(config.shortTermMemoryDirectory());
        this.executor = new MotorExecutor(bus, recorder, keystrokeHistory, teleoperationMemory);
        this.physicsDiffuser = new PhysicsDiffuserSession(config.pathPlanLogDirectory(),
            frame -> server.broadcast(PhysicsDiffuserSession.EVENT, frame));
        this.conceptGrow = new com.wavy.andynative.conceptgrow.ConceptGrowSession(
            config.pathPlanLogDirectory(), preview -> server.broadcast("planner.conceptgrow", preview));
        this.conceptApproachTrial = new com.wavy.andynative.conceptgrow.ConceptApproachTrial(
            voxelPlanner, bus, config.pathPlanLogDirectory(), preview -> server.broadcast("planner.conceptgrow", preview),
            () -> "running".equals(useOnTask.status().get("state").getAsString())
                ? "water:" + useOnTask.status().get("phase").getAsString()
                : blockCollector.status().get("phase").getAsString(),scaffoldMaterials,placementInventory);
        conceptApproachTrial.setBlacklist(config.conceptPathfindingBlacklist());
        conceptApproachTrial.diffuserOverlay(frame -> {
            server.broadcast(PhysicsDiffuserSession.EVENT, frame);
            if (net.fabricmc.loader.api.FabricLoader.getInstance().isModLoaded("nodes_and_edges")) {
                com.wavy.andynative.hud.MacroPlanOverlay.showGraph(MinecraftClient.getInstance(),
                    frame.getAsJsonObject("graph"), "Autoporting diffuser");
            }
        });
        this.planner = conceptApproachTrial.planner();
        this.embodiedNavigation = new com.wavy.andynative.conceptgrow.EmbodiedConceptNavigation(
            bus, embodiedConcepts, status -> broadcastExperienceStatus("task.status", status));
        treeSettings.load(config.configPath().resolveSibling("andy-tree-harvest.json"));
        embodiedConcepts.treeSettings(treeSettings);
        this.treeHarvest=new com.wavy.andynative.conceptgrow.TreeHarvestTask(embodiedNavigation,embodiedConcepts,
            blockCollector,bus,treeSettings,config.pathPlanLogDirectory(),status->broadcastExperienceStatus("task.status",status));
        this.digWorksite = new com.wavy.andynative.conceptgrow.DigWorksiteNavigation(bus,embodiedConcepts,
            status -> broadcastExperienceStatus("task.status",status));
        this.conceptGrowNavigation = new com.wavy.andynative.conceptgrow.ConceptGrowNavigation(
            voxelPlanner, bus, config.pathPlanLogDirectory(), preview -> server.broadcast("planner.conceptgrow", preview),
            status -> broadcastExperienceStatus("task.status", status),scaffoldMaterials,placementInventory);
    }

    public JsonObject treeHarvestSettings(){return treeSettings.json();}
    public void updateTreeHarvestSettings(JsonObject settings){treeSettings.apply(settings,true);treeHarvest.settingsChanged();server.broadcast("tree_harvest.settings",treeSettings.json());}
    public void startTick(MinecraftClient client) {
        conceptApproachTrial.attach(client);
        configureBackgroundBody(client);
        dismissUnfocusedPauseScreen(client);
        clientTick++;
        JsonObject context = experienceContext(client);
        experience.begin(context, System.currentTimeMillis());
        updateTeleoperationMemory(context);
        com.wavy.andynative.planner.PlanningBudget.beginTick();
        InboundCommand command;
        if (mimicReplayWorld != null && (!mimicReplayWorld.equals(experienceWorldSession)
            || client.player == null || !client.player.isAlive() || client.currentScreen != null)) {
            replay.cancel(client, bus, planner, "mimic_context_changed");
            mimicReplayWorld = null;
        }
        while ((command = server.poll()) != null) {
            process(client, command);
        }
        long nowNanos = System.nanoTime();
        long elapsedNanos = previousTickNanos == 0L ? 0L : Math.max(0L, nowNanos - previousTickNanos);
        previousTickNanos = nowNanos;
        boolean inTeleop = canLearn(client);
        if (learning.active() && (!inTeleop || !learning.valid(experienceWorldSession, teleoperation.owner().name(), nowNanos))) {
            finishLearning(client, "teleoperation_ended_or_lease_expired");
        }
        if (panelAction != HeldMotorAction.NONE
            && (client.currentScreen != null || nowNanos - panelRenewed >= TeleoperationLearning.HOLD_LEASE_NANOS)) {
            stopPanelMotor("panel_hold_expired");
        }
        MotorSnapshot panel = tickPanelMotor(client);
        if (!teleoperation.isLocal()) {
            // Resource travel owns the same breathing policy as underwater interaction.
            // Establish it before emergency safety decides whether to interrupt this tick.
            blockCollector.prepareTravelBreathing(client);
            // Emergency breathing permits work by default, including replay and future tasks.
            // Individual managed retreats remain owned by their resource task.
            waterSafety.tick(client, bus, nowNanos);
            blockCollector.observeWaterSafety(waterSafety.active());
            if (waterSafety.active()) {
                woodCollector.pauseForSafety(elapsedNanos);
                blockCollector.pauseForSafety(elapsedNanos);
                blockApproach.pauseForSafety(elapsedNanos);
                craftingTask.pauseForSafety(elapsedNanos);
                smeltingTask.pauseForSafety(elapsedNanos);
                useOnTask.pauseForSafety(elapsedNanos);
                starterPackTask.pauseForSafety(elapsedNanos);
                digWorksite.pauseForSafety(elapsedNanos);
                replay.pauseForSafety(elapsedNanos);
                planner.pauseForSafety(elapsedNanos);
                conceptApproachTrial.pauseForSafety(elapsedNanos);
                conceptGrowNavigation.pauseForSafety(elapsedNanos);
                embodiedNavigation.pauseForSafety(elapsedNanos);
                treeHarvest.pauseForSafety(elapsedNanos);
                if (treeHarvest.parkour() != null) treeHarvest.parkour().interruptForSafety(client, nowNanos);
                alignTask.pauseForSafety(elapsedNanos);
                bridgeTask.pauseForSafety(elapsedNanos);
                if (client.currentScreen instanceof net.minecraft.client.gui.screen.ingame.HandledScreen<?> screen) {
                    com.wavy.andynative.control.NativeGuiInput.pressEscape(screen);
                }
            } else {
            // Only one symbolic BODY task owns motion at a time. Give that
            // task a fresh cooperative planning slice after safety has yielded
            // instead of charging it for command ingestion and safety checks.
            com.wavy.andynative.planner.PlanningBudget.beginTick();
            woodCollector.tick(client, planner, bus, nowNanos);
            treeHarvest.tick(client,planner,replay,nowNanos);
            if (treeHarvest.ownsCollectionStatus()) voxelPlanner.localTraversal(treeHarvest.usesLocalPickup());
            if(treeHarvest.clearing()) {
                blockCollector.pauseForSafety(elapsedNanos);replay.pauseForSafety(elapsedNanos);planner.pauseForSafety(elapsedNanos);
            } else if (treeHarvest.canTickCollector()) {
                blockCollector.tick(client, treeHarvest.ownsCollectionStatus()?planner:conceptApproachTrial.planner(), replay, bus, nowNanos);
            }
            blockApproach.tick(client, planner, bus, nowNanos);
            craftingTask.tick(client, planner, replay, bus, nowNanos);
            smeltingTask.tick(client, planner, replay, bus, nowNanos);
            useOnTask.tick(client, conceptApproachTrial.planner(), replay, bus, nowNanos);
            portalAnchorTask.tick(client);
            portalSupportTask.tick(client, planner, bus);
            digWorksite.tick(client,nowNanos);
            starterPackTask.tick(client, planner, replay, bus, nowNanos);
            if (panelAction == HeldMotorAction.NONE) {
                digDownTask.tick(client, bus);
                digUpTask.tick(client, bus);
                digSideTask.tick(client, bus);
                towerUpTask.tick(client, bus);
                mineUpTask.tick(client, bus);
                if (!teleoperation.isActive() && client.currentScreen == null) runTask.tick(bus, nowNanos);
                else runTask.cancel(bus);
                adaptiveTowerUpTask.tick(client, bus, clientTick);
            }
            alignTask.tick(client, bus, nowNanos);
            bridgeTask.tick(client,bus,nowNanos);
            if(!treeHarvest.clearing()) {
                replay.tick(client, bus, planner, nowNanos);
                planner.tick(client, bus, nowNanos);
            }
            conceptApproachTrial.tick(client, nowNanos);
            conceptGrowNavigation.tick(client, nowNanos);
            if(!treeHarvest.active())embodiedNavigation.tick(client, nowNanos);
            if (conceptApproachTrial.failed()) {
                blockCollector.cancel(planner, replay, bus, "concept_approach_failed:" + conceptApproachTrial.reason());
                useOnTask.cancel(client, planner, replay, bus, "concept_approach_failed:" + conceptApproachTrial.reason());
                conceptApproachTrial.reset("concept_approach_failed");
            }
            }
        }
        if (woodCollector.consumeStatusChanged()) {
            broadcastExperienceStatus("task.status", woodCollector.status());
        }
        if (blockCollector.consumeStatusChanged()) {
            if(!treeHarvest.ownsCollectionStatus())broadcastExperienceStatus("task.status", blockCollector.status());
        }
        if (blockApproach.consumeStatusChanged()) {
            broadcastExperienceStatus("task.status", blockApproach.status());
        }
        if (craftingTask.consumeStatusChanged()) {
            broadcastExperienceStatus("task.status", craftingTask.status());
        }
        if (smeltingTask.consumeStatusChanged()) {
            broadcastExperienceStatus("task.status", smeltingTask.status());
        }
        if (useOnTask.consumeStatusChanged()) {
            broadcastExperienceStatus("task.status", useOnTask.status());
        }
        if (portalAnchorTask.consumeStatusChanged()) {
            broadcastExperienceStatus("task.status", portalAnchorTask.status());
        }
        if (portalSupportTask.consumeStatusChanged()) {
            broadcastExperienceStatus("task.status", portalSupportTask.status());
        }
        if (starterPackTask.consumeStatusChanged()) {
            broadcastExperienceStatus("task.status", starterPackTask.status());
        }
        if (digDownTask.consumeStatusChanged()) {
            broadcastExperienceStatus("task.status", digDownTask.status());
        }
        if (digUpTask.consumeStatusChanged()) broadcastExperienceStatus("task.status", digUpTask.status());
        if (digSideTask.consumeStatusChanged()) broadcastExperienceStatus("task.status", digSideTask.status());
        if (towerUpTask.consumeStatusChanged()) broadcastExperienceStatus("task.status", towerUpTask.status());
        if (mineUpTask.consumeStatusChanged()) broadcastExperienceStatus("task.status", mineUpTask.status());
        if (alignTask.consumeStatusChanged()) broadcastExperienceStatus("task.status", alignTask.status());
        if (bridgeTask.consumeStatusChanged()) broadcastExperienceStatus("task.status",bridgeTask.status());
        if (adaptiveTowerUpTask.consumeStatusChanged()) broadcastExperienceStatus("task.status", adaptiveTowerUpTask.status());
        if (replay.consumeStatusChanged()) {
            broadcastExperienceStatus("replay.status", replay.status());
        }
        actionMotion.tick(client, bus, teleoperation.isActive(), waterSafety.active(), nowNanos);
        MotorSnapshot applied;
        if (teleoperation.isLocal()) {
            applied = executor.tickDirect(client, clientTick, directMouseDx, directMouseDy, panel);
            directMouseDx = 0.0;
            directMouseDy = 0.0;
        } else {
            applied = executor.tick(client, clientTick, panel);
            if (teleoperation.isRemote() && !bus.isTeleopActive()) {
                teleoperationMemory.stop(clientTick, "remote_input_timeout");
                finishLearning(client, "remote_input_timeout");
            }
        }
        learning.motor(applied, panel, panelAction, clientTick);
        treeHarvest.recordApplied(client,executor.lastSource(),executor.lastSnapshot(),System.nanoTime());
        if (treeHarvest.parkour() != null) treeHarvest.parkour().recordApplied(executor.lastSource(), executor.lastSnapshot());
        adaptiveTowerUpTask.recordApplied(clientTick, executor.lastSource(), executor.lastSnapshot());
        observeExperienceBlocks(client);
    }

    private void publishSelfVelocity(JsonObject sensation) {
        adaptiveTowerUpTask.recordSensation(sensation);
        server.broadcast("perception.self_velocity", sensation);
    }

    public void setLocalHeldMotorSignal(MinecraftClient client, boolean active) {
        if (active && !digDownSignal.active(System.nanoTime())) activeHeldMotorAction = config.heldMotorAction();
        digDownSignal.setLocal(active);
        if (active) ensureHeldMotorTask(client, activeHeldMotorAction);
    }

    private void configureBackgroundBody(MinecraftClient client) {
        if (backgroundInputConfigured) {
            return;
        }
        // The BODY is expected to run unfocused while the human uses the OPERATOR
        // client. A focus-loss pause screen would otherwise neutralize every motor
        // intent because MotorExecutor intentionally refuses input through GUIs.
        client.options.pauseOnLostFocus = false;
        client.options.getFov().setValue(90);
        client.options.getBobView().setValue(false);
        client.options.write();
        backgroundInputConfigured = true;
        LOGGER.info("Andy BODY background input enabled; pause-on-lost-focus disabled");
        LOGGER.info("Andy BODY view defaults: gamma=500 (lightmap override), fov={}, view_bobbing={}",
            client.options.getFov().getValue(), client.options.getBobView().getValue());
    }

    private void dismissUnfocusedPauseScreen(MinecraftClient client) {
        if (!client.isWindowFocused() && client.currentScreen instanceof GameMenuScreen) {
            client.setScreen(null);
            LOGGER.info("Dismissed unfocused Andy BODY pause screen");
        }
    }

    public void endTick(MinecraftClient client) {
        boolean available = client.player != null && client.world != null;
        syncTerrainContext(client);
        var terrain = terrainRays.tick(client, clientTick, voxelPlanner.nextTravelWaypoint());
        if (terrain != null) sensoryStream.captureTerrain(terrain);
        if (teleoperationMemory.isRecording() && (!available || experienceWorld != client.world)) {
            updateTeleoperationMemory(experienceContext(client));
        }
        if (learning.sameWorld(experienceWorldSession) && available && experienceWorld == client.world) {
            learning.settle(client, clientTick, false);
        }
        teleoperationMemory.sampleBody(client, clientTick);
        selfVelocity.observe(clientTick, available, available && client.player.isOnGround(),
            available ? client.player.getVelocity().y : 0);
        com.wavy.andynative.hud.PerceptionView.tick(client);
        environmentPerception.tick(client);
        if (available) {
            var view = environmentPerception.liveView(client);
            teleoperationMemory.sampleVision(view, clientTick);
            if (view != null && view.has("features") && view.has("valid") && view.get("valid").getAsBoolean()) {
                var navigation=conceptGrowNavigation.status();
                if(treeHarvest.active())embodiedConcepts.goal("TREE");
                else if (!embodiedNavigation.active()) embodiedConcepts.goal(
                    navigation.has("goal_concept") && navigation.get("state").getAsString().equals("running")
                        ? navigation.get("goal_concept").getAsString() : null);
                var primitiveWaterTask=useOnTask.status();
                embodiedConcepts.waterTask("running".equals(string(primitiveWaterTask,"state",""))&&"water".equals(string(primitiveWaterTask,"target_type","")));
                embodiedConcepts.interruptionOwner(waterSafety.active()?"water_safety":teleoperation.isActive()?"teleoperation":treeHarvest.active()?treeHarvest.movementOwner():"");
                embodiedConcepts.observe(client.player.getUuidAsString()+":"+client.world.getRegistryKey().getValue()+":"+experienceWorldId(client)+":"+experienceWorldSession,
                    client.player.getBlockPos(), com.wavy.andynative.perception.EyeRayPerception.livePose(client),
                    view, executor.lastSnapshot(), embodiedSkill(),
                    client.crosshairTarget instanceof net.minecraft.util.hit.BlockHitResult hit ? hit.getBlockPos() : null,
                    System.currentTimeMillis());
            }
        } else embodiedConcepts.reset();
        conceptGrow.tick(client);
        physicsDiffuser.tick(client);
        if (client.player != null && client.world != null) {
            motionTrajectory.record(
                clientTick,
                client.player.getX(),
                client.player.getY(),
                client.player.getZ(),
                client.player.getYaw(),
                client.player.getPitch()
            );
        }
        JsonObject perception = raycastPerception.observe(
            clientTick,
            System.nanoTime(),
            BodyState.raycastSnapshot(client),
            BodyState.visualFluidRaycastSnapshot(client)
        );
        if (raycastPerception.channelEnabled()) {
            planner.observeRaycast(perception);
            server.broadcast("perception.raycast", perception);
        }
        JsonObject experienceFrame = BodyState.snapshot(client, executor, clientTick, server.peerCount());
        experienceFrame.addProperty("world_id", experienceWorldId(client));
        experienceFrame.addProperty("world_session_id",experienceWorldSession);
        experienceFrame.addProperty("water_safety_active",waterSafety.active());
        experience.status("water_safety", waterSafety.status());
        experience.status("planner", planner.status());
        observeExperienceBlocks(client);
        experience.capture(experienceFrame, System.currentTimeMillis());
        if (treeHarvest.parkour() != null) treeHarvest.parkour().timeline(experienceFrame);
        if (experience.sequence() > experienceBroadcastSequence) {
            server.broadcast("experience.events", experience.since(experienceBroadcastSequence));
            experienceBroadcastSequence = experience.sequence();
        }
        if (clientTick % 2 == 0) {
            experienceFrame.add("environment_perception", environmentPerception.snapshot(client));
            sensoryStream.capture(experienceFrame, System.currentTimeMillis(), BodyState.sensoryPose(client));
            server.broadcast("state.telemetry", fullStateFromSensory(client, experienceFrame));
        }
    }

    private String embodiedSkill() {
        if (bridgeTask.status().get("state").getAsString().equals("running")) return "BRIDGE";
        if (digDownTask.status().get("state").getAsString().equals("running")) return "DIG_DOWN";
        if (digUpTask.status().get("state").getAsString().equals("running")) return "DIG_UP";
        if (digSideTask.status().get("state").getAsString().equals("running")) return "DIG_SIDE";
        var navigation=conceptGrowNavigation.status();
        if(navigation.has("active_motor")&&navigation.get("state").getAsString().equals("running"))return navigation.get("active_motor").getAsString();
        var approach=conceptApproachTrial.status();
        return approach.has("active_motor")&&approach.get("phase").getAsString().equals("running")?approach.get("active_motor").getAsString():"";
    }

    public boolean allowBackgroundWorldInputKey() {
        return !teleoperation.isLocal()
            && (executor.lastSnapshot().attack() || executor.lastSnapshot().use());
    }

    public boolean toggleDirectTeleoperation(MinecraftClient client) {
        if (teleoperation.isLocal()) {
            releaseDirectTeleoperation(client, "body_hotkey");
            feedback(client, "andy_native_body.direct_teleop.disabled");
            return false;
        }

        finishLearning(client, "teleoperation_owner_changed");
        TeleoperationOwnership.Owner previous = teleoperation.acquireLocal();
        if (previous == TeleoperationOwnership.Owner.REMOTE_OPERATOR && recorder.isRecording()) {
            Path path = recorder.stop("direct_teleoperation_preempted_remote");
            broadcastEpisode("episode.completed", path);
        }
        cancelNativeTasks(client, "direct_teleoperation_acquired");
        planner.cancel("direct_teleoperation_acquired");
        replay.cancel(client, bus, planner, "direct_teleoperation_acquired");
        releaseAllMotorSources();
        directMouseDx = 0.0;
        directMouseDy = 0.0;
        executor.neutralize(client);
        updateTeleoperationMemory(experienceContext(client));
        broadcastTeleoperationStatus();
        feedback(client, previous == TeleoperationOwnership.Owner.REMOTE_OPERATOR
            ? "andy_native_body.direct_teleop.preempted_remote"
            : "andy_native_body.direct_teleop.enabled");
        LOGGER.info("Direct BODY teleoperation acquired; previous owner={}", previous);
        return true;
    }

    public boolean toggleDirectRecording(MinecraftClient client) {
        if (!teleoperation.isLocal()) {
            feedback(client, "andy_native_body.recording.requires_direct_teleop");
            return false;
        }
        try {
            if (recorder.isRecording()) {
                Path path = recorder.stop("body_hotkey_stopped");
                broadcastEpisode("episode.completed", path);
                feedback(client, "andy_native_body.recording.stopped");
                return false;
            }
            Path path = recorder.start(client, "body_direct_hotkey");
            broadcastEpisode("episode.started", path);
            feedback(client, "andy_native_body.recording.started");
            return true;
        } catch (IOException error) {
            LOGGER.warn("Could not toggle direct BODY recording", error);
            feedback(client, "andy_native_body.recording.failed");
            return false;
        }
    }

    public boolean isDirectTeleoperationActive() {
        return teleoperation.isLocal();
    }

    public boolean isTeleoperationMemoryRecording() {
        return teleoperationMemory.isRecording();
    }

    public void observeDirectMouse(double dx, double dy) {
        if (!teleoperation.isLocal()) {
            return;
        }
        directMouseDx += dx;
        directMouseDy += dy;
    }

    public void recordScreenChanged(Screen screen) {
        recorder.recordScreenChanged(screen, clientTick);
        if (teleoperationMemory.isRecording()) {
            JsonObject event = new JsonObject();
            event.addProperty("screen", screen == null ? "world" : screen.getClass().getName());
            teleoperationMemory.record("screen.changed", event, clientTick);
        }
    }

    public void recordSemanticEvent(String type, JsonObject payload) {
        recorder.recordSemantic(type, payload, clientTick);
        switch (type) {
            case "block.broken", "inventory.slot_action", "recipe.selected",
                 "container.button_clicked", "craft.completed", "item.dropped" ->
                teleoperationMemory.record(type, payload, clientTick);
        }
    }

    @Override
    public MotorHudState motorHudState(MinecraftClient client) {
        int selectedSlot = client.player == null ? -1 : client.player.getInventory().getSelectedSlot();
        return new MotorHudState(
            executor.lastSnapshot(),
            executor.lastSource(),
            selectedSlot,
            client.player != null && client.world != null
        );
    }

    @Override
    public boolean isMotorHudVisible() {
        return motorHudVisible;
    }

    @Override
    public boolean toggleMotorHud() {
        motorHudVisible = !motorHudVisible;
        config.saveShowMotorHud(motorHudVisible);
        return motorHudVisible;
    }

    private void process(MinecraftClient client, InboundCommand command) {
        String type = command.envelope().type();
        JsonObject payload = command.envelope().payload();
        recorder.recordIngress(command, clientTick);
        if (type.startsWith("task.") || type.startsWith("planner.") || type.startsWith("replay.") || type.startsWith("motor.")) {
            JsonObject requested = new JsonObject(); requested.addProperty("command_type",type);
            for (String field : java.util.List.of("x","y","z","block","item","count","reason"))
                if (payload.has(field) && payload.get(field).isJsonPrimitive()) requested.add(field,payload.get(field).deepCopy());
            experience.emit("action.requested",command.peer().role(),requested);
        }
        try {
            if (learning.active()) {
                boolean startsTask = type.startsWith("task.") && !type.equals("task.status") && !type.equals("task.cancel");
                boolean startsMotion = switch (type) {
                    case "held_motor.signal", "digdown.signal", "planner.goto", "planner.getto",
                        "planner.gettownodes", "planner.gettownodeslegacy", "replay.start", "replay.load" -> true;
                    default -> false;
                };
                if (startsTask || startsMotion) throw new IllegalStateException("LEARNING_TELEOP_OWNS_MOTORS");
            }
            switch (type) {
                case "ping" -> {
                    JsonObject pong = new JsonObject();
                    pong.addProperty("echo_source_nanos", command.envelope().sourceNanos());
                    pong.addProperty("body_nanos", Long.toString(System.nanoTime()));
                    server.broadcast("pong", pong);
                }
                case "teleop.acquire" -> {
                    if (!teleoperation.acquireRemote()) {
                        command.peer().sendError(command.envelope().sequence(), "DIRECT_TELEOP_ACTIVE");
                        broadcastTeleoperationStatus();
                        return;
                    }
                    cancelNativeTasks(client, "teleoperation_acquired");
                    planner.cancel("teleoperation_acquired");
                    replay.cancel(client, bus, planner, "teleoperation_acquired");
                    bus.setTeleopActive(true);
                    bus.submit(MotorSource.TELEOP, MotorSnapshot.NEUTRAL, command.receivedNanos());
                    updateTeleoperationMemory(experienceContext(client));
                    broadcastTeleoperationStatus();
                }
                case "teleop.release" -> {
                    if (teleoperation.releaseRemote()) {
                        finishLearning(client, "teleoperation_released");
                        bus.release(MotorSource.TELEOP);
                        teleoperationMemory.stop(clientTick, "teleoperation_released");
                        if (recorder.isRecording()) {
                            Path path = recorder.stop("teleoperation_released");
                            broadcastEpisode("episode.completed", path);
                        }
                        broadcastTeleoperationStatus();
                    }
                }
                case "learning.start", "learning.heartbeat", "learning.hold", "learning.stop" -> {
                    handleLearningCommand(client, command, type, payload);
                }
                case "record.start" -> {
                    if (!teleoperation.isRemote()) {
                        command.peer().sendError(command.envelope().sequence(), "TELEOP_REQUIRED");
                        return;
                    }
                    Path path = recorder.start(client, "teleoperation_hotkey");
                    broadcastEpisode("episode.started", path);
                }
                case "record.stop" -> {
                    if (!teleoperation.isRemote()) {
                        command.peer().sendError(command.envelope().sequence(), "TELEOP_REQUIRED");
                        return;
                    }
                    Path path = recorder.stop("operator_stopped");
                    broadcastEpisode("episode.completed", path);
                }
                case "motor.state" -> {
                    rejectDuringDirectTeleoperation();
                    rejectStaleLiveInput(command);
                    MotorSource source = MotorSource.parse(string(payload, "source", command.peer().role()));
                    JsonObject state = payload.has("state") ? payload.getAsJsonObject("state") : payload;
                    bus.submit(source, MotorSnapshot.fromJson(state), command.receivedNanos());
                }
                case "camera.delta" -> {
                    rejectDuringDirectTeleoperation();
                    rejectStaleLiveInput(command);
                    MotorSource source = MotorSource.parse(string(payload, "source", command.peer().role()));
                    bus.addMouseDelta(
                        source,
                        decimal(payload, "dx"),
                        decimal(payload, "dy"),
                        command.receivedNanos()
                    );
                }
                case "digdown.signal", "held_motor.signal" -> {
                    rejectDuringDirectTeleoperation();
                    rejectStaleLiveInput(command);
                    boolean active = payload.has("active") && payload.get("active").getAsBoolean();
                    HeldMotorAction action = payload.has("action")
                        ? HeldMotorAction.parse(payload.get("action").getAsString())
                        : HeldMotorAction.DIG_DOWN;
                    if (active) activeHeldMotorAction = action;
                    digDownSignal.acceptRemote(active, command.receivedNanos());
                    if (active) ensureHeldMotorTask(client, action);
                }
                case "hotbar.select" -> {
                    rejectDuringDirectTeleoperation();
                    MotorSource source = MotorSource.parse(string(payload, "source", command.peer().role()));
                    MotorSnapshot selected = MotorSnapshot.NEUTRAL;
                    if (payload.has("state")) {
                        selected = MotorSnapshot.fromJson(payload.getAsJsonObject("state"));
                    }
                    selected = new MotorSnapshot(
                        selected.forward(), selected.backward(), selected.left(), selected.right(), selected.jump(),
                        selected.sprint(), selected.sneak(), selected.attack(), selected.use(),
                        payload.get("slot").getAsInt(), selected.mouseDx(), selected.mouseDy()
                    );
                    bus.submit(source, selected, command.receivedNanos());
                }
                // Relay perceptual scores and task-bound learned arrival evidence.
                case "concept.activation.publish" -> {
                    if (!"COGNITION".equals(command.peer().role())) {
                        command.peer().sendError(command.envelope().sequence(), "COGNITION_REQUIRED");
                        return;
                    }
                    JsonObject observation = payload.deepCopy();
                    boolean sameContext = client.player != null && client.world != null
                        && client.player.getUuidAsString().equals(string(payload, "player_uuid", ""))
                        && client.world.getRegistryKey().getValue().toString().equals(string(payload, "dimension", ""));
                    observation.addProperty("context_valid",sameContext);
                    if (!sameContext) observation.addProperty("valid", false);
                    embodiedConcepts.acceptGraphletActivation(observation,
                        sameContext ? environmentPerception.observationContext(client) : -1);
                    replay.acceptConceptObservation(observation);
                    treeHarvest.acceptConceptObservation(observation);
                    server.broadcast("concept.activation.telemetry", observation);
                }
                case "teleop.gui" -> {
                    JsonObject response = com.wavy.andynative.control.PrimitiveGuiControl.execute(
                        client, payload, teleoperation.isRemote());
                    server.send(command.peer(), "teleop.gui.status", response);
                }
                case "concept.attention.request" -> {
                    var response=new JsonObject();response.add("primitive_attention",embodiedConcepts.primitiveControl(payload,System.currentTimeMillis()));
                    if(payload.has("request_id"))response.add("request_id",payload.get("request_id"));
                    server.send(command.peer(),"concept.attention.response",response);
                }
                case "perception.snapshot.request", "perception.snapshot.history" -> {
                    var category = SensorySnapshotBuffer.Category.FULL;
                    if (payload.has("category")) {
                        var selector = payload.get("category");
                        category = selector.isJsonPrimitive() && selector.getAsJsonPrimitive().isString()
                            ? SensorySnapshotBuffer.Category.parse(selector.getAsString())
                            : null;
                        if (category == null) {
                            command.peer().sendError(command.envelope().sequence(), "UNKNOWN_PERCEPTION_CATEGORY");
                            return;
                        }
                    }
                    if (category == SensorySnapshotBuffer.Category.TERRAIN_RAYS) syncTerrainContext(client);
                    else sensoryState(client); // Reuses the bounded environment cache; it never runs a scorer.
                    long now = System.currentTimeMillis();
                    JsonObject response = type.endsWith("history")
                        ? sensoryStream.history(now, category) : sensoryStream.latest(now, category);
                    if (payload.has("request_id")) response.add("request_id",payload.get("request_id").deepCopy());
                    server.send(command.peer(),"perception.snapshot.response",response);
                }
                case "experience.events.request" -> {
                    long after = payload.has("after_sequence") ? Math.max(0,payload.get("after_sequence").getAsLong()) : 0;
                    JsonObject response = experience.since(after);
                    if (payload.has("stream_id") && !payload.get("stream_id").isJsonNull()
                        && !payload.get("stream_id").equals(response.get("stream_id"))) response = experience.since(0);
                    if (payload.has("request_id")) response.add("request_id",payload.get("request_id").deepCopy());
                    server.send(command.peer(),"experience.events.response",response);
                }
                case "state.request" -> {
                    var snapshot = fullState(client);
                    if (payload.has("state_request_id")) {
                        snapshot.add("state_request_id", payload.get("state_request_id").deepCopy());
                        server.send(command.peer(), "state.telemetry", snapshot);
                    } else server.broadcast("state.telemetry", snapshot);
                }
                case "mimic.observe" -> {
                    if (!"COGNITION".equals(command.peer().role())) throw new IllegalStateException("MIMIC_COGNITION_REQUIRED");
                    server.send(command.peer(), "mimic.observation", mimicObservation(client, payload));
                }
                case "player.respawn" -> {
                    if (client.player == null || client.world == null) {
                        command.peer().sendError(command.envelope().sequence(), "PLAYER_NOT_IN_WORLD");
                        return;
                    }
                    cancelNativeTasks(client, "fixture_respawn");
                    planner.cancel("fixture_respawn");
                    bus.release(MotorSource.TELEOP);
                    bus.release(MotorSource.REPLAY);
                    bus.release(MotorSource.AUTONOMOUS);
                    if (client.player.getHealth() <= 0.0F || client.currentScreen instanceof DeathScreen) {
                        client.player.requestRespawn();
                        client.setScreen(null);
                    }
                }
                case "perception.raycast.configure" -> {
                    boolean enabled = payload.has("enabled") && payload.get("enabled").getAsBoolean();
                    raycastPerception.setChannelEnabled(enabled);
                    planner.setRaycastPerceptionEnabled(enabled);
                    server.broadcast("perception.raycast.status", raycastPerception.status());
                }
                case "perception.raycast.status" ->
                    server.broadcast("perception.raycast.status", raycastPerception.status());
                case "perception.raycast.history" ->
                    server.broadcast("perception.raycast.history", raycastPerception.history(System.nanoTime()));
                case "trajectory.start" -> {
                    String executionId = string(payload, "execution_id", "");
                    String trajectoryCommand = string(payload, "command", "command");
                    Path path = motionTrajectory.start(executionId, trajectoryCommand);
                    broadcastTrajectory("started", executionId, path);
                }
                case "trajectory.stop" -> {
                    String executionId = string(payload, "execution_id", "");
                    Path path = motionTrajectory.stop(executionId);
                    broadcastTrajectory("completed", executionId, path);
                }
                case "planner.macroplan" -> {
                    JsonObject goal = payload.getAsJsonObject("goal");
                    BlockPos target = BlockPos.ofFloored(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    JsonObject preview = planner.previewMacro(client, target).toJson(string(payload, "request_id", ""));
                    preview.addProperty("dimension", client.world == null ? ""
                        : client.world.getRegistryKey().getValue().toString());
                    server.broadcast("planner.macroplan", preview);
                }
                case "tree_harvest.settings.get" -> server.send(command.peer(),"tree_harvest.settings",treeSettings.json());
                case "tree_harvest.settings.set" -> {
                    treeSettings.apply(payload,true);treeHarvest.settingsChanged();
                    server.broadcast("tree_harvest.settings",treeSettings.json());
                }
                case "task.geto" -> {
                    rejectDuringDirectTeleoperation();
                    String concept=string(payload,"concept","");
                    com.wavy.andynative.conceptgrow.SpatialConcept.named(concept);
                    cancelNativeTasks(client,"geto_started");
                    embodiedNamedNavigation=false;
                    embodiedNavigation.alignmentEnabled(!payload.has("cell_alignment")||payload.get("cell_alignment").getAsBoolean());
                    embodiedNavigation.start(client,concept,string(payload,"request_id",""),System.nanoTime());
                }
                case "task.goto_concept" -> {
                    rejectDuringDirectTeleoperation();
                    String concept=string(payload,"concept","");
                    com.wavy.andynative.conceptgrow.SpatialConcept.named(concept);
                    cancelNativeTasks(client,"concept_goal_started");
                    embodiedNamedNavigation=true;
                    embodiedNavigation.alignmentEnabled(!payload.has("cell_alignment")||payload.get("cell_alignment").getAsBoolean());
                    embodiedNavigation.start(client,concept,string(payload,"request_id",""),System.nanoTime(),"conceptgrow_navigation");
                }
                case "task.walktotree" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "walktotree_started");
                    embodiedNamedNavigation=true;
                    embodiedNavigation.alignmentEnabled(true);
                    embodiedNavigation.start(client,"TREE",string(payload,"request_id",""),System.nanoTime(),"conceptgrow_navigation");
                }
                case "task.conceptgrow_to" -> {
                    rejectDuringDirectTeleoperation();
                    JsonObject goal = payload.getAsJsonObject("goal");
                    BlockPos target = BlockPos.ofFloored(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    long seed = payload.has("seed") ? payload.get("seed").getAsBigDecimal().longValueExact()
                        : System.currentTimeMillis() & 0x7fffffffL;
                    cancelNativeTasks(client, "direct_concept_navigation_started");
                    embodiedNamedNavigation=false;
                    conceptGrowNavigation.start(client, target, seed, string(payload, "request_id", ""));
                }
                case "task.conceptgrow_execute" -> {
                    rejectDuringDirectTeleoperation();
                    var selected = conceptGrow.takeExecutionRoute(client);
                    cancelNativeTasks(client, "concept_preview_execution_started");
                    embodiedNamedNavigation=false;
                    conceptGrowNavigation.executePreview(client, selected, string(payload, "request_id", ""));
                }
                case "planner.diffuserimage" -> {
                    JsonObject goal=payload.getAsJsonObject("goal");
                    BlockPos target=BlockPos.ofFloored(decimal(goal,"x"),decimal(goal,"y"),decimal(goal,"z"));
                    String request=string(payload,"request_id","");
                    com.wavy.andynative.record.FrozenDiffuserArchive.inspect(config.pathPlanLogDirectory(),target,request)
                        .thenAccept(report->{
                            server.broadcast("planner.diffuserimage",report);
                        });
                }
                case PhysicsDiffuserSession.EVENT -> {
                    var goal = payload.getAsJsonObject("goal");
                    var target = new net.minecraft.util.math.Vec3d(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    physicsDiffuser.start(client, target, string(payload, "request_id", ""),
                        payload.has("slow") && payload.get("slow").getAsBoolean());
                }
                case PhysicsDiffuserSession.EVENT + ".execute" -> {
                    rejectDuringDirectTeleoperation();
                    var goal = payload.getAsJsonObject("goal");
                    var target = new Vec3d(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    cancelNativeTasks(client, "physics_diffuser_execution_requested");
                    replay.cancel(client, bus, planner, "physics_diffuser_execution_requested");
                    conceptApproachTrial.startPhysicsExecution(client, target,
                        payload.has("digging") && payload.get("digging").getAsBoolean(),
                        payload.has("placement") && payload.get("placement").getAsBoolean());
                }
                case PhysicsDiffuserSession.EVENT + ".pause" ->
                    physicsDiffuser.togglePause(string(payload, "request_id", ""));
                case PhysicsDiffuserSession.EVENT + ".clear" ->
                    physicsDiffuser.clear(string(payload, "request_id", ""));
                case "planner.conceptgrow" -> {
                    JsonObject goal = payload.getAsJsonObject("goal");
                    BlockPos target = BlockPos.ofFloored(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    long seed = payload.has("seed") ? payload.get("seed").getAsBigDecimal().longValueExact()
                        : System.currentTimeMillis() & 0x7fffffffL;
                    conceptGrow.start(client, target, seed, string(payload, "request_id", ""),
                        payload.has("slow") && payload.get("slow").getAsBoolean());
                }
                case "planner.conceptgrow.stop", "planner.conceptgrow.clear" -> {
                    conceptGrow.stop(string(payload, "request_id", ""), "planner.conceptgrow.clear".equals(command.envelope().type()));
                }
                case "planner.conceptplan" -> {
                    JsonObject goal = payload.getAsJsonObject("goal");
                    BlockPos target = BlockPos.ofFloored(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    var world = new com.wavy.andynative.conceptpath.MinecraftConceptWorld(client);
                    if (!world.available()) throw new IllegalStateException("CONCEPTPLAN_REQUIRES_OVERWORLD_BODY");
                    // Independent, read-only V1: no planner requests, task cancellation or motor intents.
                    JsonObject replayContext = new JsonObject(); replayContext.addProperty("origin", "conceptplan_preview");
                    replayContext.addProperty("request_id", string(payload, "request_id", "")); replayContext.addProperty("planner", "conceptplan");
                    replayContext.add("start", com.wavy.andynative.conceptpath.ConceptPlan.coord(client.player.getBlockPos()));
                    replayContext.add("goal", com.wavy.andynative.conceptpath.ConceptPlan.coord(target));
                    var journal = new com.wavy.andynative.record.ConceptSearchJournal(config.pathPlanLogDirectory(), replayContext);
                    com.wavy.andynative.conceptpath.ConceptPlan plan;
                    try {
                        plan = com.wavy.andynative.conceptpath.ConceptPathPlanner.plan(world,
                            client.player.getBlockPos(), target, System.nanoTime() + 150_000_000L, journal);
                        journal.event("search_finished", 0, plan.toJson(string(payload, "request_id", "")));
                    } finally { journal.close(); }
                    String dimension = client.world.getRegistryKey().getValue().toString();
                    JsonObject preview = plan.toJson(string(payload, "request_id", ""));
                    preview.addProperty("dimension", dimension);
                    preview.addProperty("concept_replay_log", journal.path().toString());
                    preview.add("graph", plan.graph(dimension));
                    server.broadcast("planner.conceptplan", preview);
                }
                case "planner.getto" -> {
                    rejectDuringDirectTeleoperation();
                    JsonObject goal=payload.getAsJsonObject("goal");
                    BlockPos target=BlockPos.ofFloored(decimal(goal,"x"),decimal(goal,"y"),decimal(goal,"z"));
                    cancelNativeTasks(client,"coordinate_getto_requested");
                    replay.cancel(client,bus,planner,"coordinate_getto_requested");
                    embodiedNamedNavigation=false;
                    conceptGrowNavigation.startCoordinate(client,target,System.nanoTime() & 0x7fffffffL,string(payload,"request_id",""));
                }
                case "planner.gettownodes" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "resource_approach_requested");
                    replay.cancel(client, bus, planner, "resource_approach_requested");
                    JsonObject goal = payload.getAsJsonObject("goal");
                    BlockPos target = BlockPos.ofFloored(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    String dimension = client.world == null ? "" : client.world.getRegistryKey().getValue().toString();
                    blockApproach.start(target, planner, graph -> {
                        graph.addProperty("dimension", dimension);
                        server.broadcast("planner.route_nodes", graph);
                    }, System.nanoTime());
                }
                case "planner.gettownodeslegacy" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "legacy_planner_goal");
                    replay.cancel(client, bus, planner, "legacy_planner_goal");
                    JsonObject goal = payload.getAsJsonObject("goal");
                    Vec3d destination = new Vec3d(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    String dimension = client.world == null ? "" : client.world.getRegistryKey().getValue().toString();
                    // Reuse the retained pre-resource-approach command entry; no candidate/stance collector.
                    planner.getToWithNodes(destination, graph -> {
                        graph.addProperty("dimension", dimension);
                        server.broadcast("planner.route_nodes", graph);
                    });
                }
                case "planner.goto" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "direct_planner_goal");
                    replay.cancel(client, bus, planner, "direct_planner_goal");
                    JsonObject goal = payload.getAsJsonObject("goal");
                    Vec3d destination = new Vec3d(decimal(goal, "x"), decimal(goal, "y"), decimal(goal, "z"));
                    planner.goTo(destination);
                }
                case "planner.cancel" -> {
                    digWorksite.cancel("remote_cancel");
                    embodiedNavigation.cancel("remote_cancel");
                    conceptGrowNavigation.cancel("remote_cancel");
                    planner.cancel("remote_cancel");
                    bus.release(MotorSource.AUTONOMOUS);
                }
                case "planner.status" -> server.broadcast("planner.status", conceptApproachTrial.planner().status());
                case "action_motion.start" -> {
                    if (!"ACTION_CONCEPTS".equals(command.peer().role())) {
                        throw new IllegalStateException("ACTION_MOTION_PEER_REQUIRED");
                    }
                    if (teleoperation.isActive()) throw new IllegalStateException("ACTION_MOTION_TELEOP");
                    if (waterSafety.active()) throw new IllegalStateException("ACTION_MOTION_WATER_SAFETY");
                    actionMotion.start(client, bus, command.peer(), payload, () -> {
                        cancelNativeTasks(client, "action_motion_started");
                        mimicReplayWorld = null;
                    }, status -> server.send(command.peer(), "action_motion.status", status));
                }
                case "action_motion.stop" -> actionMotion.stop(bus, command.peer(), string(payload, "id", ""));
                case "replay.load" -> {
                    rejectDuringDirectTeleoperation();
                    var program = payload.getAsJsonObject("program");
                    String requestedWorld = string(program, "mimic_world_session", "");
                    if (!requestedWorld.isEmpty()) requireMimicWorld(client, requestedWorld);
                    cancelNativeTasks(client, "replay_loaded");
                    replay.load(program);
                    mimicReplayWorld = requestedWorld.isEmpty() ? null : requestedWorld;
                }
                case "replay.start" -> {
                    rejectDuringDirectTeleoperation();
                    if (mimicReplayWorld != null) requireMimicWorld(client, mimicReplayWorld);
                    beginTraversalTask(client, "replay_started", payload);
                    planner.cancel("replay_started");
                    replay.start(bus);
                }
                case "replay.pause", "replay.cancel" -> {
                    actionMotion.stop(bus, type);
                    replay.cancel(client, bus, planner, type);
                }
                case "replay.status" -> broadcastExperienceStatus("replay.status", replay.status());
                case "task.collect_wood" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "collect_wood_started");
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    woodCollector.start(count, planner, bus);
                }
                case "task.collect_portal_dirt" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "collect_portal_dirt_started", payload);
                    JsonObject anchor = payload.getAsJsonObject("anchor");
                    java.util.Set<net.minecraft.util.math.BlockPos> protectedBlocks = new java.util.HashSet<>();
                    for (var value : payload.getAsJsonArray("protected_blocks")) {
                        JsonObject p = value.getAsJsonObject();
                        protectedBlocks.add(new net.minecraft.util.math.BlockPos(p.get("x").getAsInt(), p.get("y").getAsInt(), p.get("z").getAsInt()));
                    }
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    blockCollector.startPortalDirt(new net.minecraft.util.math.BlockPos(anchor.get("x").getAsInt(), anchor.get("y").getAsInt(), anchor.get("z").getAsInt()), protectedBlocks, count, planner, replay, bus);
                }
                case "task.autoporting_tree", "task.autoporting_tree_sweep" -> {
                    rejectDuringDirectTeleoperation();
                    var profile = TreeHarvestTask.Profile.parse(payload.getAsJsonObject("profile"));
                    int count = payload.get("count").getAsBigDecimal().intValueExact();
                    if (count < 1 || count > 64) throw new IllegalArgumentException("Invalid Autoporting log count");
                    boolean graph = type.equals("task.autoporting_tree_sweep");
                    if (graph != "graph_match".equals(profile.search())) throw new IllegalArgumentException("Invalid TREE search request");
                    String requestId = string(payload, "request_id", "");
                    ParkourTreeMovement parkour = null;
                    if (profile.useParkour()) {
                        if (treeHarvest.parkour() != null) throw new IllegalStateException("PARKOUR_ALREADY_RUNNING");
                        if (!"COGNITION".equals(command.peer().role())) throw new IllegalStateException("COGNITION_REQUIRED");
                        if (teleoperation.isActive()) throw new IllegalStateException("PARKOUR_RELEASE_TELEOP");
                        var peer = command.peer();
                        parkour = new ParkourTreeMovement(requestId, peer, bus, (event, data) -> server.send(peer, event, data));
                    }
                    cancelNativeTasks(client, "autoporting_tree_started");
                    treeHarvest.start(client, count, requestId, System.nanoTime(), profile,
                        graph ? payload.getAsJsonArray("materials") : null,
                        graph ? scan -> server.send(command.peer(), "autoporting.tree_scan", scan) : null,
                        graph ? marker -> {
                            marker.addProperty("world_id", experienceWorldId(client));
                            marker.addProperty("dimension", client.world.getRegistryKey().getValue().toString());
                            TreeRootOverlay.show(client, marker);
                            server.broadcast(TreeRootOverlay.EVENT, marker);
                        } : null, parkour);
                }
                case "task.autoporting_parkour_step" -> {
                    if (!"COGNITION".equals(command.peer().role())) throw new IllegalStateException("COGNITION_REQUIRED");
                    if (treeHarvest.parkour() != null) {
                        treeHarvest.parkour().accept(client, command.peer(), payload, waterSafety.active(), teleoperation.isActive());
                    }
                }
                case "task.autoporting_parkour_cancel" -> {
                    var parkour = treeHarvest.parkour();
                    if (parkour != null && parkour.owns(command.peer(), payload)) cancelNativeTasks(client, "parkour_cancelled");
                }
                case "task.autoporting_tree_match" -> {
                    if (!"COGNITION".equals(command.peer().role())) {
                        command.peer().sendError(command.envelope().sequence(), "COGNITION_REQUIRED");
                        return;
                    }
                    treeHarvest.acceptGraphMatch(payload);
                }
                case "task.collect_blocks" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "collect_blocks_started", payload);
                    String block = string(payload, "block", "");
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    boolean treeRequest = !payload.has("until_item") && NativeBlockCollector.isAnyLog(block);
                    boolean woodSearch = treeRequest && payload.has("wood_search") && payload.get("wood_search").getAsBoolean();
                    if (!treeRequest) conceptApproachTrial.configure(client, travelApproach(payload), block);
                    if (woodSearch) {
                        blockCollector.startWoodSearch(count, string(payload, "request_id", ""), planner, replay, bus);
                    } else if (treeRequest) {
                        treeHarvest.start(client,count,string(payload,"request_id",""),System.nanoTime());
                    } else if (payload.has("until_item")) {
                        blockCollector.startUntil(
                            block,
                            count,
                            string(payload, "until_item", ""),
                            payload.has("until_count") ? payload.get("until_count").getAsInt() : 1,
                            payload.has("max_attempts") ? payload.get("max_attempts").getAsInt() : 1,
                            payload.has("finish_at_drop") && payload.get("finish_at_drop").getAsBoolean(),
                            conceptApproachTrial.planner(),
                            replay,
                            bus
                        );
                    } else {
                        blockCollector.start(block, count, conceptApproachTrial.planner(), replay, bus);
                    }
                }
                case "task.craft_recipe" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "craft_recipe_started", payload);
                    String item = string(payload, "item", "");
                    int applications = payload.has("applications") ? payload.get("applications").getAsInt() : 1;
                    craftingTask.start(item, applications, planner, replay, bus);
                }
                case "task.smelt_item" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "smelt_item_started", payload);
                    String item = string(payload, "item", "");
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    smeltingTask.start(item, count, planner, replay, bus);
                }
                case "task.use_on" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "use_on_started", payload);
                    String tool = string(payload, "tool", "");
                    String target = string(payload, "target", "");
                    if (tool.replace("minecraft:", "").equals("bucket")
                        && target.replace("minecraft:", "").equals("water")) {
                        conceptApproachTrial.configure(client, travelApproach(payload), "water");
                    }
                    useOnTask.start(tool, target, conceptApproachTrial.planner(), replay, bus);
                }
                case "task.place_here" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "place_here_started");
                    replay.cancel(client, bus, planner, "place_here_started");
                    String item = string(payload, "item", "");
                    replay.load(NativeCommandPrograms.placeHere(client, item, "!placeHere(\"" + item + "\")"));
                    replay.start(bus);
                }
                case "task.find_portal_anchor" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "find_portal_anchor_started");
                    int radius = payload.has("radius") ? payload.get("radius").getAsInt() : 48;
                    portalAnchorTask.start(radius);
                }
                case "task.prepare_portal_support" -> {
                    rejectDuringDirectTeleoperation();
                    var orderedPortalCandidates = portalAnchorTask.orderedCandidates();
                    beginTraversalTask(client, "prepare_portal_support_started", payload);
                    BlockPos support = new BlockPos(
                        payload.get("support_x").getAsInt(),
                        payload.get("support_y").getAsInt(),
                        payload.get("support_z").getAsInt()
                    );
                    boolean required = payload.has("required") && payload.get("required").getAsBoolean();
                    boolean clearanceRequired = payload.has("clearance_required")
                        && payload.get("clearance_required").getAsBoolean();
                    portalSupportTask.start(client, support, required, clearanceRequired,
                        orderedPortalCandidates, planner, bus);
                }
                case "task.find_dig_worksite" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "find_dig_worksite_started", payload);
                    digWorksite.start(client, string(payload, "request_id", ""), System.nanoTime(),
                        localTraversalRequested(payload) ? voxelPlanner : null);
                }
                case "task.starter_stone_worksite", "task.dig_down_until_stoneish" -> {
                    rejectDuringDirectTeleoperation();
                    int maxDepth = payload.has("max_depth") ? payload.get("max_depth").getAsInt() : 16;
                    if (maxDepth < 1 || maxDepth > 64) throw new IllegalArgumentException("max_depth must be between 1 and 64");
                    cancelNativeTasks(client, "dig_down_until_stoneish_started");
                    starterPackTask.startDigDownUntilStoneish(client, planner, replay, bus, maxDepth);
                }
                case "task.digdown" -> {
                    rejectDuringDirectTeleoperation();
                    int startY = payload.get("start").getAsInt();
                    int endY = payload.get("end").getAsInt();
                    cancelNativeTasks(client, "digdown_started");
                    planner.cancel("digdown_started");
                    digDownTask.start(startY, endY);
                }
                case "task.align" -> {
                    rejectDuringDirectTeleoperation();
                    if (client.player == null || client.world == null) throw new IllegalStateException("BODY_NOT_IN_WORLD");
                    cancelNativeTasks(client, "align_started"); planner.cancel("align_started"); alignTask.start(client);
                }
                case "task.bridge" -> {
                    rejectDuringDirectTeleoperation();
                    BlockPos target=new BlockPos(payload.get("x").getAsInt(),payload.get("y").getAsInt(),payload.get("z").getAsInt());
                    if(client.player==null || client.world==null) throw new IllegalStateException("BODY_NOT_IN_WORLD");
                    com.wavy.andynative.motor.BridgeFunction.bridge(client.player.getBlockPos(),target);
                    cancelNativeTasks(client,"bridge_started"); planner.cancel("bridge_started");
                    bridgeTask.start(client,target,MotorSource.AUTONOMOUS);
                }
                case "task.isaligned" -> {
                    var result = new JsonObject(); result.addProperty("task", "isaligned"); result.addProperty("state", "succeeded");
                    result.addProperty("aligned", com.wavy.andynative.task.NativeAlignTask.isAligned(client));
                    broadcastExperienceStatus("task.status", result);
                }
                case "task.returntosurface" -> {
                    com.wavy.andynative.motor.ReturnToSurfaceFunction.returnToSurface();
                    var result = new JsonObject(); result.addProperty("task", "returntosurface");
                    result.addProperty("state", "failed"); result.addProperty("reason", "NOT_IMPLEMENTED_EMPTY_PLACEHOLDER");
                    broadcastExperienceStatus("task.status", result);
                }
                case "task.digup" -> {
                    rejectDuringDirectTeleoperation();
                    int startY = payload.get("start").getAsInt(); int endY = payload.get("end").getAsInt();
                    cancelNativeTasks(client, "digup_started"); planner.cancel("digup_started"); digUpTask.start(startY, endY);
                }
                case "task.digside" -> {
                    rejectDuringDirectTeleoperation();
                    int distance = payload.get("distance").getAsInt();
                    if (distance < 0 || distance > Integer.MAX_VALUE / 2) {
                        throw new IllegalArgumentException("digSide distance out of range");
                    }
                    cancelNativeTasks(client, "digside_started");
                    planner.cancel("digside_started"); digSideTask.start(distance);
                }
                case "task.towerup" -> {
                    rejectDuringDirectTeleoperation();
                    int startY = payload.get("start").getAsInt(); int endY = payload.get("end").getAsInt();
                    cancelNativeTasks(client, "towerup_started"); planner.cancel("towerup_started"); towerUpTask.start(startY, endY);
                }
                case "task.mineup" -> {
                    rejectDuringDirectTeleoperation();
                    int startY = payload.get("start").getAsInt(); int endY = payload.get("end").getAsInt();
                    com.wavy.andynative.motor.MineUpFunction.mineUp(startY, endY).bind();
                    cancelNativeTasks(client, "mineup_started"); planner.cancel("mineup_started"); mineUpTask.start(startY, endY);
                }
                case "task.adaptive_towerup" -> {
                    rejectDuringDirectTeleoperation();
                    int startY = payload.get("start").getAsInt(); int endY = payload.get("end").getAsInt();
                    com.wavy.andynative.motor.AdaptiveTowerUpFunction.adaptiveTowerUp(startY, endY).bind();
                    cancelNativeTasks(client, "adaptive_towerup_started"); planner.cancel("adaptive_towerup_started");
                    adaptiveTowerUpTask.start(startY, endY);
                }
                case "task.starter_crafting_workspace" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "starter_crafting_workspace_started", payload);
                    starterPackTask.startEnsureWorkspace(client, planner, replay, bus);
                }
                case "task.starter_place_table" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "starter_place_table_started", payload);
                    boolean requirePreparedWorkspace = payload.has("require_prepared_workspace")
                        && payload.get("require_prepared_workspace").getAsBoolean();
                    starterPackTask.startPlaceTable(client, planner, replay, bus, requirePreparedWorkspace);
                }
                case "task.starter_open_table" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "starter_open_table_started", payload);
                    starterPackTask.startOpenTable(client, planner, replay, bus);
                }
                case "task.collect_worksite_stone" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "collect_worksite_stone_started", payload);
                    int count = payload.has("count") ? payload.get("count").getAsInt() : 1;
                    blockCollector.startLocalWorksiteStone(count, planner, replay, bus);
                }
                case "task.starter_recover_table" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "starter_recover_table_started", payload);
                    boolean requireBoundTable = payload.has("require_bound_table")
                        && payload.get("require_bound_table").getAsBoolean();
                    starterPackTask.startRecoverTable(client, planner, replay, bus, requireBoundTable);
                }
                case "task.starter_reach_surface" -> {
                    rejectDuringDirectTeleoperation();
                    beginTraversalTask(client, "starter_reach_surface_started", payload);
                    starterPackTask.startReturnSurface(client, planner, replay, bus);
                }
                case "task.starter_verify" -> {
                    rejectDuringDirectTeleoperation();
                    cancelNativeTasks(client, "starter_verify_started");
                    starterPackTask.startVerify(client, planner, replay, bus,
                        payload.has("require_furnace") && payload.get("require_furnace").getAsBoolean());
                }
                case "task.cancel" -> {
                    finishLearning(client, "task_cancelled");
                    cancelNativeTasks(client, "remote_cancel");
                    replay.cancel(client, bus, planner, "remote_cancel");
                }
                case "task.status" -> broadcastExperienceStatus("task.status", combinedTaskStatus());
                case "local.instruction" -> server.broadcast("local.instruction", payload);
                case "local.trace" -> server.broadcast("local.trace", payload);
                default -> {
                    command.peer().sendError(command.envelope().sequence(), "UNKNOWN_COMMAND");
                    return;
                }
            }
            command.peer().sendAck(command.envelope(), clientTick);
        } catch (Exception error) {
            if (error instanceof IllegalStateException
                && "DIRECT_TELEOP_ACTIVE".equals(error.getMessage())) {
                command.peer().sendError(command.envelope().sequence(), "DIRECT_TELEOP_ACTIVE");
            } else {
                LOGGER.warn("Rejected body command {}", type, error);
                command.peer().sendError(command.envelope().sequence(),
                    error.getMessage() != null && (error.getMessage().startsWith("GETTO_")
                        || error.getMessage().startsWith("LEARNING_") || error.getMessage().startsWith("MIMIC_")
                        || error.getMessage().startsWith("ACTION_MOTION_")) ? error.getMessage() : "COMMAND_FAILED");
            }
        }
    }

    private void broadcastExperienceStatus(String type, JsonObject status) {
        experience.status(type.equals("task.status") ? "task" : "replay", status);
        server.broadcast(type,status);
    }

    private String experienceWorldId(MinecraftClient client) {
        if (client.getCurrentServerEntry() != null) return "server:"+client.getCurrentServerEntry().address;
        if (client.getServer() != null) return "local:"+client.getServer().getSavePath(net.minecraft.util.WorldSavePath.ROOT);
        return "unavailable";
    }

    private JsonObject experienceContext(MinecraftClient client) {
        if (experienceWorld != client.world) {
            experienceWorld = client.world;
            experienceWorldSession = java.util.UUID.randomUUID().toString();
            experienceBlocks.clear();
        }
        JsonObject frame = new JsonObject();
        frame.addProperty("client_tick",clientTick); frame.addProperty("monotonic_nanos",System.nanoTime());
        frame.addProperty("connected_to_world",client.player != null && client.world != null);
        frame.addProperty("world_id",experienceWorldId(client));
        frame.addProperty("world_session_id",experienceWorldSession);
        if (client.player != null && client.world != null) {
            frame.addProperty("player_uuid",client.player.getUuidAsString());
            frame.addProperty("dimension",client.world.getRegistryKey().getValue().toString());
        }
        return frame;
    }

    /** Observe only already targeted, loaded cells. A changed cell is evidence, not proof of causation. */
    private void observeExperienceBlocks(MinecraftClient client) {
        if (client.world == null || client.player == null) return;
        for (var entry : experienceBlocks.entrySet()) {
            BlockPos pos = entry.getKey();
            if (!client.world.isChunkLoaded(pos.getX() >> 4,pos.getZ() >> 4)) continue;
            var observed = client.world.getBlockState(pos);
            if (!observed.equals(entry.getValue())) {
                JsonObject data = new JsonObject();
                data.addProperty("x",pos.getX()); data.addProperty("y",pos.getY()); data.addProperty("z",pos.getZ());
                data.addProperty("before",entry.getValue().toString()); data.addProperty("after",observed.toString());
                data.addProperty("before_air",entry.getValue().isAir()); data.addProperty("after_air",observed.isAir());
                experience.emit("block.change_observed","world_observation",data);
                entry.setValue(observed);
            }
        }
        if ((executor.lastSnapshot().attack() || executor.lastSnapshot().use())
            && client.crosshairTarget instanceof net.minecraft.util.hit.BlockHitResult hit) {
            BlockPos pos = executor.lastSnapshot().use() ? hit.getBlockPos().offset(hit.getSide()) : hit.getBlockPos();
            if (client.world.isChunkLoaded(pos.getX() >> 4,pos.getZ() >> 4))
                experienceBlocks.putIfAbsent(pos.toImmutable(),client.world.getBlockState(pos));
        }
        while (experienceBlocks.size()>8) experienceBlocks.remove(experienceBlocks.keySet().iterator().next());
    }

    private void broadcastEpisode(String type, Path path) {
        if (path == null) {
            return;
        }
        JsonObject payload = new JsonObject();
        payload.addProperty("path", path.toAbsolutePath().toString());
        server.broadcast(type, payload);
    }

    private void broadcastTrajectory(String state, String executionId, Path path) {
        JsonObject payload = new JsonObject();
        payload.addProperty("schema", "andy_motion_trajectory_status_v1");
        payload.addProperty("state", state);
        payload.addProperty("execution_id", executionId);
        if (path != null) payload.addProperty("path", path.toAbsolutePath().toString());
        server.broadcast("trajectory.status", payload);
    }

    private void requireMimicWorld(MinecraftClient client, String world) {
        if (!world.equals(experienceContext(client).get("world_session_id").getAsString())
            || client.player == null || !client.player.isAlive() || client.currentScreen != null) {
            throw new IllegalStateException("MIMIC_CONTEXT_CHANGED");
        }
        if (teleoperation.isActive()) throw new IllegalStateException("MIMIC_RELEASE_TELEOP");
    }

    private JsonObject mimicObservation(MinecraftClient client, JsonObject request) {
        var result = experienceContext(client);
        result.add("request_id", request.get("request_id"));
        result.addProperty("teleop", teleoperation.isActive());
        result.addProperty("ready", client.player != null && client.player.isAlive()
            && client.world != null && client.currentScreen == null);
        if (!result.get("ready").getAsBoolean()) return result;
        if (client.crosshairTarget instanceof BlockHitResult hit && hit.getType() == net.minecraft.util.hit.HitResult.Type.BLOCK) {
            result.add("crosshair", EyeRayPerception.coordinate(hit.getBlockPos()));
        }
        var pose = EyeRayPerception.livePose(client);
        if (request.has("focus")) {
            BlockPos focus = mimicPosition(request.getAsJsonObject("focus"));
            Vec3d delta = Vec3d.ofCenter(focus).subtract(pose.eye());
            double horizontal = Math.hypot(delta.x, delta.z);
            if (delta.lengthSquared() <= 16 * 16) {
                float yaw = horizontal < 0.001 ? pose.yaw() : (float) Math.toDegrees(Math.atan2(-delta.x, delta.z));
                float pitch = (float) Math.toDegrees(Math.atan2(-delta.y, horizontal));
                pose = new ViewPose(pose.eye(), yaw, pitch, pose.fov(), pose.aspect(),
                    pose.eyeHeight(), pose.bodyWidth(), pose.bodyHeight());
            }
        }
        if (request.has("inspect")) {
            BlockPos pos = mimicPosition(request.getAsJsonObject("inspect"));
            if (pos.toCenterPos().squaredDistanceTo(pose.eye()) <= 16 * 16 && client.world.isChunkLoaded(pos)) {
                var block = client.world.getBlockState(pos);
                result.addProperty("inspected", block.isAir() ? "minecraft:air"
                    : net.minecraft.registry.Registries.BLOCK.getId(block.getBlock()).toString());
            }
        }
        result.add("eyeBlock", EyeRayPerception.coordinate(BlockPos.ofFloored(pose.eye())));
        result.add("view", EyeRayPerception.sample(EyeRayPerception.minecraft(client, java.util.Set.of(), java.util.Set.of()), pose, false));
        return result;
    }

    private static BlockPos mimicPosition(JsonObject position) {
        return new BlockPos(position.get("x").getAsInt(), position.get("y").getAsInt(), position.get("z").getAsInt());
    }

    private void syncTerrainContext(MinecraftClient client) {
        if (terrainRays.updateContext(client)) sensoryStream.clearTerrain();
    }

    private JsonObject sensoryState(MinecraftClient client) {
        JsonObject state = BodyState.snapshot(client, executor, clientTick, server.peerCount());
        state.add("environment_perception", environmentPerception.snapshot(client));
        sensoryStream.capture(state, System.currentTimeMillis(), BodyState.sensoryPose(client));
        return state;
    }

    private JsonObject fullState(MinecraftClient client) {
        JsonObject state=sensoryState(client);
        return fullStateFromSensory(client, state);
    }

    private JsonObject fullStateFromSensory(MinecraftClient client, JsonObject state) {
        state.add("planner", conceptApproachTrial.planner().status());
        state.add("conceptgrow_navigation", embodiedNamedNavigation ? embodiedNavigation.status() : conceptGrowNavigation.status());
        state.add("geto", embodiedNavigation.status());
        state.add("dig_worksite",digWorksite.status());
        state.add("embodied_concepts", embodiedConcepts.snapshot());
        state.add("tree_harvest_settings",treeSettings.json());
        state.addProperty("autoporting_version", TreeHarvestTask.Profile.VERSION);
        state.addProperty("autoporting_dirt_quantity", true);
        var localPlanners = new JsonArray();
        localPlanners.add(com.wavy.andynative.planner.LocalTraversalPlanner.ID);
        localPlanners.add(ParkourTreeMovement.ID);
        state.add("autoporting_local_planners", localPlanners);
        var taskPlanners = new JsonArray();
        taskPlanners.add(com.wavy.andynative.planner.LocalTraversalPlanner.ID);
        state.add("autoporting_task_planners", taskPlanners);
        var closeSources = new JsonArray();
        closeSources.add("learned");
        closeSources.add("regional");
        state.add("autoporting_close_sources", closeSources);
        if (conceptApproachTrial.enabled()) state.add("concept_approach", conceptApproachTrial.status());
        state.add("water_safety", waterSafety.status());
        state.add("replay", replay.status());
        state.add("raycast_perception", raycastPerception.status());
        state.add("task", combinedTaskStatus());
        state.add("starter_need_evidence", starterPackTask.needEvidence(client));
        state.add("teleoperation", teleoperationStatus());
        state.addProperty("active_motion_trajectories", motionTrajectory.activeCount());
        return state;
    }

    private static boolean localTraversalRequested(JsonObject payload) {
        return com.wavy.andynative.planner.LocalTraversalPlanner.ID.equals(string(payload, "traversal", ""));
    }

    private static String travelApproach(JsonObject payload) {
        return localTraversalRequested(payload) ? "voxel" : string(payload, "approach_trial", "");
    }

    private void beginTraversalTask(MinecraftClient client, String reason, JsonObject payload) {
        cancelNativeTasks(client, reason);
        if (localTraversalRequested(payload)) {
            voxelPlanner.localTraversal(true);
            conceptApproachTrial.configure(client, "voxel", reason);
        }
    }

    private void cancelNativeTasks(MinecraftClient client, String reason) {
        voxelPlanner.localTraversal(false);
        actionMotion.stop(bus, reason);
        digWorksite.cancel(reason);
        treeHarvest.cancel(reason);
        embodiedNavigation.cancel(reason);
        conceptGrowNavigation.cancel(reason);
        conceptApproachTrial.reset(reason);
        woodCollector.cancel(planner, bus, reason);
        blockCollector.cancel(planner, replay, bus, reason);
        blockApproach.cancel(planner, bus, reason);
        craftingTask.cancel(client, planner, replay, bus, reason);
        smeltingTask.cancel(client, planner, replay, bus, reason);
        useOnTask.cancel(client, planner, replay, bus, reason);
        portalAnchorTask.cancel(reason);
        portalSupportTask.cancel(planner, bus, reason);
        starterPackTask.cancel(planner, replay, bus, reason);
        digDownTask.cancel(bus, reason);
        digUpTask.cancel(bus, reason);
        digSideTask.cancel(bus, reason);
        towerUpTask.cancel(bus, reason);
        mineUpTask.cancel(bus, reason);
        runTask.cancel(bus);
        adaptiveTowerUpTask.cancel(bus, reason);
        alignTask.cancel(bus, reason);
        bridgeTask.cancel(bus,reason);
        replay.cancel(client, bus, planner, reason);
    }

    private void ensureHeldMotorTask(MinecraftClient client, HeldMotorAction action) {
        if (client.player == null || client.world == null || teleoperation.isActive() || action == HeldMotorAction.NONE) return;
        boolean alreadyRunning = switch (action) {
            case DIG_DOWN -> digDownTask.isRunningWhileSignal();
            case DIG_UP -> digUpTask.isRunningWhileSignal();
            case DIG_SIDE -> digSideTask.isRunningWhileSignal();
            case TOWER_UP -> towerUpTask.isRunningWhileSignal();
            case MINE_UP -> mineUpTask.isRunningWhileSignal();
            case RUN -> runTask.isRunningWhileSignal();
            case ADAPTIVE_TOWER_UP -> adaptiveTowerUpTask.isRunningWhileSignal();
            case NONE -> true;
        };
        if (alreadyRunning) return;
        cancelNativeTasks(client, "held_motor_signal_started"); planner.cancel("held_motor_signal_started");
        java.util.function.BooleanSupplier held = () -> digDownSignal.active(System.nanoTime())
            && activeHeldMotorAction == action;
        startHeldMotor(action, held);
    }

    private void startHeldMotor(HeldMotorAction action, java.util.function.BooleanSupplier held) {
        switch (action) {
            case DIG_DOWN -> digDownTask.startWhile(held);
            case DIG_UP -> digUpTask.startWhile(held);
            case DIG_SIDE -> digSideTask.startWhile(held);
            case TOWER_UP -> towerUpTask.startWhile(held);
            case MINE_UP -> mineUpTask.startWhile(held);
            case RUN -> runTask.startWhile(held);
            case ADAPTIVE_TOWER_UP -> adaptiveTowerUpTask.startWhile(held);
            case NONE -> { }
        }
    }

    private boolean canLearn(MinecraftClient client) {
        return client.world != null && client.player != null && client.player.isAlive()
            && (teleoperation.isLocal() || (teleoperation.isRemote() && bus.isTeleopActive()));
    }

    private void handleLearningCommand(MinecraftClient client, InboundCommand command, String type, JsonObject payload) {
        if (!"WEB_LEARNING".equals(command.peer().role())) throw new IllegalStateException("LEARNING_PEER_REQUIRED");
        String id = string(payload, "session_id", "");
        if (type.equals("learning.start")) {
            if (!canLearn(client)) throw new IllegalStateException("LEARNING_TELEOP_REQUIRED");
            if (learning.active()) throw new IllegalStateException("LEARNING_ALREADY_ACTIVE");
            java.util.UUID.fromString(id);
            rejectStaleLiveInput(command);
            learning.start(command.peer(), id, teleoperation.owner().name(), experienceContext(client), clientTick, command.receivedNanos());
            return;
        }
        if (!learning.owns(command.peer(), id)) throw new IllegalStateException("LEARNING_SESSION_ENDED");
        if (type.equals("learning.stop")) {
            finishLearning(client, "stopped");
            return;
        }
        if (!canLearn(client) || !learning.valid(experienceWorldSession, teleoperation.owner().name(), System.nanoTime())) {
            throw new IllegalStateException("LEARNING_SESSION_ENDED");
        }
        if (type.equals("learning.heartbeat")) {
            rejectStaleLiveInput(command);
            learning.renew(command.receivedNanos());
            return;
        }
        if (!payload.get("active").getAsBoolean()) {
            stopPanelMotor("panel_released");
            return;
        }
        if (client.currentScreen != null) throw new IllegalStateException("LEARNING_CLOSE_GAME_SCREEN");
        if (System.nanoTime() - command.receivedNanos() >= TeleoperationLearning.HOLD_LEASE_NANOS) {
            throw new IllegalStateException("LEARNING_HOLD_EXPIRED");
        }
        var action = HeldMotorAction.parse(string(payload, "motor", ""));
        if (action == HeldMotorAction.NONE) throw new IllegalStateException("LEARNING_MOTOR_REQUIRED");
        panelRenewed = command.receivedNanos();
        if (panelAction != action) {
            stopPanelMotor("panel_motor_changed");
            panelAction = action;
            startHeldMotor(action, () -> panelAction == action);
            learning.hold(action, true, clientTick);
        }
    }

    private MotorSnapshot tickPanelMotor(MinecraftClient client) {
        switch (panelAction) {
            case DIG_DOWN -> digDownTask.tick(client, panelBus);
            case DIG_UP -> digUpTask.tick(client, panelBus);
            case DIG_SIDE -> digSideTask.tick(client, panelBus);
            case TOWER_UP -> towerUpTask.tick(client, panelBus);
            case MINE_UP -> mineUpTask.tick(client, panelBus);
            case RUN -> runTask.tick(panelBus, System.nanoTime());
            case ADAPTIVE_TOWER_UP -> adaptiveTowerUpTask.tick(client, panelBus, clientTick);
            case NONE -> { return MotorSnapshot.NEUTRAL; }
        }
        return panelBus.drain(System.nanoTime()).snapshot();
    }

    private void stopPanelMotor(String reason) {
        switch (panelAction) {
            case DIG_DOWN -> digDownTask.cancel(panelBus, reason);
            case DIG_UP -> digUpTask.cancel(panelBus, reason);
            case DIG_SIDE -> digSideTask.cancel(panelBus, reason);
            case TOWER_UP -> towerUpTask.cancel(panelBus, reason);
            case MINE_UP -> mineUpTask.cancel(panelBus, reason);
            case RUN -> runTask.cancel(panelBus);
            case ADAPTIVE_TOWER_UP -> adaptiveTowerUpTask.cancel(panelBus, reason);
            case NONE -> { return; }
        }
        panelBus.clearIntent(MotorSource.AUTONOMOUS);
        executor.clearDirectKeys();
        learning.hold(panelAction, false, clientTick);
        panelAction = HeldMotorAction.NONE;
    }

    private void finishLearning(MinecraftClient client, String reason) {
        stopPanelMotor(reason);
        learning.finish(client, clientTick, reason, experienceWorld == client.world && learning.sameWorld(experienceWorldSession));
    }

    public boolean touchKeyHeld(MinecraftClient client, KeyBinding key) {
        return teleoperation.isLocal() && panelAction != HeldMotorAction.NONE && executor.directKeyHeld(client, key);
    }

    public void observeLearningAttack(BlockPos pos) { learning.observeAttack(pos, clientTick); }
    public void learningPlacementHit(BlockHitResult hit) { if (learning.active()) learning.setPlacementHit(hit); }
    public TeleoperationLearning.Action beforeLearningBreak(MinecraftClient client, BlockPos pos) {
        return learning.beforeBreak(client, pos, clientTick);
    }
    public TeleoperationLearning.Action beforeLearningPlacement(MinecraftClient client, BlockPos pos, Hand hand) {
        return learning.beforePlacement(client, pos, hand, clientTick);
    }
    public void learningActionChanged(MinecraftClient client, TeleoperationLearning.Action action, boolean changed) {
        learning.changed(client, action, changed, clientTick);
    }
    public void learningBlockObserved(BlockPos pos, BlockState state) {
        learning.serverObservation(pos, state, clientTick);
    }

    private JsonObject combinedTaskStatus() {
        JsonObject status = new JsonObject();
        status.addProperty("schema", "native_task_set_status_v1");
        status.add("conceptgrow_navigation", embodiedNamedNavigation ? embodiedNavigation.status() : conceptGrowNavigation.status());
        status.add("geto", embodiedNavigation.status());
        status.add("dig_worksite",digWorksite.status());
        status.add("collect_wood", woodCollector.status());
        status.add("collect_blocks",treeHarvest.ownsCollectionStatus()?treeHarvest.status():blockCollector.status());
        status.add("block_approach", blockApproach.status());
        status.add("craft_recipe", craftingTask.status());
        status.add("smelt_item", smeltingTask.status());
        status.add("use_on", useOnTask.status());
        status.add("find_portal_anchor", portalAnchorTask.status());
        status.add("prepare_portal_support", portalSupportTask.status());
        status.add("starter_pack", starterPackTask.status());
        status.add("digdown", digDownTask.status());
        status.add("digup", digUpTask.status());
        status.add("align", alignTask.status());
        status.add("bridge",bridgeTask.status());
        status.add("digside", digSideTask.status());
        status.add("towerup", towerUpTask.status());
        status.add("mineup", mineUpTask.status());
        status.add("adaptive_towerup", adaptiveTowerUpTask.status());
        return status;
    }

    private static String string(JsonObject object, String key, String fallback) {
        return object.has(key) ? object.get(key).getAsString() : fallback;
    }

    private static double decimal(JsonObject object, String key) {
        return object.has(key) ? object.get(key).getAsDouble() : 0.0;
    }

    private static void rejectStaleLiveInput(InboundCommand command) {
        if (System.nanoTime() - command.receivedNanos() > STALE_LIVE_INPUT_NANOS) {
            throw new IllegalStateException("STALE_LIVE_INPUT");
        }
    }

    private void rejectDuringDirectTeleoperation() {
        if (teleoperation.isLocal()) {
            throw new IllegalStateException("DIRECT_TELEOP_ACTIVE");
        }
    }

    private void releaseDirectTeleoperation(MinecraftClient client, String reason) {
        if (!teleoperation.releaseLocal()) {
            return;
        }
        finishLearning(client, reason);
        teleoperationMemory.stop(clientTick, reason);
        if (recorder.isRecording()) {
            Path path = recorder.stop("direct_teleoperation_released");
            broadcastEpisode("episode.completed", path);
        }
        releaseAllMotorSources();
        directMouseDx = 0.0;
        directMouseDy = 0.0;
        executor.neutralize(client);
        broadcastTeleoperationStatus();
        LOGGER.info("Direct BODY teleoperation released: {}", reason);
    }

    private void updateTeleoperationMemory(JsonObject context) {
        TeleoperationOwnership.Owner owner = teleoperation.owner();
        if (owner == TeleoperationOwnership.Owner.REMOTE_OPERATOR && !bus.isTeleopActive()) {
            owner = TeleoperationOwnership.Owner.NONE;
        }
        teleoperationMemory.updateSession(owner, context, clientTick);
    }

    private void releaseAllMotorSources() {
        bus.release(MotorSource.TELEOP);
        bus.release(MotorSource.REPLAY);
        bus.release(MotorSource.AUTONOMOUS);
        bus.release(MotorSource.SAFETY);
    }

    private JsonObject teleoperationStatus() {
        JsonObject status = new JsonObject();
        status.addProperty("schema", "andy_teleoperation_status_v1");
        var heldMotors = new com.google.gson.JsonArray();
        for (HeldMotorAction action : HeldMotorAction.values()) {
            if (action != HeldMotorAction.NONE) heldMotors.add(action.id());
        }
        status.add("held_motor_actions", heldMotors);
        status.addProperty("active", teleoperation.isActive());
        status.addProperty("recording", recorder.isRecording());
        status.addProperty("owner", switch (teleoperation.owner()) {
            case LOCAL_BODY -> "BODY_LOCAL";
            case REMOTE_OPERATOR -> "OPERATOR_REMOTE";
            case NONE -> "NONE";
        });
        return status;
    }

    private void broadcastTeleoperationStatus() {
        server.broadcast("teleop.status", teleoperationStatus());
    }

    private static void feedback(MinecraftClient client, String translationKey) {
        if (client.player != null) {
            client.player.sendMessage(Text.translatable(translationKey), true);
        }
    }

    @Override
    public void close() {
        actionMotion.stop(bus, "BODY shutdown");
        finishLearning(MinecraftClient.getInstance(), "body_shutdown");
        selfVelocity.close();
        adaptiveTowerUpTask.close();
        conceptGrow.close();
        physicsDiffuser.close();
        digWorksite.cancel("body_shutdown");
        embodiedNavigation.cancel("body_shutdown");
        conceptGrowNavigation.cancel("body_shutdown");
        conceptApproachTrial.reset("body_shutdown");
        teleoperationMemory.stop(clientTick, "body_shutdown");
        recorder.stop("body_shutdown");
        keystrokeHistory.close();
        motionTrajectory.close();
        rankingDecisions.close();
        pathPlans.close();
        routeFunctions.close();
        server.close();
    }
}
