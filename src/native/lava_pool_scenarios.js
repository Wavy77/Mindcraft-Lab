// Pure, approximate perceptual association network. No planner or world-query access.
export const LAVA_SCENARIOS = ['SURFACEPOOL', 'BURIEDPOOL', 'OPEN', 'WALL', 'FLOWDANGER', 'ISOLATED'];
export const FLOWDANGER_THRESHOLD = 0.6;
const clamp = v => Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;

// Inputs are exclusively the existing LAVA_POOL patch measurement and its view rays/hits.
// Unknown rays contribute no evidence; a view is not an omnidirectional survey.
export function lavaScenarioFeatures(view, valid, timestamp = Date.now()) {
    const patch = view?.lava_patch;
    const hits = Array.isArray(view?.blocks) ? view.blocks : [];
    const rays = Array.isArray(view?.rays) ? view.rays : [];
    const seed = patch?.seed;
    const age = timestamp-view?.observed_at_ms;
    const usable = valid && Number.isFinite(age) && age >= -1000 && age <= 1500
        && seed && [seed.x, seed.y, seed.z].every(Number.isFinite);
    let lava = 0, top = 0, wall = 0, land = 0, proximity = 0;
    for (const hit of usable ? hits.slice(0,49) : []) {
        if (![hit.x, hit.y, hit.z].every(Number.isFinite) || typeof hit.block !== 'string' || typeof hit.fluid !== 'string') continue;
        // Smooth locality, not a portal footprint or an exact containment test.
        const weight = Math.exp(-Math.hypot(hit.x-seed.x, hit.z-seed.z) / 6);
        const isLava = String(hit.fluid).includes('lava') ? 1 : 0;
        const solid = !['air', 'cave_air', 'void_air'].includes(String(hit.block).replace('minecraft:', ''))
            && ['empty', 'undefined'].includes(String(hit.fluid)) ? 1 : 0;
        lava += weight * isLava;
        top += weight * isLava * (hit.face === 'up' ? 1 : 0);
        wall += weight * solid * clamp((hit.y-seed.y) / 3);
        land += weight * solid;
        proximity += weight * isLava * Math.exp(-Math.max(0, Number(hit.distance) || 0) / 4);
    }
    const rayEvidence = usable ? rays.slice(0,49).reduce((s, ray) => {
        const weight = clamp((Number(ray.direction?.y) + .25) / 1.25);
        s.open += weight * (ray.type === 'miss' ? 1 : 0);
        s.known += weight * (['miss', 'block'].includes(ray.type) ? 1 : 0);
        return s;
    }, {open:0, known:0}) : {open:0, known:0};
    const seen = clamp((lava+land) / 3);
    return {
        lava_scene_known: usable ? clamp(view.coverage) * seen : 0,
        lava_scene_open: rayEvidence.open / Math.max(1, rayEvidence.known),
        lava_scene_top: top / Math.max(1, lava),
        lava_scene_wall: wall / Math.max(1, lava+land),
        lava_scene_surround: lava / Math.max(1, lava+land),
        lava_scene_near: proximity / Math.max(1, lava),
    };
}

// Soft weighted evidence and recurrent associations, never geometry-based eligibility rules.
export function evaluateLavaScenarios(f, previous = {}) {
    const known = clamp(f.lava_scene_known);
    const pool = clamp(f.lava_pool_area) * (.25 + .75 * clamp(f.lava_pool_breadth));
    const context = known * pool;
    const open = clamp(f.lava_scene_open), top = clamp(f.lava_scene_top);
    const wall = clamp(f.lava_scene_wall), surround = clamp(f.lava_scene_surround);
    const prior = name => clamp(previous[name]);
    const definitions = {
        SURFACEPOOL: [{ exposed_lava: context * top * .75, open_view: context * open * .25 },
            { BURIEDPOOL: known * prior('BURIEDPOOL') * .2 }],
        BURIEDPOOL: [{ enclosed_lava: context * (1-open) * (1-top) * .65, wall_evidence: context * wall * .35 },
            { SURFACEPOOL: known * prior('SURFACEPOOL') * .65 }],
        OPEN: [{ open_view: context * open * .7, low_wall: context * (1-wall) * .3 },
            { WALL: known * prior('WALL') * .3 }],
        WALL: [{ raised_land: context * wall * .8, enclosure: context * (1-open) * .2 },
            { OPEN: known * prior('OPEN') * .25 }],
        ISOLATED: [{ lava_surround: context * surround * .65, nearby_lava: context * clamp(f.lava_scene_near) * .35 }, {}],
        FLOWDANGER: [{ open_lava: context * surround * .4,
            ISOLATED: known * prior('ISOLATED') * .5, OPEN: known * prior('OPEN') * .25 },
            { WALL: known * prior('WALL') * .2, BURIEDPOOL: known * prior('BURIEDPOOL') * .1 }],
    };
    return Object.fromEntries(Object.entries(definitions).map(([name, [contributions, inhibition]]) => [name, {
        raw: clamp(Object.values(contributions).reduce((a,b)=>a+b,0)-Object.values(inhibition).reduce((a,b)=>a+b,0)),
        contributions, inhibition,
    }]));
}
