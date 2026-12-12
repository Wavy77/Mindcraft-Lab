import { setTimeout as delay } from 'node:timers/promises';
import { countsFromState, familyMatches } from './chain_preflight.js';

const MAX_EXPANSIONS = 1024;
const MAX_DISPATCHES = 128;
const RECHECK_DELAY_MS = 120;
const itemKey = key => key.replace(/^minecraft:/, '');
const matches = (need, item) => itemKey(need) === itemKey(item) || familyMatches(need, itemKey(item));
const validQuantity = value => Number.isSafeInteger(value) && value > 0;

function quantity(resource, field) {
    const count = resource[field] ?? 1;
    if (typeof resource.key !== 'string' || !resource.key || !validQuantity(count)) {
        throw new Error('Invalid need resource or quantity');
    }
    return count;
}

export function validateNeedEntry(entry, nodes) {
    const definition = entry.need_execution;
    if (!definition) return;
    if (!Array.isArray(definition.goals) || (!definition.goals.length && !definition.starter)) {
        throw new Error(`${entry.id}: need execution requires a goals array`);
    }
    definition.goals.forEach(goal => quantity(goal, 'count'));
    for (const observation of Object.values(definition.observations ?? {})) {
        if (observation.items) {
            if (!Array.isArray(observation.items) || !observation.items.every(item => typeof item === 'string')
                || !validQuantity(observation.min_durability ?? 1)) throw new Error(`${entry.id}: invalid tool observation`);
        } else if (typeof observation.path !== 'string' || !Object.hasOwn(observation, 'equals') || observation.equals === undefined) {
            throw new Error(`${entry.id}: an observation requires a path and expected value`);
        }
    }
    for (const node of nodes.filter(node => node.need)) {
        const { effects, requirements = [], cost = 1, max_batch = 1 } = node.need;
        if (!Array.isArray(effects) || !effects.length || new Set(effects.map(effect => effect.key)).size !== effects.length
            || !Number.isFinite(cost) || cost < 0 || !validQuantity(max_batch)) {
            throw new Error(`${entry.id}/${node.id}: invalid need effects, cost or batch size`);
        }
        [...requirements, ...effects].forEach(resource => quantity(resource, 'count'));
    }
}

function countStock(stock, key) {
    return [...stock].reduce((total, [item, count]) => total + (matches(key, item) ? count : 0), 0);
}

function take(stock, key, count) {
    for (const [item, available] of stock) {
        if (!matches(key, item)) continue;
        const used = Math.min(count, available);
        stock.set(item, available - used);
        count -= used;
        if (!count) break;
    }
    return count;
}

function observed(state, definition) {
    const stock = countsFromState(state);
    for (const [key, observation] of Object.entries(definition.observations ?? {})) {
        if (observation.items) {
            const usable = (state.inventory ?? []).some(stack =>
                observation.items.some(item => itemKey(item) === itemKey(String(stack.item)))
                && stack.count > 0 && Number.isFinite(stack.max_damage) && Number.isFinite(stack.damage)
                && stack.max_damage > 0 && stack.max_damage - stack.damage >= (observation.min_durability ?? 1));
            if (usable) stock.set(key, 1);
        } else if (observation.path.split('.').reduce((value, part) => value?.[part], state) === observation.equals) {
            stock.set(key, 1);
        }
    }
    for (const [key, satisfied] of Object.entries(definition.facts ?? {})) {
        if (satisfied === true) stock.set(key, 1);
    }
    return stock;
}

function clonePlan(plan) {
    return {
        available: new Map(plan.available), expected: new Map(plan.expected),
        reserved: new Map(plan.reserved), consumption: new Map(plan.consumption),
        steps: [...plan.steps], trace: [...plan.trace],
    };
}

function add(stock, key, count) {
    stock.set(key, (stock.get(key) ?? 0) + count);
}

function hasRequirement(stock, resource, batches) {
    const count = quantity(resource, 'count') * (resource.consume === true ? batches : 1);
    return countStock(stock, resource.key) >= count;
}

export function planNeeds(definition, nodes, state, blocked = new Set()) {
    const owned = observed(state, definition);
    const initial = {
        available: new Map(owned), expected: new Map(), reserved: new Map(),
        consumption: new Map(), steps: [], trace: [],
    };
    let expansions = 0;

    function ensure(plan, need, count, active, continuePlan, reusable = false) {
        if (++expansions > MAX_EXPANSIONS) throw new Error('Need expansion budget exhausted');
        const availableTo = candidate => countStock(candidate.available, need)
            + (reusable ? countStock(candidate.reserved, need) : 0);
        const available = availableTo(plan);
        const deficit = Math.max(0, count - available);
        plan.trace.push({ need, count, available, deficit });
        if (!deficit) return continuePlan(plan);

        const candidates = nodes.filter(node => !blocked.has(node.id)
            && node.need?.effects.some(effect => matches(need, effect.key))
            && (node.need.requires_existing ?? []).every(key => countStock(plan.available, key) + countStock(plan.reserved, key) > 0))
            .sort((left, right) => (left.need.cost ?? 1) - (right.need.cost ?? 1));
        const failures = [];
        for (const node of candidates) {
            if (active.has(node.id)) {
                failures.push(`cyclic dependency at ${node.id}`);
                continue;
            }
            const yieldPerBatch = node.need.effects.filter(effect => matches(need, effect.key))
                .reduce((total, effect) => total + quantity(effect, 'count'), 0);
            const batches = Math.max(Math.ceil(deficit / yieldPerBatch), definition.minimum_batches?.[node.id] ?? 1);
            // An action that takes no quantity argument must be verified once per dispatch.
            const repeatable = node.commands.every(command => command.includes('{{count}}'));
            if (!repeatable && batches > 1 && node.need.effects.some(effect => effect.key.startsWith('@'))) {
                failures.push(`${node.id} cannot produce multiple copies of an observation`);
                continue;
            }
            try {
                const path = new Set([...active, node.id]);
                const inputs = node.need.requirements ?? [];
                const schedule = (index, trial) => {
                    const input = inputs[index];
                    if (input) {
                        const required = quantity(input, 'count') * (input.consume === true ? batches : 1);
                        return ensure(trial, input.key, required, path, updated => {
                            if (input.consume === true) {
                                if (take(updated.available, input.key, required)) throw new Error(`unavailable ${input.key}`);
                                add(updated.consumption, input.key, required);
                            }
                            return schedule(index + 1, updated);
                        }, input.consume !== true);
                    }
                    for (const key of node.need.invalidates ?? []) trial.available.delete(key);
                    for (const effect of node.need.effects) {
                        const produced = quantity(effect, 'count') * batches;
                        add(trial.available, effect.key, produced);
                        add(trial.expected, effect.key, produced);
                    }
                    if (availableTo(trial) < count) throw new Error(`no net production of ${need}`);
                    trial.steps.push({ node, batches: repeatable ? Math.min(batches, node.need.max_batch ?? batches) : 1 });
                    trial.trace.push({ need, producer: node.id, batches, rejected: failures });
                    return continuePlan(trial);
                };
                return schedule(0, clonePlan(plan));
            } catch (error) {
                if (expansions > MAX_EXPANSIONS) throw error;
                failures.push(`${node.id}: ${error.message.slice(0, 800)}`);
            }
        }
        throw new Error(`Unsatisfied need ${need} x${count} (deficit ${deficit})${failures.length ? `: ${failures.join('; ')}` : ' with no available producer'}`);
    }

    function reserveGoals(index, ledger) {
        const goal = definition.goals[index];
        if (!goal) return ledger;
        const count = quantity(goal, 'count');
        return ensure(ledger, goal.key, count, new Set(), updated => {
            if (!goal.key.startsWith('@')) {
                take(updated.available, goal.key, count);
                add(updated.reserved, goal.key, count);
            }
            return reserveGoals(index + 1, updated);
        });
    }
    const { steps, trace, reserved, expected, consumption } = reserveGoals(0, initial);
    return {
        steps, trace, owned: Object.fromEntries(owned), reserved: Object.fromEntries(reserved),
        expected: Object.fromEntries(expected), planned_consumption: Object.fromEntries(consumption),
    };
}

export function needGoalsSatisfied(definition, state) {
    const stock = observed(state, definition);
    return definition.goals.every(goal => take(stock, goal.key, quantity(goal, 'count')) === 0);
}

export async function executeNeeds({ nodes, definition, readState, dispatch, log, signal }) {
    const readSnapshot = async () => {
        signal?.throwIfAborted();
        try {
            return await readState();
        } catch (error) {
            signal?.throwIfAborted();
            if (error?.code !== 'NATIVE_COMMAND_TIMEOUT') throw error;
            log('NEED_RETRY', { reason: 'fresh BODY snapshot timed out', operation: 'state request' });
            return readState();
        }
    };
    let state = await readSnapshot();
    const session = [state?.player_uuid, state?.dimension];
    const readSameSession = async () => {
        const snapshot = await readSnapshot();
        signal?.throwIfAborted();
        if (snapshot?.connected_to_world === false) throw new Error('Need execution lost its world connection');
        if (session[0] !== snapshot.player_uuid || session[1] !== snapshot.dimension) throw new Error('Need execution left its player or dimension');
        return snapshot;
    };
    const blocked = new Set();
    const retried = new Set();
    let cause = 'goal requested';
    for (let iteration = 0; iteration <= MAX_DISPATCHES; iteration++) {
        signal?.throwIfAborted();
        if (state?.connected_to_world === false) throw new Error('Need execution requires a connected world');
        const current = definition(state);
        let plan;
        try {
            plan = planNeeds(current, nodes, state, blocked);
        } catch (error) {
            log('NEED_UNSATISFIED', { reason: error.message, replanning: cause, blocked: [...blocked] });
            throw error;
        }
        const { steps, ...trace } = plan;
        const { node, batches } = steps[0] ?? {};
        log('NEED_PLAN', { ...trace, replanning: cause, next: node?.id ?? null,
            skipped: nodes.filter(candidate => candidate.need && !steps.some(step => step.node === candidate))
                .map(candidate => ({ id: candidate.id, reason: blocked.has(candidate.id)
                    ? 'dispatch or verification failed during this run' : 'no unsatisfied requirement assigned to this producer' })) });
        if (!node) return iteration;
        if (iteration === MAX_DISPATCHES) throw new Error('Need execution dispatch budget exhausted');

        const before = observed(state, current);
        // Check all reservations again against the same observed snapshot. Forecasts never dispatch an action.
        const ready = new Map(before);
        const requirements = node.need.requirements ?? [];
        if (!requirements.every(input => hasRequirement(before, input, batches))
            || requirements.some(input => input.consume === true && take(ready, input.key, quantity(input, 'count') * batches))) {
            throw new Error(`Producer ${node.id} is not ready in observed BODY state`);
        }

        let error;
        try {
            await dispatch(node, batches, state);
        } catch (failure) {
            signal?.throwIfAborted();
            error = failure;
        }
        signal?.throwIfAborted();
        const checkEffects = stock => node.need.effects.map(effect => {
            const expected = effect.key.startsWith('@') ? 1 : countStock(ready, effect.key) + quantity(effect, 'count') * batches;
            const actual = countStock(stock, effect.key);
            return { key: effect.key, expected, actual, verified: actual >= expected };
        });
        state = await readSameSession();
        let after = observed(state, definition(state));
        let effects = checkEffects(after);
        if (!error && effects.some(effect => !effect.verified)) {
            log('NEED_RETRY', { node: node.id, reason: 'expected effects not yet visible', operation: 'recheck effects' });
            await delay(RECHECK_DELAY_MS, undefined, { signal });
            state = await readSameSession();
            after = observed(state, definition(state));
            effects = checkEffects(after);
        }
        const consumption = requirements.filter(input => input.consume === true).map(input => ({
            key: input.key, planned: quantity(input, 'count') * batches,
            observed_decrease: Math.max(0, countStock(before, input.key) - countStock(after, input.key)),
        }));
        const failed = error || effects.some(effect => !effect.verified);
        const reason = error ? (error.status?.reason ?? error.code ?? error.message) : 'UNVERIFIED_EFFECT';
        const retry = Boolean(failed && node.need.retry_on?.includes(reason) && !retried.has(node.id));
        log('NEED_OUTCOME', { node: node.id, effects, consumption, dispatch_error: error?.message ?? null, retry });
        if (failed) {
            cause = `${node.id}: ${error?.message ?? 'expected effect not verified'}`;
            if (retry) {
                retried.add(node.id);
                log('NEED_RETRY', { node: node.id, reason, operation: 'replan before retry' });
            } else {
                blocked.add(node.id);
            }
        } else {
            cause = `${node.id}: effects verified`;
        }
    }
}
