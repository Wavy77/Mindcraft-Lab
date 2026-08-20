import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const appPath = path.resolve('tools/graphml-visualizer/public/app.js');
const indexPath = path.resolve('tools/graphml-visualizer/public/index.html');
const stylesPath = path.resolve('tools/graphml-visualizer/public/styles.css');
const serverPath = path.resolve('tools/graphml-visualizer/server.js');

test('GraphML node edits use the API route before static-file fallback', () => {
  const server = readFileSync(serverPath, 'utf8');
  const editRoute = server.indexOf("url.pathname === '/api/nodes/edit'");
  const staticFallback = server.indexOf("const filePath = url.pathname === '/'");

  assert.ok(editRoute >= 0);
  assert.ok(staticFallback > editRoute);
  assert.match(server, /url\.pathname === '\/api\/internal-skill-docs'/);
  assert.match(server, /url\.pathname === '\/api\/source-snippet'/);
  assert.match(server, /resolveInternalSkillSourceSnippet/);
});

test('GraphML Selection renders commands and ACTION payloads as Code lines', () => {
  const app = readFileSync(appPath, 'utf8');

  assert.match(app, /function codeLinesForNode\(node\)/);
  assert.match(app, /node\.data\('raw_command'\), node\.data\('executable_commands'\)/);
  assert.match(app, /renderNodeCodeSection\(codeSection\)/);
});

test('GraphML Selection renders pin finders and internal skills as Algorithm lines', () => {
  const app = readFileSync(appPath, 'utf8');

  assert.match(app, /function codeSectionForNode\(node\)/);
  assert.match(app, /function documentedAlgorithmLine\(skill, id, text\)/);
  assert.match(app, /function pinFinderAlgorithmLines\(node\)/);
  assert.match(app, /tree\.vertical_log_stack_second_from_bottom/);
  assert.match(app, /pin_finder\.tree\.vertical_log_stack_second_from_bottom/);
  assert.match(app, /function internalSkillAlgorithmLines\(node, skill\)/);
  assert.match(app, /function firstSkillCommand\(node\)/);
  assert.match(app, /loadInternalSkillDocs/);
  assert.match(app, /function normalizeInternalSkillKey\(skill\)/);
  assert.match(app, /function internalSkillDocForSkill\(skill\)/);
  assert.match(app, /primaryStep/);
  assert.match(app, /referenceLine\(`internal skill:/);
  assert.doesNotMatch(app, /INTERNAL_SKILL_ALGORITHMS/);
  assert.match(app, /heading\.textContent = title/);
});

test('Sleep highlights contentless nodes while excluding instructions and chain starts', () => {
  const app = readFileSync(appPath, 'utf8');

  assert.match(app, /selector: 'node\.empty-content-node'/);
  assert.match(app, /node\.data\('type'\) !== 'instruction'/);
  assert.match(app, /!chainStartNodeIds\.has\(node\.id\(\)\)/);
  assert.match(app, /!nodeHasExecutableContent\(node\)/);
  assert.match(app, /node\.data\('internal_skill'\)/);
  assert.match(app, /node\.data\('pin_finder'\)/);
  assert.match(app, /node\.addClass\('empty-content-node'\)/);
});

test('Sleep implementation preserves duplicate nodes and adds toggleable gray dotted links', () => {
  const app = readFileSync(appPath, 'utf8');
  const index = readFileSync(indexPath, 'utf8');
  const styles = readFileSync(stylesPath, 'utf8');

  assert.match(index, /id="showDuplicateReferenceInput"[^>]*checked/);
  assert.match(index, />Duplicate links</);
  assert.match(index, /duplicate-reference-line[^<]*<\/span>Exact-command duplicate/);
  assert.match(app, /'duplicate-reference': '#9099a3'/);
  assert.match(app, /edge\[edgeType = "duplicate-reference"\]/);
  assert.match(app, /'line-style': 'dotted'/);
  assert.match(app, /'target-arrow-shape': 'none'/);
  assert.match(app, /function applyDuplicateReferenceImplementation\(analysis\)/);
  assert.match(app, /function buildDuplicateReferenceEdgeData\(id, representative, duplicate\)/);
  assert.doesNotMatch(app, /function applyDuplicateMergeImplementation\(analysis\)/);
  assert.match(styles, /\.duplicate-reference-line\s*\{[^}]*border-top: 3px dotted #9099a3/s);
});

test('GraphML visualizer replays chain-log signals as continuous edge and node-ring traces', () => {
  const app = readFileSync(appPath, 'utf8');
  const index = readFileSync(indexPath, 'utf8');
  const styles = readFileSync(stylesPath, 'utf8');

  assert.match(index, /id="logInput"/);
  assert.match(index, />Load Log</);
  assert.match(index, /id="logReplayPanel"/);
  assert.match(app, /function onManualLogFile\(event\)/);
  assert.match(app, /function parseChainLogReplay\(text = ''\)/);
  assert.match(app, /function startLogReplay\(events, filename\)/);
  assert.match(app, /function fetchAlgorithmSnippet\(line, refIndex\)/);
  assert.match(app, /function renderAlgorithmPreview\(preview, snippets\)/);
  assert.match(app, /algorithm-code-preview/);
  assert.match(app, /sourceTag\.replace\(\/\^CHAIN_\//);
  assert.match(app, /tag === 'NODE_DETAIL'/);
  assert.match(app, /tag === 'PIN_SCAN'/);
  assert.match(app, /tag === 'P'/);
  assert.match(app, /tag === 'P_END'/);
  assert.match(app, /tag === 'S_START'/);
  assert.match(app, /text: 'S start'/);
  assert.match(app, /parseQuotedLogValues/);
  assert.match(app, /line\.endsWith\('✘'\)/);
  assert.match(app, /function bindLogReplaySignals\(events\)/);
  assert.match(app, /function buildLogReplayTimeline\(events\)/);
  assert.match(app, /function findNodesByLogLabel\(label = ''\)/);
  assert.match(app, /function findEdgeByLogLabels\(fromLabel = '', toLabel = '', edgeType = 'success', preferredSourceId = ''\)/);
  assert.match(app, /const targetIds = new Set\(targets\.map/);
  assert.match(app, /state\.logReplay\.cursorNodeId/);
  assert.match(app, /LOG_REPLAY_SIGNAL_INTERVAL_MS/);
  assert.match(app, /incrementSignalCounter\(node, 'p', state\.signalRun\.id\)/);
  assert.match(app, /function pulseLogReplayNodeSignal\(node, signalValue, runId\)/);
  assert.match(app, /function pulseLogReplayEdge\(edge, signal, runId, onArrive\)/);
  assert.match(app, /function ensureSignalTraceCanvas\(\)/);
  assert.match(app, /function renderSignalCanvasFrame\(timestamp, runId\)/);
  assert.match(app, /function drawSignalOnEdge\(surface, edgeId, signal, progress\)/);
  assert.match(app, /function drawSignalOnNodeUpperArc\(surface, signal, progress\)/);
  assert.match(app, /function drawGlowingSignalPath\(context, points, signalValue, width\)/);
  assert.match(app, /renderedControlPoints/);
  assert.match(app, /graphBounds\.left - layerBounds\.left/);
  assert.match(app, /window\.devicePixelRatio/);
  assert.match(app, /context\.lineCap = 'round'/);
  assert.match(app, /Pan and zoom remain available/);
  assert.doesNotMatch(app, /function focusReplayElement\(/);
  assert.match(app, /clearSignalVisuals\(\{ resetSummary: false, keepLogReplay: true \}\)/);
  assert.match(index, /p-signal-key/);
  assert.match(index, /s-signal-key/);
  assert.match(styles, /\.signal-trace-canvas/);
  assert.match(styles, /\.signal-layer\s*\{[\s\S]*?z-index: 5/);
  assert.match(app, /p: '#b86cff'/);
  assert.match(app, /s: '#53a8ff'/);
});

test('GraphML visualizer separates placeholder failure leaves from functional failure nodes', () => {
  const app = readFileSync(appPath, 'utf8');
  const index = readFileSync(indexPath, 'utf8');

  assert.match(index, /id="showFailureInput"/);
  assert.match(index, />Failure edges</);
  assert.match(index, /id="showPlaceholderFailuresInput"/);
  assert.match(index, />Placeholder failure leaves</);
  assert.match(app, /showPlaceholderFailuresInput/);
  assert.match(app, /function isPlaceholderFailureNode\(node\)/);
  assert.match(app, /label === 'failure' \|\| id\.endsWith\(':failure'\)/);
  assert.match(app, /function isFailureLikeNode\(node\)/);
});

test('GraphML visualizer separates node color roles from information-flow shapes', () => {
  const app = readFileSync(appPath, 'utf8');

  assert.match(app, /function classifyVisualRole\(values, type, category, nodeKind\)/);
  assert.match(app, /function classifyVisualShape\(values, type, category, nodeKind\)/);
  assert.match(app, /node\[visualRole = "action-line"\]/);
  assert.match(app, /node\[visualRole = "info-processing"\]/);
  assert.match(app, /node\[visualShape = "backward-triangle"\]/);
  assert.match(app, /node\[visualShape = "double-triangle"\]/);
  assert.match(app, /node\[visualShape = "square"\]/);
});
