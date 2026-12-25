const crypto = require('crypto');

// Public half of the seller's Ed25519 keypair — safe to ship in the app.
// The matching private key lives only in license-private-key.pem (gitignored,
// also held as a Worker secret — see server/worker.js) and signs a fresh key
// each time the seller approves a submitted payment screenshot.
const PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAheKC1VhAByne/Pbpy8r8th9CgxddJN1Q2vS5oio8bTw=
-----END PUBLIC KEY-----`;

const publicKey = crypto.createPublicKey(PUBLIC_KEY_PEM);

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
    signatureOk = crypto.verify(null, Buffer.from(payloadB64), publicKey, Buffer.from(sigB64, 'base64url'));
  } catch {
    signatureOk = false;
  }
  if (!signatureOk) return { valid: false, error: 'Invalid license signature.' };
  if (payload.exp && Date.now() > payload.exp) {
    return { valid: false, error: 'License expired.', payload };
  }
  return { valid: true, payload };
}

module.exports = { verifyLicenseKey };
