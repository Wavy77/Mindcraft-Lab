const settings = {
    "minecraft_version": "auto", // or specific version like "1.21.6"
    "host": "127.0.0.1", // or "localhost", "your.ip.address.here"
    "port": 55916, // set to -1 to automatically scan for open ports
    "auth": "offline", // or "microsoft"

    // the mindserver manages all agents and hosts the UI
    "mindserver_port": 8080,
    "auto_open_ui": true, // opens UI in browser on startup
    
    "base_profile": "survival", // survival, assistant, creative, or god_mode
    "profiles": [
        "./andy.json",
        // "./profiles/gpt.json",
        // "./profiles/claude.json",
        // "./profiles/gemini.json",
        // "./profiles/llama.json",
        // "./profiles/qwen.json",
        // "./profiles/grok.json",
        // "./profiles/mistral.json",
        // "./profiles/deepseek.json",
        // "./profiles/mercury.json",
        // "./profiles/andy-4.json", // Supports up to 75 messages!

        // using more than 1 profile requires you to /msg each bot indivually
        // individual profiles override values from the base profile
    ],

    "dumb_bots": {
        "target_players": [], // empty = attack any nearby non-bot player
        "ignore_players": [],
        "search_radius": 64,
        "follow_range": 1.5,
        "view_distance": 96,
        "attack_range": 2.7,
        "retarget_interval_ms": 500,
        "apply_skins": true, // requires a skin command such as Fabric Tailor's /skin set URL
        "default_gamemode": "survival",
        "bots": [
            {
                "name": "GerogeNotFound",
                "skin": {
                    "model": "classic",
                    "path": "https://mc-heads.net/skin/GeorgeNotFound"
                }
            },
            {
                "name": "Sapnap",
                "skin": {
                    "model": "classic",
                    "path": "https://mc-heads.net/skin/Sapnap"
                }
            },
            {
                "name": "BadBoyHalo",
                "skin": {
                    "model": "classic",
                    "path": "https://mc-heads.net/skin/BadBoyHalo"
                }
            },
            {
                "name": "AntFrost",
                "skin": {
                    "model": "classic",
                    "path": "https://mc-heads.net/skin/Antfrost"
                }
            },
            {
                "name": "Awesamdude",
                "skin": {
                    "model": "classic",
                    "path": "https://mc-heads.net/skin/Awesamdude"
                }
            }
        ]
    },

    "load_memory": false, // load memory from previous session
    "default_gamemode": "survival", // automatically set the bot's in-world gamemode after spawn
    "enable_task_memory": true, // store successful task chains separately from summarized chat memory
    "task_memory_embedding_timeout_ms": 8000, // max time to wait for embedding preloads before falling back to word overlap
    "task_memory_similarity_threshold": 0.82, // minimum cosine similarity to auto-replay a stored task memory
    "task_memory_word_overlap_threshold": 0.35, // fallback threshold when embeddings are unavailable
    "verbose_chain_logs": false, // retained for command/config compatibility; sibling debug logs are always complete and concise logs stay filtered
    "mirror_chain_logs_to_chat": true, // mirror concise runChain log lines to Minecraft chat while the chain runs
    "chain_log_chat_max_length": 240, // truncate mirrored chain log chat lines while keeping full file logs
    "init_message": "Respond with hello world and your name", // sends to all on spawn
    "only_chat_with": [], // users that the bots listen to and send general messages to. if empty it will chat publicly

    "speak": false,
    // allows all bots to speak through text-to-speech. 
    // specify speech model inside each profile with format: {provider}/{model}/{voice}.
    // if set to "system" it will use basic system text-to-speech. 
    // Works on windows and mac, but linux requires you to install the espeak package through your package manager eg: `apt install espeak` `pacman -S espeak`.

    "chat_ingame": true, // bot responses are shown in minecraft chat
    "language": "en", // translate to/from this language. Supports these language names: https://cloud.google.com/translate/docs/languages
    "render_bot_view": true, // show bot's view in browser at localhost:3000, 3001...
    "USE_MOD_ACTION_LOG_SOURCE": true, // when true, Andy records player ACTION lines from Minecraft latest.log as the authoritative replay source
    "USE_MINEFLAYER_ACTION_OBSERVER": false, // when false, do not infer/write player ACTION lines from Mineflayer block/sound/swing observer events
    "player_action_observer": {
        "enabled": true, // when enabled, watch one human player and summarize what they did every 10 seconds
        "target_player": null, // set a username to pin the observer; null falls back to only_chat_with[0] or the nearest non-bot player
        "summary_interval_ms": 10000,
        "action_radius": 6.5, // max distance from a recent arm swing to treat a block update as that player's place/break action
        "surrounding_radius": 5, // max distance from the player for generic nearby block-change reporting
        "swing_window_ms": 1200,
        "max_entries_per_category": 4,
        "max_chat_length": 220,
        "report_no_activity": false
    },

    "allow_insecure_coding": true, // allows newAction command and model can write/run code on your computer. enable at own risk
    "allow_vision": true, // allows vision model to interpret screenshots as inputs
    "blocked_actions" : [], // commands to disable and remove from docs. Ex: ["!setMode"]
    "code_timeout_mins": 10, // keep codegen bounded during experiments so bad loops do not hang forever
    "relevant_docs_count": 12, // give newAction more implementation context during experiments
    "enable_curiosity": false, // reduce off-task wandering/noise during direct instruction experiments
    "curiosity_activation_delay_ms": 12000, // how long the bot must be idle before curiosity kicks in
    "curiosity_cooldown_ms": 45000, // minimum time between curiosity investigations
    "curiosity_revisit_window_ms": 180000, // how long before a focus feels novel again
    "curiosity_max_recent_focuses": 12, // novelty memory size
    "curiosity_note_count": 6, // recent curiosity follow-up notes to show the model
    "curiosity_search_range": 32, // how far embodied curiosity may search when approaching something
    "curiosity_embodied_max_commands": 2, // max number of curiosity commands chained in one investigation
    "narrate_curiosity": false, // curiosity is disabled above, keep chat quieter if re-enabled

    "max_messages": 30, // keep more interaction history in context while iterating on behaviors
    "num_examples": 1, // reduce over-anchoring on unrelated few-shot examples during open-ended experiments
    "max_commands": -1, // max number of commands that can be used in consecutive responses. -1 for no limit
    "show_command_syntax": "full", // "full", "shortened", or "none"
    "narrate_behavior": true, // chat simple automatic actions ('Picking up item!')
    "chat_bot_messages": true, // publicly chat messages to other bots

    "spawn_timeout": 30, // num seconds allowed for the bot to spawn before throwing error. Increase when spawning takes a while.
    "block_place_delay": 0, // delay between placing blocks (ms) if using newAction. helps avoid bot being kicked by anti-cheat mechanisms on servers.
    "fast_mining": {
        "mode": "300ms", // "300ms", "500ms", or "default" to use Mineflayer's vanilla dig timing.
        "enabled": true, // legacy fallback when mode is omitted.
        "max_dig_time_ms": 300, // legacy fallback when mode is omitted.
        "require_harvest": true, // only shorten digs when the held item can harvest the block.
        "debug": true // log block_dig packet timing and block updates while diagnosing server acceptance.
    },
  
    "log_all_prompts": true, // helpful for debugging prompt/behavior mismatches during experiments

};

export default settings;
