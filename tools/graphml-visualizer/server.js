#!/usr/bin/env node

import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { access, copyFile, mkdir, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import minecraftData from 'minecraft-data';
import {
  installHippocampalProposalIntoTaskMemory,
  listHippocampalProposals,
  updateHippocampalProposalStatus,
  wireHippocampalProposalIntoGraphML,
} from './hippocampal_proposals.js';
import { deleteTaskMemoryChain, editTaskMemoryNode } from './chain_management.js';
import { getInternalSkillDocs, resolveInternalSkillSourceSnippet } from '../../src/agent/internal_skill_docs.js';
import { applyMemoryGraphEdit, refreshStaticMemoryGraphAsset } from '../../src/mindcraft/memory_visualizer.js';
import { ConceptPublication, readConceptPublication } from '../../src/native/concept_publication.js';
import { conceptNameKey } from './public/concept-name.js';
import { buildConceptCatalog } from './concept_catalog.js';
import { createNativeMemoryReader } from './native_memory.js';
import { createMotorCatalogReader, motorControls } from './primitive_motor_catalog.js';
import { cognitionRequest, createLiveMotorControl, isLocalMotorRequest } from './live-motors.js';
import { createConceptAttentionControl, isLocalConceptRequest } from './concept-attention.js';
import { createBlobMotifService } from './blob-motif-service.js';
import { createConceptTeaching } from './concept-teaching.js';
import { createLearningService } from './learning-service.js';
import { createLearningTouchServer } from './learning-touch-server.js';
import { createSimilarGraphLibrary } from './similar-graph-library.js';
import { validateDotterQuery } from './concept-dotter.js';
import { createGraphletWiring, graphletTargets, graphletWiringPath } from './graphlet-wiring.js';
import { createAutoportingStore } from './autoporting_store.js';
import { parkourMonitorPath } from '../../src/native/parkour/autoporting.js';
import { createActionConcepts } from './action-concepts.js';
import { createActionPlayback } from './action-playback.js';
import { createStmSessions } from './stm-sessions.js';
import { listDeletedLearning } from '../../src/native/learning_archive.js';
import { publicSkill, readMimicSkills } from '../../src/native/mimic_patterns.js';
import { botLogDirectory } from '../../src/utils/log_paths.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, 'public');
const configFile = path.join(__dirname, 'config.local.json');
const cliBaseDir = process.env.INIT_CWD || process.cwd();
const repoRoot = path.resolve(__dirname, '..', '..');
const readNativeMemory = createNativeMemoryReader(repoRoot);
const autoporting = createAutoportingStore(repoRoot);
const readMotorCatalog = createMotorCatalogReader(repoRoot);
const readMotorControls = async () => motorControls(await readMotorCatalog());
const controlMotor = createLiveMotorControl({ getMotors: readMotorControls });
const controlConceptAttention = createConceptAttentionControl();
const graphSessionDirectory = path.join(botLogDirectory('andy', 'shortTermMemory', repoRoot), 'graph-sessions');
const longTermMemoryDirectory = path.join(repoRoot, 'bots', 'andy', 'long-term-memory');
const similarGraphs = createSimilarGraphLibrary(longTermMemoryDirectory, { sessionDirectory: graphSessionDirectory });
const graphletVariants = createSimilarGraphLibrary(longTermMemoryDirectory, {
  sessionDirectory: graphSessionDirectory, splitNodeAttributes: true
});
const graphletWiring = createGraphletWiring(graphletWiringPath(repoRoot, 'andy'));
const graphletPublication = new ConceptPublication(path.join(repoRoot, 'bots', 'andy', 'concept state', 'graphlet-activation.json'));
let teaching;
const blobMotifs = createBlobMotifService({ recordingDirectory: graphSessionDirectory, similarGraphs, graphletVariants,
  graphletWiring, graphletPublication, getTeaching: () => teaching });
const occupiedConceptNames = new Set((await buildConceptCatalog(repoRoot)).nodes
  .filter(({ kind }) => ['observe', 'internal', 'route'].includes(kind)).map(({ label }) => conceptNameKey(label)));
teaching = createConceptTeaching({ file: path.join(longTermMemoryDirectory, 'concept-teaching.json'), occupiedNames: occupiedConceptNames,
  acquireLive: () => blobMotifs.acquireLive({ record: false }), getStructures: () => graphletWiring.compiled });
const actionPlayback = createActionPlayback();
const actionConcepts = createActionConcepts({
  file: path.join(longTermMemoryDirectory, 'action-concepts.json'),
  shortTermDirectory: path.dirname(graphSessionDirectory),
  playback: actionPlayback,
});
const stm = createStmSessions(path.dirname(graphSessionDirectory), { patternLabels: actionConcepts.patternLabels });
const learningDirectory = path.join(longTermMemoryDirectory, 'learning');
const learning = createLearningService({ directory: learningDirectory,
  acquireLive: () => blobMotifs.acquireLive(), getMotors: readMotorControls });
let touch, pairing;
const blockIds = minecraftData('1.21.11').blocksArray.map(({ name }) => `minecraft:${name}`).sort();
const blockIdSet = new Set(blockIds);
const hippocampalProposalDir = path.join(repoRoot, 'bots', 'andy', 'hippocampal-proposals');
const andyTaskMemoryPath = path.join(repoRoot, 'bots', 'andy', 'task_memories.json');
const andyGraphEditsPath = path.join(repoRoot, 'bots', 'andy', 'memory_graph_edits.json');
const conceptReplayDirectory = path.join(repoRoot, 'bots', 'andy', 'path-plan log');
const conceptReplayName = name => path.basename(name) === name && /_(?:concept_search|conceptgrow|construct_nether_concept)[_.]/.test(name) && name.endsWith('.jsonl');

const defaultConfig = {
  host: '127.0.0.1',
  port: 8766,
  file: null,
  watchDir: null,
};

const vendorFiles = new Map([
  ['/vendor/layout-base.js', path.join(__dirname, 'node_modules', 'layout-base', 'layout-base.js')],
  ['/vendor/cose-base.js', path.join(__dirname, 'node_modules', 'cose-base', 'cose-base.js')],
  ['/vendor/cytoscape.min.js', path.join(__dirname, 'node_modules', 'cytoscape', 'dist', 'cytoscape.min.js')],
  ['/vendor/cytoscape-fcose.js', path.join(__dirname, 'node_modules', 'cytoscape-fcose', 'cytoscape-fcose.js')],
]);

const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.graphml', 'application/xml; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
]);

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  printHelp();
  process.exit(0);
}

const activeConfigFile = args.config ? resolveUserPath(args.config, cliBaseDir) : configFile;
const fileConfig = await loadConfig(activeConfigFile);
const config = normalizeConfig({
  ...defaultConfig,
  ...fileConfig,
  ...args,
}, cliBaseDir);

const explicitPort = Boolean(args.port);
const clients = new Set();
const state = {
  file: config.file,
  watchDir: config.watchDir,
  watcher: null,
  lastKey: null,
  debounceTimer: null,
};

await installWatcher();
stm.start();

const server = createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (error) {
    sendJson(res, 500, {
      ok: false,
      error: error.message || String(error),
    });
  }
});
server.on('close', () => {
  closeLearningTouch();
  void stm.close();
  void actionPlayback.stop();
  void learning.stop().finally(() => blobMotifs.close());
});

startServer(server, config.port, config.host);

async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || `${config.host}:${config.port}`}`);

  if (url.pathname === '/api/concept-teaching/live' && req.method === 'POST') {
    if (!isLocalConceptRequest(req, config.host)) return sendJson(res, 403, { error: 'Teaching requires the local Concept Monitor.' });
    const release = blobMotifs.acquireLive({ record: false });
    res.once('close', release);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(': teaching view enabled\n\n');
    return;
  }

  if (url.pathname === '/api/concept-teaching') {
    const mutate = req.method === 'POST';
    if (!['GET', 'POST'].includes(req.method) || !isLocalConceptRequest(req, config.host, mutate)) {
      return sendJson(res, 403, { error: 'Teaching requires the local Concept Monitor.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    if (!mutate) {
      const id = url.searchParams.get('concept');
      if (!id) return sendJson(res, 200, teaching.status());
      try { return sendJson(res, 200, teaching.inspect(id, url.searchParams.get('example'))); }
      catch (error) { if (!error.status) throw error; return sendJson(res, error.status, { error: error.message }); }
    }
    let input;
    try { input = await readJsonBody(req, { maxBytes: 16384 }); }
    catch (error) { return sendJson(res, 400, { error: error.message }); }
    try {
      const response = await teaching.change(input);
      if (input.action === 'set-exclusion') blobMotifs.graphRulesChanged();
      else blobMotifs.teachingChanged();
      return sendJson(res, 200, response);
    } catch (error) {
      if (!error.status) throw error;
      return sendJson(res, error.status, { error: error.message });
    }
  }

  if (url.pathname === '/api/autoporting' && req.method === 'GET') {
    return sendJson(res, 200, await autoporting.read());
  }
  if (url.pathname === '/api/autoporting' && req.method === 'PUT') {
    if (!isLocalMotorRequest(req, config.host)) {
      return sendJson(res, 403, { error: 'Saving Autoporting requires the local visualizer.' });
    }
    let input;
    try {
      input = await readJsonBody(req, { maxBytes: 8 * 1024 });
    } catch (error) {
      return sendJson(res, 400, { error: error.message });
    }
    try {
      return sendJson(res, 200, await autoporting.save(input));
    } catch (error) {
      if (!error.status) throw error;
      return sendJson(res, error.status, { error: error.message });
    }
  }

  if (url.pathname === '/api/autoporting/live' && req.method === 'POST') {
    if (!isLocalConceptRequest(req, config.host)) {
      return sendJson(res, 403, { error: 'Autoporting Live requires the local visualizer.' });
    }
    const release = blobMotifs.acquireLive();
    res.once('close', release);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(': Autoporting Live enabled\n\n');
    return;
  }

  if (url.pathname === '/api/autoporting/parkour-spatial' && req.method === 'GET') {
    if (!isLocalConceptRequest(req, config.host, false)) return sendJson(res, 403, { error: 'PARKOUR needs the local visualizer.' });
    return sendJson(res, 200, blobMotifs.spatialFrame());
  }

  if (url.pathname === '/api/autoporting/parkour' && req.method === 'GET') {
    if (!isLocalConceptRequest(req, config.host, false)) return sendJson(res, 403, { error: 'PARKOUR needs the local visualizer.' });
    const status = await readFile(parkourMonitorPath(repoRoot), 'utf8').then(JSON.parse).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    return sendJson(res, 200, status);
  }

  if (url.pathname === '/api/action-concepts') return routeActionConcepts(req, res, url);
  if (url.pathname === '/api/stm') return routeStm(req, res, url);

  if (url.pathname === '/api/learning') return routeLearning(req, res, url);

  if (url.pathname === '/api/live-motors') {
    if (req.method !== 'POST' || !isLocalMotorRequest(req, config.host)) {
      return sendJson(res, 403, { error: 'Live motors require the local visualizer.' });
    }
    let input;
    try {
      input = await readJsonBody(req, { maxBytes: 1024 });
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error();
    } catch {
      return sendJson(res, 400, { error: 'Invalid motor request.' });
    }
    try {
      return sendJson(res, 200, await controlMotor(input));
    } catch (error) {
      return sendJson(res, error.status ?? 503, {
        error: error.code === 'DIRECT_TELEOP_ACTIVE' ? 'Release direct Minecraft control first.'
          : error.status ? error.message : 'Andy did not acknowledge the motor request.',
      });
    }
  }

  if (url.pathname === '/api/primitive-motors' && req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    const catalog = await readMotorCatalog();
    if (url.searchParams.get('revision') === catalog.revision) {
      res.writeHead(304);
      return res.end();
    }
    sendJson(res, 200, catalog);
    return;
  }

  if (url.pathname === '/api/native-memory' && req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    const memory = await readNativeMemory();
    if (url.searchParams.get('revision') === memory.revision) { res.writeHead(204); res.end(); return; }
    sendJson(res, 200, memory);
    return;
  }

  if (url.pathname === '/api/concept-attention') {
    const mutate=req.method==='POST';
    if(!['GET','POST'].includes(req.method)||!isLocalConceptRequest(req,config.host,mutate))return sendJson(res,403,{error:'Concept attention requires the local monitor.'});
    try {
      let text='';if(mutate)for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>1024)return sendJson(res,413,{error:'Concept setting is too large.'});}
      let input={};if(mutate){try{input=JSON.parse(text);}catch{return sendJson(res,400,{error:'JSON intensity required.'});}}
      if(!input||typeof input!=='object'||Array.isArray(input))return sendJson(res,400,{error:'JSON intensity required.'});
      return sendJson(res,200,await controlConceptAttention(input));
    }catch(error){return sendJson(res,error.statusCode??503,{available:false,error:error.message});}
  }

  if (url.pathname === '/api/blob-motif-library') {
    if (req.method !== 'GET' || !isLocalConceptRequest(req, config.host, false)) {
      return sendJson(res, 403, { error: 'Similar graphs require the local Concept Monitor.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const type = url.searchParams.get('type') ?? 'relation';
    const offset = Number(url.searchParams.get('offset') ?? '0');
    const order = url.searchParams.get('order') ?? 'recent';
    const view = url.searchParams.get('view') ?? 'templates';
    if (!['relation', 'attributed'].includes(type) || !['recent', 'frequency'].includes(order)
      || !['templates', 'variants'].includes(view) || !Number.isSafeInteger(offset) || offset < 0) {
      return sendJson(res, 400, { error: 'Invalid similar graph page.' });
    }
    try {
      const library = view === 'variants' ? graphletVariants : similarGraphs;
      return sendJson(res, 200, await library.page(type, offset, order));
    } catch (error) {
      console.warn(`[similar graphs] ${error.message}`);
      return sendJson(res, 500, { error: 'Could not read graphlets from long-term memory.' });
    }
  }

  if (url.pathname === '/api/concept-dotter') {
    if (req.method !== 'POST' || !isLocalConceptRequest(req, config.host)) {
      return sendJson(res, 403, { error: 'Dotter requires the local Concept Monitor.' });
    }
    let query;
    try {
      query = validateDotterQuery(await readJsonBody(req, { maxBytes: 4096 }));
    } catch (error) {
      return sendJson(res, 400, { error: error.message });
    }
    try {
      return sendJson(res, 200, await similarGraphs.findMatches(query));
    } catch (error) {
      console.warn(`[concept dotter] ${error.message}`);
      return sendJson(res, 500, { error: 'Could not search the saved graphs.' });
    }
  }

  if (url.pathname === '/api/graphlet-wiring') {
    const mutate = req.method === 'POST';
    if (!['GET', 'POST'].includes(req.method) || !isLocalConceptRequest(req, config.host, mutate)) {
      return sendJson(res, 403, { error: 'Graphlet wiring requires the local Concept Monitor.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const catalog = graphletTargets((await buildConceptCatalog(repoRoot)).nodes).map(({ concept_id, label }) => [concept_id, { id: concept_id, label }]);
    const targets = new Map(catalog);
    for (const entry of teaching.observedConcepts()) if (!targets.has(entry.id)) targets.set(entry.id, entry);
    if (mutate) {
      let conceptId, graph;
      try {
        ({ conceptId, graph } = await readJsonBody(req, { maxBytes: 4096 }));
        if (!targets.has(conceptId)) throw new Error('Choose an existing observed concept.');
        if (graph !== null) {
          const query = validateDotterQuery(graph);
          for (const attributes of query.nodeAttributes.values()) {
            if (attributes.blockId && !blockIdSet.has(attributes.blockId)) throw new Error('Choose a block from the material list.');
          }
        }
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
      try {
        await graphletWiring.set(conceptId, graph);
        teaching.structureChanged();
        blobMotifs.graphRulesChanged();
      } catch (error) {
        console.warn(`[graphlet wiring] ${error.message}`);
        return sendJson(res, 500, { error: 'Could not save graphlet wiring.' });
      }
    }
    return sendJson(res, 200, { targets: [...targets.values()],
      blockIds, rules: Object.fromEntries(graphletWiring.rules) });
  }

  if (url.pathname === '/api/blob-motifs') {
    const mutate = req.method === 'POST';
    if (!['GET', 'POST'].includes(req.method) || !isLocalConceptRequest(req, config.host, mutate)) {
      return sendJson(res, 403, { error: 'Recurring graphs require the local Concept Monitor.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    if (!mutate) return sendJson(res, 200, blobMotifs.status());
    let input;
    try { input = await readJsonBody(req, { maxBytes: 1024 }); }
    catch (error) { return sendJson(res, 400, { error: error.message }); }
    if (input?.operation === 'analyze' && Object.keys(input).length === 1) {
      return sendJson(res, 200, blobMotifs.analyze());
    }
    if (input?.operation === 'set_live' && Object.keys(input).length === 2 && typeof input.enabled === 'boolean') {
      return sendJson(res, 200, blobMotifs.setLive(input.enabled));
    }
    return sendJson(res, 400, { error: 'Choose Analyze Current View or change Live.' });
  }

  if (url.pathname === '/api/concept-live' && req.method === 'GET') {
    sendJson(res, 200, await readConceptPublication(path.join(repoRoot, 'bots', 'andy', 'concept state', 'latest.json')));
    return;
  }

  if (url.pathname === '/api/concept-web' && req.method === 'GET') {
    sendJson(res, 200, await buildConceptCatalog(repoRoot, graphletWiring.rules));
    return;
  }

  const activationDirectory = path.join(repoRoot, 'bots', 'andy', 'debug logs');
  const activationName = name => path.basename(name) === name && /^concept_v2_[A-Za-z0-9_.-]+\.jsonl$/.test(name);

  if (url.pathname === '/api/concept-replay/logs' && req.method === 'GET') {
    const entries = await readdir(conceptReplayDirectory, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return []; throw error;
    });
    const logs = await Promise.all(entries.filter(entry => entry.isFile() && conceptReplayName(entry.name)).map(async entry => {
      const details = await stat(path.join(conceptReplayDirectory, entry.name));
      return { name: entry.name, size: details.size, modified: details.mtimeMs };
    }));
    const activationEntries = await readdir(activationDirectory, {withFileTypes:true}).catch(error => {
      if(error.code==='ENOENT')return []; throw error;
    });
    logs.push(...await Promise.all(activationEntries.filter(e=>e.isFile()&&activationName(e.name)).map(async entry=>{
      const details=await stat(path.join(activationDirectory,entry.name));
      return {name:entry.name,size:details.size,modified:details.mtimeMs};
    })));
    sendJson(res, 200, { logs: logs.sort((a, b) => b.modified - a.modified).slice(0, 100) });
    return;
  }
  if (url.pathname === '/api/concept-replay/log' && req.method === 'GET') {
    const name = url.searchParams.get('name') || '';
    if (!conceptReplayName(name) && !activationName(name)) { sendJson(res, 400, { error: 'Choose a native concept recording from the list.' }); return; }
    const recordingDirectory = activationName(name) ? activationDirectory : conceptReplayDirectory;
    const target = path.join(recordingDirectory, name);
    const details = await stat(target).catch(() => null);
    if (!details?.isFile() || details.size > 64 * 1024 * 1024) { sendJson(res, 404, { error: 'Recording unavailable or larger than 64 MiB.' }); return; }
    // Reject symlinks to keep this read-only endpoint confined to the native log directory.
    const real = await realpath(target);
    if (path.dirname(real) !== await realpath(recordingDirectory)) {
      sendJson(res, 400, { error: 'Recording must be in the native concept log directory.' }); return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    createReadStream(real).pipe(res); return;
  }

  if (url.pathname === '/api/status' && req.method === 'GET') {
    const latest = await getActiveGraphML();
    sendJson(res, 200, {
      ok: true,
      file: state.file,
      watchDir: state.watchDir,
      watching: Boolean(state.watcher),
      latest,
    });
    return;
  }

  if (url.pathname === '/api/latest' && req.method === 'GET') {
    const latest = await getActiveGraphML();
    sendJson(res, latest ? 200 : 404, {
      ok: Boolean(latest),
      latest,
      error: latest ? null : 'No .graphml file is configured or available in the watch directory.',
    });
    return;
  }

  if (url.pathname === '/api/graphml' && req.method === 'GET') {
    const source = url.searchParams.get('source') || 'active';
    const target = source === 'file' && state.file
      ? await describeGraphMLFile(state.file)
      : await getActiveGraphML();

    if (!target) {
      sendJson(res, 404, {
        ok: false,
        error: 'No GraphML file is configured or available.',
      });
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-GraphML-Filename': encodeURIComponent(target.filename),
      'X-GraphML-Path': encodeURIComponent(target.path),
    });
    createReadStream(target.path).pipe(res);
    return;
  }

  if (url.pathname === '/api/internal-skill-docs' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      docs: getInternalSkillDocs(),
    });
    return;
  }

  if (url.pathname === '/api/source-snippet' && req.method === 'GET') {
    try {
      const snippet = await resolveInternalSkillSourceSnippet({
        skill: url.searchParams.get('skill') || '',
        step: url.searchParams.get('step') || '',
        ref: url.searchParams.get('ref') || '0',
        repoRoot,
      });
      sendJson(res, 200, {
        ok: true,
        snippet,
      });
    } catch (error) {
      sendJson(res, 404, {
        ok: false,
        error: error.message || String(error),
      });
    }
    return;
  }

  if (url.pathname === '/api/graphml/save' && req.method === 'POST') {
    const body = await readJsonBody(req, { maxBytes: 20 * 1024 * 1024 });
    const target = await getActiveGraphML();

    if (!target) {
      sendJson(res, 404, {
        ok: false,
        error: 'No active GraphML file is configured for saving. Start with --file or --watch-dir.',
      });
      return;
    }

    const expectedPath = body.expectedPath ? resolveUserPath(body.expectedPath, cliBaseDir) : null;
    if (expectedPath && expectedPath !== target.path) {
      sendJson(res, 409, {
        ok: false,
        error: `Active GraphML changed to ${target.path}; refusing to overwrite ${expectedPath}.`,
        latest: target,
      });
      return;
    }

    const graphml = typeof body.graphml === 'string' ? body.graphml : '';
    if (!isLikelyGraphML(graphml)) {
      sendJson(res, 400, {
        ok: false,
        error: 'Save payload does not look like GraphML XML.',
      });
      return;
    }

    const backupPath = await backupGraphML(target.path);
    await writeFile(target.path, graphml, 'utf8');
    state.lastKey = null;
    await broadcastIfChanged('save');

    sendJson(res, 200, {
      ok: true,
      path: target.path,
      filename: target.filename,
      backupPath,
      latest: await describeGraphMLFile(target.path),
    });
    return;
  }

  if (url.pathname === '/api/nodes/edit' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const target = await getActiveGraphML();
    if (!target) {
      sendJson(res, 404, {
        ok: false,
        error: 'No active GraphML file is configured for node editing. Start with --file or --watch-dir.',
      });
      return;
    }

    const expectedPath = body.expectedPath ? resolveUserPath(body.expectedPath, cliBaseDir) : null;
    if (expectedPath && expectedPath !== target.path) {
      sendJson(res, 409, {
        ok: false,
        error: `Active GraphML changed to ${target.path}; refusing to edit ${expectedPath}.`,
        latest: target,
      });
      return;
    }

    const type = body.operation === 'rename' ? 'rename_node' : body.operation === 'delete' ? 'delete_node' : '';
    if (!type) {
      sendJson(res, 400, { ok: false, error: 'Node edit operation must be rename or delete.' });
      return;
    }

    const operation = {
      type,
      nodeId: body.nodeId,
      label: body.label,
      rawCommand: body.rawCommand,
      chainIds: body.chainIds,
    };
    const previousTaskMemoryRaw = await readFile(andyTaskMemoryPath, 'utf8');
    const previousGraphEditsRaw = await readFile(andyGraphEditsPath, 'utf8').catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
    const taskMemoryBackupPath = await backupFile(andyTaskMemoryPath, '.task-memory-backups');
    const graphmlBackupPath = await backupGraphML(target.path);

    let edit = null;
    try {
      edit = await editTaskMemoryNode({
        taskMemoryPath: andyTaskMemoryPath,
        operation,
        agentName: 'andy',
      });
      applyMemoryGraphEdit({
        botsDir: path.join(repoRoot, 'bots'),
        agentName: 'andy',
        operation,
      });
      refreshStaticMemoryGraphAsset(repoRoot);
    } catch (error) {
      await writeFile(andyTaskMemoryPath, previousTaskMemoryRaw, 'utf8');
      if (previousGraphEditsRaw == null) {
        await rm(andyGraphEditsPath, { force: true });
      } else {
        await writeFile(andyGraphEditsPath, previousGraphEditsRaw, 'utf8');
      }
      refreshStaticMemoryGraphAsset(repoRoot);
      sendJson(res, 400, {
        ok: false,
        error: error.message || String(error),
      });
      return;
    }

    state.lastKey = null;
    await broadcastIfChanged(`node-${body.operation}`);
    sendJson(res, 200, {
      ok: true,
      operation: body.operation,
      nodeId: body.nodeId,
      coreUpdated: edit.coreUpdated,
      chainId: edit.entry?.id || null,
      taskMemoryPath: andyTaskMemoryPath,
      taskMemoryBackupPath,
      graphmlPath: target.path,
      graphmlBackupPath,
      latest: await describeGraphMLFile(target.path),
    });
    return;
  }

  const chainDeleteMatch = url.pathname.match(/^\/api\/chains\/([^/]+)$/);
  if (chainDeleteMatch && req.method === 'DELETE') {
    const chainId = decodeURIComponent(chainDeleteMatch[1]);
    const body = await readJsonBody(req);
    const target = await getActiveGraphML();

    if (!target) {
      sendJson(res, 404, {
        ok: false,
        error: 'No active GraphML file is configured for chain deletion. Start with --file or --watch-dir.',
      });
      return;
    }

    const expectedPath = body.expectedPath ? resolveUserPath(body.expectedPath, cliBaseDir) : null;
    if (expectedPath && expectedPath !== target.path) {
      sendJson(res, 409, {
        ok: false,
        error: `Active GraphML changed to ${target.path}; refusing to delete from ${expectedPath}.`,
        latest: target,
      });
      return;
    }

    const previousTaskMemoryRaw = await readFile(andyTaskMemoryPath, 'utf8');
    const taskMemoryBackupPath = await backupFile(
      andyTaskMemoryPath,
      '.task-memory-backups',
    );
    const graphmlBackupPath = await backupGraphML(target.path);

    let deletion = null;
    try {
      deletion = await deleteTaskMemoryChain({
        taskMemoryPath: andyTaskMemoryPath,
        chainId,
        agentName: 'andy',
      });
      refreshStaticMemoryGraphAsset(repoRoot);

      const refreshedGraphml = await readFile(target.path, 'utf8');
      const instructionNodeId = `agent:andy:instruction:${chainId}`;
      if (refreshedGraphml.includes(`id="${instructionNodeId}"`)) {
        throw new Error(`GraphML refresh still contains deleted chain ${chainId}.`);
      }
    } catch (error) {
      await writeFile(andyTaskMemoryPath, previousTaskMemoryRaw, 'utf8');
      refreshStaticMemoryGraphAsset(repoRoot);
      sendJson(res, 400, {
        ok: false,
        error: error.message || String(error),
      });
      return;
    }

    state.lastKey = null;
    await broadcastIfChanged('chain-delete');

    sendJson(res, 200, {
      ok: true,
      chainId,
      instruction: deletion.entry.instruction || deletion.entry.goal || chainId,
      taskMemoryPath: andyTaskMemoryPath,
      taskMemoryBackupPath,
      graphmlPath: target.path,
      graphmlBackupPath,
      latest: await describeGraphMLFile(target.path),
    });
    return;
  }

  if (url.pathname === '/api/hippocampal/proposals' && req.method === 'GET') {
    const status = url.searchParams.get('status') || null;
    const proposals = await listHippocampalProposals({
      proposalDir: hippocampalProposalDir,
      status,
    });
    sendJson(res, 200, {
      ok: true,
      proposalDir: hippocampalProposalDir,
      status,
      count: proposals.length,
      proposals,
    });
    return;
  }

  const proposalStatusMatch = url.pathname.match(/^\/api\/hippocampal\/proposals\/([^/]+)\/status$/);
  if (proposalStatusMatch && req.method === 'POST') {
    const filename = decodeURIComponent(proposalStatusMatch[1]);
    const body = await readJsonBody(req);
    const updated = await updateHippocampalProposalStatus({
      proposalDir: hippocampalProposalDir,
      filename,
      status: body.status,
      note: body.note || '',
      metadata: body.metadata || {},
    });
    sendJson(res, 200, {
      ok: true,
      ...updated,
    });
    return;
  }

  const proposalWireMatch = url.pathname.match(/^\/api\/hippocampal\/proposals\/([^/]+)\/wire$/);
  if (proposalWireMatch && req.method === 'POST') {
    const filename = decodeURIComponent(proposalWireMatch[1]);
    const body = await readJsonBody(req);
    const target = await getActiveGraphML();

    if (!target) {
      sendJson(res, 404, {
        ok: false,
        error: 'No active GraphML file is configured for hippocampal proposal wiring. Start with --file or --watch-dir.',
      });
      return;
    }

    const expectedPath = body.expectedPath ? resolveUserPath(body.expectedPath, cliBaseDir) : null;
    if (expectedPath && expectedPath !== target.path) {
      sendJson(res, 409, {
        ok: false,
        error: `Active GraphML changed to ${target.path}; refusing to wire into ${expectedPath}.`,
        latest: target,
      });
      return;
    }

    const proposals = await listHippocampalProposals({
      proposalDir: hippocampalProposalDir,
      status: 'ready_for_wire',
    });
    const selected = proposals.find(proposal => proposal.filename === filename);
    if (!selected || !selected.proposal) {
      sendJson(res, 404, {
        ok: false,
        error: `No ready hippocampal proposal found for ${filename}.`,
      });
      return;
    }

    const graphml = await readFile(target.path, 'utf8');
    let wiredPreview = null;
    let taskMemoryInstall = null;
    let backupPath = null;
    let previousTaskMemoryRaw = null;
    let taskMemoryMutated = false;
    try {
      wiredPreview = wireHippocampalProposalIntoGraphML({
        graphml,
        proposal: selected.proposal,
        agentName: 'andy',
      });
      backupPath = await backupGraphML(target.path);
      try {
        previousTaskMemoryRaw = await readFile(andyTaskMemoryPath, 'utf8');
      } catch (error) {
        if (error.code !== 'ENOENT') {
          throw error;
        }
      }
      taskMemoryInstall = await installHippocampalProposalIntoTaskMemory({
        taskMemoryPath: andyTaskMemoryPath,
        proposal: selected.proposal,
      });
      taskMemoryMutated = true;
      refreshStaticMemoryGraphAsset(repoRoot);

      const refreshedGraphml = await readFile(target.path, 'utf8');
      if (!refreshedGraphml.includes(wiredPreview.chainId)) {
        throw new Error(`GraphML refresh did not include approved chain ${wiredPreview.chainId}.`);
      }
    } catch (error) {
      if (taskMemoryMutated) {
        try {
          if (previousTaskMemoryRaw == null) {
            await rm(andyTaskMemoryPath, { force: true });
          } else {
            await writeFile(andyTaskMemoryPath, previousTaskMemoryRaw, 'utf8');
          }
          refreshStaticMemoryGraphAsset(repoRoot);
        } catch (rollbackError) {
          console.warn(`Failed to roll back hippocampal proposal install: ${rollbackError.message}`);
        }
      }
      sendJson(res, 400, {
        ok: false,
        error: error.message || String(error),
      });
      return;
    }

    const updated = await updateHippocampalProposalStatus({
      proposalDir: hippocampalProposalDir,
      filename,
      status: 'wired',
      note: `Installed into ${andyTaskMemoryPath} and regenerated ${target.path}`,
      metadata: {
        task_memory_path: andyTaskMemoryPath,
        task_memory_action: taskMemoryInstall.action,
        task_memory_entry_id: taskMemoryInstall.entry.id,
        graphml_path: target.path,
        graphml_backup_path: backupPath,
        chain_id: wiredPreview.chainId,
        nodes_added: wiredPreview.nodeCount,
        edges_added: wiredPreview.edgeCount,
      },
    });

    state.lastKey = null;
    await broadcastIfChanged('hippocampal-wire');

    sendJson(res, 200, {
      ok: true,
      filename,
      chainId: wiredPreview.chainId,
      nodesAdded: wiredPreview.nodeCount,
      edgesAdded: wiredPreview.edgeCount,
      taskMemoryPath: andyTaskMemoryPath,
      taskMemoryAction: taskMemoryInstall.action,
      backupPath,
      latest: await describeGraphMLFile(target.path),
      proposal: updated.proposal,
    });
    return;
  }

  if (url.pathname === '/api/config' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const next = normalizeConfig({
      file: body.file === '' ? null : body.file ?? state.file,
      watchDir: body.watchDir === '' ? null : body.watchDir ?? state.watchDir,
    }, cliBaseDir);

    await validateOptionalFile(next.file);
    await validateOptionalDirectory(next.watchDir);

    state.file = next.file;
    state.watchDir = next.watchDir;
    state.lastKey = null;
    await installWatcher();
    await broadcastIfChanged('config');

    sendJson(res, 200, {
      ok: true,
      file: state.file,
      watchDir: state.watchDir,
      latest: await getActiveGraphML(),
      watching: Boolean(state.watcher),
    });
    return;
  }

  if (url.pathname === '/api/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  if (vendorFiles.has(url.pathname)) {
    await serveFile(res, vendorFiles.get(url.pathname));
    return;
  }

  const filePath = url.pathname === '/'
    ? path.join(publicDir, 'index.html')
    : path.join(publicDir, sanitizeStaticPath(url.pathname));

  if (!filePath.startsWith(publicDir)) {
    sendJson(res, 403, { ok: false, error: 'Forbidden' });
    return;
  }

  await serveFile(res, filePath);
}

async function serveFile(res, filePath) {
  try {
    await access(filePath);
    const ext = path.extname(filePath);
    const isVendor = filePath.includes(`${path.sep}node_modules${path.sep}`);
    res.writeHead(200, {
      'Content-Type': mimeTypes.get(ext) || 'application/octet-stream',
      'Cache-Control': isVendor ? 'public, max-age=3600' : 'no-store',
    });
    createReadStream(filePath).pipe(res);
  } catch {
    sendJson(res, 404, {
      ok: false,
      error: `Not found: ${path.basename(filePath)}`,
    });
  }
}

async function getActiveGraphML() {
  if (state.watchDir) {
    return findLatestGraphML(state.watchDir);
  }

  if (state.file) {
    return describeGraphMLFile(state.file);
  }

  return null;
}

async function findLatestGraphML(directory) {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const files = await Promise.all(entries
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.graphml'))
      .map(async (entry) => describeGraphMLFile(path.join(directory, entry.name))));

    return files
      .filter(Boolean)
      .sort((a, b) => b.mtimeMs - a.mtimeMs || a.filename.localeCompare(b.filename))[0] || null;
  } catch {
    return null;
  }
}

async function describeGraphMLFile(filePath) {
  if (!filePath) {
    return null;
  }

  try {
    const details = await stat(filePath);
    if (!details.isFile()) {
      return null;
    }

    return {
      path: filePath,
      filename: path.basename(filePath),
      directory: path.dirname(filePath),
      size: details.size,
      mtimeMs: details.mtimeMs,
      mtime: details.mtime.toISOString(),
    };
  } catch {
    return null;
  }
}

async function installWatcher() {
  if (state.watcher) {
    state.watcher.close();
    state.watcher = null;
  }

  const watchTarget = state.watchDir || (state.file ? path.dirname(state.file) : null);
  if (!watchTarget) {
    return;
  }

  try {
    await validateOptionalDirectory(watchTarget);
    state.watcher = watch(watchTarget, { persistent: false }, (_event, filename) => {
      if (filename && !String(filename).toLowerCase().endsWith('.graphml')) {
        return;
      }
      clearTimeout(state.debounceTimer);
      state.debounceTimer = setTimeout(() => {
        broadcastIfChanged('watch').catch((error) => {
          console.warn(`GraphML watch update failed: ${error.message}`);
        });
      }, 250);
    });
  } catch (error) {
    console.warn(`GraphML watch disabled: ${error.message}`);
  }
}

async function broadcastIfChanged(reason) {
  const latest = await getActiveGraphML();
  const key = latest ? `${latest.path}:${latest.mtimeMs}:${latest.size}` : 'none';
  if (key === state.lastKey) {
    return;
  }

  state.lastKey = key;
  broadcast('graphml-updated', {
    reason,
    latest,
  });
}

function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    client.write(payload);
  }
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload, null, 2));
}

function closeLearningTouch() {
  touch?.close();
  touch = null;
  pairing = null;
}

async function routeActionConcepts(req, res, url) {
  const mutate = req.method === 'POST';
  if (!['GET', 'POST'].includes(req.method) || !isLocalConceptRequest(req, config.host, mutate)) {
    return sendJson(res, 403, { error: 'Action Concepts requires the local visualizer.' });
  }
  try {
    if (mutate) {
      let input;
      try { input = await readJsonBody(req, { maxBytes: 4096 }); }
      catch { return sendJson(res, 400, { error: 'Invalid Action Concepts request.' }); }
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return sendJson(res, 400, { error: 'Invalid Action Concepts request.' });
      }
      return sendJson(res, 200, await actionConcepts.change(input));
    }
    const params = url.searchParams;
    if (params.has('recordings')) return sendJson(res, 200, { recordings: await actionConcepts.recordings() });
    if (params.has('timeline')) return sendJson(res, 200, await actionConcepts.timeline({
      recording: params.get('recording') || undefined,
      live: params.has('live'),
      from: params.has('from') ? Number(params.get('from')) : undefined,
      to: params.has('to') ? Number(params.get('to')) : undefined,
    }));
    if (params.has('sample')) {
      return sendJson(res, 200, await actionConcepts.readSample(params.get('concept'), params.get('sample')));
    }
    if (params.has('playback')) return sendJson(res, 200, { playback: actionPlayback.status() });
    return sendJson(res, 200, await actionConcepts.catalog());
  } catch (error) {
    if (!error.status) throw error;
    return sendJson(res, error.status, { error: error.message });
  }
}

async function routeStm(req, res, url) {
  const mutate = req.method === 'POST';
  if (!['GET', 'POST'].includes(req.method) || !isLocalConceptRequest(req, config.host, mutate)) {
    return sendJson(res, 403, { error: 'STM recordings are available through the local visualizer.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  const id = url.searchParams.get('session');
  const tick = url.searchParams.get('tick');
  try {
    if (mutate) return sendJson(res, 200, await stm.keep(id));
    if (!id) return sendJson(res, 200, { sessions: await stm.list() });
    if (url.searchParams.has('window') && Number.isSafeInteger(Number(tick)) && tick !== null) {
      return sendJson(res, 200, await stm.window(id, Number(tick)));
    }
    if (tick !== null) return sendJson(res, 200, await stm.frame(id, Number(tick)));
    return sendJson(res, 200, await stm.session(id));
  } catch (error) {
    if (!error.status) throw error;
    return sendJson(res, error.status, { error: error.message });
  }
}

async function routeLearning(req, res, url) {
  try {
    const local = ['127.0.0.1', '::1'].includes(req.socket.remoteAddress);
    const validHost = ['127.0.0.1', 'localhost', '[::1]'].some(host => req.headers.host === `${host}:${req.socket.localPort}`);
    if (!local || !validHost) return sendJson(res, 403, { error: 'Learning history and session controls are local to the Mac.' });
    if (req.method === 'GET') {
      const id = url.searchParams.get('id');
      if (id !== null) return sendJson(res, 200, { rows: await learning.read(id) });
      if (url.searchParams.has('list')) return sendJson(res, 200, { sessions: await learning.list() });
      if (url.searchParams.has('skills')) {
        const [skills, deleted] = await Promise.all([readMimicSkills(learningDirectory), listDeletedLearning(learningDirectory)]);
        return sendJson(res, 200, { skills: skills.map(publicSkill), deleted });
      }
      return sendJson(res, 200, { ...learning.status(), paired: Boolean(touch) });
    }
    if (req.method !== 'POST' || req.headers.origin !== `http://${req.headers.host}`
        || req.headers['content-type'] !== 'application/json') return sendJson(res, 403, { error: 'Use the local Learning panel.' });
    let input;
    try { input = await readJsonBody(req, { maxBytes: 2048 }); }
    catch { return sendJson(res, 400, { error: 'Invalid Learning request.' }); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) return sendJson(res, 400, { error: 'Invalid Learning request.' });
    switch (input.op) {
      case 'start': return sendJson(res, 200, await learning.start(input.name));
      case 'stop': return sendJson(res, 200, await learning.stop());
      case 'panel': return sendJson(res, 200, await learning.panel(input.input ?? {}));
      case 'match': return sendJson(res, 200, { matches: await learning.related(input.feature) });
      case 'delete-demonstration':
      case 'restore-demonstration':
        await learning.setDeleted(input.id, input.op === 'delete-demonstration');
        return sendJson(res, 200, { id: input.id, deleted: input.op === 'delete-demonstration' });
      case 'mimic-preview':
        if (typeof input.skill !== 'string') return sendJson(res, 400, { error: 'Choose a learned skill.' });
        return sendJson(res, 200, await cognitionRequest('mimic.preview', { skill: input.skill }));
      case 'mimic-start': {
        if (typeof input.skill !== 'string' || !/^[a-f0-9-]{36}$/i.test(input.token ?? '')) {
          return sendJson(res, 400, { error: 'Preview the chosen skill before starting.' });
        }
        const instruction = `!mimic(${JSON.stringify(input.skill)}, ${JSON.stringify(input.token)})`;
        return sendJson(res, 200, await cognitionRequest('submit', {
          instruction, idempotency_key: input.token, timeout_ms: 480_000,
        }));
      }
      case 'mimic-status':
      case 'mimic-stop': {
        if (!/^[a-f0-9-]{36}$/i.test(input.runId ?? '')) return sendJson(res, 400, { error: 'Invalid mimic run.' });
        const run = await cognitionRequest('status', { run_id: input.runId });
        if (!/^!mimic\(/i.test(run.instruction)) return sendJson(res, 409, { error: 'This run does not belong to Mimic.' });
        if (input.op === 'mimic-stop') return sendJson(res, 200, await cognitionRequest('cancel', { run_id: input.runId }));
        return sendJson(res, 200, run);
      }
      case 'unpair':
        closeLearningTouch();
        await learning.releasePanel();
        return sendJson(res, 200, { paired: false });
      case 'pair': {
        if (!pairing) {
          const sessionId = learning.pairSession(closeLearningTouch);
          const listener = createLearningTouchServer({ sessionId, panel: learning.panel });
          touch = listener;
          pairing = listener.listen().catch(error => {
            if (touch === listener) closeLearningTouch();
            throw error;
          });
        }
        const links = await pairing;
        if (!touch) return sendJson(res, 409, { error: 'Pairing closed.' });
        return sendJson(res, 200, { links });
      }
      default: return sendJson(res, 400, { error: 'Unknown Learning operation.' });
    }
  } catch (error) {
    const requiresReload = error.code === 'UNKNOWN_CONTROL_METHOD';
    return sendJson(res, error.status ?? 503, {
      error: requiresReload ? 'Reload Andy cognition to use Mimic.'
        : error.status ? error.message : 'Learning V1 is unavailable.',
    });
  }
}

async function readJsonBody(req, options = {}) {
  const maxBytes = options.maxBytes || 1024 * 1024;
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > maxBytes) {
      throw new Error(`Request body is larger than ${maxBytes} bytes.`);
    }
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function backupGraphML(filePath) {
  return backupFile(filePath, '.graphml-visualizer-backups');
}

async function backupFile(filePath, backupDirectoryName) {
  const directory = path.dirname(filePath);
  const backupDirectory = path.join(directory, backupDirectoryName);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDirectory, `${path.basename(filePath)}.${stamp}.bak`);
  await mkdir(backupDirectory, { recursive: true });
  await copyFile(filePath, backupPath);
  return backupPath;
}

function isLikelyGraphML(value) {
  const text = String(value || '').trim();
  return text.startsWith('<?xml') && text.includes('<graphml') && text.includes('</graphml>');
}

async function loadConfig(filePath) {
  if (!filePath) {
    return {};
  }

  const resolvedPath = resolveUserPath(filePath);

  try {
    const raw = await readFile(resolvedPath, 'utf8');
    const parsed = JSON.parse(raw);
    return normalizeConfig({
      ...parsed,
      file: parsed.file ? path.resolve(path.dirname(resolvedPath), parsed.file) : null,
      watchDir: parsed.watchDir ? path.resolve(path.dirname(resolvedPath), parsed.watchDir) : null,
    });
  } catch (error) {
    if (error.code === 'ENOENT') {
      return {};
    }
    throw error;
  }
}

function normalizeConfig(input, baseDir = process.cwd()) {
  return {
    ...input,
    port: input.port ? Number(input.port) : input.port,
    file: input.file ? resolveUserPath(input.file, baseDir) : null,
    watchDir: input.watchDir ? resolveUserPath(input.watchDir, baseDir) : null,
  };
}

function resolveUserPath(value, baseDir = process.cwd()) {
  if (!value) {
    return null;
  }

  const raw = String(value).trim();
  if (!raw) {
    return null;
  }

  const expanded = raw === '~' || raw.startsWith('~/')
    ? path.join(os.homedir(), raw.slice(2))
    : raw;

  return path.resolve(baseDir, expanded);
}

async function validateOptionalFile(filePath) {
  if (!filePath) {
    return;
  }

  const details = await stat(filePath);
  if (!details.isFile()) {
    throw new Error(`Not a file: ${filePath}`);
  }
}

async function validateOptionalDirectory(directory) {
  if (!directory) {
    return;
  }

  const details = await stat(directory);
  if (!details.isDirectory()) {
    throw new Error(`Not a directory: ${directory}`);
  }
}

function parseArgs(argv) {
  const parsed = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) {
      continue;
    }

    const [name, inlineValue] = arg.slice(2).split('=');
    const value = inlineValue ?? argv[index + 1];

    if (inlineValue === undefined && value && !value.startsWith('--')) {
      index += 1;
    }

    if (name === 'help' || name === 'h') {
      parsed.help = true;
    } else if (name === 'file') {
      parsed.file = value;
    } else if (name === 'watch-dir') {
      parsed.watchDir = value;
    } else if (name === 'port') {
      parsed.port = value;
    } else if (name === 'host') {
      parsed.host = value;
    } else if (name === 'config') {
      parsed.config = value;
    }
  }

  return parsed;
}

function sanitizeStaticPath(urlPath) {
  return decodeURIComponent(urlPath).replace(/^\/+/, '');
}

function startServer(httpServer, requestedPort, host, portOffset = 0) {
  const port = Number(requestedPort) + portOffset;

  httpServer.once('error', (error) => {
    if (error.code === 'EADDRINUSE' && !explicitPort && portOffset < 20) {
      startServer(httpServer, requestedPort, host, portOffset + 1);
      return;
    }

    console.error(`Failed to start GraphML visualizer: ${error.message}`);
    process.exit(1);
  });

  httpServer.listen(port, host, async () => {
    const latest = await getActiveGraphML();
    console.log(`GraphML visualizer listening at http://${host}:${port}`);
    if (state.file) {
      console.log(`Configured file: ${state.file}`);
    }
    if (state.watchDir) {
      console.log(`Watching export directory: ${state.watchDir}`);
    }
    if (latest) {
      console.log(`Active GraphML: ${latest.path}`);
    }
  });
}

function printHelp() {
  console.log(`Mindcraft GraphML Visualizer

Usage:
  npm start -- --file /path/to/andy.graphml
  npm start -- --watch-dir /path/to/memory-exports

Options:
  --file        GraphML file to load on startup.
  --watch-dir   Directory to scan for the newest .graphml export.
  --port        Local port. Defaults to 8766.
  --host        Bind host. Defaults to 127.0.0.1.
  --config      Optional JSON config file. Defaults to config.local.json when present.
`);
}
