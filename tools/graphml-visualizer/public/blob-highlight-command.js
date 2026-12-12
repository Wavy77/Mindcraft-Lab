const DIMENSION = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;

export function rootFromBlobId(id) {
  const match = typeof id === 'string' && id.match(/@(-?\d+),(-?\d+),(-?\d+)$/);
  return match ? { x: Number(match[1]), y: Number(match[2]), z: Number(match[3]) } : null;
}

export function blobHighlightCommand(dimension, roots, edges = []) {
  if (typeof dimension !== 'string' || !DIMENSION.test(dimension) || !roots.length || roots.length > 4) return null;
  const points = roots.map(root => root && [root.x, root.y, root.z]);
  if (points.some(point => !point || point.some(value => !Number.isInteger(value) || value < -2147483648 || value > 2147483647))) return null;
  const coordinates = points.map(point => point.join(','));
  if (new Set(coordinates).size !== coordinates.length) return null;
  const links = new Map();
  for (const { from, to } of edges) {
    if (![from, to].every(index => Number.isInteger(index) && index >= 0 && index < roots.length) || from === to) return null;
    const key = `${Math.min(from, to)}-${Math.max(from, to)}`;
    if (!links.has(key)) links.set(key, `${from + 1}-${to + 1}`);
  }
  const command = `/highlight graph ${dimension} ${coordinates.join(';')} ${[...links.values()].join(',') || '-'}`;
  return command.length <= 256 ? command : null;
}

export function patchHighlightCommand(dimension, preview) {
  if (typeof dimension !== 'string' || !DIMENSION.test(dimension) || !preview) return null;
  const vector = value => value && [value.x, value.y, value.z];
  const anchor = vector(preview.anchor);
  if (!anchor?.every(value => Number.isFinite(value) && Math.abs(value) <= 30_001_024)
      || !Number.isFinite(preview.size) || preview.size <= 0 || preview.size > 64) return null;
  const number = value => String(Number(value.toFixed(4)));
  const size = number(preview.size);
  if (Number(size) === 0) return null;
  let orientation;
  if (preview.shape === 'ring' && ['xy', 'xz', 'yz'].includes(preview.plane)) orientation = preview.plane;
  if (preview.shape === 'line') {
    const direction = vector(preview.direction);
    if (direction?.every(value => Number.isFinite(value) && Math.abs(value) <= 1)
        && Math.hypot(...direction) > .5) orientation = direction.map(number).join(',');
  }
  if (!orientation) return null;
  const command = `/highlight patch ${dimension} ${preview.shape} ${anchor.map(number).join(',')} ${orientation} ${size}`;
  return command.length <= 256 ? command : null;
}
