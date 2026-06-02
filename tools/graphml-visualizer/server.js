#!/usr/bin/env node

import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { access, copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, 'public');
const configFile = path.join(__dirname, 'config.local.json');
const cliBaseDir = process.env.INIT_CWD || process.cwd();

const defaultConfig = {
  host: '127.0.0.1',
  port: 8765,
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

startServer(server, config.port, config.host);

async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || `${config.host}:${config.port}`}`);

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
  const directory = path.dirname(filePath);
  const backupDirectory = path.join(directory, '.graphml-visualizer-backups');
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
  --port        Local port. Defaults to 8765.
  --host        Bind host. Defaults to 127.0.0.1.
  --config      Optional JSON config file. Defaults to config.local.json when present.
`);
}
