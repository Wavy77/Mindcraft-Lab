import assert from 'node:assert/strict';
import test from 'node:test';
import { executeNeeds, planNeeds } from '../../src/native/chain_needs.js';

const item = (key, count = 1) => ({ key, count });
const spend = (key, count = 1) => ({ key, count, consume: true });
const producer = (id, requirements, effects, cost = 1) => ({
    id, commands: ['!fixture({{count}})'], need: { requirements, effects, cost },
});
const stateWith = inventory_counts => ({ inventory_counts });
const stock = { goals: [item('pick'), item('furnace')] };
const recipes = [
    producer('mine', [], [item('cobblestone')]),
    producer('pick', [spend('cobblestone', 3)], [item('pick')]),
    producer('furnace', [spend('cobblestone', 8)], [item('furnace')]),
];
const planIDs = plan => plan.steps.map(({ node, batches }) => [node.id, batches]);

async function execute(definition, nodes, state, apply, calls = []) {
    return executeNeeds({
        nodes, definition: () => definition, readState: async () => structuredClone(state), log: () => {},
        dispatch: async (node, count) => { calls.push(node.id); await apply(node.id, count); },
    });
}

test('P expands all dependencies from empty inventory and skips producers for intermediate and final items', () => {
    assert.deepEqual(planIDs(planNeeds(stock, recipes, stateWith({}))),
        [['mine', 3], ['pick', 1], ['mine', 8], ['furnace', 1]]);
    assert.deepEqual(planIDs(planNeeds(stock, recipes, stateWith({ pick: 1, cobblestone: 8 }))), [['furnace', 1]]);
    assert.deepEqual(planIDs(planNeeds(stock, recipes, stateWith({ pick: 1, furnace: 1 }))), []);
});

test('P plans only a shared consumable deficit and tracks owned, forecast, consumed and reserved counts', () => {
    const plan = planNeeds(stock, recipes, stateWith({ cobblestone: 8 }));
    assert.deepEqual(planIDs(plan), [['pick', 1], ['mine', 3], ['furnace', 1]]);
    assert.deepEqual(plan.owned, { cobblestone: 8 });
    assert.deepEqual(plan.planned_consumption, { cobblestone: 11 });
    assert.deepEqual(plan.expected, { pick: 1, cobblestone: 3, furnace: 1 });
    assert.deepEqual(plan.reserved, { pick: 1, furnace: 1 });
});

test('P reuses one station and preserves independent outputs of a multi-output node', () => {
    const nodes = [
        producer('table', [], [item('table')]),
        producer('left', [item('table')], [item('left')]),
        producer('right', [item('table')], [item('right'), item('residue')]),
    ];
    const definition = { goals: [item('left'), item('right'), item('residue')] };
    assert.deepEqual(planIDs(planNeeds(definition, nodes, stateWith({ right: 1 }))),
        [['table', 1], ['left', 1], ['right', 1]]);
});

test('a reusable tool can also satisfy a goal that keeps it in inventory', () => {
    const nodes = [producer('pick', [], [item('pick')]), producer('mine', [item('pick')], [item('ore')])];
    const definition = { goals: [item('pick'), item('ore')] };
    assert.deepEqual(planIDs(planNeeds(definition, nodes, stateWith({ pick: 1 }))), [['mine', 1]]);
    assert.deepEqual(planIDs(planNeeds(definition, nodes, stateWith({}))), [['pick', 1], ['mine', 1]]);
});

test('S prunes unexpected acquisitions and verifies each outcome before downstream dispatch', async () => {
    const state = stateWith({ cobblestone: 3 });
    const calls = [];
    await execute(stock, recipes, state, id => {
        assert.equal(id, 'pick');
        Object.assign(state.inventory_counts, { cobblestone: 0, pick: 1, furnace: 1 });
    }, calls);
    assert.deepEqual(calls, ['pick']);

    delete state.inventory_counts.pick;
    delete state.inventory_counts.furnace;
    state.inventory_counts.cobblestone = 3;
    calls.length = 0;
    await assert.rejects(execute(stock, recipes, state, id => {
        if (id === 'pick') throw new Error('recipe failed');
    }, calls), /Unsatisfied need pick/);
    assert.deepEqual(calls, ['pick']);
});

test('S rejects reported success with missing effects and tries a bounded alternative', async () => {
    const nodes = [producer('direct', [], [item('iron')]), producer('trade', [], [item('iron')], 2)];
    const state = stateWith({});
    const calls = [];
    await execute({ goals: [item('iron')] }, nodes, state, id => {
        if (id === 'trade') state.inventory_counts.iron = 1;
    }, calls);
    assert.deepEqual(calls, ['direct', 'trade']);
});

test('S retries a timed-out snapshot and confirms a delayed effect without replaying the action', async () => {
    const events = [];
    const node = producer('gather', [], [item('log', 4)]);
    let reads = 0;
    let dispatches = 0;
    await executeNeeds({
        nodes: [node], definition: () => ({ goals: [item('log', 4)] }),
        readState: async () => {
            reads++;
            if (reads === 2) throw Object.assign(new Error('missing response'), { code: 'NATIVE_COMMAND_TIMEOUT' });
            return stateWith(reads >= 4 ? { log: 4 } : {});
        },
        dispatch: async () => { dispatches++; },
        log: (tag, data) => { if (tag === 'NEED_RETRY') events.push(data.operation); },
    });
    assert.equal(dispatches, 1);
    assert.deepEqual(events, ['state request', 'recheck effects']);
});

test('S replans a stale table placement through workspace preparation and retries it once', async () => {
    const prepare = producer('prepare', [], [item('@workspace')]);
    const place = producer('place', [item('@workspace'), spend('table')], [item('@placed')]);
    place.need.retry_on = ['PREPARED_CRAFTING_WORKSPACE_CHANGED'];
    const definition = { goals: [item('@placed')], observations: {
        '@workspace': { path: 'workspace', equals: true }, '@placed': { path: 'placed', equals: true },
    } };
    const state = { ...stateWith({ table: 1 }), workspace: true, placed: false };
    const calls = [];
    const fail = () => {
        state.workspace = false;
        throw Object.assign(new Error('workspace changed'), { code: 'PREPARED_CRAFTING_WORKSPACE_CHANGED' });
    };
    await execute(definition, [prepare, place], state, id => {
        if (id === 'prepare') state.workspace = true;
        else if (calls.length === 1) fail();
        else { state.inventory_counts.table = 0; state.placed = true; }
    }, calls);
    assert.deepEqual(calls, ['place', 'prepare', 'place']);

    Object.assign(state, { workspace: true, placed: false, inventory_counts: { table: 1 } });
    calls.length = 0;
    await assert.rejects(execute(definition, [prepare, place], state, id => {
        if (id === 'prepare') state.workspace = true;
        else fail();
    }, calls), /Unsatisfied need @placed/);
    assert.deepEqual(calls, ['place', 'prepare', 'place']);
});

test('S verifies all outputs of a procedure before using its forecast', async () => {
    const nodes = [
        producer('split', [], [item('primary'), item('secondary')]),
        producer('final', [spend('secondary')], [item('final')]),
    ];
    const state = stateWith({});
    const calls = [];
    await assert.rejects(execute({ goals: [item('primary'), item('final')] }, nodes, state, () => {
        state.inventory_counts.primary = 1;
    }, calls), /Unsatisfied need/);
    assert.deepEqual(calls, ['split']);
});

test('P detects cycles and makes a fresh reservation when an alternative wins', () => {
    const cyclic = [
        producer('a', [spend('b'), spend('fuel')], [item('a')]),
        producer('b', [item('a')], [item('b')]),
    ];
    const state = stateWith({ fuel: 1 });
    const definition = { goals: [item('a'), item('fuel')] };
    assert.throws(() => planNeeds(definition, cyclic, state), /cyclic/);
    const alternative = producer('alternative', [], [item('a')], 2);
    const plan = planNeeds(definition, [...cyclic, alternative], state);
    assert.deepEqual(planIDs(plan), [['alternative', 1]]);
    assert.deepEqual(plan.planned_consumption, {});
});

test('S reactivates a prerequisite lost between actions', async () => {
    const state = stateWith({ table: 1 });
    const calls = [];
    const nodes = [
        producer('table', [], [item('table')]),
        producer('first', [item('table')], [item('first')]),
        producer('second', [item('first'), item('table')], [item('second')]),
    ];
    await execute({ goals: [item('second')] }, nodes, state, id => {
        if (id === 'first') delete state.inventory_counts.table;
        state.inventory_counts[id] = 1;
    }, calls);
    assert.deepEqual(calls, ['first', 'table', 'second']);
});

test('unknown world evidence, wrong tool tier and worn tools never make mining ready', () => {
    const definition = { goals: [item('iron')], observations: {
        '@tool': { items: ['stone_pickaxe', 'iron_pickaxe'], min_durability: 3 },
        '@reach': { path: 'target.in_reach', equals: true },
    } };
    const nodes = [producer('mine', [item('@tool'), item('@reach')], [item('iron')])];
    for (const held of [
        { item: 'wooden_pickaxe', damage: 0, max_damage: 59 },
        { item: 'stone_pickaxe', damage: 130, max_damage: 131 },
        { item: 'stone_pickaxe' },
    ]) assert.throws(() => planNeeds(definition, nodes, { target: { in_reach: true }, inventory: [{ ...held, count: 1 }] }), /@tool/);
    const inventory = [{ item: 'stone_pickaxe', damage: 10, max_damage: 131, count: 1 }];
    assert.throws(() => planNeeds(definition, nodes, { inventory }), /@reach/);
    assert.deepEqual(planIDs(planNeeds(definition, nodes, { inventory, target: { in_reach: true } })), [['mine', 1]]);
});
