import { V } from './concept-teaching-geometry.js';

const signedLog = value => Math.sign(value) * Math.log1p(Math.abs(value));
const add = (vector, name, value = 1) => { vector[name] = (vector[name] ?? 0) + value; };

export function describeObject(graph) {
  const vector = Object.create(null);
  for (const node of graph.nodes) {
    const group = 'node.' + node.blockId;
    add(vector, group + '.parts');
    add(vector, group + '.voxels', node.voxelCount);
    for (const axis of ['x', 'y', 'z']) add(vector, group + '.span.' + axis, node.sizeXYZ[axis]);
    add(vector, group + '.orientation.' + node.orientation);
  }
  const materials = new Map(graph.nodes.map(node => [node.id, node.blockId]));
  for (const edge of graph.edges) {
    if (!['up', 'right', 'front'].includes(edge.direction)) continue;
    const group = `edge.${materials.get(edge.from)}.${edge.direction}.${materials.get(edge.to)}`;
    add(vector, group + '.count');
    add(vector, group + '.gap', edge.distanceBlocks);
  }
  for (const key of Object.keys(vector)) vector[key] = Math.log1p(vector[key]);
  return vector;
}

export function describePair(first, second, yaw) {
  const vector = Object.create(null);
  const angle = yaw * Math.PI / 180;
  const sin = Math.sin(angle), cos = Math.cos(angle);
  function addOffset(name, from, to) {
    const { x, y, z } = V.minus(to, from);
    const axes = { right: -x * cos - z * sin, up: y, forward: -x * sin + z * cos };
    for (const [axis, value] of Object.entries(axes)) {
      vector[`${name}.${axis}`] = signedLog(value);
      vector[`${name}.absolute_${axis}`] = Math.log1p(Math.abs(value));
    }
  }
  addOffset('anchor', first.anchor, second.anchor);
  addOffset('center', first.center, second.center);
  addOffset('observed_point', first.near(second.center), second.near(first.center));
  return vector;
}

function difference(a, b, weight = 1) {
  return weight * Math.min(4, (a - b) ** 2);
}

function metric(examples, fixed) {
  const positive = examples.filter(item => item.applies), negative = examples.filter(item => !item.applies);
  const mean = (items, key) => items.reduce((sum, item) => sum + (item.features[key] ?? 0), 0) / items.length;
  const weights = Object.create(null);
  if (!fixed && negative.length) for (const key of new Set(examples.flatMap(({ features }) => Object.keys(features)))) {
    // Shrink the relevance estimate so a single contrast cannot eliminate other evidence.
    const gap = Math.abs(mean(positive, key) - mean(negative, key));
    weights[key] = 1 + Math.min(2, gap) * Math.min(positive.length, negative.length, 4) / 4;
  }
  return (a, b) => {
    let total = 0, mass = 0;
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const weight = weights[key] ?? 1;
      total += difference(a[key] ?? 0, b[key] ?? 0, weight);
      mass += weight;
    }
    return total / (mass || 1);
  };
}

export function fitExemplars(mode, examples) {
  const complete = examples.flatMap(example => {
    const features = mode === 'is' ? describeObject(example.graph) : example.features;
    return [{ id: example.id, applies: example.applies, features }];
  });
  const variants = mode === 'is' ? examples.flatMap(example => (example.views ?? [])
    .map(graph => ({ id: example.id, applies: example.applies, features: describeObject(graph) }))) : [];
  const distance = metric(complete, mode === 'is');
  return (features, { partial = false } = {}) => {
    const pool = partial && variants.length ? [...complete, ...variants] : complete;
    let positive = Infinity, negative = Infinity, positiveId, negativeId;
    for (const item of pool) {
      const gap = distance(features, item.features);
      if (item.applies && gap < positive) { positive = gap; positiveId = item.id; }
      if (!item.applies && gap < negative) { negative = gap; negativeId = item.id; }
    }
    const support = Math.exp(-2 * positive);
    const agreement = Number.isFinite(negative) ? 1 / (1 + Math.exp(8 * (positive - negative))) : support;
    const activation = Number.isFinite(negative) ? agreement * Math.max(.55, support) : support;
    const uncertainty = Number.isFinite(negative)
      ? Math.max(1 - Math.exp(-2 * Math.min(positive, negative)), 1 - Math.abs(2 * agreement - 1))
      : Math.max(.45, 1 - support);
    return { activation, uncertainty, examples: [positiveId, negativeId].filter(Boolean) };
  };
}
