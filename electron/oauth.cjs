const crypto = require('crypto');
const http = require('http');
const { shell } = require('electron');

// Google's OAuth Client ID for the "Desktop app" client type — safe to embed
// (not secret, same as a Stripe publishable key); the matching Client Secret
// lives only as a Worker secret (GOOGLE_DESKTOP_CLIENT_SECRET), never here.
// Fill this in once the Desktop OAuth client is created in Google Cloud
// Console (see setup instructions) — google sign-in is disabled until then.
const GOOGLE_DESKTOP_CLIENT_ID = '947498623935-al4bccgbbdcbjo05f6r8qdrojcfqqq0b.apps.googleusercontent.com';

const LOGIN_TIMEOUT_MS = 5 * 60 * 1000;

function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generatePkce() {
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

// Google refuses to show its OAuth consent screen inside an embedded
// BrowserWindow ("this browser may not be secure") — the supported pattern
// for installed apps is to open the system browser and catch the redirect
// via a one-shot local HTTP server (RFC 8252's "loopback interface" flow).
function waitForCallback(server) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      server.close();
      reject(new Error('Login timed out — please try again.'));
    }, LOGIN_TIMEOUT_MS);

    server.on('request', (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== '/callback') {
        res.writeHead(404);
        res.end();
        return;
      }
      clearTimeout(timeout);
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const error = url.searchParams.get('error');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body style="font-family:-apple-system,sans-serif;text-align:center;padding:60px">
        <h2>${error ? 'Login failed' : 'You can close this tab'}</h2>
        <p>${error ? 'Something went wrong — go back to CompanyLens UK and try again.' : 'Return to CompanyLens UK to continue.'}</p>
      </body></html>`);
      server.close();
      if (error) reject(new Error(`Google login failed: ${error}`));
      else resolve({ code, state });
    });
  });
}

async function loginWithGoogle(workerBase) {
  if (GOOGLE_DESKTOP_CLIENT_ID.startsWith('REPLACE_WITH_')) {
    throw new Error('Google login is not configured yet.');
  }

  const { verifier, challenge } = generatePkce();
  const state = base64url(crypto.randomBytes(16));

  const server = http.createServer();
  await new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', resolve);
    server.on('error', reject);
  });
  const port = server.address().port;
  const redirectUri = `http://127.0.0.1:${port}/callback`;

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', GOOGLE_DESKTOP_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  const callbackPromise = waitForCallback(server);
  await shell.openExternal(authUrl.toString());
  const { code, state: returnedState } = await callbackPromise;
  if (returnedState !== state) throw new Error('Login failed: state mismatch — please try again.');

  const res = await fetch(`${workerBase}/auth/google/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, codeVerifier: verifier, redirectUri }),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Login failed.');
  return data; // { accessToken, refreshToken, user: { email, displayName } }
}

module.exports = { loginWithGoogle };
