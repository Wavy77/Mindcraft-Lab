import test from 'node:test';
import assert from 'node:assert/strict';
import { ConceptMonitorModel, conceptTrend } from '../public/concept-monitor-model.js';

const catalog = { nodes: [
  { id: 'route:EDGE', label: 'EDGE', kind: 'route' },
  { id: 'internal:OFF', concept_id: 'OFF', label: 'OFF', kind: 'internal' },
  { id: 'observe:TREE', concept_id: 'TREE', label: 'TREE', kind: 'observe' },
  { id: 'observe:LOG', concept_id: 'LOG', label: 'LOG', kind: 'observe' },
  { id: 'motor:RUN', label: 'Run', kind: 'motor' },
], edges: [] };
const frame = (now, values = { TREE: 0.3, LOG: 0.6, OFF: 0 }) => ({
  available: true, published_at_ms: now, player_uuid: 'andy', dimension: 'overworld',
  values, concept_observations: Object.fromEntries(Object.keys(values).map(name => [name, { valid: true, observation_at_ms: now, coverage: 0.8 }])),
  assessments: { TREE: { reason: 'Visible tree', target: { block: 'oak_log', x: 1, y: 65, z: 3 }, evidence_ids: ['eye:7'] } },
});
const row = (model, id = 'observe:TREE') => model.rows.find(value => value.id === id);

test('fresh zero is a measurement, missing and stale readings are not zero', () => {
  const model = new ConceptMonitorModel(catalog);
  model.update(frame(10000), 10000);
  assert.equal(row(model, 'internal:OFF').value, 0);
  assert.equal(row(model, 'internal:OFF').status, 'Fresh');
  model.update(frame(10000), 11600);
  assert.equal(row(model).value, null);
  assert.equal(row(model).status, 'Stale');
  model.update(null, 11700);
  assert.equal(row(model).status, 'Unavailable');
  assert.equal(row(model).value, null);
  assert.ok(!model.rows.some(value => value.kind === 'motor'));
});

test('each observation and publication must be fresh; route previews stay unmeasured', () => {
  const model = new ConceptMonitorModel(catalog);
  const snapshot = frame(10000, { TREE: 0.8, LOG: 2, OFF: 0.4, EDGE: 1 });
  snapshot.concept_observations.TREE.observation_at_ms = 8000;
  snapshot.concept_observations.OFF.valid = false;
  model.update(snapshot, 10000);
  assert.equal(row(model).status, 'Stale');
  assert.equal(row(model, 'observe:LOG').value, null);
  assert.equal(row(model, 'internal:OFF').value, null);
  assert.equal(row(model, 'route:EDGE').value, null);
  assert.equal(row(model, 'route:EDGE').status, 'Not measured');
  const future = frame(20000);
  model.update(future, 10000);
  assert.ok(model.rows.every(value => !value.available));
});

test('history deduplicates observation timestamps, breaks on gaps and recovers honestly', () => {
  const model = new ConceptMonitorModel(catalog);
  model.update(frame(10000), 10000);
  model.update(frame(10000), 10500);
  assert.equal(row(model).history.length, 1);
  model.update(frame(11000, { TREE: 0.7 }), 11000);
  assert.equal(row(model).trend, 'rising');
  model.update(null, 11500);
  assert.equal(row(model).history.at(-1).value, null);
  assert.equal(row(model).trend, 'unknown');
  model.update(frame(12000, { TREE: 0.5 }), 12000);
  assert.equal(row(model).trend, 'unknown');
  model.update(frame(12500, { TREE: 0.4 }), 12500);
  assert.equal(row(model).trend, 'falling');
  assert.equal(conceptTrend([{ value: 0.4 }, { value: 0.401 }]), 'steady');
});

test('history is bounded and resets between contexts or a publisher clock reset', () => {
  const model = new ConceptMonitorModel(catalog, { maxSamples: 4, windowMs: 2000 });
  for (let now = 10000; now <= 13000; now += 500) model.update(frame(now), now);
  assert.equal(row(model).history.length, 4);
  assert.ok(row(model).history.every(sample => sample.at >= 11000));
  const nether = { ...frame(13500), dimension: 'the_nether' };
  model.update(nether, 13500);
  assert.equal(row(model).history.length, 1);
  model.update({ ...frame(14000), dimension: 'the_nether' }, 14000);
  model.update({ ...frame(13600), dimension: 'the_nether' }, 14000);
  assert.equal(row(model).history.length, 1);
  model.update(null, 17000);
  assert.ok(row(model).history.every(sample => sample.value === null));
});

test('stable groups, highest-activation ordering, search and fresh-only filtering', () => {
  const model = new ConceptMonitorModel(catalog);
  model.update(frame(10000), 10000);
  assert.deepEqual(model.visibleRows().map(value => value.id), ['observe:TREE', 'observe:LOG', 'internal:OFF', 'route:EDGE']);
  assert.deepEqual(model.visibleRows({ sort: 'activation' }).map(value => value.id), ['observe:LOG', 'observe:TREE', 'internal:OFF', 'route:EDGE']);
  assert.equal(model.visibleRows({ query: 'oak_log' })[0].id, 'observe:TREE');
  assert.equal(model.visibleRows({ query: 'VISIBLE TREE' })[0].id, 'observe:TREE');
  assert.equal(model.visibleRows({ group: 'internal' }).length, 1);
  assert.equal(model.visibleRows({ freshOnly: true }).length, 3);
  const source = frame(10500, { TREE: 0.9, LOG: 0.1, OFF: 0.4 });
  const unchanged = structuredClone(source);
  model.update(source, 10500);
  assert.deepEqual(model.visibleRows({ group: 'observe' }).map(value => value.id), ['observe:TREE', 'observe:LOG']);
  assert.deepEqual(source, unchanged);
  model.update(null, 12000);
  assert.deepEqual(model.visibleRows({ freshOnly: true }), []);
});

test('native exact-ID concepts appear dynamically and muted is distinct from measured zero',()=>{
 const model=new ConceptMonitorModel(catalog);const snapshot=frame(10000,{LOG:0,BLOCK_ABCD:1});
 snapshot.primitive_attention={capacity:8};snapshot.catalog=[{id:'BLOCK_ABCD',primitive:true,label:'example:unlabelled',block_id:'example:unlabelled'}];
 snapshot.concept_observations.LOG={valid:false,state:'muted',coverage:1,observation_at_ms:10000,weights:{existence:0,closeness:0,quantity:0}};
 model.update(snapshot,10000);assert.equal(row(model,'observe:LOG').status,'Muted');assert.equal(row(model,'observe:LOG').value,null);
 assert.equal(row(model,'observe:BLOCK_ABCD').label,'example:unlabelled');assert.equal(row(model,'observe:BLOCK_ABCD').value,1);
 snapshot.catalog=[];model.update(snapshot,10000);assert.equal(row(model,'observe:BLOCK_ABCD'),undefined);
});

test('the monitor keeps one measured CLOSE row across route and legacy learned aliases', () => {
  const model = new ConceptMonitorModel({ nodes: [
    { id: 'route:CLOSE', label: 'CLOSE', kind: 'route' },
    { id: 'internal:CLOSE', concept_id: 'CLOSE', label: 'CLOSE', kind: 'internal' },
  ] });
  const snapshot = frame(10000, { CLOSE: .9, REL_CLOSE: .5 });
  snapshot.catalog = [{ id: 'REL_CLOSE', label: 'Close', learned: true }];
  const rows = model.update(snapshot, 10000);
  assert.deepEqual(rows.map(row => [row.id, row.value]), [['internal:CLOSE', .9]]);
});
