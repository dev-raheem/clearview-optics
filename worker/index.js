// ClearView Optics on Cloudflare Workers.
// Static files in /public are served by Workers Static Assets; this Worker only runs for
// /api/* and the admin page (see "run_worker_first" in wrangler.jsonc).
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

/* ---------------- admin authentication (HTTP Basic) ---------------- */

async function sha256(text) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
}

// Any username is accepted; the password must match the ADMIN_PASSWORD secret.
async function isAdmin(request, env) {
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Basic ')) return false;
  let decoded;
  try {
    decoded = atob(header.slice(6));
  } catch {
    return false;
  }
  const password = decoded.slice(decoded.indexOf(':') + 1);
  const [given, expected] = await Promise.all([sha256(password), sha256(env.ADMIN_PASSWORD)]);
  return crypto.subtle.timingSafeEqual(given, expected);
}

async function requireAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) {
    return new Response('Admin password is not set. Run: npx wrangler secret put ADMIN_PASSWORD', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS },
    });
  }
  if (await isAdmin(request, env)) return null;
  return new Response('Login required', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="ClearView Optics admin", charset="UTF-8"',
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
    },
  });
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

      if (pathname === '/admin' || pathname === '/admin.html') {
        const denied = await requireAdmin(request, env);
        if (denied) return denied;
        const page = await env.ASSETS.fetch(new Request(new URL('/admin', request.url), request));
        const res = new Response(page.body, page);
        res.headers.set('Cache-Control', 'no-store');
        return res;
      }

      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error('Unhandled error', err);
      return json(500, { error: 'Internal server error' });
    }
  },
};
