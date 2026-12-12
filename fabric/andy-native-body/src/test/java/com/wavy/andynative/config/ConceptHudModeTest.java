package com.wavy.andynative.config;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.hud.ConceptHudMode;
import com.wavy.andynative.control.HeldMotorAction;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ConceptHudModeTest {
    @Test void oneKeyCyclesThroughAllThenTopFourThenOff() {
        assertEquals(ConceptHudMode.ALL,ConceptHudMode.OFF.next());
        assertEquals(ConceptHudMode.TOP_FOUR,ConceptHudMode.ALL.next());
        assertEquals(ConceptHudMode.OFF,ConceptHudMode.TOP_FOUR.next());
    }
    @Test void legacyVisibilityAndInvalidModePreserveExistingPreferences() {
        assertEquals(ConceptHudMode.ALL,ConceptHudMode.restore(null,true));
        assertEquals(ConceptHudMode.OFF,ConceptHudMode.restore(null,false));
        assertEquals(ConceptHudMode.ALL,ConceptHudMode.restore("future-mode",true));
        assertEquals(ConceptHudMode.TOP_FOUR,ConceptHudMode.restore("top_four",false));
    }
    @Test void modeSurvivesReloadAndOtherSettingsWrites(@TempDir Path temp) throws Exception {
        var file=temp.resolve("andy-native-body.json");
        Files.writeString(file,"{\"role\":\"OPERATOR\",\"show_concept_hud\":false,\"concept_pathfinding_blacklist\":[\"iron_ore\"]}");
        var config=config(temp,file);assertEquals(ConceptHudMode.OFF,config.conceptHudMode());
        config.saveConceptHudMode(ConceptHudMode.TOP_FOUR);
        var fresh=config(temp,file);assertTrue(fresh.showConceptHud());assertEquals(ConceptHudMode.TOP_FOUR,fresh.conceptHudMode());
        fresh.saveShowMotorHud(false);fresh.saveHeldMotorAction(HeldMotorAction.DIG_DOWN);
        assertEquals(ConceptHudMode.TOP_FOUR,config(temp,file).conceptHudMode());
        assertTrue(fresh.conceptPathfindingBlacklist().contains("iron_ore"));
        fresh.saveShowConceptHud(false);assertEquals(ConceptHudMode.OFF,config(temp,file).conceptHudMode());
        fresh.saveShowConceptHud(true);assertEquals(ConceptHudMode.ALL,config(temp,file).conceptHudMode());
    }
    private static AndyConfig config(Path temp,Path file) {
        return new AndyConfig(ClientRole.OPERATOR,temp.resolve("socket"),temp.resolve("secret"),file,temp,temp,temp,temp,temp.resolve("memory"),true,HeldMotorAction.DIG_DOWN);
    }
}
