package com.wavy.andynative.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.util.EnumSet;
import java.util.UUID;
import net.fabricmc.loader.api.FabricLoader;

public record AndyConfig(
    ClientRole role,
    Path socketPath,
    Path sharedSecretPath,
    Path configPath,
    boolean showMotorHud
) {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final String ROLE_PROPERTY = "andy.native.role";
    private static final String SOCKET_PROPERTY = "andy.native.socket";

    public static AndyConfig load() {
        Path configPath = FabricLoader.getInstance().getConfigDir().resolve("andy-native-body.json");
        StoredConfig stored = readStored(configPath);

        String roleOverride = System.getProperty(ROLE_PROPERTY);
        ClientRole role = roleOverride == null ? ClientRole.parse(stored.role) : ClientRole.parse(roleOverride);
        Path sharedDir = defaultSharedDirectory();
        String socketOverride = System.getProperty(SOCKET_PROPERTY);
        Path socket = Path.of(socketOverride == null || socketOverride.isBlank()
            ? stored.socket_path == null || stored.socket_path.isBlank()
                ? sharedDir.resolve("andy-body.sock").toString()
                : stored.socket_path
            : socketOverride).toAbsolutePath();
        Path secret = sharedDir.resolve("ipc-secret").toAbsolutePath();
        boolean showMotorHud = stored.show_motor_hud == null || stored.show_motor_hud;

        StoredConfig normalized = new StoredConfig();
        normalized.role = role.name();
        normalized.socket_path = socket.toString();
        normalized.show_motor_hud = showMotorHud;
        writeStored(configPath, normalized);
        return new AndyConfig(role, socket, secret, configPath, showMotorHud);
    }

    public synchronized void saveShowMotorHud(boolean visible) {
        StoredConfig stored = new StoredConfig();
        stored.role = role.name();
        stored.socket_path = socketPath.toString();
        stored.show_motor_hud = visible;
        writeStored(configPath, stored);
    }

    public String readOrCreateSharedSecret() throws IOException {
        Files.createDirectories(sharedSecretPath.getParent());
        if (!Files.exists(sharedSecretPath)) {
            Files.writeString(
                sharedSecretPath,
                UUID.randomUUID().toString(),
                StandardCharsets.UTF_8
            );
            try {
                Files.setPosixFilePermissions(
                    sharedSecretPath,
                    EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE)
                );
            } catch (UnsupportedOperationException ignored) {
                // Non-POSIX platforms use the transport abstraction's platform ACLs later.
            }
        }
        return Files.readString(sharedSecretPath, StandardCharsets.UTF_8).trim();
    }

    private static Path defaultSharedDirectory() {
        String home = System.getProperty("user.home");
        String os = System.getProperty("os.name", "").toLowerCase();
        if (os.contains("mac")) {
            return Path.of(home, "Library", "Application Support", "AndyNative");
        }
        return Path.of(home, ".andy-native");
    }

    private static StoredConfig readStored(Path path) {
        try {
            if (Files.exists(path)) {
                StoredConfig stored = GSON.fromJson(Files.readString(path, StandardCharsets.UTF_8), StoredConfig.class);
                return stored == null ? new StoredConfig() : stored;
            }
        } catch (Exception ignored) {
            // A malformed config fails safe to DISABLED and is rewritten below.
        }
        return new StoredConfig();
    }

    private static void writeStored(Path path, StoredConfig stored) {
        try {
            Files.createDirectories(path.getParent());
            Files.writeString(path, GSON.toJson(stored) + "\n", StandardCharsets.UTF_8);
        } catch (IOException error) {
            throw new IllegalStateException("Could not write Andy Native Body config " + path, error);
        }
    }

    private static final class StoredConfig {
        String role = ClientRole.DISABLED.name();
        String socket_path;
        Boolean show_motor_hud;
    }
}
