// ClearView Optics: website + partnership enquiry API.
// Zero dependencies: run with `npm start` (or `node server.js`).
import http from 'node:http';
import { readFile, writeFile, rename, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { MAX_BODY_BYTES, isSpam, validateEnquiry } from './lib/enquiry.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'enquiries.json');

const PORT = Number(process.env.PORT) || 4000;
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
};

// Pages that expose enquiry data are only served to this computer.
const LOCAL_ONLY_PAGES = new Set(['/admin', '/admin.html']);

/* ---------------- helpers ---------------- */

function sendJSON(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS,
  });
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
  res.end(text);
}

function isLoopback(req) {
  const addr = req.socket.remoteAddress || '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', chunk => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        reject(Object.assign(new Error('Request body too large'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => { if (!tooLarge) resolve(Buffer.concat(chunks).toString('utf8')); });
    req.on('error', reject);
  });
}

/* ---------------- storage (JSON file) ---------------- */

async function loadEnquiries() {
  try {
    const data = JSON.parse(await readFile(DATA_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err; // never overwrite a file we could not read
  }
}

let writeQueue = Promise.resolve();
function saveEnquiry(entry) {
  const job = writeQueue.then(async () => {
    const list = await loadEnquiries();
    list.push(entry);
    await mkdir(DATA_DIR, { recursive: true });
    const tmp = `${DATA_FILE}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(list, null, 2));
    await rename(tmp, DATA_FILE);
  });
  writeQueue = job.catch(() => {});
  return job;
}

/* ---------------- routes ---------------- */

async function handleEnquiry(req, res) {
  if (!(req.headers['content-type'] || '').includes('application/json')) {
    return sendJSON(res, 415, { error: 'Content-Type must be application/json' });
  }
  let input;
  try {
    input = JSON.parse(await readBody(req));
  } catch (err) {
    return sendJSON(res, err.status || 400, { error: err.status ? err.message : 'Invalid JSON' });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return sendJSON(res, 400, { error: 'Invalid request' });
  }

  // Honeypot: bots fill the hidden "website" field. Pretend success, store nothing.
  if (isSpam(input)) {
    return sendJSON(res, 201, { ok: true });
  }

  const { entry, fields } = validateEnquiry(input);
  if (Object.keys(fields).length) {
    return sendJSON(res, 422, { error: 'Please correct the highlighted fields.', fields });
  }

  const record = { id: randomUUID(), createdAt: new Date().toISOString(), ...entry };
  try {
    await saveEnquiry(record);
  } catch (err) {
    console.error('Could not save enquiry:', err);
    return sendJSON(res, 500, { error: 'Could not save your enquiry. Please try again.' });
  }
  console.log(`New enquiry: ${record.hospital} (${record.name}, ${record.phone})`);
  return sendJSON(res, 201, { ok: true, id: record.id });
}

async function handleListEnquiries(req, res) {
  if (!isLoopback(req)) return sendJSON(res, 403, { error: 'Available on this computer only' });
  try {
    const list = await loadEnquiries();
    return sendJSON(res, 200, { count: list.length, enquiries: list.reverse() });
  } catch (err) {
    console.error('Could not read enquiries:', err);
    return sendJSON(res, 500, { error: 'Could not read the enquiries file' });
  }
}

async function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return sendText(res, 400, 'Bad request');
  }
  if (rel === '/_headers') return sendText(res, 404, 'Not found');
  if (rel === '/admin') rel = '/admin.html';
  if (rel.endsWith('/')) rel += 'index.html';

  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    return sendText(res, 403, 'Forbidden');
  }

  try {
    let target = filePath;
    if ((await stat(target)).isDirectory()) target = path.join(target, 'index.html');
    const data = await readFile(target);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': 'no-cache',
      ...SECURITY_HEADERS,
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR' || err.code === 'EISDIR') {
      const page = await readFile(path.join(PUBLIC_DIR, '404.html')).catch(() => null);
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS });
      return res.end(req.method === 'HEAD' ? undefined : page || 'Page not found');
    }
    console.error('Static file error:', err);
    sendText(res, 500, 'Internal server error');
  }
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  try {
    if (pathname === '/api/health') return sendJSON(res, 200, { ok: true });
    if (pathname === '/api/enquiry') {
      if (req.method !== 'POST') return sendJSON(res, 405, { error: 'Method not allowed' });
      return await handleEnquiry(req, res);
    }
    if (pathname === '/api/enquiries') {
      if (req.method !== 'GET') return sendJSON(res, 405, { error: 'Method not allowed' });
      return await handleListEnquiries(req, res);
    }
    if (pathname.startsWith('/api/')) return sendJSON(res, 404, { error: 'Not found' });

    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed');
    if (LOCAL_ONLY_PAGES.has(pathname) && !isLoopback(req)) return sendText(res, 403, 'Available on this computer only');
    return await serveStatic(req, res, pathname);
  } catch (err) {
    console.error('Unhandled error:', err);
    if (!res.headersSent) sendJSON(res, 500, { error: 'Internal server error' });
  }
});

server.on('error', err => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  Port ${PORT} is already in use. Start on another port, e.g.:  PORT=4100 npm start\n`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  const shown = HOST === '0.0.0.0' || HOST === '127.0.0.1' ? 'localhost' : HOST;
  console.log('\n  ClearView Optics website is running\n');
  console.log(`  Website:    http://${shown}:${PORT}`);
  console.log(`  Enquiries:  http://${shown}:${PORT}/admin   (this computer only)`);
  if (HOST === '0.0.0.0') {
    const lan = Object.values(networkInterfaces()).flat()
      .filter(a => a && a.family === 'IPv4' && !a.internal)
      .map(a => a.address);
    for (const ip of lan) console.log(`  On Wi-Fi:   http://${ip}:${PORT}   (open this on your phone)`);
  }
  console.log('');
});
