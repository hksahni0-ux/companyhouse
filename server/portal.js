import { requirePortalAuth, safeReturnTo } from './auth.js';

async function getUserOrgId(env, userId) {
  const row = await env.DB.prepare('SELECT org_id FROM org_members WHERE user_id = ? LIMIT 1').bind(userId).first();
  return row?.org_id || null;
}

// A license is issued anonymously (email + bank transfer, no login required)
// — the first time its owner logs in, auto-link it to their org by matching
// email, rather than requiring a separate "claim" step.
async function claimLicensesForUser(env, orgId, email) {
  await env.DB.prepare('UPDATE licenses SET org_id = ? WHERE customer_email = ? AND org_id IS NULL')
    .bind(orgId, email).run();
}

function formatDate(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

const PAGE_STYLE = `
  body { font-family: -apple-system, sans-serif; max-width: 640px; margin: 60px auto; padding: 0 20px; color: #16233b; }
  h1 { margin-bottom: 0.2em; }
  .muted { color: #666; font-size: 0.9em; }
  .card { background: #f7f9fc; border: 1px solid #e0e4ea; border-radius: 10px; padding: 20px; margin: 16px 0; }
  .card-row { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #e8ebef; }
  .card-row:last-child { border-bottom: none; }
  a.btn, button.btn { display: inline-block; padding: 8px 16px; border: none; border-radius: 6px; background: #145c2c; color: white; font-weight: 600; text-decoration: none; cursor: pointer; font-size: 0.95em; }
  button.btn.danger { background: #a83232; }
  input { width: 100%; padding: 8px; margin-top: 4px; border: 1px solid #ccc; border-radius: 6px; box-sizing: border-box; }
  nav { margin-bottom: 24px; }
  nav a { margin-right: 16px; color: #145c2c; text-decoration: none; font-weight: 600; }
  form.inline { display: inline; }
`;

function portalNav(activePath) {
  const links = [
    ['/portal', 'License'],
    ['/portal/devices', 'Devices'],
  ];
  return `<nav>${links
    .map(([href, label]) => (href === activePath ? `<strong>${label}</strong>` : `<a href="${href}">${label}</a>`))
    .join(' ')}
    <form class="inline" method="POST" action="/auth/logout" style="float:right">
      <button class="btn" type="submit" style="background:#666">Sign out</button>
    </form>
  </nav>`;
}

// GET /portal/login?returnTo=/some/portal/path
export async function portalLoginPage(request) {
  const returnTo = safeReturnTo(new URL(request.url).searchParams.get('returnTo'));
  return html(`<!doctype html>
<html><head><meta charset="utf-8"><title>Sign in — CompanyLens UK</title><style>${PAGE_STYLE}</style></head>
<body>
  <h1>Sign in</h1>
  <p class="muted">Manage your license and devices from here.</p>

  <div class="card">
    <a class="btn" href="/auth/google/start?returnTo=${encodeURIComponent(returnTo)}">Sign in with Google</a>
  </div>

  <div class="card">
    <div id="step-email">
      <label>Or sign in with an email code</label>
      <input id="email" type="email" placeholder="you@example.com">
      <div style="margin-top:12px"><button class="btn" onclick="requestCode()">Send code</button></div>
    </div>
    <div id="step-code" style="display:none">
      <label>6-digit code</label>
      <input id="code" type="text" inputmode="numeric" placeholder="123456">
      <div style="margin-top:12px"><button class="btn" onclick="verifyCode()">Verify</button></div>
    </div>
    <p id="status" class="muted"></p>
  </div>

  <script>
    let loginEmail = '';
    async function requestCode() {
      loginEmail = document.getElementById('email').value.trim();
      const res = await fetch('/auth/email/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: loginEmail }) });
      const data = await res.json();
      const status = document.getElementById('status');
      if (data.ok) {
        document.getElementById('step-email').style.display = 'none';
        document.getElementById('step-code').style.display = 'block';
        status.textContent = data.sent ? 'Check your email for the code.' : "Couldn't confirm delivery — if it doesn't arrive shortly, contact support.";
      } else {
        status.textContent = data.error || 'Something went wrong.';
      }
    }
    async function verifyCode() {
      const code = document.getElementById('code').value.trim();
      const res = await fetch('/auth/email/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: loginEmail, code, surface: 'portal' }) });
      const data = await res.json();
      if (data.ok) {
        window.location.href = ${JSON.stringify(returnTo)};
      } else {
        document.getElementById('status').textContent = data.error || 'Invalid code.';
      }
    }
  </script>
</body></html>`);
}

// GET /portal
export async function portalDashboard(request, env) {
  const { user, response } = await requirePortalAuth(request, env);
  if (response) return response;

  const orgId = await getUserOrgId(env, user.id);
  await claimLicensesForUser(env, orgId, user.email);
  const { results: licenses } = await env.DB.prepare(
    'SELECT * FROM licenses WHERE org_id = ? ORDER BY issued_at DESC'
  ).bind(orgId).all();

  const cards = licenses.length === 0
    ? '<p class="muted">No license found for this account yet. If you\'ve just paid, it can take a moment to appear here — or activate your key directly in the app in the meantime.</p>'
    : (
      await Promise.all(licenses.map(async (lic) => {
        const deviceCount = await env.DB.prepare('SELECT COUNT(*) as n FROM devices WHERE license_kid = ? AND revoked_at IS NULL').bind(lic.kid).first();
        const expired = lic.expires_at < Date.now();
        return `
    <div class="card">
      <div class="card-row"><span>Status</span><strong>${expired ? 'Expired' : 'Active'}</strong></div>
      <div class="card-row"><span>Expires</span><span>${formatDate(lic.expires_at)}</span></div>
      <div class="card-row"><span>Devices</span><span>${deviceCount?.n || 0} / ${lic.max_devices}</span></div>
    </div>`;
      }))
    ).join('');

  return html(`<!doctype html>
<html><head><meta charset="utf-8"><title>Your license — CompanyLens UK</title><style>${PAGE_STYLE}</style></head>
<body>
  ${portalNav('/portal')}
  <h1>Your license</h1>
  <p class="muted">Signed in as ${escapeHtmlPortal(user.email)}</p>
  ${cards}
  <a class="btn" href="/">Renew / buy a license</a>
</body></html>`);
}

// GET /portal/devices
export async function portalDevicesPage(request, env) {
  const { user, response } = await requirePortalAuth(request, env);
  if (response) return response;

  const orgId = await getUserOrgId(env, user.id);
  const { results: devices } = await env.DB.prepare(
    `SELECT d.* FROM devices d JOIN licenses l ON l.kid = d.license_kid
     WHERE l.org_id = ? AND d.revoked_at IS NULL ORDER BY d.last_seen_at DESC`
  ).bind(orgId).all();

  const rows = devices.length === 0
    ? '<p class="muted">No devices activated yet.</p>'
    : devices.map((d) => `
    <div class="card-row">
      <span>${escapeHtmlPortal(d.label || d.device_id.slice(0, 8))} <span class="muted">— last seen ${formatDate(d.last_seen_at)}</span></span>
      <form class="inline" method="POST" action="/portal/devices/${d.id}/revoke">
        <button class="btn danger" type="submit">Revoke</button>
      </form>
    </div>`).join('');

  return html(`<!doctype html>
<html><head><meta charset="utf-8"><title>Your devices — CompanyLens UK</title><style>${PAGE_STYLE}</style></head>
<body>
  ${portalNav('/portal/devices')}
  <h1>Your devices</h1>
  <p class="muted">Revoking a device frees its slot — the app on that machine will need the key re-entered (and a free slot) to work again.</p>
  <div class="card">${rows}</div>
</body></html>`);
}

// POST /portal/devices/:id/revoke
export async function portalRevokeDevice(request, env, deviceRowId) {
  const { user, response } = await requirePortalAuth(request, env);
  if (response) return response;
  const orgId = await getUserOrgId(env, user.id);

  await env.DB.prepare(
    `UPDATE devices SET revoked_at = ? WHERE id = ? AND license_kid IN (SELECT kid FROM licenses WHERE org_id = ?)`
  ).bind(Date.now(), deviceRowId, orgId).run();

  return Response.redirect(new URL('/portal/devices', request.url), 303);
}

function html(body, status = 200) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function escapeHtmlPortal(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
