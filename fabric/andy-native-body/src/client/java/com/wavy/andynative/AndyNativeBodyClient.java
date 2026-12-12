package com.wavy.andynative;

import com.wavy.andynative.config.AndyConfig;
import com.wavy.andynative.config.ClientRole;
import com.google.gson.JsonObject;
import com.wavy.andynative.hud.MotorStateHud;
import com.wavy.andynative.control.HeldMotorAction;
import java.io.IOException;
import static com.mojang.brigadier.arguments.StringArgumentType.getString;
import static com.mojang.brigadier.arguments.StringArgumentType.greedyString;
import static com.mojang.brigadier.arguments.StringArgumentType.word;
import static net.fabricmc.fabric.api.client.command.v2.ClientCommandManager.argument;
import static net.fabricmc.fabric.api.client.command.v2.ClientCommandManager.literal;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.minecraft.text.Text;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.input.KeyInput;
import net.minecraft.client.gui.screen.Screen;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class AndyNativeBodyClient implements ClientModInitializer {
    public static final String MOD_ID = "andy_native_body";
    private static final Logger LOGGER = LoggerFactory.getLogger(MOD_ID);

    private static OperatorController operator;
    private static BodyRuntime body;
    private static ClientRole role = ClientRole.DISABLED;

    @Override
    public void onInitializeClient() {
        AndyConfig config = AndyConfig.load();
        role = config.role();
        AndyKeybindings.register(role);

        try {
            if (role == ClientRole.OPERATOR) {
                operator = new OperatorController(config);
                MotorStateHud.register(operator, "OPERATOR");
                operator.registerPhysicsDiffuserHud();
                com.wavy.andynative.hud.ConceptGrowHud.register();
                registerOperatorCommand();
            } else if (role == ClientRole.BODY) {
                body = new BodyRuntime(config);
                MotorStateHud.register(body, "BODY");
                com.wavy.andynative.hud.PerceptionView.register();
            }
        } catch (IOException error) {
            role = ClientRole.DISABLED;
            LOGGER.error("Could not initialize Andy Native Body role; failing safe to DISABLED", error);
        }
        if (role == ClientRole.BODY || role == ClientRole.OPERATOR) {
            com.wavy.andynative.hud.TreeRootOverlay.register();
        }

        ClientTickEvents.START_CLIENT_TICK.register(client -> {
            if (role == ClientRole.OPERATOR && operator != null) {
                AndyKeybindings.handleOperator(client, operator);
                operator.tick(client);
            } else if (role == ClientRole.BODY && body != null) {
                AndyKeybindings.handleBody(client, body);
                body.startTick(client);
            }
        });

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (role == ClientRole.BODY && body != null) {
                body.endTick(client);
            }
        });

        Runtime.getRuntime().addShutdownHook(Thread.ofPlatform().name("andy-native-shutdown").unstarted(() -> {
            if (operator != null) {
                operator.close();
            }
            if (body != null) {
                body.close();
            }
        }));
        LOGGER.info("Andy Native Body initialized with role {}", role);
    }

    public static boolean inspectPhysicsDiffuser(MinecraftClient client) {
        return role == ClientRole.OPERATOR && operator != null && operator.inspectPhysicsDiffuser(client);
    }

    public static boolean captureOperatorMouse(double dx, double dy) {
        return role == ClientRole.OPERATOR && operator != null && operator.captureMouse(dx, dy);
    }

    public static boolean isBodyClient() {
        return role == ClientRole.BODY && body != null;
    }

    public static void observeBodyMouse(double dx, double dy) {
        if (role == ClientRole.BODY && body != null) {
            body.observeDirectMouse(dx, dy);
        }
    }

    /**
     * Allows Minecraft's own held attack/use input path to run for the background BODY.
     * This does not interact or send a packet; it only relaxes vanilla's cursor-lock
     * guard while MotorExecutor is already holding the corresponding key binding.
     */
    public static boolean allowBackgroundWorldInputKey() {
        return role == ClientRole.BODY && body != null && body.allowBackgroundWorldInputKey();
    }

    public static boolean handleBodyKeyInput(KeyInput input, int action) {
        return role == ClientRole.BODY && body != null
            && AndyKeybindings.handleRawBodyKey(MinecraftClient.getInstance(), body, input, action);
    }

    public static void recordBodyScreenChanged(Screen screen) {
        if (role == ClientRole.BODY && body != null) {
            body.recordScreenChanged(screen);
        }
    }

    public static void recordBodySemanticEvent(String type, JsonObject payload) {
        if (role == ClientRole.BODY && body != null) {
            body.recordSemanticEvent(type, payload);
        }
    }

    public static boolean isTeleoperationMemoryRecording() {
        return isBodyClient() && body.isTeleoperationMemoryRecording();
    }

    public static boolean touchKeyHeld(net.minecraft.client.option.KeyBinding key) {
        return isBodyClient() && body.touchKeyHeld(MinecraftClient.getInstance(), key);
    }

    public static void observeLearningAttack(net.minecraft.util.math.BlockPos pos) {
        if (isBodyClient()) body.observeLearningAttack(pos);
    }

    public static void learningPlacementHit(net.minecraft.util.hit.BlockHitResult hit) {
        if (isBodyClient()) body.learningPlacementHit(hit);
    }

    public static com.wavy.andynative.record.TeleoperationLearning.Action beforeLearningBreak(
        MinecraftClient client, net.minecraft.util.math.BlockPos pos
    ) {
        return isBodyClient() ? body.beforeLearningBreak(client, pos) : null;
    }

    public static com.wavy.andynative.record.TeleoperationLearning.Action beforeLearningPlacement(
        MinecraftClient client, net.minecraft.util.math.BlockPos pos, net.minecraft.util.Hand hand
    ) {
        return isBodyClient() ? body.beforeLearningPlacement(client, pos, hand) : null;
    }

    public static void learningActionChanged(
        MinecraftClient client, com.wavy.andynative.record.TeleoperationLearning.Action action, boolean changed
    ) {
        if (action != null && isBodyClient()) body.learningActionChanged(client, action, changed);
    }

    public static void learningBlockObserved(net.minecraft.util.math.BlockPos pos, net.minecraft.block.BlockState state) {
        if (isBodyClient()) body.learningBlockObserved(pos, state);
    }

    private static void registerOperatorCommand() {
        ClientCommandRegistrationCallback.EVENT.register((dispatcher, registryAccess) -> {
            dispatcher.register(literal("andy").then(argument("instruction", greedyString()).executes(context -> {
                String instruction = getString(context, "instruction");
                boolean sent = operator != null && operator.forwardInstruction(instruction);
                context.getSource().sendFeedback(Text.literal(sent
                    ? "Forwarded to Andy cognition"
                    : "Andy BODY IPC is unavailable"));
                return sent ? 1 : 0;
            })));
            dispatcher.register(literal("nd").then(argument("instruction", greedyString()).executes(context -> {
                String instruction = getString(context, "instruction");
                boolean sent = operator != null && operator.forwardInstruction(instruction);
                context.getSource().sendFeedback(Text.literal(sent
                    ? "Forwarded to Andy cognition"
                    : "Andy BODY IPC is unavailable"));
                return sent ? 1 : 0;
            })));
            dispatcher.register(literal("andykey")
                .executes(context -> {
                    context.getSource().sendFeedback(Text.literal(
                        "Held motor action: " + operator.heldMotorAction().id()));
                    return 1;
                })
                .then(argument("action", word()).executes(context -> {
                    try {
                        HeldMotorAction action = HeldMotorAction.parse(getString(context, "action"));
                        operator.setHeldMotorAction(action);
                        context.getSource().sendFeedback(Text.literal(
                            "Held motor action set to " + action.id()));
                        return 1;
                    } catch (IllegalArgumentException | IllegalStateException error) {
                        context.getSource().sendError(Text.literal(
                            error.getMessage() + "; use dig_down, dig_up, dig_side, tower_up, mine_up, adaptive_tower_up, or none"));
                        return 0;
                    }
                })));
        });
    }
}
