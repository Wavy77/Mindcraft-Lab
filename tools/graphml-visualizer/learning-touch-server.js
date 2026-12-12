import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';

const assets = new Map([
  ['/', ['learning-touch.html', 'text/html']],
  ['/learning-touch.js', ['learning-touch.js', 'text/javascript']],
  ['/learning-touch.css', ['learning-touch.css', 'text/css']],
]);

function isPrivate(address) {
  const parts = address?.split('.').map(Number);
  return parts?.length === 4 && (parts[0] === 10 || (parts[0] === 192 && parts[1] === 168)
    || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31));
}

function reply(res, status, body, contentType = 'application/json') {
  res.writeHead(status, {
    'Content-Type': `${contentType}; charset=utf-8`,
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(contentType === 'application/json' ? JSON.stringify(body) : body);
}

async function inputFrom(req) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 1024) return null;
    chunks.push(chunk);
  }
  try {
    const input = JSON.parse(Buffer.concat(chunks));
    return input && typeof input === 'object' && !Array.isArray(input) ? input : null;
  } catch { return null; }
}

export function createLearningTouchServer({ sessionId, panel,
  addresses = Object.values(networkInterfaces()).flat()
    .filter(entry => entry.family === 'IPv4' && !entry.internal && isPrivate(entry.address)).map(entry => entry.address),
  host = '0.0.0.0',
} = {}) {
  const token = randomBytes(24).toString('base64url');
  const hosts = new Set(addresses);
  const authorization = Buffer.from(`Bearer ${token}`);
  let port, closed = false;
  const server = createServer(async (req, res) => {
    const expectedHost = `${req.socket.localAddress}:${port}`;
    if (req.headers.host !== expectedHost || !hosts.has(req.socket.localAddress)
        || (!isPrivate(req.socket.remoteAddress) && req.socket.remoteAddress !== '127.0.0.1')) {
      return reply(res, 403, { error: 'Touch controls require a direct connection on the local network.' });
    }
    if (req.method === 'GET' && assets.has(req.url)) {
      const [file, type] = assets.get(req.url);
      try { return reply(res, 200, await readFile(new URL(`./public/${file}`, import.meta.url)), type); }
      catch { return reply(res, 500, { error: 'Touch panel files are unavailable.' }); }
    }
    if (req.method !== 'POST' || req.url !== '/hold') return reply(res, 404, { error: 'Page not found.' });
    const provided = Buffer.from(req.headers.authorization ?? '');
    if (req.headers.origin !== `http://${expectedHost}` || provided.length !== authorization.length
        || !timingSafeEqual(authorization, provided) || req.headers['content-type'] !== 'application/json') {
      return reply(res, 403, { error: 'Use the pairing link from the Mac.' });
    }
    const input = await inputFrom(req);
    if (closed) return reply(res, 409, { error: 'Pairing closed.' });
    if (!input) return reply(res, 400, { error: 'Invalid hold request.' });
    try { return reply(res, 200, await panel(input, sessionId)); }
    catch (error) { return reply(res, error.status ?? 503, { error: error.status ? error.message : 'Andy is unavailable.' }); }
  });
  server.requestTimeout = 3000;
  return {
    async listen() {
      if (!hosts.size) throw Object.assign(new Error('Connect the Mac to a private Wi-Fi network first.'), { status: 409 });
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, host, resolve);
      });
      port = server.address().port;
      return [...hosts].map(address => `http://${address}:${port}/#${token}`);
    },
    close() {
      closed = true;
      server.close();
      server.closeAllConnections();
    },
  };
}
