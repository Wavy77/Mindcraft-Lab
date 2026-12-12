# Andy Native Body

This branch adds a second-player Fabric embodiment without changing the legacy Mineflayer startup. `npm start` still executes `main.js`; `npm run start:native-andy` starts only the local cognition gateway.

## Runtime separation

```text
Mindcraft/native gateway ── local authenticated Unix socket ──┐
                                                              v
Operator Fabric client ── local authenticated Unix socket ── BODY Fabric client ── normal client connection ── LAN world
       your player               teleop input                  player "andy"
```

The BODY client owns Andy's Minecraft connection, tick loop, inventory, health, physics, interactions, and death state. The Node native gateway never connects to the Minecraft server port.

All BODY input sources resolve through `MotorIntentBus` in priority order `TELEOP > REPLAY > AUTONOMOUS > NEUTRAL`. The executor presses vanilla keybindings, scales raw mouse counts through Minecraft's configured sensitivity curve, turns through the player look method, and invokes vanilla attack/use/block-breaking paths. It never writes position, velocity, inventory contents, block state, or interaction packets directly.

### External control boundary

Native cognition exposes an authenticated, owner-only Unix socket at
`~/Library/Application Support/AndyNative/andy-cognition.sock`. The socket is a
thin operator boundary for health, state, submit, wait, status, cancel, and
latest-evidence requests. It reuses the BODY IPC secret, enforces one active run,
and requires an idempotency key for submission. It does not add fixture,
lifecycle, evaluation, or retry policy to Andy; those responsibilities remain in
the separate sibling `mindcraft-goal-harness` project.

## Build and isolated launch

Build and verify:

```sh
scripts/build-native-body.sh
verification/verify-native-foundation.sh
```

For Loom development, open the host world to LAN, note its port, then launch Andy in the isolated `fabric/andy-native-body/run/andy` game directory:

```sh
scripts/launch-andy-body.sh 54321
```

The run configuration forces role `BODY`, username `andy`, Java 21, and quick-play target `127.0.0.1:<port>`. It does not accept or copy a user access token.

For launcher profiles, build the jar and stage it into two already-separated game directories:

```sh
scripts/install-native-body.sh "/path/to/operator-game-dir" "/path/to/andy-body-game-dir"
```

The installer refuses a shared directory and refuses to overwrite an existing jar. It writes reviewable `.json.new` role files; rename them only after inspection. The default role is `DISABLED`.

## Human controls

In Minecraft's normal Controls → Key Binds screen, category “Andy Native Body” contains:

- F5 — Toggle Andy Teleoperation
- F6 — Toggle Andy Motor Recording

These are ordinary persistent Minecraft keybindings and can be rebound. In the OPERATOR client, F5/F6 retain the remote-control behavior: gameplay input is forwarded over the local socket to Andy. In the focused BODY client, F5 explicitly acquires direct local control and F5 again releases it. While direct control is active, native tasks, replay, safety input, and remote teleoperation cannot overwrite the BODY's vanilla keyboard, mouse, inventory, crafting, or chat/command UI. A BODY-local acquisition preempts a remote operator session; remote acquisition cannot preempt local BODY control.

The BODY keyboard hook consumes the configured F5/F6 bindings even while an inventory, crafting table, container, or chat screen is open. F6 works only while that client's teleoperation path owns Andy. Leaving teleoperation finalizes an active recording and neutralizes executor-owned input. Direct recordings retain motor and pose data, including mouse deltas, and add screen transitions, inventory slot actions, recipe selections, completed crafting outputs, dropped items, submitted commands, and ordinary inventory/hotbar changes.

The client-local commands `/andy <instruction>` and `/nd <instruction>` forward text over IPC to the native gateway.

GETO and Autoporting’s GETO arrival stage use the **Close** relation trained in
Concept Monitor → To. A saved TREE graph match binds its root to navigation
attention and supplies the matched geometry for Close. GETO uses its current
attended cell and the observed graph around it. Both require two fresh scores
at or above the **Learned Close arrival** slider, which defaults to `0.40`.
The threshold applies to the selected target throughout that approach.

## Native cognition commands

Start the gateway after the BODY client creates its socket and secret:

```sh
npm run start:native-andy
```

It accepts stdin and `/andy` forwarded instructions. Current compatibility commands are:

- `/nd starter pack` or `/nd startup pack`: shared deterministic starter procedure, including return to the exact dig-start position after grounded settlement; nine post-tool logs preserve the three-log / twenty-four-plank reserve contract.
- `/nd starter pack with furnace`: same procedure with eight extra cobblestone, furnace crafting, and furnace verification.
- `/nd construct nether`: furnace starter kit → portal supplies → existing anchor-to-ignition portal procedure. `/andy make portal` still invokes only the latter.
- `/andy make portal` (runs only the native symbolic lava-anchor-to-portal-completion chain; the anchor scan emits every sliding four-source window, first keeps only windows whose four sources have no lava directly above them, and orders that surface pass from the pool edge inward and upper layer downward. Buried windows become the fallback pass only when no surface window exists. Travel then reuses the buried-resource hierarchy: one broad route to an upper staging marker, bounded adjacent excavation without incidental scaffold placement, and an exact stance A* only within the local target region. An invalid or exhausted stance advances to the next ordered candidate; the successful candidate replaces the anchor and rotation used by plan generation. The final exact transition may excavate its body column and place only the named final support while preserving the selected four lava sources. Portal structure requests a nonflammable, non-gravity solid scaffold profile rather than dirt; one shared selector chooses a sticky inventory material before A* expands routes, and replay accepts existing blocks that satisfy the same predicate. The central planner then uses the 02:14 motor episode as its preferred transformed viewpoint mode, falls back to the distinct 02:07 mode without averaging, quantizes recorded `standing_on` support into an authoritative A* feet goal, verifies every symbolic postcondition, and follows explicit stone/cobblestone repair edges.)
- `!goToCoordinates(x, y, z, range)` or space-separated coordinates
- `getto(x, y, z)` or `getto([x, y, z])` — approach a loaded ore or gravel block at the supplied coordinate using the existing resource collector, then stop at `ready_to_mine` before attacking it. Access excavation may still occur. In Minecraft use `/andy getto(12, 64, -7)`. Writes one `time_getto.txt` function duty log across approach stages.
- `/andy gettownodes(x,y,z)` — shared block approach geometry for any loaded block or empty location, without resource-type or target mining-tool checks. Success is `block_approach_acquired` after live reach/visibility verification. Selected navigation routes are displayed through the optional operator `nodes_and_edges` mod. The final route node is a stance or staging destination. Replans replace the graph; the portion beyond the next terrain edit is dimmed. Writes a `time_gettownodes.txt` duty log. See `BOT_COMMANDS.md` for semantics and the color legend.
- `/andy gettownodeslegacy(x,y,z)` — legacy direct-coordinate navigator with the route overlay; literal feet coordinates, standalone bounded A* and existing any-angle walking, without resource approach/stance selection. Success is arrival and settlement. Writes `time_gettownodeslegacy.txt`.
- `/andy macroplan(x,y,z)` — read-only preview of up to five macro nodes, including start/target; prints coordinates and whole skill commands in operator chat and, when the updated optional `nodes_and_edges` mod is installed there, renders every node and directed edge. Uses bounded goal-relative macro search, not a compressed voxel route. Motor/material boundaries are explicit, and unfinished skill adapters are labelled pending. See `BOT_COMMANDS.md` for bounds and examples.
- `/andy conceptplan(x,y,z)` — independent V1 concept/skill pathfinding preview with chat coordinates, hypothetical SURFACE/CAVE activations and node/edge visualization. Uses sparse probes and a bounded five-edge beam, with arbitrary horizontal bearings. No movement, A* calls or changes to existing collection/navigation. Coordinates are destination feet blocks. See `BOT_COMMANDS.md`.
- `!collectBlocks("block", count)`
- `!craftRecipe("item", recipeApplications)`
- `!smeltItem("input_item", count)`
- `!useOn("bucket", "water")` (also supports source lava)
- `!placeHere("block_item")`
- `!breakBlockAt(x, y, z)`
- `!runChain("instruction")`
- `!replayActionLog /absolute/path/to/log.txt`
- `!cancel`
- `!state`

The native startup modules contain no import of Mineflayer, `initBot`, or the legacy Mindcraft bot constructor. There is no native-to-Mineflayer fallback.

Every command received from stdin or `/andy` writes a paired trace under `bots/andy/logs/` and `bots/andy/debug logs/`. The concise trace retains command-node starts, signals, and failure bundles and is mirrored to the operator's Minecraft chat; the debug trace retains every command, BODY status event, output, and terminal state. Native `!runChain` executes each command-bearing node in order with fail-stop behavior and returns both trace paths.

The native chain overlay lives in `bots/andy/native_chains.json` and is merged into the memory visualizer without changing `task_memories.json`. It includes `!runChain("craft a wooden sword")` and `!runChain("obtain a water bucket")`. Native collection performs its own Fabric-world search, so old standalone `!searchForBlock` nodes are intentionally absent. The water-bucket overlay also omits the redundant explicit furnace-placement node because native smelting finds or places its furnace itself, and it replaces the legacy surface/move-away sequence with a bounded search for reachable source water. Legacy memories remain unchanged.

## Planner and replay status

`PlannerPort` is implemented by `native_voxel_astar_v1`, a bounded three-dimensional A* planner over player-feet voxels. It plans cardinal walking, one-block step-ups, drops of at most three blocks, and conservative horizontal, ascending-stair, or descending-stair excavation. Route execution turns with bounded mouse counts and uses only `MotorIntentBus` movement, jump, sprint, attack, and hotbar intents; it never teleports or writes velocity or block state. If terrain changes or waypoint progress stalls, it stops input, replans up to four times, and reports the route, expansion count, planned/completed route breaks, current waypoint, timing, and failure reason in planner telemetry.

Route excavation is deliberately narrow. The planner may clear ordinary axe-, shovel-, or pickaxe-mineable terrain, logs, and leaves; it selects a suitable inventory tool through visible native inventory automation when required. It will not route through fluids, fire-like hazards, protected workstations/containers/portals, block entities, unbreakable blocks, or tool-required blocks for which Andy lacks a suitable tool. Search and navigation are separate: Fabric-world search produces ranked interaction targets, then the planner must prove a route to a target's raycast-valid stance before a collection, furnace, crafting-table, or source-fluid task commits to it.

Baritone 1.21.11 is pinned at `bc3dcde2fdb7568ec3a1aade475f1a8ebe574e09`. `scripts/fetch-baritone-pin.sh` verifies that exact source. It is intentionally not enabled yet: upstream movement/rotation output must be audited and adapted so it cannot bypass `MotorIntentBus`, teleoperation cancellation, or recording.

`MotorProgramReplay` executes movement, jumping, breaking, placement, fluid, bucket, item-on-block, pin metadata, and supported conditions through the REPLAY source. It approaches, aligns Andy's raycast with bounded mouse input, chooses a suitable tool, moves required items into the hotbar through visible inventory-screen clicks when necessary, attacks/uses through vanilla paths, observes authoritative block/fluid state, and exposes action index, source line, pre-state, observed state, and failure reason. Its symbolic ray contract distinguishes ordinary block rays from source-fluid rays: `use_bucket` must hit a still source with `SOURCE_ONLY`, while block interactions retain the vanilla block crosshair; source-fluid acquisition can never enqueue terrain mining behind the fluid. For portal lava pickup, the rotated recording's `result_coord` is a preferred candidate rather than a terminal constraint. Fluid inspection returns a typed observation to the symbolic coordinator. A flowing, missing, or changed preferred cell causes the coordinator to ask A* to select a reachable, raycast-valid still source on the lava-pool anchor layer; the generated stance/support replaces the recording's stance for that fallback. Candidates are retried for eight seconds and only exhaustion is terminal. Block-generation assertions are polled every server-rate client tick: an expected result advances immediately, a recognized stone/cobblestone result follows its repair edge immediately, and an unchanged air cell may settle for up to eight seconds before failing. Bucket pickup succeeds from any positive evidence—filled-bucket inventory gain, held-item transition, or disappearance of the target source—so an unrelated empty bucket is never negative evidence.

The BODY continuously samples two eye rays at Minecraft's 20 Hz tick rate: the ordinary block crosshair and a visual-fluid ray that stops at flowing or source water/lava. Sampling faster than 20 Hz would duplicate the same server-visible tick state. A rolling seven-second local buffer is retained even when delivery is disabled. The planner/IPC channel is enabled by default and can be toggled with `perception.raycast.configure`; `perception.raycast.status` and `perception.raycast.history` expose the channel and recent samples. This visual stream complements, but does not replace, exact-coordinate symbolic postcondition checks.

The shared `environment_perception` stream also carries a 7×7 eye-ray grid sampled every 500 ms, with up to 49 unique block/fluid hits and 32-block reach. Lava hits trigger a bounded, explicitly privileged same-layer patch measurement using the portal scanner's shared flood-fill helper. Cognition scores LAVA_POOL alongside SURFACE/CAVE, with independent lava freshness. The three operator meters sit just above the hearts. BODY-only F10 cycles the observation overlay and filtered world view; F8 retains simplified textures. Details and remaining live checks are in `fabric/andy-native-body/src/client/java/com/wavy/andynative/perception/README.md`.

`!collectBlocks` scans Andy's loaded Fabric world, ranks multiple raycast-valid candidates, asks A* to prove each route, breaks through held attack input, and counts only confirmed inventory gains. After a break it first checks for an immediate pickup, then identifies the newly created or enlarged matching item entity, waits briefly for gravity, and routes to the entity's live position. If entity evidence is unavailable, it searches downward from the original block for a planner-reachable ground-level pickup stance and may retarget until the shared pickup deadline. Block identifiers are case-insensitive at this compatibility boundary. `!craftRecipe` resolves recipes from Andy's recipe book, opens the inventory or physically uses a planner-reachable crafting table, clicks one recipe application at a time, and verifies each output delta. Three-by-three crafting requires a reachable table or a crafting table in Andy's inventory; an automatically placed table remains in the world for reuse.

`!smeltItem` finds a reachable furnace or physically places one from Andy's inventory, aims and right-clicks to open it, moves the requested input and enough ordinary fuel with visible native GUI clicks, waits for vanilla cooking, takes the output, and succeeds only after the expected inventory gain. The first slice requires the requested input and selected fuel each to be available in a single inventory stack and refuses incompatible pre-existing furnace contents. `!useOn("bucket", "water")` finds reachable source water with a dry stance, selects or moves the empty bucket into Andy's hotbar, aims, right-clicks, and requires the empty-bucket-to-water-bucket inventory transition. These compatibility tasks use native client raycasts and server-authoritative world state, not Mineflayer objects or a Node Minecraft connection.

## Recording and learning artifacts

Teleoperation automatically writes a rolling timeline to `bots/andy/short-term-memory/`
for both direct BODY and remote OPERATOR control. It captures applied motor transitions,
mouse deltas, client-observed block breaks, pose samples, and interaction events as soon
as teleoperation begins in a world. The matching vision file stores all 49 observed
view cells at client tick rate and joins to the event timeline by client tick. F6
controls the separate motor episode recording.

The BODY records crash-recoverable `.partial.jsonl` spools and atomically finalizes backward-compatible `raw_motor_episode_v1` files. Episodes include sparse applied motor transitions, raw ingress timestamps, body receipt times, mouse trajectories, sensitivity, per-tick pose/velocity/collision/vitals, raycast/block/fluid changes, inventory/hotbar changes, screen transitions, inventory slot actions, recipe selections, completed crafting outputs, dropped items, submitted commands, identity/version metadata, termination reason, and SHA-256. The header's `semantic_event_version` marks the added semantic stream without breaking existing v1 importers, which ignore unknown event types.

The native gateway verifies the checksum and imports a file once into `bots/andy/motor-episodes/raw/`; it never overwrites or deletes raw evidence. `proposeProcedure()` requires at least two compatible episodes and produces an unapproved `procedural_memory_candidate_v1`; it does not mutate the graph or bypass hippocampal review.

## Evidence and remaining live gates

Automated evidence covers Fabric compilation/remapping, Java arbitration and mouse-scaling tests, Node ACTION compilation, legacy command syntax, authenticated fragmented NDJSON, rejection handling, episode checksum/import behavior, jar metadata, and the native-import boundary.

After installing the existing lockfile into this isolated checkout, the legacy command parser passed 3/3. The legacy replay suite passed 32/33; its one failure predates native work and is an absent `bots/andy/functional logs/portal_template_conditional.txt` fixture that is also absent from the frozen checkout. Dependency installation also reports the existing Node 20 versus Mineflayer/`minecraft-protocol` Node 22 engine warning and existing audit findings; native work does not alter those legacy dependencies.

The 2026-08-21 two-player session live-verified separate player connections, F5/F6 teleoperation, native attack/use/hotbar input, local-socket-only cognition, and the complete craft, place, collect, and coordinate-break paths. The following remain future gates:

- diagonal movement, gap jumping, ladders, swimming, doors, scaffolding, and bridge construction
- asynchronous/chunk-streamed planning beyond the current bounded loaded-terrain A* search
- smithing and arbitrary container organization beyond the new furnace compatibility slice
- long routes beyond the current 72-block horizontal and 40-block vertical planning bounds


- Animated, independent concept search: `conceptgrow(x,y,z)` (feet-block template;
  optional fourth argument is the proposal seed). Preview only; no A* or motor
  requests. `conceptgrowstop()` retains it and `conceptgrowclear()` clears its own
  overlay. Updated nodes_and_edges supports its isolated channel and OPERATOR HUD.
  Growing travel hypotheses now permit variable-height RUN and ASCENDING (sprint +
  W + jump intent) without clearance/support/safe-step validation. DOWNHILL, UPHILL,
  GOINGUP and other concepts co-activate; only the largest active concept cost is
  charged per segment, alongside physical work. This remains a preview.

- Conceptgrow universal decision boundaries: every registered concept participates
  in the same activation/hysteresis rule, independently of dominant cost. Ordered
  phases and motor associations preserve hillside transitions in nodes/edges and
  JSONL telemetry. GOINGUP is a concept; ASCENDING is its associated motor intent.

### Learning V1 demonstrations

Open **Primitive Motor → Learning V1**, enter Minecraft teleoperation with **F5**,
then choose **Start Learning**. Learning enables the existing **Geospatial
graphs → Live** processor and records Andy's applied inputs and observed breaks
and placements. The F6 raw motor recorder has its own toggle. During Learning,
the held-motor buttons share the current teleop session. Manual direction, look,
and attack/use take priority when they use the same channels as a held motor.

For simultaneous hands-on control, choose **Pair iPad or phone** and open its
pairing link in Safari or another browser on the same private Wi-Fi. Keep
Minecraft focused on the Mac. Hold a motor button on the other device while
using the Mac mouse and keyboard. Releasing the button, leaving the page, or
losing the hold's heartbeat releases its input. **Disconnect touch panel**
revokes the link. **Stop & save**, ending teleop, or losing the BODY session
also closes the paired panel. The visualizer and demonstration history stay on
the Mac. Only the paired hold controls listen on the network while enabled.

Under **Demonstrations**, select an edit to inspect its pre-action graph and
scrub the associated motor ticks. A break links to the component containing
the removed block. A placement links to the clicked support face and records
the destination and any visible result feature. **Find demonstrated actions**
on a live world blob or linear edge searches across sessions by material, kind,
and axes spanned. [Learning journal format](bots/andy/long-term-memory/README.md)
