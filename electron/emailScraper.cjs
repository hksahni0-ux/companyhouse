const { scanContactPaths } = require('./siteFetch.cjs');

const MAILTO_RE = /href=["']mailto:([^"'?]+)/gi;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const IGNORED_DOMAINS = ['sentry.io', 'example.com', 'wixpress.com', 'godaddy.com'];
const IGNORED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp'];

function isPlausibleEmail(email) {
  const lower = email.toLowerCase();
  if (IGNORED_EXTENSIONS.some((ext) => lower.endsWith(ext))) return false;
  if (IGNORED_DOMAINS.some((d) => lower.endsWith(`@${d}`) || lower.includes(`.${d}`))) return false;
  return true;
}

function extractEmail(html) {
  const mailtoMatches = [...html.matchAll(MAILTO_RE)]
    .map((m) => decodeURIComponent(m[1]).trim())
    .filter(isPlausibleEmail);
  if (mailtoMatches.length > 0) return mailtoMatches[0];

  const textOnly = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const matches = [...textOnly.matchAll(EMAIL_RE)].map((m) => m[0]).filter(isPlausibleEmail);
  return matches[0] || null;
}

async function scrapeEmailFromSite(baseUrl) {
  return scanContactPaths(baseUrl, extractEmail);
}

module.exports = { scrapeEmailFromSite, extractEmail };
