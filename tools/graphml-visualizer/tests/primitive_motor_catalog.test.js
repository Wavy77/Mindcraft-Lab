import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { cp, mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { buildPrimitiveMotorCatalog, motorControls, readSnapshotWiring } from '../primitive_motor_catalog.js';
import { readPrimitiveSequence } from '../primitive_motor_sequences.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));

test('digdown wiring comes from the real adapter, including its attack guard', async () => {
  const catalog = await buildPrimitiveMotorCatalog(root);
  const controls = motorControls(catalog);
  assert.deepEqual(controls.filter(motor => motor.task).map(motor => motor.id),
    ['adaptivetowerup', 'align', 'bridge', 'digdown', 'digside', 'digup', 'mineup', 'towerup']);
  assert.deepEqual(controls.find(motor => motor.id === 'run'), { id: 'run', label: 'Run', held: 'run' });
  assert.deepEqual(catalog.motors.find(motor => motor.id === 'run').outputs.filter(output => output.connected).map(output => output.name),
    ['forward', 'jump', 'sprint']);
  assert.ok(catalog.motors.some(motor => motor.id === 'sprintjump' && !motor.control));
  const down = catalog.motors.find(motor => motor.id === 'digdown');
  assert.deepEqual(down.outputs.filter(output => output.connected).map(output => output.name),
    ['forward', 'attack', 'hotbar_slot', 'mouse_dx', 'mouse_dy']);
  assert.equal(down.outputs.find(output => output.name === 'attack').expressions[0].expression, 'decision.attack() && permittedHit');
  assert.match(down.implementation, /attackLatched = true/);
  const tower = catalog.motors.find(motor => motor.id === 'towerup');
  assert.equal(tower.outputs.find(output => output.name === 'jump').connected, true);
  assert.equal(tower.outputs.find(output => output.name === 'attack').connected, false);
  const bridge = catalog.motors.find(motor => motor.id === 'bridge');
  assert.equal(bridge.outputs.find(output => output.name === 'sneak').connected, true);
  assert.ok(bridge.calls.length > 1);
});

test('source parser handles nested calls, comments and multiple output paths without evaluating code', () => {
  const record = 'public record MotorSnapshot(boolean forward, boolean attack, int hotbarSlot, double mouseDx) {}';
  const source = '// new MotorSnapshot(true, true, 8, 9)\n'
    + 'String ignored = "new MotorSnapshot(true, true, 0, 1)";\n'
    + 'new MotorSnapshot(false, /* guard */ d.attack() && safe(a, b), choose(1, 2), aim(dx, dy));\n'
    + 'new MotorSnapshot(allowed(), false, -1, 0.0);';
  const wiring = readSnapshotWiring(record, source);
  assert.equal(wiring.calls.length, 2);
  assert.equal(wiring.calls[0].line, 3);
  assert.equal(wiring.outputs[1].expressions[0].expression, '/* guard */ d.attack() && safe(a, b)');
  assert.equal(wiring.outputs[0].connected, true);
  assert.equal(wiring.outputs[2].expressions[0].expression, 'choose(1, 2)');
  assert.equal(readSnapshotWiring(record, 'new MotorSnapshot(false, false, -1, 0.0);').outputs.some(o => o.connected), false);
});

test('parser surfaces changed constructor shape instead of showing guessed connections', () => {
  const record = 'record MotorSnapshot(boolean forward, boolean attack) {}';
  assert.throws(() => readSnapshotWiring(record, 'new MotorSnapshot(true);'), /no longer matches/);
  assert.throws(() => readSnapshotWiring(record, 'new MotorSnapshot(true, false'), /Unclosed/);
  assert.throws(() => readSnapshotWiring(record, 'MotorSnapshot.NEUTRAL'), /No direct/);
});

test('all primitive phases have current source evidence and only use connected outputs', async () => {
  const catalog = await buildPrimitiveMotorCatalog(root);
  for (const motor of catalog.motors.filter(motor => motor.available)) {
    const sequence = motor.sequence;
    assert.equal(sequence.available, true, `${motor.id}: ${sequence.error}`);
    assert.equal(sequence.kind, 'source-phase-preview');
    assert.equal(sequence.phases.at(-1).id, 'release');
    const ids = sequence.phases.map(step => step.id);
    assert.equal(new Set(ids).size, ids.length);
    const outputs = new Set(motor.outputs.filter(output => output.connected)
      .map(output => output.name.startsWith('mouse_') ? 'mouse' : output.name));
    for (const step of sequence.phases) {
      assert.ok(step.condition && step.evidence.length > 0);
      assert.ok(step.evidence.every(reference => reference.line > 0));
      assert.ok(step.held.every(key => !step.conditional.includes(key)));
      assert.ok([...step.held, ...step.conditional].every(key => outputs.has(key)), `${motor.id}:${step.id}`);
    }
    if (sequence.repeat) {
      assert.ok(ids.includes(sequence.repeat.from));
      assert.ok(ids.includes(sequence.repeat.to));
    }
  }
});

test('digdown waits to attack, tower holds keys together, adaptive tower alternates them', async () => {
  const down = await readPrimitiveSequence(root, 'digdown');
  assert.deepEqual(down.phases.map(step => step.id), ['align', 'dig', 'release']);
  assert.ok(!down.phases[0].conditional.includes('attack'));
  assert.ok(!down.phases[1].conditional.includes('forward'));
  assert.ok(down.phases[1].conditional.includes('attack'));
  assert.match(down.phases[1].condition, /permittedHit/);
  assert.deepEqual(down.phases.at(-1).held, []);
  const tower = await readPrimitiveSequence(root, 'towerup');
  assert.deepEqual(tower.phases[1].held, ['jump', 'use']);
  const adaptive = await readPrimitiveSequence(root, 'adaptivetowerup');
  assert.deepEqual(adaptive.phases.map(step => step.id), ['align', 'jump', 'gap', 'use', 'rest', 'release']);
  assert.deepEqual(adaptive.phases[1].held, ['jump']);
  assert.deepEqual(adaptive.phases[2].held, []);
  assert.deepEqual(adaptive.phases[3].held, ['use']);
  assert.equal(adaptive.repeat.to, 'jump');
  const mine = await readPrimitiveSequence(root, 'mineup');
  assert.match(mine.flow, /WAIT/);
  assert.match(mine.repeat.condition, /two clear observations/);
});

test('a changed phase source fails closed without inventing an order', async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), 'motor-phases-'));
  const relative = 'fabric/andy-native-body/src/client/java/com/wavy/andynative';
  try {
    for (const file of ['motor/DownwardMiningMotor.java', 'task/NativeDigDownTask.java']) {
      const target = path.join(temporary, relative, file);
      await mkdir(path.dirname(target), { recursive: true });
      let source = await readFile(path.join(root, relative, file), 'utf8');
      if (file.startsWith('motor/')) source = source.replace('false, true, observation.appropriateHotbarSlot(),', 'true, false, observation.appropriateHotbarSlot(),');
      await writeFile(target, source);
    }
    const result = await readPrimitiveSequence(temporary, 'digdown');
    assert.equal(result.available, false);
    assert.match(result.error, /Phase source changed/);
    assert.deepEqual(result.phases, []);
  } finally { await rm(temporary, { recursive: true, force: true }); }
});


test('source additions, edits and deletions change the inventory and revision', async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'motor-inventory-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const java = 'fabric/andy-native-body/src/client/java/com/wavy/andynative';
  await mkdir(path.join(temp, java, 'control'), { recursive: true });
  await mkdir(path.join(temp, 'src/native'), { recursive: true });
  await Promise.all([
    ...['motor', 'task'].map(dir => cp(path.join(root, java, dir), path.join(temp, java, dir), { recursive: true })),
    ...['BodyRuntime.java', 'control/MotorSnapshot.java', 'control/HeldMotorAction.java']
      .map(file => cp(path.join(root, java, file), path.join(temp, java, file))),
    cp(path.join(root, 'src/native/command_router.js'), path.join(temp, 'src/native/command_router.js')),
  ]);
  const initial = await buildPrimitiveMotorCatalog(temp);
  const newFile = path.join(temp, java, 'motor/SidestepMotor.java');
  await writeFile(newFile, [
    'public final class SidestepMotor {',
    '  MotorSnapshot tick() { return new MotorSnapshot(false, false, true, false, false, false, false, false, false, -1, 0, 0); }',
    '}',
  ].join('\n'));
  const added = await buildPrimitiveMotorCatalog(temp);
  assert.notEqual(added.revision, initial.revision);
  assert.equal(added.motors.find(motor => motor.id === 'sidestep').outputs.find(output => output.name === 'left').connected, true);
  await writeFile(newFile, (await readFile(newFile, 'utf8')).replace('false, false, true, false', 'false, false, false, true'));
  const changed = await buildPrimitiveMotorCatalog(temp);
  assert.notEqual(changed.revision, added.revision);
  assert.equal(changed.motors.find(motor => motor.id === 'sidestep').outputs.find(output => output.name === 'right').connected, true);
  await rm(path.join(temp, java, 'motor/RunMotor.java'));
  await rm(newFile);
  const deleted = await buildPrimitiveMotorCatalog(temp);
  assert.notEqual(deleted.revision, changed.revision);
  assert.ok(!deleted.motors.some(motor => motor.id === 'run' || motor.id === 'sidestep'));
  assert.ok(!motorControls(deleted).some(motor => motor.id === 'run'));
});
