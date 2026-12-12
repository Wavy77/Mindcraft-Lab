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
import com.wavy.andynative.control.HeldMotorAction;
import com.wavy.andynative.hud.ConceptHudMode;
import net.fabricmc.loader.api.FabricLoader;

public record AndyConfig(
    ClientRole role,
    Path socketPath,
    Path sharedSecretPath,
    Path configPath,
    Path keystrokeLogDirectory,
    Path motionTrajectoryLogDirectory,
    Path rankingLogDirectory,
    Path pathPlanLogDirectory,
    Path motorSkillMemoryPath,
    boolean showMotorHud,
    HeldMotorAction heldMotorAction
) {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final String ROLE_PROPERTY = "andy.native.role";
    private static final String SOCKET_PROPERTY = "andy.native.socket";
    private static final String KEYSTROKE_LOG_PROPERTY = "andy.native.keystrokeLogDir";
    private static final String MOTION_TRAJECTORY_LOG_PROPERTY = "andy.native.motionTrajectoryLogDir";
    private static final String RANKING_LOG_PROPERTY = "andy.native.rankingLogDir";
    private static final String PATH_PLAN_LOG_PROPERTY = "andy.native.pathPlanLogDir";

    public static AndyConfig load() {
        Path configPath = FabricLoader.getInstance().getConfigDir().resolve("andy-native-body.json");
        StoredConfig stored = readStored(configPath);

        String roleOverride = System.getProperty(ROLE_PROPERTY);
        ClientRole role = roleOverride == null ? ClientRole.parse(stored.role) : ClientRole.parse(roleOverride);
        Path sharedDir = defaultSharedDirectory();
        String socketOverride = System.getProperty(SOCKET_PROPERTY);
        Path configuredSocket = Path.of(stored.socket_path == null || stored.socket_path.isBlank()
            ? sharedDir.resolve("andy-body.sock").toString() : stored.socket_path).toAbsolutePath();
        Path socket = socketOverride == null || socketOverride.isBlank()
            ? configuredSocket : Path.of(socketOverride).toAbsolutePath();
        Path secret = sharedDir.resolve("ipc-secret").toAbsolutePath();
        Path keystrokeLogDirectory = resolveKeystrokeLogDirectory();
        Path motionTrajectoryLogDirectory = resolveMotionTrajectoryLogDirectory();
        Path rankingLogDirectory = resolveRankingLogDirectory();
        Path pathPlanLogDirectory = resolvePathPlanLogDirectory();
        Path motorSkillMemoryPath = resolveMotorSkillMemoryPath();
        boolean showMotorHud = stored.show_motor_hud == null || stored.show_motor_hud;
        HeldMotorAction heldMotorAction;
        try {
            heldMotorAction = HeldMotorAction.parse(stored.held_motor_action);
        } catch (IllegalArgumentException ignored) {
            heldMotorAction = HeldMotorAction.DIG_DOWN;
        }

        StoredConfig normalized = new StoredConfig();
        normalized.role = role.name();
        normalized.socket_path = configuredSocket.toString();
        normalized.show_motor_hud = showMotorHud;
        normalized.show_concept_hud = stored.show_concept_hud;
        normalized.concept_hud_mode = stored.concept_hud_mode;
        normalized.held_motor_action = heldMotorAction.id();
        normalized.concept_pathfinding_blacklist = stored.concept_pathfinding_blacklist;
        writeStored(configPath, normalized);
        return new AndyConfig(
            role,
            socket,
            secret,
            configPath,
            keystrokeLogDirectory,
            motionTrajectoryLogDirectory,
            rankingLogDirectory,
            pathPlanLogDirectory,
            motorSkillMemoryPath,
            showMotorHud,
            heldMotorAction
        );
    }

    /** Empty by default: resources or PlannerPort method names may explicitly retain voxel A*. */
    public java.util.Set<String> conceptPathfindingBlacklist() {
        var names = readStored(configPath).concept_pathfinding_blacklist;
        return names == null ? java.util.Set.of() : names.stream().filter(java.util.Objects::nonNull)
            .map(name -> name.replace("minecraft:", "")).collect(java.util.stream.Collectors.toUnmodifiableSet());
    }

    public ConceptHudMode conceptHudMode() {
        var stored = readStored(configPath);
        return ConceptHudMode.restore(stored.concept_hud_mode, stored.show_concept_hud == null || stored.show_concept_hud);
    }
    public boolean showConceptHud() { return conceptHudMode() != ConceptHudMode.OFF; }
    public synchronized void saveConceptHudMode(ConceptHudMode mode) {
        var stored = readStored(configPath);
        stored.concept_hud_mode = mode.id();
        stored.show_concept_hud = mode != ConceptHudMode.OFF;
        writeStored(configPath, stored);
    }
    public synchronized void saveShowConceptHud(boolean visible) {
        saveConceptHudMode(visible ? ConceptHudMode.ALL : ConceptHudMode.OFF);
    }

    public synchronized void saveShowMotorHud(boolean visible) {
        StoredConfig stored = readStored(configPath);
        stored.role = role.name();
        stored.show_motor_hud = visible;
        if (stored.held_motor_action == null) stored.held_motor_action = heldMotorAction.id();
        writeStored(configPath, stored);
    }

    public synchronized void saveHeldMotorAction(HeldMotorAction action) {
        StoredConfig stored = readStored(configPath);
        stored.role = role.name();
        stored.show_motor_hud = stored.show_motor_hud == null ? showMotorHud : stored.show_motor_hud;
        stored.held_motor_action = action.id();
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

    private static Path resolveKeystrokeLogDirectory() {
        String override = System.getProperty(KEYSTROKE_LOG_PROPERTY);
        if (override != null && !override.isBlank()) {
            return Path.of(override).toAbsolutePath().normalize();
        }

        return resolveAgentLogDirectory("keystroke log");
    }

    public Path shortTermMemoryDirectory() {
        return resolveAgentLogDirectory("short-term-memory");
    }

    private static Path resolveAgentLogDirectory(String folder) {
        Path gameDirectory = FabricLoader.getInstance().getGameDir().toAbsolutePath().normalize();
        for (Path current = gameDirectory; current != null; current = current.getParent()) {
            Path agentDirectory = current.resolve("bots").resolve("andy");
            if (Files.isDirectory(agentDirectory)) {
                return agentDirectory.resolve(folder);
            }
        }
        return gameDirectory.resolve(folder);
    }

    private static Path resolveMotionTrajectoryLogDirectory() {
        String override = System.getProperty(MOTION_TRAJECTORY_LOG_PROPERTY);
        if (override != null && !override.isBlank()) {
            return Path.of(override).toAbsolutePath().normalize();
        }

        Path gameDirectory = FabricLoader.getInstance().getGameDir().toAbsolutePath().normalize();
        for (Path current = gameDirectory; current != null; current = current.getParent()) {
            Path agentDirectory = current.resolve("bots").resolve("andy");
            if (Files.isDirectory(agentDirectory)) {
                return agentDirectory.resolve("motion trajectory log");
            }
        }
        return gameDirectory.resolve("motion trajectory log");
    }

    private static Path resolveRankingLogDirectory() {
        String override = System.getProperty(RANKING_LOG_PROPERTY);
        if (override != null && !override.isBlank()) {
            return Path.of(override).toAbsolutePath().normalize();
        }

        Path gameDirectory = FabricLoader.getInstance().getGameDir().toAbsolutePath().normalize();
        for (Path current = gameDirectory; current != null; current = current.getParent()) {
            Path agentDirectory = current.resolve("bots").resolve("andy");
            if (Files.isDirectory(agentDirectory)) {
                return agentDirectory.resolve("ranking log");
            }
        }
        return gameDirectory.resolve("ranking log");
    }

    private static Path resolvePathPlanLogDirectory() {
        String override = System.getProperty(PATH_PLAN_LOG_PROPERTY);
        if (override != null && !override.isBlank()) {
            return Path.of(override).toAbsolutePath().normalize();
        }

        Path gameDirectory = FabricLoader.getInstance().getGameDir().toAbsolutePath().normalize();
        for (Path current = gameDirectory; current != null; current = current.getParent()) {
            Path agentDirectory = current.resolve("bots").resolve("andy");
            if (Files.isDirectory(agentDirectory)) {
                return agentDirectory.resolve("path-plan log");
            }
        }
        return gameDirectory.resolve("path-plan log");
    }

    private static Path resolveMotorSkillMemoryPath() {
        Path gameDirectory = FabricLoader.getInstance().getGameDir().toAbsolutePath().normalize();
        for (Path current = gameDirectory; current != null; current = current.getParent()) {
            Path agentDirectory = current.resolve("bots").resolve("andy");
            if (Files.isDirectory(agentDirectory)) {
                return agentDirectory.resolve("motor memory").resolve("motor_skills.json");
            }
        }
        return FabricLoader.getInstance().getConfigDir().resolve("andy-native-motor-skills.json");
    }

    public Path functionLogDirectory() {
        String override = System.getProperty("andy.native.functionLogDir");
        return override != null && !override.isBlank()
            ? Path.of(override).toAbsolutePath().normalize()
            : pathPlanLogDirectory.resolveSibling("function log");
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
        java.util.List<String> concept_pathfinding_blacklist = java.util.List.of();
        String role = ClientRole.DISABLED.name();
        String socket_path;
        Boolean show_motor_hud;
        Boolean show_concept_hud;
        String concept_hud_mode;
        String held_motor_action = HeldMotorAction.DIG_DOWN.id();
    }
}
