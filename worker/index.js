// ClearView Optics on Cloudflare Workers.
// Static files in /public are served by Workers Static Assets; this Worker only runs for
// /api/* (see "run_worker_first" in wrangler.jsonc). The admin page asks for the password itself
// and sends it with each /api/enquiries request.
//
// Bindings: DB (D1 database "clearview-enquiries"), ASSETS (static files)
// Secret:   ADMIN_PASSWORD, set with `npx wrangler secret put ADMIN_PASSWORD`
import { MAX_BODY_BYTES, isSpam, validateEnquiry } from '../lib/enquiry.js';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
};

const json = (status, payload) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS },
  });

/* ---------------- admin authentication ---------------- */

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function sha256(text) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
}

const adminPassword = env => (typeof env.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD.trim() : '');

// The admin page sends "Authorization: Bearer <url-encoded password>".
// "Basic" (any username) also works, e.g. for curl.
function passwordFrom(request) {
  const header = request.headers.get('Authorization') || '';
  try {
    if (header.startsWith('Bearer ')) return decodeURIComponent(header.slice(7));
    if (header.startsWith('Basic ')) {
      const decoded = atob(header.slice(6));
      return decoded.slice(decoded.indexOf(':') + 1);
    }
  } catch {
    // malformed header: treated as no password
  }
  return null;
}

// Returns null when the request carries the admin password, otherwise the error response.
async function requireAdmin(request, env) {
  const expected = adminPassword(env);
  if (!expected) return json(503, { error: 'not-configured' });
  const given = passwordFrom(request);
  if (given !== null) {
    const [a, b] = await Promise.all([sha256(given.trim()), sha256(expected)]);
    if (crypto.subtle.timingSafeEqual(a, b)) return null;
    await sleep(600); // slow down password guessing
  }
  return json(401, { error: 'wrong-password' });
}

/* ---------------- API ---------------- */

async function createEnquiry(request, env) {
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) {
    return json(415, { error: 'Content-Type must be application/json' });
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return json(413, { error: 'Request body too large' });

  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return json(400, { error: 'Invalid JSON' });
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return json(400, { error: 'Invalid request' });

  // Bots fill the hidden "website" field: pretend success, store nothing.
  if (isSpam(input)) return json(201, { ok: true });

  const { entry, fields } = validateEnquiry(input);
  if (Object.keys(fields).length) return json(422, { error: 'Please correct the highlighted fields.', fields });

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  try {
    await env.DB.prepare(
      `INSERT INTO enquiries (id, created_at, hospital, name, phone, email, city, model, message)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
    )
      .bind(id, createdAt, entry.hospital, entry.name, entry.phone, entry.email, entry.city, entry.model, entry.message)
      .run();
  } catch (err) {
    console.error('Could not save enquiry', err);
    return json(500, { error: 'Could not save your enquiry. Please try again.' });
  }
  console.log(`New enquiry: ${entry.hospital}`);
  return json(201, { ok: true, id });
}

async function listEnquiries(env) {
  const { results } = await env.DB.prepare(
    `SELECT id, created_at AS createdAt, hospital, name, phone, email, city, model, message
     FROM enquiries ORDER BY created_at DESC LIMIT 2000`,
  ).all();
  return json(200, { count: results.length, enquiries: results });
}

/* ---------------- router ---------------- */

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    try {
      if (pathname === '/api/health') return json(200, { ok: true });

      if (pathname === '/api/enquiry') {
        if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });
        return await createEnquiry(request, env);
      }

      if (pathname === '/api/enquiries') {
        if (request.method !== 'GET') return json(405, { error: 'Method not allowed' });
        return (await requireAdmin(request, env)) || (await listEnquiries(env));
      }

      if (pathname.startsWith('/api/')) return json(404, { error: 'Not found' });

      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error('Unhandled error', err);
      return json(500, { error: 'Internal server error' });
    }
  },
};
