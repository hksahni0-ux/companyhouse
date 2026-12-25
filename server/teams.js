import { requirePortalAuth } from './auth.js';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

async function getUserOrgId(env, userId) {
  const row = await env.DB.prepare('SELECT org_id FROM org_members WHERE user_id = ? LIMIT 1').bind(userId).first();
  return row?.org_id || null;
}

const PAGE_STYLE = `
  body { font-family: -apple-system, sans-serif; max-width: 640px; margin: 60px auto; padding: 0 20px; color: #16233b; }
  h1 { margin-bottom: 0.2em; }
  .muted { color: #666; font-size: 0.9em; }
  .card { background: #f7f9fc; border: 1px solid #e0e4ea; border-radius: 10px; padding: 20px; margin: 16px 0; }
  .card-row { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #e8ebef; }
  .card-row:last-child { border-bottom: none; }
  a.btn, button.btn { display: inline-block; padding: 8px 16px; border: none; border-radius: 6px; background: #145c2c; color: white; font-weight: 600; text-decoration: none; cursor: pointer; font-size: 0.95em; }
  code.invite-link { display: block; background: #eef7ef; border: 1px solid #cbe6cf; padding: 12px; border-radius: 8px; word-break: break-all; user-select: all; margin: 12px 0; }
  nav { margin-bottom: 24px; }
  nav a { margin-right: 16px; color: #145c2c; text-decoration: none; font-weight: 600; }
  form.inline { display: inline; }
`;

function portalNav(activePath) {
  const links = [
    ['/portal', 'License'],
    ['/portal/devices', 'Devices'],
    ['/portal/team', 'Team'],
  ];
  return `<nav>${links
    .map(([href, label]) => (href === activePath ? `<strong>${label}</strong>` : `<a href="${href}">${label}</a>`))
    .join(' ')}
    <form class="inline" method="POST" action="/auth/logout" style="float:right">
      <button class="btn" type="submit" style="background:#666">Sign out</button>
    </form>
  </nav>`;
}

// GET /portal/team?invited=<token> — the invited query param (set by a
// redirect right after creating one) shows the link once, since it's not
// worth persisting the plaintext link anywhere beyond that.
export async function portalTeamPage(request, env) {
  const { user, response } = await requirePortalAuth(request, env);
  if (response) return response;

  const orgId = await getUserOrgId(env, user.id);
  const { results: members } = await env.DB.prepare(
    `SELECT u.email, m.role FROM org_members m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? ORDER BY m.created_at ASC`
  ).bind(orgId).all();

  const invitedToken = new URL(request.url).searchParams.get('invited');
  const inviteBanner = invitedToken
    ? `<div class="card">
        <p><strong>Invite link created</strong> — share it with your teammate (expires in 7 days, one-time use):</p>
        <code class="invite-link">${new URL(request.url).origin}/invite/${escapeHtmlTeams(invitedToken)}</code>
      </div>`
    : '';

  const memberRows = members
    .map((m) => `<div class="card-row"><span>${escapeHtmlTeams(m.email)}</span><span class="muted">${m.role}</span></div>`)
    .join('');

  return html(`<!doctype html>
<html><head><meta charset="utf-8"><title>Your team — CompanyLens UK</title><style>${PAGE_STYLE}</style></head>
<body>
  ${portalNav('/portal/team')}
  <h1>Your team</h1>
  <p class="muted">Anyone who joins shares this license's device allocation — no separate seats to buy.</p>
  ${inviteBanner}
  <div class="card">${memberRows}</div>
  <form method="POST" action="/portal/team/invite">
    <button class="btn" type="submit">Create invite link</button>
  </form>
</body></html>`);
}

// POST /portal/team/invite
export async function portalCreateInvite(request, env) {
  const { user, response } = await requirePortalAuth(request, env);
  if (response) return response;

  const orgId = await getUserOrgId(env, user.id);
  const token = crypto.randomUUID() + crypto.randomUUID();
  const now = Date.now();
  await env.DB.prepare('INSERT INTO org_invites (token, org_id, created_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(token, orgId, user.id, now + INVITE_TTL_MS, now).run();

  return Response.redirect(new URL(`/portal/team?invited=${token}`, request.url), 303);
}

// GET /invite/:token — if not logged in, bounces through login and back here
// (see requirePortalAuth's returnTo handling); once authenticated, joins the
// inviting org. A brand-new user's auto-created solo org (empty, just
// themselves) is abandoned in favor of the team they're joining — this app
// doesn't support belonging to more than one org at a time in this release.
export async function acceptInvitePage(request, env, token) {
  const invite = await env.DB.prepare('SELECT * FROM org_invites WHERE token = ?').bind(token).first();
  if (!invite || invite.status !== 'pending' || invite.expires_at < Date.now()) {
    return html(`<!doctype html><html><head><style>${PAGE_STYLE}</style></head><body>
      <h1>Invite not found or expired</h1>
      <p class="muted">Ask whoever sent it to create a new one.</p>
    </body></html>`, 404);
  }

  const { user, response } = await requirePortalAuth(request, env);
  if (response) return response;

  const alreadyMember = await env.DB.prepare('SELECT 1 FROM org_members WHERE org_id = ? AND user_id = ?')
    .bind(invite.org_id, user.id).first();

  if (!alreadyMember) {
    const currentOrgId = await getUserOrgId(env, user.id);
    if (currentOrgId && currentOrgId !== invite.org_id) {
      await env.DB.prepare('DELETE FROM org_members WHERE user_id = ?').bind(user.id).run();
    }
    await env.DB.prepare('INSERT INTO org_members (org_id, user_id, role, created_at) VALUES (?, ?, ?, ?)')
      .bind(invite.org_id, user.id, 'member', Date.now()).run();
    await env.DB.prepare('UPDATE org_invites SET status = ? WHERE token = ?').bind('accepted', token).run();
  }

  return html(`<!doctype html><html><head><style>${PAGE_STYLE}</style></head><body>
    <h1>You're in</h1>
    <p class="muted">You've joined the team.</p>
    <a class="btn" href="/portal">Go to your account</a>
  </body></html>`);
}

function html(body, status = 200) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function escapeHtmlTeams(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
