// Shared D1 helpers used by auth.js, portal.js, teams.js, and sync.js.
// Kept separate from worker.js's KV-based licensing/approval logic, which
// this never touches — an org/license row here is metadata alongside the
// signed key (see electron/license.cjs), not a replacement for it.

const DAY_MS = 24 * 60 * 60 * 1000;

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomToken() {
  return crypto.randomUUID() + crypto.randomUUID();
}

async function upsertUserByEmail(env, { email, googleSub, displayName }) {
  const normalized = email.trim().toLowerCase();
  const existing = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(normalized).first();
  const now = Date.now();
  if (existing) {
    if (googleSub && !existing.google_sub) {
      await env.DB.prepare('UPDATE users SET google_sub = ?, display_name = COALESCE(?, display_name), updated_at = ? WHERE id = ?')
        .bind(googleSub, displayName || null, now, existing.id).run();
      return { ...existing, google_sub: googleSub, display_name: displayName || existing.display_name };
    }
    return existing;
  }
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO users (id, email, google_sub, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, normalized, googleSub || null, displayName || null, now, now).run();
  return { id, email: normalized, google_sub: googleSub || null, display_name: displayName || null, created_at: now, updated_at: now };
}

// Every user belongs to at least one org — a solo customer gets a private
// org of one, auto-created the first time they log in.
async function ensureOrgForUser(env, userId, displayName) {
  const membership = await env.DB.prepare('SELECT org_id FROM org_members WHERE user_id = ? LIMIT 1').bind(userId).first();
  if (membership) return membership.org_id;
  const orgId = crypto.randomUUID();
  const now = Date.now();
  const name = displayName ? `${displayName}'s org` : 'My org';
  await env.DB.prepare('INSERT INTO orgs (id, name, owner_user_id, created_at) VALUES (?, ?, ?, ?)').bind(orgId, name, userId, now).run();
  await env.DB.prepare('INSERT INTO org_members (org_id, user_id, role, created_at) VALUES (?, ?, ?, ?)').bind(orgId, userId, 'owner', now).run();
  await env.DB.prepare('INSERT INTO org_rev_counters (org_id, next_rev) VALUES (?, 1)').bind(orgId).run();
  return orgId;
}

async function createSession(env, userId, userAgent) {
  const raw = randomToken();
  const hash = await sha256Hex(raw);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (id, user_id, token_hash, user_agent, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), userId, hash, userAgent || '', now, now + 14 * DAY_MS).run();
  return raw;
}

async function getSessionUser(env, rawToken) {
  if (!rawToken) return null;
  const hash = await sha256Hex(rawToken);
  const row = await env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?`
  ).bind(hash, Date.now()).first();
  return row || null;
}

const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000;
const REFRESH_TOKEN_TTL_MS = 90 * DAY_MS;

async function createAuthTokenPair(env, userId) {
  const now = Date.now();
  const access = randomToken();
  const refresh = randomToken();
  await env.DB.prepare('INSERT INTO auth_tokens (id, user_id, token_hash, kind, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), userId, await sha256Hex(access), 'access', now, now + ACCESS_TOKEN_TTL_MS).run();
  await env.DB.prepare('INSERT INTO auth_tokens (id, user_id, token_hash, kind, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), userId, await sha256Hex(refresh), 'refresh', now, now + REFRESH_TOKEN_TTL_MS).run();
  return { accessToken: access, refreshToken: refresh };
}

// Rotates a refresh token: if it's valid, revoke it and issue a fresh pair.
// If it's already revoked (i.e. someone replayed a stolen-then-rotated
// token), treat that as theft and revoke every token for the user.
async function rotateRefreshToken(env, rawRefreshToken) {
  const hash = await sha256Hex(rawRefreshToken);
  const row = await env.DB.prepare('SELECT * FROM auth_tokens WHERE token_hash = ? AND kind = ?').bind(hash, 'refresh').first();
  if (!row) return { ok: false, error: 'Invalid refresh token.' };
  if (row.revoked_at) {
    await env.DB.prepare('UPDATE auth_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .bind(Date.now(), row.user_id).run();
    return { ok: false, error: 'Session revoked — please sign in again.' };
  }
  if (row.expires_at < Date.now()) return { ok: false, error: 'Refresh token expired — please sign in again.' };
  await env.DB.prepare('UPDATE auth_tokens SET revoked_at = ? WHERE id = ?').bind(Date.now(), row.id).run();
  const pair = await createAuthTokenPair(env, row.user_id);
  return { ok: true, ...pair, userId: row.user_id };
}

async function revokeAllTokensForUser(env, userId) {
  const now = Date.now();
  await env.DB.prepare('UPDATE auth_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(now, userId).run();
  await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').bind(now, userId).run();
}

export {
  DAY_MS,
  sha256Hex,
  randomToken,
  upsertUserByEmail,
  ensureOrgForUser,
  createSession,
  getSessionUser,
  createAuthTokenPair,
  rotateRefreshToken,
  revokeAllTokensForUser,
  ACCESS_TOKEN_TTL_MS,
  REFRESH_TOKEN_TTL_MS,
};
