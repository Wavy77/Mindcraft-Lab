package com.wavy.andynative;

import com.wavy.andynative.config.AndyConfig;
import com.wavy.andynative.config.ClientRole;
import com.wavy.andynative.hud.MotorStateHud;
import java.io.IOException;
import static com.mojang.brigadier.arguments.StringArgumentType.getString;
import static com.mojang.brigadier.arguments.StringArgumentType.greedyString;
import static net.fabricmc.fabric.api.client.command.v2.ClientCommandManager.argument;
import static net.fabricmc.fabric.api.client.command.v2.ClientCommandManager.literal;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.minecraft.text.Text;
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
                registerOperatorCommand();
            } else if (role == ClientRole.BODY) {
                body = new BodyRuntime(config);
                MotorStateHud.register(body, "BODY");
            }
        } catch (IOException error) {
            role = ClientRole.DISABLED;
            LOGGER.error("Could not initialize Andy Native Body role; failing safe to DISABLED", error);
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

    public static boolean captureOperatorMouse(double dx, double dy) {
        return role == ClientRole.OPERATOR && operator != null && operator.captureMouse(dx, dy);
    }

    /**
     * Allows Minecraft's own held attack/use input path to run for the background BODY.
     * This does not interact or send a packet; it only relaxes vanilla's cursor-lock
     * guard while MotorExecutor is already holding the corresponding key binding.
     */
    public static boolean allowBackgroundWorldInputKey() {
        return role == ClientRole.BODY && body != null && body.allowBackgroundWorldInputKey();
    }

    private static void registerOperatorCommand() {
        ClientCommandRegistrationCallback.EVENT.register((dispatcher, registryAccess) -> dispatcher.register(
            literal("andy").then(argument("instruction", greedyString()).executes(context -> {
                String instruction = getString(context, "instruction");
                boolean sent = operator != null && operator.forwardInstruction(instruction);
                context.getSource().sendFeedback(Text.literal(sent
                    ? "Forwarded to Andy cognition"
                    : "Andy BODY IPC is unavailable"));
                return sent ? 1 : 0;
            }))
        ));
    }
}
