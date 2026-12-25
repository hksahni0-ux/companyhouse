#!/usr/bin/env node
// Seller-side tool — run locally, never ship this or the private key with the app.
// Usage: node scripts/generate-license-key.cjs "Customer Name" [--expires-days=365] [--key=path/to/private-key.pem]
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function usage() {
  console.log('Usage: node scripts/generate-license-key.cjs "<customer-name>" [--expires-days=N] [--max-devices=N] [--key=path/to/private-key.pem]');
  process.exit(1);
}

const args = process.argv.slice(2);
if (args.length === 0 || args[0].startsWith('--')) usage();

const customer = args[0];
let expiresDays = null;
let maxDevices = null;
let keyPath = path.join(__dirname, '..', 'license-private-key.pem');

for (const a of args.slice(1)) {
  if (a.startsWith('--expires-days=')) expiresDays = Number(a.split('=')[1]);
  else if (a.startsWith('--max-devices=')) maxDevices = Number(a.split('=')[1]);
  else if (a.startsWith('--key=')) keyPath = a.split('=')[1];
}

if (!fs.existsSync(keyPath)) {
  console.error(`Private key not found at ${keyPath}.`);
  console.error('Pass --key=path/to/private-key.pem or place license-private-key.pem at the repo root.');
  process.exit(1);
}

const privateKey = crypto.createPrivateKey(fs.readFileSync(keyPath, 'utf-8'));

const payload = {
  customer,
  iat: Date.now(),
  ...(expiresDays ? { exp: Date.now() + expiresDays * 24 * 60 * 60 * 1000 } : {}),
  ...(maxDevices ? { maxDevices, kid: crypto.randomUUID() } : {}),
};

const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
const signature = crypto.sign(null, Buffer.from(payloadB64), privateKey);
const licenseKey = `${payloadB64}.${signature.toString('base64url')}`;

const details = [
  expiresDays ? `expires in ${expiresDays} days` : 'no expiry',
  maxDevices ? `max ${maxDevices} devices` : 'no device limit',
].join(', ');
console.log(`\nLicense key for "${customer}" (${details}):\n`);
console.log(licenseKey);
console.log('');
