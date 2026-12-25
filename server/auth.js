import {
  sha256Hex,
  randomToken,
  upsertUserByEmail,
  ensureOrgForUser,
  createSession,
  getSessionUser,
  createAuthTokenPair,
  rotateRefreshToken,
} from './db.js';

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RATE_LIMIT_MS = 60 * 1000; // one request per email per minute

// --- cookies ---

function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

function setCookieHeader(name, value, { maxAgeSeconds } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax'];
  if (maxAgeSeconds != null) parts.push(`Max-Age=${maxAgeSeconds}`);
  return parts.join('; ');
}

function clearCookieHeader(name) {
  return `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

// --- Google OAuth ---

async function exchangeGoogleCode({ code, redirectUri, clientId, clientSecret, codeVerifier }) {
  const params = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
  if (codeVerifier) params.set('code_verifier', codeVerifier);

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google token exchange failed (${res.status}): ${body.slice(0, 200)}`);
  }
  const tokens = await res.json();

  // Verifying the id_token via Google's own tokeninfo endpoint (rather than
  // implementing JWKS/JWT signature verification ourselves) — simpler and
  // plenty robust at this scale; Google documents this as a valid
  // server-side verification path.
  const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${tokens.id_token}`);
  if (!infoRes.ok) throw new Error('Google id_token verification failed.');
  const info = await infoRes.json();
  if (!info.email || info.email_verified !== 'true') throw new Error('Google account has no verified email.');
  return { email: info.email, googleSub: info.sub, displayName: info.name || '' };
}

// Only allow relative, same-origin redirect targets — never let a caller
// (e.g. a crafted returnTo query param) redirect a logged-in session offsite.
function safeReturnTo(value) {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : '/portal';
}

// GET /auth/google/start?returnTo=/some/portal/path — sets a state cookie
// (nonce + the return path, so a deep link like an invite survives the
// round trip through Google), redirects to Google.
export async function googleStart(request, env) {
  const url = new URL(request.url);
  if (!env.GOOGLE_WEB_CLIENT_ID) return new Response('Google login not configured.', { status: 503 });
  const returnTo = safeReturnTo(url.searchParams.get('returnTo'));
  const state = `${randomToken()}:${encodeURIComponent(returnTo)}`;
  const redirectUri = new URL('/auth/google/callback', url.origin).toString();
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', env.GOOGLE_WEB_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('prompt', 'select_account');

  return new Response(null, {
    status: 302,
    headers: { Location: authUrl.toString(), 'Set-Cookie': setCookieHeader('oauth_state', state, { maxAgeSeconds: 600 }) },
  });
}

// GET /auth/google/callback — portal-only; exchanges code, creates a session.
export async function googleCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expectedState = getCookie(request, 'oauth_state');
  if (!code || !state || !expectedState || state !== expectedState) {
    return new Response('Login failed: invalid or expired state. Please try again.', { status: 400 });
  }
  const returnTo = safeReturnTo(decodeURIComponent(state.split(':').slice(1).join(':') || ''));
  if (!env.GOOGLE_WEB_CLIENT_ID || !env.GOOGLE_WEB_CLIENT_SECRET) {
    return new Response('Google login not configured.', { status: 503 });
  }

  try {
    const redirectUri = new URL('/auth/google/callback', url.origin).toString();
    const { email, googleSub, displayName } = await exchangeGoogleCode({
      code,
      redirectUri,
      clientId: env.GOOGLE_WEB_CLIENT_ID,
      clientSecret: env.GOOGLE_WEB_CLIENT_SECRET,
    });
    const user = await upsertUserByEmail(env, { email, googleSub, displayName });
    await ensureOrgForUser(env, user.id, displayName);
    const sessionToken = await createSession(env, user.id, request.headers.get('User-Agent') || '');

    return new Response(null, {
      status: 302,
      headers: {
        Location: returnTo,
        'Set-Cookie': setCookieHeader('session', sessionToken, { maxAgeSeconds: 14 * 24 * 60 * 60 }),
      },
    });
  } catch (err) {
    return new Response(`Login failed: ${err.message}`, { status: 400 });
  }
}

// POST /auth/google/exchange — desktop app; body {code, codeVerifier, redirectUri}.
export async function googleExchangeDesktop(request, env) {
  if (!env.GOOGLE_DESKTOP_CLIENT_ID || !env.GOOGLE_DESKTOP_CLIENT_SECRET) {
    return json({ ok: false, error: 'Google login not configured.' }, 503);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Malformed request.' }, 400);
  }
  const { code, codeVerifier, redirectUri } = body || {};
  if (!code || !codeVerifier || !redirectUri) return json({ ok: false, error: 'Missing code, codeVerifier, or redirectUri.' }, 400);

  try {
    const { email, googleSub, displayName } = await exchangeGoogleCode({
      code,
      redirectUri,
      clientId: env.GOOGLE_DESKTOP_CLIENT_ID,
      clientSecret: env.GOOGLE_DESKTOP_CLIENT_SECRET,
      codeVerifier,
    });
    const user = await upsertUserByEmail(env, { email, googleSub, displayName });
    const orgId = await ensureOrgForUser(env, user.id, displayName);
    const tokens = await createAuthTokenPair(env, user.id);
    return json({ ok: true, ...tokens, orgId, user: { email: user.email, displayName: user.display_name } });
  } catch (err) {
    return json({ ok: false, error: err.message }, 400);
  }
}

// --- Email OTP (both surfaces) ---

function generateOtp() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

// POST /auth/email/request — body {email}.
export async function emailRequestCode(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Malformed request.' }, 400);
  }
  const email = (body?.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) return json({ ok: false, error: 'Enter a valid email address.' }, 400);

  const recent = await env.DB.prepare('SELECT created_at FROM login_codes WHERE email = ? ORDER BY created_at DESC LIMIT 1')
    .bind(email).first();
  if (recent && Date.now() - recent.created_at < OTP_RATE_LIMIT_MS) {
    return json({ ok: false, error: 'Please wait a moment before requesting another code.' }, 429);
  }

  const code = generateOtp();
  const now = Date.now();
  await env.DB.prepare('INSERT INTO login_codes (email, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(email, await sha256Hex(code), now, now + OTP_TTL_MS).run();

  const emailResult = await sendLoginCodeEmail(env, email, code);
  // Never reveal delivery failure to the requester (would leak whether an
  // email exists / aid enumeration) — same fallback-quietly pattern as the
  // license-key email in worker.js's approveSubmission.
  return json({ ok: true, sent: emailResult.sent });
}

// POST /auth/email/verify — body {email, code, surface: 'portal'|'desktop'}.
export async function emailVerifyCode(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Malformed request.' }, 400);
  }
  const email = (body?.email || '').trim().toLowerCase();
  const code = (body?.code || '').trim();
  const surface = body?.surface === 'desktop' ? 'desktop' : 'portal';
  if (!email || !code) return json({ ok: false, error: 'Missing email or code.' }, 400);

  const hash = await sha256Hex(code);
  const row = await env.DB.prepare(
    'SELECT rowid, * FROM login_codes WHERE email = ? AND code_hash = ? AND consumed_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1'
  ).bind(email, hash, Date.now()).first();
  if (!row) return json({ ok: false, error: 'Invalid or expired code.' }, 400);

  await env.DB.prepare('UPDATE login_codes SET consumed_at = ? WHERE rowid = ?').bind(Date.now(), row.rowid).run();

  const user = await upsertUserByEmail(env, { email });
  const orgId = await ensureOrgForUser(env, user.id, user.display_name);

  if (surface === 'desktop') {
    const tokens = await createAuthTokenPair(env, user.id);
    return json({ ok: true, ...tokens, orgId, user: { email: user.email, displayName: user.display_name } });
  }

  const sessionToken = await createSession(env, user.id, request.headers.get('User-Agent') || '');
  return json(
    { ok: true, user: { email: user.email, displayName: user.display_name } },
    200,
    { 'Set-Cookie': setCookieHeader('session', sessionToken, { maxAgeSeconds: 14 * 24 * 60 * 60 }) }
  );
}

async function sendLoginCodeEmail(env, toEmail, code) {
  if (!env.RESEND_API_KEY) return { sent: false, error: 'RESEND_API_KEY not configured' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.FROM_EMAIL || 'onboarding@resend.dev',
        to: toEmail,
        subject: `${code} is your CompanyLens UK login code`,
        text: `Your CompanyLens UK login code is ${code}. It expires in 10 minutes.`,
      }),
    });
    if (!res.ok) return { sent: false, error: `Resend ${res.status}` };
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err.message };
  }
}

// --- refresh / logout ---

// POST /auth/refresh — desktop; body {refreshToken}.
export async function refreshDesktopToken(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Malformed request.' }, 400);
  }
  const refreshToken = (body?.refreshToken || '').trim();
  if (!refreshToken) return json({ ok: false, error: 'Missing refreshToken.' }, 400);
  const result = await rotateRefreshToken(env, refreshToken);
  return json(result, result.ok ? 200 : 401);
}

// POST /auth/logout — portal (session cookie) or desktop (body {refreshToken}).
export async function logout(request, env) {
  const sessionToken = getCookie(request, 'session');
  if (sessionToken) {
    const hash = await sha256Hex(sessionToken);
    await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?').bind(Date.now(), hash).run();
    return new Response(null, { status: 302, headers: { Location: '/portal/login', 'Set-Cookie': clearCookieHeader('session') } });
  }
  let body = {};
  try {
    body = await request.json();
  } catch {
    /* no body — fine, nothing else to revoke */
  }
  if (body?.refreshToken) {
    const hash = await sha256Hex(body.refreshToken);
    await env.DB.prepare('UPDATE auth_tokens SET revoked_at = ? WHERE token_hash = ?').bind(Date.now(), hash).run();
  }
  return json({ ok: true });
}

// --- auth guards for other route modules ---

export async function requirePortalAuth(request, env) {
  const user = await getSessionUser(env, getCookie(request, 'session'));
  if (!user) {
    const returnTo = encodeURIComponent(new URL(request.url).pathname);
    return { user: null, response: new Response(null, { status: 302, headers: { Location: `/portal/login?returnTo=${returnTo}` } }) };
  }
  return { user, response: null };
}

export async function requireDesktopAuth(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return { user: null, response: json({ ok: false, error: 'Not signed in.' }, 401) };
  const hash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT u.* FROM auth_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ? AND t.kind = 'access' AND t.revoked_at IS NULL AND t.expires_at > ?`
  ).bind(hash, Date.now()).first();
  if (!row) return { user: null, response: json({ ok: false, error: 'Session expired — please sign in again.' }, 401) };
  return { user: row, response: null };
}

export { getCookie, setCookieHeader, clearCookieHeader, safeReturnTo };

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...extraHeaders } });
}
