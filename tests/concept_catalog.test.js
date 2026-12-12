import { observationalConcepts } from '../src/native/observational_concepts.js';
import { CONCEPTS } from '../src/native/concept_activation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildConceptCatalog, routeConceptDefinitions } from '../tools/graphml-visualizer/concept_catalog.js';

const root = process.cwd();
const base = 'fabric/andy-native-body/src/client/java/com/wavy/andynative/';
const catalog = await buildConceptCatalog(root);

test('catalog includes every registered route and observation concept with valid wire endpoints', async () => {
  const model = await readFile(`${base}conceptgrow/ConceptModel.java`, 'utf8');
  const observer = await readFile('src/native/concept_activation.js', 'utf8');
  const routes = (await routeConceptDefinitions(root)).map(d=>`route:${d.name}`);
  assert.equal(routes.length,14);
  const observed = observationalConcepts.map(d=>`${d.group==='internal'?'internal':'observe'}:${d.id}`);
  const ids = new Set(catalog.nodes.map(n=>n.id));
  assert.equal(ids.size,catalog.nodes.length);
  for(const id of [...routes,...observed]) assert.ok(ids.has(id),id);
  for(const wire of catalog.edges) {assert.ok(ids.has(wire.source),wire.source);assert.ok(ids.has(wire.target),wire.target);assert.ok(wire.reason);assert.ok(wire.sources.length);}
  assert.ok(catalog.nodes.every(n=>n.sources.length));
});

test('motor wires match declared associations and held inputs; observer values do not invent dispatch', async () => {
  const model = await readFile(`${base}conceptgrow/ConceptModel.java`, 'utf8');
  const declared = (await routeConceptDefinitions(root)).filter(d=>d.associated).map(d=>`${d.name}->${d.associated}`);
  assert.deepEqual([...declared].sort(),['BRIDGE->BRIDGE','DIGDOWN->DIG_DOWN','DIGSIDE->DIG_SIDE','GOINGUP->ASCENDING']);
  const wired = catalog.edges.filter(e=>e.kind==='association').map(e=>`${e.source.slice(6)}->${e.target.slice(6)}`);
  assert.deepEqual(wired,declared);
  const associations = await readFile(`${base}conceptgrow/MotorAssociations.java`, 'utf8');
  for(const [,skill,keys] of associations.matchAll(/GrowEdge\.Skill\.([A-Z_]+),List\.of\(([^)]+)\)/g)) for(const key of keys.match(/[A-Z]+/g)) {
    assert.ok(catalog.edges.some(e=>e.source===`motor:${skill}`&&e.target===`input:${key}`));
  }
  assert.ok(!catalog.edges.some(e=>e.source.startsWith('observe:')&&e.target.startsWith('motor:')));
});

test('raw motor availability remains separate from concept execution support and empty functions', () => {
  const motor = name=>catalog.nodes.find(n=>n.id===`motor:${name}`);
  assert.equal(motor('DIG_UP').status,'unwired');
  assert.ok(catalog.edges.some(e=>e.source==='motor:DIG_UP'&&e.target==='input:ATTACK'));
  assert.ok(!catalog.edges.some(e=>e.source==='policy:execute'&&e.target==='motor:DIG_UP'));
  for(const name of ['DIG_STAIR_DOWN','DIG_STAIR_UP','SWIM','PLACE']) assert.equal(motor(name).status,'unwired');
  assert.equal(motor('RETURN_TO_SURFACE').status,'stub');
  assert.equal(motor('IS_ALIGNED').status,'check');
  assert.ok(!catalog.edges.some(e=>['motor:RETURN_TO_SURFACE','motor:IS_ALIGNED'].includes(e.source)));
});


test('lava scenarios expose one action gate and their excitation and suppression relations', () => {
  const names=['SURFACEPOOL','BURIEDPOOL','OPEN','WALL','FLOWDANGER','ISOLATED'];
  for(const name of names) assert.ok(catalog.nodes.some(n=>n.id===`observe:${name}`));
  const actionEdges=catalog.edges.filter(e=>names.some(n=>e.source===`observe:${n}`)&&e.target.startsWith('policy:'));
  assert.equal(actionEdges.length,1);
  assert.equal(actionEdges[0].source,'observe:FLOWDANGER');
  assert.equal(actionEdges[0].target,'policy:portal-containment');
  assert.ok(catalog.edges.some(e=>e.source==='observe:ISOLATED'&&e.target==='observe:FLOWDANGER'&&e.kind==='evidence'));
  assert.ok(catalog.edges.some(e=>e.source==='observe:SURFACEPOOL'&&e.target==='observe:BURIEDPOOL'&&e.kind==='inhibition'));
});

test('OFF exploration documents instruction priority, same-body vision turning, improvement, and random walking',()=>{
  for(const id of ['instruction','scan','follow','random'])assert.ok(catalog.nodes.some(n=>n.id===`policy:explore-${id}`));
  const edges=catalog.edges;
  assert.ok(edges.some(e=>e.source==='policy:explore-instruction'&&e.target==='policy:explore-scan'&&e.kind==='inhibition'));
  assert.ok(edges.some(e=>e.source==='policy:explore-scan'&&e.target==='policy:explore-follow'&&e.reason.includes('0.03')));
  assert.ok(edges.some(e=>e.source==='policy:explore-scan'&&e.target==='policy:explore-random'));
  assert.ok(edges.some(e=>e.source==='policy:explore-scan'&&e.target==='input:LOOK'));
});
