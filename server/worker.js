import crypto from 'node:crypto';
import {
  googleStart,
  googleCallback,
  googleExchangeDesktop,
  emailRequestCode,
  emailVerifyCode,
  refreshDesktopToken,
  logout as authLogout,
} from './auth.js';
import { portalLoginPage, portalDashboard, portalDevicesPage, portalRevokeDevice } from './portal.js';
import { portalTeamPage, portalCreateInvite, acceptInvitePage } from './teams.js';
import { syncPush, syncPull } from './sync.js';

// Same Ed25519 keypair scheme as scripts/generate-license-key.cjs — the app
// verifies keys from either source identically. The private key lives only
// as the LICENSE_PRIVATE_KEY secret here (and in the gitignored .pem on the
// seller's machine for CLI-issued keys); never committed.
const BANK_DETAILS_KEY = 'settings:bank-details';
const DEFAULT_EXPIRY_DAYS = 35; // a bit over a month so a slightly-late renewal doesn't lock the customer out mid-review
const TERM_PRICES = { 1: 49.99, 3: 139.99, 6: 279.99, 12: 559.99 }; // bundle pricing, not a flat per-month rate
const TERM_OPTIONS = Object.keys(TERM_PRICES).map(Number);
const FIRST_PAYMENT_MINIMUM_MONTHS = 6;

// How many separate machines one issued key can be activated on — a
// multiplier on the term price, not a flat add-on, so it scales with
// whichever term the customer also picks.
const DEVICE_OPTIONS = { 3: 1, 7: 1.5, 10: 2.5 };
const DEVICE_TIER_OPTIONS = Object.keys(DEVICE_OPTIONS).map(Number);
const DEFAULT_DEVICE_TIER = 3;

function termAmount(months, deviceTier = DEFAULT_DEVICE_TIER) {
  const baseCents = Math.round((TERM_PRICES[months] ?? months * TERM_PRICES[1]) * 100);
  const multiplier = DEVICE_OPTIONS[deviceTier] ?? 1;
  return (Math.round(baseCents * multiplier) / 100).toFixed(2);
}

// % cheaper than paying the 1-month rate that many times over, e.g. 6 months
// at 279.99 vs 6x49.99 (299.94) — computed from TERM_PRICES so it stays
// correct automatically if prices ever change.
function discountPercent(months) {
  if (months === 1 || !TERM_PRICES[months]) return 0;
  const fullPrice = TERM_PRICES[1] * months;
  return Math.round(100 * (1 - TERM_PRICES[months] / fullPrice));
}

function termToDays(months) {
  return months * 30 + 5; // same grace buffer as the old fixed 35-day default
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (err) {
      // Surfaces the real cause (e.g. a malformed LICENSE_PRIVATE_KEY secret)
      // instead of Cloudflare's generic "Error 1101" crash page.
      console.error(err.stack || err.message || err);
      return new Response(`Internal error: ${err.message || err}`, { status: 500 });
    }
  },
};

async function route(request, env) {
  const url = new URL(request.url);

  if (url.pathname === '/' && request.method === 'GET') return uploadPage(env);
  if (url.pathname === '/submit' && request.method === 'POST') return handleSubmit(request, env);
  if (url.pathname === '/activate' && request.method === 'POST') return handleActivate(request, env);
  if (url.pathname.startsWith('/status/') && request.method === 'GET') return statusPage(url.pathname.split('/').pop(), env);

  // --- accounts / login (server/auth.js + server/db.js, D1-backed) ---
  if (url.pathname === '/auth/google/start' && request.method === 'GET') return googleStart(request, env);
  if (url.pathname === '/auth/google/callback' && request.method === 'GET') return googleCallback(request, env);
  if (url.pathname === '/auth/google/exchange' && request.method === 'POST') return googleExchangeDesktop(request, env);
  if (url.pathname === '/auth/email/request' && request.method === 'POST') return emailRequestCode(request, env);
  if (url.pathname === '/auth/email/verify' && request.method === 'POST') return emailVerifyCode(request, env);
  if (url.pathname === '/auth/refresh' && request.method === 'POST') return refreshDesktopToken(request, env);
  if (url.pathname === '/auth/logout' && request.method === 'POST') return authLogout(request, env);

  // --- self-service portal (server/portal.js) ---
  if (url.pathname === '/portal/login' && request.method === 'GET') return portalLoginPage(request);
  if (url.pathname === '/portal' && request.method === 'GET') return portalDashboard(request, env);
  if (url.pathname === '/portal/devices' && request.method === 'GET') return portalDevicesPage(request, env);
  if (url.pathname.match(/^\/portal\/devices\/[^/]+\/revoke$/) && request.method === 'POST') {
    return portalRevokeDevice(request, env, url.pathname.split('/')[3]);
  }
  if (url.pathname === '/portal/team' && request.method === 'GET') return portalTeamPage(request, env);
  if (url.pathname === '/portal/team/invite' && request.method === 'POST') return portalCreateInvite(request, env);
  if (url.pathname.startsWith('/invite/') && request.method === 'GET') return acceptInvitePage(request, env, url.pathname.split('/')[2]);

  // --- cloud sync (server/sync.js, desktop-only via access token) ---
  if (url.pathname === '/sync/push' && request.method === 'POST') return syncPush(request, env);
  if (url.pathname === '/sync/pull' && request.method === 'POST') return syncPull(request, env);

  if (url.pathname.startsWith('/admin')) {
    const unauthorized = requireAuth(request, env);
    if (unauthorized) return unauthorized;

    if (url.pathname === '/admin' && request.method === 'GET') return adminPage(env);
    if (url.pathname === '/admin/bank-details' && request.method === 'POST') return updateBankDetails(request, env);
    if (url.pathname.startsWith('/admin/image/')) return serveImage(url.pathname.split('/').pop(), env);
    if (url.pathname.startsWith('/admin/approve/')) return approveSubmission(url.pathname.split('/').pop(), url, env);
    if (url.pathname.startsWith('/admin/reject/')) return rejectSubmission(url.pathname.split('/').pop(), url, env);
  }

  return new Response('Not found', { status: 404 });
}

// --- auth ---

function requireAuth(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const [scheme, encoded] = auth.split(' ');
  if (scheme === 'Basic' && encoded) {
    const [, password] = atob(encoded).split(':');
    if (password === env.ADMIN_PASSWORD) return null;
  }
  return new Response('Auth required', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="admin"' } });
}

// --- public: submission ---

async function uploadPage(env) {
  const bankDetails = (await env.LICENSES.get(BANK_DETAILS_KEY)) || 'Bank details not set yet — contact the seller directly.';
  const termOptions = TERM_OPTIONS.map((months) => {
    const discount = discountPercent(months);
    const suffix = [discount > 0 ? `${discount}% off` : null, months === FIRST_PAYMENT_MINIMUM_MONTHS ? 'minimum for your first payment' : null]
      .filter(Boolean)
      .join(', ');
    return `<option value="${months}"${months === FIRST_PAYMENT_MINIMUM_MONTHS ? ' selected' : ''}>${months} month${months > 1 ? 's' : ''}${suffix ? ` (${suffix})` : ''}</option>`;
  }).join('');
  const deviceOptions = DEVICE_TIER_OPTIONS.map(
    (tier) => `<option value="${tier}"${tier === DEFAULT_DEVICE_TIER ? ' selected' : ''}>${tier} devices</option>`
  ).join('');

  // Client-side price lookup so the total updates instantly as either select
  // changes, without a round-trip — the server recomputes and validates the
  // real amount independently in handleSubmit either way.
  const priceTable = Object.fromEntries(
    TERM_OPTIONS.map((months) => [months, Object.fromEntries(DEVICE_TIER_OPTIONS.map((tier) => [tier, termAmount(months, tier)]))])
  );

  return html(`<!doctype html>
<html><head><meta charset="utf-8"><title>CompanyLens UK — Submit payment</title>
<style>
  body { font-family: -apple-system, sans-serif; max-width: 480px; margin: 60px auto; padding: 0 20px; color: #16233b; }
  .bank-details { background: #f0f2f6; padding: 16px; border-radius: 8px; white-space: pre-wrap; margin: 16px 0; }
  label { display: block; margin-top: 16px; font-weight: 600; }
  input, textarea, select { width: 100%; padding: 8px; margin-top: 4px; border: 1px solid #ccc; border-radius: 6px; box-sizing: border-box; }
  button { margin-top: 20px; padding: 10px 20px; border: none; border-radius: 6px; background: #145c2c; color: white; font-weight: 600; cursor: pointer; }
  .price-total { margin-top: 16px; font-size: 1.1em; }
</style></head>
<body>
  <h1>Pay for your CompanyLens UK subscription</h1>
  <p>From £${TERM_PRICES[1].toFixed(2)}/month for up to ${DEFAULT_DEVICE_TIER} devices under one key, cheaper on longer terms. Need it on more machines? License 7 or 10 devices under the same key. <strong>First payment must cover at least ${FIRST_PAYMENT_MINIMUM_MONTHS} months</strong> — after that you can renew for 1, 3, 6, or 12 months at a time.</p>
  <p>Transfer the amount for your chosen term to:</p>
  <div class="bank-details">${escapeHtml(bankDetails)}</div>
  <p>Then upload a screenshot of the completed transfer below. We'll check it against our bank statement and send you a new license key.</p>
  <form method="POST" action="/submit" enctype="multipart/form-data">
    <label>Your email</label>
    <input type="email" name="email" required>
    <label>Term</label>
    <select name="term" id="term">${termOptions}</select>
    <label>Number of devices</label>
    <select name="devices" id="devices">${deviceOptions}</select>
    <p class="price-total">Total: £<span id="priceValue"></span></p>
    <label>Note (optional — e.g. your name or company)</label>
    <textarea name="note" rows="2"></textarea>
    <label>Payment screenshot</label>
    <input type="file" name="screenshot" accept="image/*" required>
    <button type="submit">Submit for review</button>
  </form>
  <script>
    const PRICE_TABLE = ${JSON.stringify(priceTable)};
    const termEl = document.getElementById('term');
    const devicesEl = document.getElementById('devices');
    const priceEl = document.getElementById('priceValue');
    function updatePrice() {
      priceEl.textContent = PRICE_TABLE[termEl.value][devicesEl.value];
    }
    termEl.addEventListener('change', updatePrice);
    devicesEl.addEventListener('change', updatePrice);
    updatePrice();
  </script>
</body></html>`);
}

async function handleSubmit(request, env) {
  const form = await request.formData();
  const email = (form.get('email') || '').toString().trim();
  const note = (form.get('note') || '').toString().trim();
  const file = form.get('screenshot');
  const termMonths = TERM_OPTIONS.includes(Number(form.get('term'))) ? Number(form.get('term')) : FIRST_PAYMENT_MINIMUM_MONTHS;
  const deviceTier = DEVICE_TIER_OPTIONS.includes(Number(form.get('devices'))) ? Number(form.get('devices')) : DEFAULT_DEVICE_TIER;

  if (!email || !file || typeof file === 'string') {
    return html('<p>Missing email or screenshot. <a href="/">Go back</a>.</p>', 400);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > 8 * 1024 * 1024) {
    return html('<p>Image too large (max 8MB). <a href="/">Go back</a>.</p>', 400);
  }

  const isFirstTime = !(await env.LICENSES.get(`customer:${email}`));

  const id = crypto.randomUUID();
  await env.LICENSES.put(
    `pending:${id}`,
    JSON.stringify({
      email,
      note,
      termMonths,
      deviceTier,
      amountDue: termAmount(termMonths, deviceTier),
      isFirstTime,
      imageBase64: bufferToBase64(bytes),
      imageType: file.type || 'image/png',
      submittedAt: Date.now(),
      status: 'pending',
    })
  );

  const statusUrl = new URL(`/status/${id}`, request.url).toString();
  return html(`<!doctype html><html><body style="font-family:-apple-system,sans-serif;max-width:520px;margin:60px auto;padding:0 20px">
    <h1>Thanks — submitted for review</h1>
    <p>${termMonths} month${termMonths > 1 ? 's' : ''}, ${deviceTier} devices, £${termAmount(termMonths, deviceTier)}. We'll check it against our bank statement. Bookmark this link to get your license key once it's confirmed:</p>
    <code style="display:block;background:#f0f2f6;padding:16px;border-radius:8px;word-break:break-all;user-select:all"><a href="${statusUrl}">${statusUrl}</a></code>
  </body></html>`);
}

async function statusPage(id, env) {
  const record = await env.LICENSES.get(`pending:${id}`, 'json');
  if (!record) return html('<p>Submission not found — check the link is correct.</p>', 404);

  if (record.status === 'approved') {
    return html(`<!doctype html><html><body style="font-family:-apple-system,sans-serif;max-width:520px;margin:60px auto;padding:0 20px">
      <h1>You're approved</h1>
      <p>Paste this license key into the app's activation screen:</p>
      <code style="display:block;background:#f0f2f6;padding:16px;border-radius:8px;word-break:break-all;user-select:all">${escapeHtml(record.issuedKey)}</code>
    </body></html>`);
  }

  if (record.status === 'rejected') {
    const contact = env.CONTACT_EMAIL || 'the seller';
    return html(`<p>Your submission wasn't confirmed. Contact <a href="mailto:${escapeHtml(contact)}">${escapeHtml(contact)}</a> if you think this is a mistake.</p>`);
  }

  return html(`<!doctype html><html><head><meta http-equiv="refresh" content="30"></head>
    <body style="font-family:-apple-system,sans-serif;max-width:520px;margin:60px auto;padding:0 20px">
    <h1>Still reviewing</h1>
    <p>We haven't confirmed your payment yet — this page refreshes automatically, or check back later.</p>
  </body></html>`);
}

// --- admin ---

async function adminPage(env) {
  const bankDetails = (await env.LICENSES.get(BANK_DETAILS_KEY)) || '';
  const list = await env.LICENSES.list({ prefix: 'pending:' });
  const items = [];
  for (const { name } of list.keys) {
    const record = await env.LICENSES.get(name, 'json');
    if (record && record.status === 'pending') items.push({ id: name.slice('pending:'.length), ...record });
  }
  items.sort((a, b) => a.submittedAt - b.submittedAt);

  const rows = items
    .map((it) => {
      const months = it.termMonths || 1;
      const deviceTier = it.deviceTier || DEFAULT_DEVICE_TIER;
      const days = termToDays(months);
      const firstTimeButShort = it.isFirstTime && months < FIRST_PAYMENT_MINIMUM_MONTHS;
      return `
    <div class="submission">
      <img src="/admin/image/${it.id}" alt="screenshot">
      <div class="meta">
        <div><strong>${escapeHtml(it.email)}</strong> ${it.isFirstTime ? '<span class="badge">FIRST-TIME</span>' : ''}</div>
        <div>${months} month${months > 1 ? 's' : ''}, ${deviceTier} devices — £${it.amountDue || termAmount(months, deviceTier)}${firstTimeButShort ? ' <span class="badge warn">BELOW 6mo MINIMUM</span>' : ''}</div>
        <div>${escapeHtml(it.note || '')}</div>
        <div class="muted">${new Date(it.submittedAt).toLocaleString('en-GB')}</div>
        <form method="POST" action="/admin/approve/${it.id}" style="display:inline">
          <input type="number" name="days" value="${days}" style="width:60px">
          <button type="submit">Approve</button>
        </form>
        <form method="POST" action="/admin/reject/${it.id}" style="display:inline">
          <button type="submit" class="reject">Reject</button>
        </form>
      </div>
    </div>`;
    })
    .join('');

  return html(`<!doctype html>
<html><head><meta charset="utf-8"><title>Admin — CompanyLens UK licensing</title>
<style>
  body { font-family: -apple-system, sans-serif; max-width: 720px; margin: 40px auto; padding: 0 20px; color: #16233b; }
  .submission { display: flex; gap: 16px; border-bottom: 1px solid #ddd; padding: 16px 0; }
  .submission img { width: 160px; height: auto; border-radius: 6px; border: 1px solid #ddd; }
  .muted { color: #666; font-size: 0.85em; margin: 4px 0 8px; }
  button { padding: 6px 14px; border: none; border-radius: 6px; background: #145c2c; color: white; cursor: pointer; margin-right: 6px; }
  button.reject { background: #a83232; }
  .badge { display: inline-block; font-size: 0.7em; padding: 2px 6px; border-radius: 4px; background: #145c2c; color: white; margin-left: 6px; }
  .badge.warn { background: #a83232; }
  textarea { width: 100%; box-sizing: border-box; }
</style></head>
<body>
  <h1>Pending payment submissions</h1>
  ${items.length === 0 ? '<p>Nothing pending.</p>' : rows}
  <hr>
  <h2>This month's bank details</h2>
  <form method="POST" action="/admin/bank-details">
    <textarea name="details" rows="4">${escapeHtml(bankDetails)}</textarea>
    <button type="submit">Save</button>
  </form>
</body></html>`);
}

async function updateBankDetails(request, env) {
  const form = await request.formData();
  await env.LICENSES.put(BANK_DETAILS_KEY, (form.get('details') || '').toString());
  return Response.redirect(new URL('/admin', request.url), 303);
}

async function serveImage(id, env) {
  const record = await env.LICENSES.get(`pending:${id}`, 'json');
  if (!record) return new Response('Not found', { status: 404 });
  return new Response(base64ToBuffer(record.imageBase64), { headers: { 'Content-Type': record.imageType } });
}

async function approveSubmission(id, url, env) {
  const record = await env.LICENSES.get(`pending:${id}`, 'json');
  if (!record) return html('<p>Not found.</p>', 404);

  const days = Number(url.searchParams.get('days')) || DEFAULT_EXPIRY_DAYS;
  const signed = await signLicenseKey(env, record.email, days, record.deviceTier);
  const key = signed.key;

  // Best-effort — the D1 row only powers the self-service portal's license
  // display; the signed key itself (stored in KV below, same as always) is
  // what actually gates the app, so a D1 hiccup here must never block
  // issuing a real customer's key.
  if (signed.kid) {
    try {
      await env.DB.prepare(
        'INSERT INTO licenses (kid, org_id, customer_email, max_devices, issued_at, expires_at, status) VALUES (?, NULL, ?, ?, ?, ?, ?)'
      ).bind(signed.kid, record.email, signed.maxDevices, signed.issuedAt, signed.expiresAt, 'active').run();
    } catch (err) {
      console.error('Failed to record license in D1 (non-fatal):', err.message);
    }
  }

  await env.LICENSES.put(`pending:${id}`, JSON.stringify({ ...record, status: 'approved', issuedKey: key, expiresDays: days }));

  const customer = (await env.LICENSES.get(`customer:${record.email}`, 'json')) || { firstApprovedAt: Date.now(), approvalsCount: 0 };
  customer.approvalsCount += 1;
  customer.lastApprovedAt = Date.now();
  await env.LICENSES.put(`customer:${record.email}`, JSON.stringify(customer));

  const emailResult = await sendLicenseEmail(env, record.email, key, days);

  return html(`<!doctype html><html><body style="font-family:-apple-system,sans-serif;max-width:600px;margin:60px auto">
    <h1>Approved</h1>
    <p>${emailResult.sent ? `Emailed to <strong>${escapeHtml(record.email)}</strong>.` : `<strong style="color:#a83232">Email not sent (${escapeHtml(emailResult.error || 'unknown error')})</strong> — send this to them yourself:`}</p>
    <p>License key for <strong>${escapeHtml(record.email)}</strong> (valid ${days} days):</p>
    <code style="display:block;background:#f0f2f6;padding:16px;border-radius:8px;word-break:break-all;user-select:all">${key}</code>
    <p><a href="/admin">Back to admin</a></p>
  </body></html>`);
}

async function rejectSubmission(id, url, env) {
  const record = await env.LICENSES.get(`pending:${id}`, 'json');
  if (record) await env.LICENSES.put(`pending:${id}`, JSON.stringify({ ...record, status: 'rejected' }));
  return Response.redirect(new URL('/admin', url), 303);
}

// --- device-limited activation ---
//
// Verification of an already-issued key is otherwise fully offline (see
// electron/license.cjs) — this endpoint is the one online touchpoint, hit
// once when a customer first pastes a key into a new install, so the app can
// enforce the per-key device count that's baked into the signed payload
// (`maxDevices`) without needing a server round-trip on every launch.

async function handleActivate(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Malformed request.' }, 400);
  }
  const licenseKey = (body?.licenseKey || '').toString();
  const deviceId = (body?.deviceId || '').toString();
  if (!licenseKey || !deviceId) return json({ ok: false, error: 'Missing licenseKey or deviceId.' }, 400);

  const result = verifyLicenseKey(licenseKey);
  if (!result.valid) return json({ ok: false, error: result.error || 'Invalid license key.' }, 400);

  const { kid, maxDevices } = result.payload || {};
  if (!kid) {
    // Keys issued without device tracking (e.g. via the CLI tool with no
    // --max-devices flag) — nothing to enforce, always allow.
    return json({ ok: true, devicesUsed: 1, maxDevices: null });
  }

  const limit = maxDevices || DEFAULT_DEVICE_TIER;
  const now = Date.now();
  const existing = await env.DB.prepare(
    'SELECT id FROM devices WHERE license_kid = ? AND device_id = ? AND revoked_at IS NULL'
  ).bind(kid, deviceId).first();

  if (existing) {
    // Same device re-activating (reinstall, re-paste the key) — always
    // allowed, doesn't consume a new slot.
    await env.DB.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?').bind(now, existing.id).run();
    const count = await countActiveDevices(env, kid);
    return json({ ok: true, devicesUsed: count, maxDevices: limit });
  }

  const activeCount = await countActiveDevices(env, kid);
  if (activeCount >= limit) {
    return json(
      { ok: false, error: `Device limit reached (${activeCount}/${limit}). Contact support to reset or upgrade your license.` },
      403
    );
  }

  await env.DB.prepare(
    'INSERT INTO devices (id, license_kid, device_id, first_seen_at, last_seen_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(crypto.randomUUID(), kid, deviceId, now, now).run();

  return json({ ok: true, devicesUsed: activeCount + 1, maxDevices: limit });
}

async function countActiveDevices(env, kid) {
  const row = await env.DB.prepare('SELECT COUNT(*) as n FROM devices WHERE license_kid = ? AND revoked_at IS NULL').bind(kid).first();
  return row?.n || 0;
}

// --- license signing (mirrors scripts/generate-license-key.cjs) ---
//
// Same Ed25519 keypair used both here and in electron/license.cjs — the
// public half is duplicated in both places (safe to ship/expose) so this
// Worker can verify a key's signature at activation time without needing the
// private key for anything but signing new ones.
const PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAheKC1VhAByne/Pbpy8r8th9CgxddJN1Q2vS5oio8bTw=
-----END PUBLIC KEY-----`;

function verifyLicenseKey(key) {
  if (!key || typeof key !== 'string' || !key.includes('.')) {
    return { valid: false, error: 'Malformed license key.' };
  }
  const [payloadB64, sigB64] = key.split('.');
  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
  } catch {
    return { valid: false, error: 'Malformed license key.' };
  }
  let signatureOk = false;
  try {
    const publicKey = crypto.createPublicKey(PUBLIC_KEY_PEM);
    signatureOk = crypto.verify(null, Buffer.from(payloadB64), publicKey, Buffer.from(sigB64, 'base64url'));
  } catch {
    signatureOk = false;
  }
  if (!signatureOk) return { valid: false, error: 'Invalid license signature.' };
  if (payload.exp && Date.now() > payload.exp) return { valid: false, error: 'License expired.', payload };
  return { valid: true, payload };
}

async function signLicenseKey(env, customer, expiresDays, maxDevices) {
  const privateKey = crypto.createPrivateKey((env.LICENSE_PRIVATE_KEY || '').trim());
  const kid = maxDevices ? crypto.randomUUID() : null;
  const payload = {
    customer,
    iat: Date.now(),
    exp: Date.now() + expiresDays * 24 * 60 * 60 * 1000,
    ...(maxDevices ? { maxDevices, kid } : {}),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.sign(null, Buffer.from(payloadB64), privateKey);
  return { key: `${payloadB64}.${signature.toString('base64url')}`, kid, maxDevices: maxDevices || null, issuedAt: payload.iat, expiresAt: payload.exp };
}

// --- email ---

// Requires RESEND_API_KEY (secret) and FROM_EMAIL (var, set in wrangler.toml).
// Resend only delivers to arbitrary recipients once FROM_EMAIL's domain is
// verified with them — until then this silently only reaches your own
// Resend account address, so the key on the admin page is the fallback.
async function sendLicenseEmail(env, toEmail, licenseKey, days) {
  if (!env.RESEND_API_KEY) return { sent: false, error: 'RESEND_API_KEY not configured' };

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.FROM_EMAIL || 'onboarding@resend.dev',
        to: toEmail,
        subject: 'Your CompanyLens UK license key',
        text: `Your payment has been confirmed.\n\nLicense key (valid ${days} days):\n${licenseKey}\n\nPaste this into the app's activation screen.`,
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      return { sent: false, error: `Resend ${res.status}: ${body.slice(0, 200)}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err.message };
  }
}

// --- helpers ---

function html(body, status = 200) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function bufferToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBuffer(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
