import { readFile } from 'node:fs/promises';
import path from 'node:path';

const base = 'fabric/andy-native-body/src/client/java/com/wavy/andynative';
const ref = (file, quote) => ({ file: `${base}/${file}.java`, quote });
const phase = (id, label, held, conditional, condition, evidence) => ({ id, label, held, conditional, condition, evidence });
const down = ref('motor/DownwardMiningMotor', 'observation.moveTowardCenter(), false,');
const up = ref('motor/UpwardMiningMotor', 'return new Decision(false, true, observation.hotbarSlot()');
const tower = ref('motor/TowerUpMotor', 'return new Decision(false, true, true,');
const rhythm = (quote) => ref('motor/TowerRhythmMotor', quote);
const release = (file, quote) => phase('release', 'Release controls', [], [],
  'Target reached, continuation signal cleared, or cancelled. Stop this motor’s key and mouse requests; hotbar selection is retained.', [ref(file, quote)]);

// Read-only phase explanations, checked against the source passages that define
// their order. This is deliberately not a Java interpreter or a timed simulation.
const sequences = {
  run: {
    flow: 'W + Sprint + Space together → release',
    phases: [
      phase('run', 'Sprint-jump forward', ['forward', 'sprint', 'jump'], [],
        'Hold forward, sprint, and jump together while the signal is held.',
        [ref('motor/RunMotor', 'true, false, false, false, true, true, false, false, false, -1, 0, 0'),
          ref('motor/RunMotor', 'return released ? MotorSnapshot.NEUTRAL : HELD;')]),
      phase('release', 'Release controls', [], [], 'Release the held input and return to neutral.',
        [ref('motor/RunMotor', 'released = true; return MotorSnapshot.NEUTRAL;')]),
    ],
  },
  digdown: {
    flow: 'Center & aim → hold attack → release',
    phases: [
      phase('align', 'Center & aim', [], ['forward', 'mouse', 'hotbar_slot'],
        'W only while centering is needed. Mouse aims downward and the tool slot may change in the same tick. LMB is still released.', [down]),
      phase('dig', 'Hold attack', [], ['attack', 'mouse', 'hotbar_slot'],
        'After alignment, attack stays latched; the adapter requests LMB only while permittedHit is true. W is released. Mouse/tool corrections may continue alongside attack.',
        [ref('motor/DownwardMiningMotor', 'false, true, observation.appropriateHotbarSlot(),'), ref('task/NativeDigDownTask', 'decision.attack() && permittedHit')]),
      release('task/NativeDigDownTask', 'bus.clearIntent(motorSource);'),
    ],
  },
  digside: {
    flow: 'Aim & approach → attack + advance → release',
    phases: [
      phase('align', 'Aim & approach', [], ['forward', 'mouse', 'hotbar_slot'],
        'Aim and select a tool; W depends on forwardReady. LMB remains released until readyToMine.',
        [ref('motor/SideMiningMotor', 'if (observation.readyToMine()) latched = true;')]),
      phase('dig', 'Attack + advance', ['attack'], ['forward', 'mouse', 'hotbar_slot'],
        'LMB stays latched after readiness. W can run simultaneously when forwardReady; re-aim for new tunnel obstructions.',
        [ref('motor/SideMiningMotor', 'return new Decision(observation.forwardReady(), latched,')]),
      release('task/NativeDigSideTask', 'state = "succeeded"; bus.clearIntent(source);'),
    ],
  },
  digup: {
    flow: 'Center & aim up → hold attack → release',
    phases: [
      phase('align', 'Center & aim up', [], ['forward', 'mouse', 'hotbar_slot'],
        'W centers the body while mouse/tool requests aim at the overhead block. Attack waits for alignment.',
        [ref('motor/UpwardMiningMotor', 'if (!latched && !observation.aligned())')]),
      phase('dig', 'Hold attack', ['attack'], ['mouse', 'hotbar_slot'],
        'After alignment, LMB stays held and W is released. Mouse and tool changes can continue concurrently.', [up]),
      release('task/NativeDigUpTask', 'state = "succeeded"; bus.release(MotorSource.AUTONOMOUS);'),
    ],
  },
  towerup: {
    flow: 'Center & aim down → Space + RMB together → release',
    phases: [
      phase('align', 'Center & aim down', [], ['forward', 'mouse'],
        'Center and look down before either jump or use is latched.',
        [ref('motor/TowerUpMotor', 'if (!latched && !observation.aligned())')]),
      phase('tower', 'Space + RMB together', ['jump', 'use'], ['mouse'],
        'Space and RMB are held simultaneously, not alternated. W is released; mouse correction can continue.', [tower]),
      release('motor/TowerUpMotor', 'released = true; return Decision.released();'),
    ],
  },
  adaptivetowerup: {
    flow: 'Align → Space → gap → RMB → gap ↺ Space; release on completion',
    repeat: { from: 'rest', to: 'jump', condition: 'Continue while below target and perception/alignment remain available. Rhythm durations are learned, not fixed here.' },
    phases: [
      phase('align', 'Align / pause', [], ['forward', 'mouse'],
        'Wait for fresh feedback and alignment. Losing either pauses and resets the pulse cycle.',
        [ref('motor/AdaptiveTowerUpFunction', 'if (!o.available() || o.feedback() == null || !o.aligned())')]),
      phase('jump', 'Space pulse', ['jump'], ['mouse'], 'Hold Space for the current jumpTicks; RMB is released.', [rhythm('tick < rhythm.jumpTicks() ? Phase.JUMP')]),
      phase('gap', 'Gap before use', [], ['mouse'], 'Release Space and RMB for delayTicks.', [rhythm('tick < rhythm.jumpTicks() + rhythm.delayTicks() ? Phase.BEFORE_USE')]),
      phase('use', 'RMB pulse', ['use'], ['mouse'], 'Hold RMB for useTicks; Space stays released.', [rhythm('tick < rhythm.jumpTicks() + rhythm.delayTicks() + rhythm.useTicks() ? Phase.USE')]),
      phase('rest', 'Gap before next jump', [], ['mouse'], 'Both keys are released for restTicks, then repeat from the Space pulse. Mouse correction may continue.', [rhythm('if (completed) tick = 0;')]),
      release('motor/AdaptiveTowerUpFunction', 'motor.release(); return stopped(completionDetail());'),
    ],
  },
  mineup: {
    flow: 'Observe / align → dig ⇄ tower → release; WAIT when unavailable or blocked',
    repeat: { from: 'tower', to: 'dig', condition: 'Return to dig when the next tower jump is blocked. With no reachable overhead target and two clear observations, switch from dig to tower.' },
    phases: [
      phase('observe', 'Observe / align', [], ['forward', 'mouse'],
        'Choose DIG, TOWER or WAIT from perception. W/mouse may align the column; keys are released if perception is unavailable.',
        [ref('control/TowerToDig', 'if (!p.available() || !p.centered())')]),
      phase('dig', 'Dig overhead', [], ['forward', 'attack', 'mouse', 'hotbar_slot'],
        'Use the dig-up child: align first, then latch LMB. Stay in DIG while overhead targets remain reachable. Space/RMB are released.',
        [ref('motor/MineUpFunction', 'return new Decision(d.forward(), d.attack(), false, false,')]),
      phase('tower', 'Tower upward', [], ['forward', 'jump', 'use', 'mouse', 'hotbar_slot'],
        'Release the dig child before entering tower-up. Align first, then Space and RMB together; LMB is released. Tool-slot selection belongs to the task adapter.',
        [ref('motor/MineUpFunction', 'return new Decision(d.forward(), false, d.jump(), d.use(),'), ref('motor/MineUpFunction', 'releaseChildren(); phase = choice.phase();')]),
      release('motor/MineUpFunction', 'complete = true; releaseChildren(); return stopped(true, completionDetail());'),
    ],
  },
  align: {
    flow: 'Mouse + conditional W → release when centered',
    phases: [
      phase('align', 'Center body', [], ['forward', 'mouse'],
        'Mouse turns toward the column center; W is requested only while moveTowardCenter is true. These can occur together.',
        [ref('motor/AlignFunction', 'new Decision(o.moveTowardCenter(), o.mouseDx(), o.mouseDy(), false)')]),
      release('motor/AlignFunction', 'return complete ? new Decision(false, 0, 0, true)'),
    ],
  },
  bridge: {
    flow: 'Sneak + center → equip / aim → S + conditional RMB ↺ next cell → release',
    repeat: { from: 'bridge', to: 'equip', condition: 'For each next support cell, equip only if support is missing; otherwise continue backward over existing support.' },
    phases: [
      phase('center', 'Sneak + center', ['sneak'], ['forward', 'mouse'],
        'Hold Shift while centering the takeoff position. W/mouse can help center; S and RMB are released.',
        [ref('task/NativeBridgeTask', 'new MotorSnapshot(a.moveTowardCenter(),false,false,false,false,false,true,')]),
      phase('equip', 'Equip / aim', ['sneak'], ['hotbar_slot', 'mouse'],
        'For missing support, prepare a placement item. During inventory waiting, only Shift is requested. Mouse aims before backward/use readiness.',
        [ref('task/NativeBridgeTask', 'ready==NativeInventoryAutomation.Outcome.WAITING'), ref('task/NativeBridgeTask', 'boolean ready=Math.abs(yawError)<2.5')]),
      phase('bridge', 'Back up + place', ['sneak'], ['backward', 'use', 'mouse', 'hotbar_slot'],
        'S runs once heading/crouch are ready. RMB may overlap, but only for missing support with a valid placement ray. Shift remains held.',
        [ref('task/NativeBridgeTask', 'decision.use() && ready && !exists && validRay')]),
      release('task/NativeBridgeTask', 'inventory.reset(); bus.clearIntent(source);'),
    ],
  },
};

export async function readPrimitiveSequence(rootDir, id) {
  const definition = sequences[id];
  if (!definition) return { available: false, error: 'No verified phase sequence for this primitive.' };
  const sources = new Map();
  try {
    const phases = [];
    for (const step of definition.phases) {
      const evidence = [];
      for (const reference of step.evidence) {
        if (!sources.has(reference.file)) sources.set(reference.file, await readFile(path.join(rootDir, reference.file), 'utf8'));
        const source = sources.get(reference.file);
        const pattern = reference.quote.trim().split(/\s+/).map(token => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
        const match = new RegExp(pattern).exec(source);
        if (!match) throw new Error(`Phase source changed: ${reference.file} (${step.id})`);
        evidence.push({ ...reference, line: source.slice(0, match.index).split('\n').length });
      }
      phases.push({ ...step, evidence });
    }
    return { available: true, kind: 'source-phase-preview', flow: definition.flow, repeat: definition.repeat || null,
      phases, sources: [...sources].map(([file, source]) => ({ file, source })) };
  } catch (error) { return { available: false, error: error.message, phases: [] }; }
}
