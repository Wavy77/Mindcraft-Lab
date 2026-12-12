import { egocentric, FEATURE_GROUPS, MOTOR_KEYS } from '../action_concepts/temporal.js';

export const PARKOUR_V1 = 'parkour_v1';
export const GRID_WIDTH = 15;
const radius = (GRID_WIDTH - 1) / 2;
const terrainChannels = ['KNOWN', 'SURFACE', 'WALL', 'EDGE', 'DROP', 'OPEN', 'ELEVATION', 'UPHILL',
    'DOWNHILL', 'GOINGUP', 'GAP', 'LANDING', 'HAZARD', 'WATER', 'LAVA', 'CAVE', 'HEADROOM',
    'LOG', 'LEAVES', 'OCCLUDED', 'CLOSENESS', 'APPROACHING', 'SAFESTAND', 'PERCEPTION_UNCERTAINTY',
    'LAVA_POOL', 'SURFACEPOOL', 'BURIEDPOOL', 'ISOLATED', 'FLOWDANGER'];
const physicalFeatures = Object.keys(Object.assign({}, ...Object.values(FEATURE_GROUPS)));
const motorFeatures = Object.keys(MOTOR_KEYS);
const clamp = (value, limit = 1) => Math.max(-limit, Math.min(limit, value));
const fraction = (spans, ticks) => (spans ?? []).reduce((sum, span) => sum + span.to - span.from, 0) / ticks;
const fluidIs = (fluid, kind) => typeof fluid === 'string' && fluid.endsWith(':' + kind);
const neighbors = [[0, -1], [-1, 0], [1, 0], [0, 1]];
const key = (x, z) => `${x},${z}`;

export function spatialChannels(learned = []) {
    return [...new Set([...terrainChannels, ...learned.slice().sort()])];
}

/** Fresh world-aligned columns around Andy. Missing evidence remains distinct from a known drop. */
export function spatialGrid(pose, terrain, view, graph, channels, attention = {}) {
    const center = { x: Math.floor(pose.x), z: Math.floor(pose.z) };
    const sparse = new Map(), indices = new Map(channels.map((id, i) => [id, i]));
    function set(x, z, id, value = 1) {
        const row = z - center.z + radius, col = x - center.x + radius;
        const layer = indices.get(id);
        if (!Number.isFinite(value) || !value || layer === undefined || !Number.isInteger(row) || !Number.isInteger(col)
            || row < 0 || row >= GRID_WIDTH || col < 0 || col >= GRID_WIDTH) return;
        const index = (row * GRID_WIDTH + col) * channels.length + layer;
        if (Math.abs(value) > Math.abs(sparse.get(index) ?? 0)) sparse.set(index, value);
    }
    const columns = new Map();
    for (const ray of terrain.rays ?? []) {
        if (!['block', 'miss'].includes(ray.type)) continue;
        const x = terrain.center_x + ray.dx, z = terrain.center_z + ray.dz;
        const elevation = ray.hit_y - terrain.reference_feet_y;
        const water = fluidIs(ray.fluid, 'water'), lava = fluidIs(ray.fluid, 'lava');
        const support = ray.type === 'block' && Number.isFinite(elevation) && !water && !lava;
        const drop = ray.type === 'miss' || support && elevation < -1.25;
        const standable = support && !drop && elevation <= 1.25;
        columns.set(key(x, z), { x, z, standable, drop });
        set(x, z, 'KNOWN');
        if (water) set(x, z, 'WATER');
        if (lava) { set(x, z, 'LAVA'); set(x, z, 'HAZARD'); }
        if (drop) set(x, z, 'DROP');
        if (support) {
            set(x, z, 'SURFACE');
            set(x, z, 'ELEVATION', clamp(elevation / 4));
            if (elevation > .125) { set(x, z, 'UPHILL', clamp(elevation)); set(x, z, 'GOINGUP', clamp(elevation)); }
            if (elevation < -.125) set(x, z, 'DOWNHILL', clamp(-elevation));
            if (elevation > 1.25) set(x, z, 'WALL');
        }
    }
    for (const { x, z, standable } of columns.values()) {
        if (!standable) continue;
        for (const [dx, dz] of neighbors) {
            if (!columns.get(key(x + dx, z + dz))?.drop) continue;
            set(x, z, 'EDGE');
            const gap = [];
            let distance = 1;
            while (columns.get(key(x + distance * dx, z + distance * dz))?.drop) {
                gap.push([x + distance * dx, z + distance * dz]);
                distance++;
            }
            if (columns.get(key(x + distance * dx, z + distance * dz))?.standable) {
                for (const [gx, gz] of gap) set(gx, gz, 'GAP', clamp(gap.length / 5));
                set(x + distance * dx, z + distance * dz, 'LANDING');
            }
        }
    }
    for (const block of view.blocks ?? []) {
        const { x, y, z, fluid } = block;
        const id = block.block ?? '';
        if (/_(log|wood|stem|hyphae)$/.test(id)) set(x, z, 'LOG');
        if (id.endsWith('_leaves')) set(x, z, 'LEAVES');
        if (fluidIs(fluid, 'water')) set(x, z, 'WATER');
        if (fluidIs(fluid, 'lava')) { set(x, z, 'LAVA'); set(x, z, 'HAZARD'); }
        if (block.blocking && y >= Math.floor(pose.y) && y <= pose.y + 1.9) set(x, z, 'WALL');
    }
    for (const ray of view.rays ?? []) {
        if (!['miss', 'block'].includes(ray.type) || !ray.direction || !view.eye) continue;
        const length = ray.type === 'miss' ? (view.range ?? 16) : ray.distance;
        for (let d = 1; d < length - .5 && d <= 7; d++) {
            const y = view.eye.y + ray.direction.y * d;
            if (y < pose.y || y > pose.y + 2.5) continue;
            set(Math.floor(view.eye.x + ray.direction.x * d), Math.floor(view.eye.z + ray.direction.z * d), 'OPEN');
        }
    }
    const scene = view.scene;
    if (scene?.head?.includes('clear') && scene.feet) {
        set(Math.floor(scene.feet.x), Math.floor(scene.feet.z), 'HEADROOM',
            scene.head.filter(state => state === 'clear').length / scene.head.length);
    }
    for (const landing of scene?.landings ?? []) {
        if (landing.position && !landing.blocked) {
            set(landing.position.x, landing.position.z, 'LANDING', Math.min(landing.capacity, landing.clearance_clear));
        }
    }
    for (const [concept, x, z, activation] of graph) set(x, z, concept, activation);
    for (const [concept, sample] of Object.entries(attention)) {
        if (sample.target) set(sample.target.x, sample.target.z, concept, sample.activation);
    }
    return { center, cells: [...sparse.entries()].sort((a, b) => a[0] - b[0]) };
}

const stateSize = 23 + physicalFeatures.length + motorFeatures.length;
export const contextSize = actionIds => stateSize + actionIds.length;

export function encodeContext(pose, goal, timeline, actions, actionIds) {
    const radians = pose.yaw * Math.PI / 180;
    const velocity = egocentric(pose.velocity_x ?? 0, pose.velocity_z ?? 0, pose.yaw);
    const relative = egocentric(goal.x - pose.x, goal.z - pose.z, pose.yaw);
    const vertical = goal.y - pose.y;
    const distance = Math.hypot(relative.forward, relative.right, vertical);
    const ticks = timeline ? timeline.to - timeline.from : 1;
    return [
        clamp(velocity.forward * 2), clamp(velocity.right * 2), clamp(pose.velocity_y ?? 0),
        Math.sin(radians), Math.cos(radians), clamp(pose.pitch / 90),
        Number(pose.on_ground === true), Number(pose.horizontal_collision === true), Number(pose.vertical_collision === true),
        Number(pose.touching_water === true), Number(pose.submerged_in_water === true), Number(pose.sprinting === true),
        clamp((pose.fall_distance ?? 0) / 6), clamp((pose.health ?? 0) / 20), clamp((pose.food ?? 0) / 20),
        Number(Boolean(timeline)), timeline?.coverage ?? 0,
        relative.forward / Math.max(distance, 1), relative.right / Math.max(distance, 1), vertical / Math.max(distance, 1),
        clamp(relative.forward / 12), clamp(relative.right / 12), clamp(vertical / 6),
        ...physicalFeatures.map(id => fraction(timeline?.physical[id], ticks)),
        ...motorFeatures.map(id => fraction(timeline?.motor[id], ticks)),
        ...actionIds.map(id => actions[id] ?? 0),
    ];
}
