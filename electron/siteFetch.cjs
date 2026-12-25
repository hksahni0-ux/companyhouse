const https = require('https');
const http = require('http');

const TIMEOUT_MS = 8000;
const MAX_BODY_BYTES = 2_000_000;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const CONTACT_PATHS = ['', '/contact', '/contact-us', '/contactus', '/get-in-touch', '/about', '/about-us'];

function fetchHtml(url, redirectsLeft = 3) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (err) {
      reject(err);
      return;
    }
    const client = parsed.protocol === 'http:' ? http : https;
    const req = client.request(
      parsed,
      { method: 'GET', headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' }, timeout: TIMEOUT_MS },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsed).toString();
          resolve(fetchHtml(nextUrl, redirectsLeft - 1));
          return;
        }
        if (res.statusCode >= 400) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} fetching ${url}`));
          return;
        }
        let data = '';
        res.setEncoding('utf-8');
        res.on('data', (chunk) => {
          data += chunk;
          if (data.length > MAX_BODY_BYTES) req.destroy();
        });
        res.on('end', () => resolve(data));
      },
    );
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', reject);
    req.end();
  });
}

async function scanContactPaths(baseUrl, extractFn) {
  let origin;
  try {
    origin = new URL(baseUrl).origin;
  } catch {
    return null;
  }

  for (const p of CONTACT_PATHS) {
    try {
      const html = await fetchHtml(origin + p);
      const found = extractFn(html);
      if (found) return found;
    } catch {
      // try the next candidate path
    }
  }
  return null;
}

module.exports = { fetchHtml, scanContactPaths };
