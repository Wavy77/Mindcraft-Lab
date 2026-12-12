import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPrimitiveSequence } from './primitive_motor_sequences.js';

const base = 'fabric/andy-native-body/src/client/java/com/wavy/andynative';
const defaultRoot = fileURLToPath(new URL('../../', import.meta.url));
const words = value => value.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
const nameOf = value => words(value).toLowerCase().replace(/^./, letter => letter.toUpperCase());
const motorId = value => value.replaceAll('_', '').toLowerCase();
const commandFields = {
  start: ['Start feet Y'], end: ['End feet Y'], distance: ['Distance (blocks)', 1],
  x: ['Target X'], y: ['Target Y'], z: ['Target Z'],
};

// Narrow source reader for Java record components and constructor argument lists.
// Mask comments/strings without losing offsets; reject unsupported arity rather
// than infer behavior from names or execute any of the inspected code.
function maskJava(source) {
  return source.replace(/"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    value => value.replace(/[^\n]/g, ' '));
}

function argumentsAt(source, masked, start) {
  const stack = [')'];
  const pairs = { '(': ')', '[': ']', '{': '}' };
  const parts = [];
  let from = start;
  for (let i = start; i < masked.length; i++) {
    const c = masked[i];
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === stack.at(-1)) {
      stack.pop();
      if (!stack.length) return { end: i + 1, parts: [...parts, source.slice(from, i).trim()] };
    } else if (c === ',' && stack.length === 1) {
      parts.push(source.slice(from, i).trim()); from = i + 1;
    }
  }
  throw new Error('Unclosed MotorSnapshot source expression');
}

export function readSnapshotWiring(recordSource, adapterSource) {
  const recordMasked = maskJava(recordSource);
  const record = /\brecord\s+MotorSnapshot\s*\(/.exec(recordMasked);
  if (!record) throw new Error('MotorSnapshot record declaration is unavailable');
  const fields = argumentsAt(recordMasked, recordMasked, record.index + record[0].length).parts.map(component => {
    const field = /^(boolean|int|double)\s+(\w+)$/.exec(component.trim());
    if (!field) throw new Error(`Unsupported MotorSnapshot field: ${component}`);
    return { type: field[1], name: field[2].replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`) };
  });
  const masked = maskJava(adapterSource);
  const calls = [];
  const pattern = /\bnew\s+MotorSnapshot\s*\(/g;
  for (let match; (match = pattern.exec(masked));) {
    const args = argumentsAt(adapterSource, masked, pattern.lastIndex);
    if (args.parts.length !== fields.length) throw new Error('MotorSnapshot constructor no longer matches its record');
    calls.push({ line: adapterSource.slice(0, match.index).split('\n').length,
      source: adapterSource.slice(match.index, args.end), expressions: args.parts });
    pattern.lastIndex = args.end;
  }
  if (!calls.length) throw new Error('No direct MotorSnapshot construction in this adapter');
  return { calls, outputs: fields.map((field, index) => {
    const expressions = calls.map(call => ({ line: call.line, expression: call.expressions[index] }));
    const neutral = field.type === 'boolean' ? /^false$/ : field.name === 'hotbar_slot' ? /^-1$/ : /^[-+]?0(?:\.0+)?[dDfF]?$/;
    return { ...field, connected: expressions.some(row => !neutral.test(maskJava(row.expression).trim())), expressions };
  }) };
}

async function javaSources(root, directory) {
  const folder = path.join(root, base, directory);
  const names = await readdir(folder).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const entries = await Promise.all(names.filter(name => name.endsWith('.java')).map(async name => {
    const file = `${base}/${directory}/${name}`;
    const source = await readFile(path.join(root, file), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return '';
      throw error;
    });
    const type = name.slice(0, -5);
    if (!/^[A-Za-z]\w*$/.test(type)) return null;
    const masked = maskJava(source);
    return new RegExp(`\\bclass\\s+${type}\\b`).test(masked) ? [type, { file, source, masked }] : null;
  }));
  return new Map(entries.filter(Boolean));
}

function blockAt(masked, start) {
  let depth = 1;
  for (let i = start; i < masked.length; i++) {
    if (masked[i] === '{') depth++;
    if (masked[i] === '}' && --depth === 0) return i;
  }
  return masked.length;
}

function methodBody(masked, name) {
  const match = new RegExp(`\\b${name}\\([^;{}]*\\)\\s*\\{`).exec(masked);
  if (!match) return '';
  const start = match.index + match[0].length;
  return masked.slice(start, blockAt(masked, start));
}

function bodyTasks(runtime, actions, router) {
  const masked = maskJava(runtime);
  const fields = new Map([...masked.matchAll(/\b(Native\w+Task)\s+(\w+)\s*[=;]/g)].map(match => [match[2], match[1]]));
  const cases = new Set([...router.matchAll(/case\s+['"]!([a-z][a-z0-9_]*)['"]/gi)].map(match => motorId(match[1])));
  const capabilities = new Map();
  for (const match of runtime.matchAll(/^[ \t]*case "task\.(\w+)"\s*->\s*\{/gm)) {
    const id = motorId(match[1]);
    if (!cases.has(id)) continue;
    const start = match.index + match[0].length;
    const end = blockAt(masked, start);
    const field = /\b(\w+)\.start\s*\(/.exec(masked.slice(start, end))?.[1];
    const type = fields.get(field);
    if (!type) continue;
    const args = [...new Set([...runtime.slice(start, end).matchAll(/payload\.get\("([^"]+)"\)\.getAsInt\(\)/g)].map(row => row[1]))];
    capabilities.set(type, { id, task: match[1], fields: args.map(name => commandFields[name] ?? [nameOf(name)]) });
  }
  const start = methodBody(masked, 'startHeldMotor');
  const tick = methodBody(masked, 'tickPanelMotor');
  for (const [, constant, held] of actions.matchAll(/\b([A-Z][A-Z_0-9]*)\("([a-z0-9_]+)"\)/g)) {
    if (held === 'none' || !new RegExp(`\\bcase\\s+${constant}\\s*->`).test(tick)) continue;
    const field = new RegExp(`\\bcase\\s+${constant}\\s*->\\s*(\\w+)\\.startWhile\\s*\\(`).exec(start)?.[1];
    const type = fields.get(field);
    if (!type) continue;
    capabilities.set(type, { id: motorId(held), ...capabilities.get(type), held });
  }
  return capabilities;
}

const newMotors = source => [...new Set([...source.matchAll(/\bnew\s+([A-Z]\w*Motor)\s*\(/g)].map(match => match[1]))];

function motorDefinitions(sources, tasks, capabilities) {
  const consumed = new Set();
  const result = [];
  for (const [type, adapter] of tasks) {
    const stem = /^Native(\w+)Task$/.exec(type)?.[1];
    if (!stem) continue;
    const main = [`${stem}Function`, `${stem}Motor`].find(name => sources.has(name)
      && new RegExp(`\\b${name}\\b`).test(adapter.masked));
    if (!main) continue;
    const implementation = sources.get(main);
    const children = newMotors(implementation.masked);
    if (children.some(child => !sources.has(child))) continue;
    consumed.add(main);
    for (const child of children) consumed.add(child);
    // The direct motor is the most useful source for the three mining adapters and ordinary tower-up.
    const muscle = children.length === 1 && !children[0].endsWith('RhythmMotor') ? sources.get(children[0]) : implementation;
    const control = capabilities.get(type);
    result.push({ id: control?.id ?? motorId(stem), label: nameOf(stem), adapter,
      muscle, implementation, children: children.map(child => sources.get(child)), control });
  }
  for (const [type, source] of sources) {
    const producesInput = /(?:Motor|SkillFollower)$/.test(type) || /\b(?:record\s+Decision|new\s+MotorSnapshot)\b/.test(source.masked);
    if (consumed.has(type) || !producesInput) continue;
    const stem = type.replace(/(?:SkillFollower|Motor|Function)$/, '');
    result.push({ id: motorId(stem), label: nameOf(stem), adapter: source, muscle: source, implementation: source, children: [] });
  }
  return result.sort((a, b) => a.label.localeCompare(b.label));
}

export async function buildPrimitiveMotorCatalog(rootDir = defaultRoot) {
  const files = ['control/MotorSnapshot.java', 'BodyRuntime.java', 'control/HeldMotorAction.java'];
  const [motorSources, taskSources, router, ...sourceFiles] = await Promise.all([
    javaSources(rootDir, 'motor'), javaSources(rootDir, 'task'),
    readFile(path.join(rootDir, 'src/native/command_router.js'), 'utf8'),
    ...files.map(file => readFile(path.join(rootDir, base, file), 'utf8')),
  ]);
  const [recordSource, runtime, actions] = sourceFiles;
  const definitions = motorDefinitions(motorSources, taskSources, bodyTasks(runtime, actions, router));
  const motors = await Promise.all(definitions.map(async motor => {
    const { id, label, adapter, muscle, implementation, children, control } = motor;
    let wiring, error;
    const wiringSource = /\bnew\s+MotorSnapshot\s*\(/.test(adapter.masked) ? adapter : muscle;
    try { wiring = readSnapshotWiring(recordSource, wiringSource.source); }
    catch (failure) { error = failure.message; }
    const sequence = await readPrimitiveSequence(rootDir, id);
    if (sequence.available && wiring) {
      const connected = new Set(wiring.outputs.filter(output => output.connected)
        .map(output => output.name.startsWith('mouse_') ? 'mouse' : output.name));
      if (sequence.phases.some(step => [...step.held, ...step.conditional].some(output => !connected.has(output)))) {
        sequence.available = false;
        sequence.error = 'Source outputs changed. Phase preview is unavailable.';
      }
    }
    const revision = createHash('sha256').update(recordSource + adapter.source + implementation.source
      + children.map(child => child.source).join('') + JSON.stringify([control, sequence])).digest('hex');
    return { id, label, available: Boolean(wiring), error, adapter_file: wiringSource.file, muscle_file: muscle.file,
      revision, sequence, ...wiring, implementation: muscle.source, ...(control && { control }) };
  }));
  const revision = createHash('sha256').update(JSON.stringify(motors.map(({ id, revision: version }) => [id, version]))).digest('hex');
  return { schema: 'native_primitive_wiring_v1', kind: 'source-wiring', revision, motors };
}

export function createMotorCatalogReader(rootDir = defaultRoot) {
  let cached, validUntil = 0;
  return function readCatalog() {
    if (Date.now() >= validUntil) {
      validUntil = Date.now() + 500;
      cached = buildPrimitiveMotorCatalog(rootDir).catch(error => { validUntil = 0; throw error; });
    }
    return cached;
  };
}

export function motorControls(catalog) {
  return catalog.motors.flatMap(motor => motor.control ? [{ label: motor.label, ...motor.control }] : []);
}
