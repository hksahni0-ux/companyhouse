// Drives the built CompanyLens UK renderer (with a mocked bridge) through a
// scripted product demo and records each scene as a JPEG frame sequence via
// the CDP screencast. Usage: node capture.mjs [sceneName...]
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'app-dist');
const OUT = path.join(ROOT, 'frames');
const VW = 1440, VH = 810, DPR = 2;

// ---------- static server ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIST, p);
  if (!f.startsWith(DIST) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(4789, r));

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="26" fill="#0f2444"/><path d="M60 18 L69 51 L102 60 L69 69 L60 102 L51 69 L18 60 L51 51 Z" fill="#f7b233"/><circle cx="60" cy="60" r="7" fill="#0f2444"/></svg>`;
const LOGO = 'data:image/svg+xml;base64,' + Buffer.from(LOGO_SVG).toString('base64');

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined });
const context = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DPR, locale: 'en-GB', timezoneId: 'Europe/London', bypassCSP: true });
await context.addInitScript(`window.__DEMO_LOGO__ = ${JSON.stringify(LOGO)};`);
await context.addInitScript({ path: path.join(import.meta.dirname, 'mockBridge.js') });
const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
// Freeze "now" so relative dates/timestamps look consistent.
await page.clock.install({ time: new Date('2026-10-06T10:30:00+01:00') });
await page.clock.resume();
await page.goto('http://localhost:4789/');
await page.waitForSelector('.app-header');

// ---------- fake cursor ----------
await page.addStyleTag({ content: `
  #demo-cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; z-index: 2147483647; pointer-events: none; transform: translate(720px, 900px); filter: drop-shadow(0 2px 3px rgba(0,0,0,.35)); }
  .demo-ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; border: 3px solid rgba(247,178,51,.95); background: rgba(247,178,51,.25); animation: demo-ripple .55s ease-out forwards; }
  @keyframes demo-ripple { from { transform: scale(.3); opacity: 1 } to { transform: scale(1.4); opacity: 0 } }
  * { caret-color: #145c2c; }
`});
await page.evaluate(() => {
  const c = document.createElement('div');
  c.id = 'demo-cursor';
  c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 2 L3 20 L8 15.5 L11.5 22.5 L14.5 21 L11 14 L18 14 Z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  document.body.appendChild(c);
  window.__cur = { x: 720, y: 900 };
  window.__moveCursor = (x, y, ms) => new Promise((resolve) => {
    const el = document.getElementById('demo-cursor');
    const from = { ...window.__cur };
    const t0 = performance.now();
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      const k = ease(t);
      const cx = from.x + (x - from.x) * k, cy = from.y + (y - from.y) * k;
      el.style.transform = `translate(${cx - 3}px, ${cy - 2}px)`;
      if (t < 1) requestAnimationFrame(step); else { window.__cur = { x, y }; resolve(); }
    };
    requestAnimationFrame(step);
  });
  window.__ripple = (x, y) => {
    const r = document.createElement('div');
    r.className = 'demo-ripple'; r.style.left = x + 'px'; r.style.top = y + 'px';
    document.body.appendChild(r); setTimeout(() => r.remove(), 600);
  };
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const box = async (loc) => {
  await loc.first().evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  await sleep(350);
  const b = await loc.first().boundingBox();
  if (!b) throw new Error('no box for locator');
  return b;
};
async function moveTo(loc, { dx = 0.5, dy = 0.5, ms } = {}) {
  const b = await box(loc);
  const x = b.x + b.width * dx, y = b.y + b.height * dy;
  const cur = await page.evaluate(() => window.__cur);
  const dist = Math.hypot(x - cur.x, y - cur.y);
  const dur = ms ?? Math.min(1100, 380 + dist * 0.6);
  // Logged so the video's camera can keep the cursor (and what it clicks) in frame.
  if (rec) rec.cursor.push({ a: Date.now() / 1000, b: Date.now() / 1000 + dur / 1000, from: cur, to: { x, y } });
  await page.evaluate(([x, y, ms]) => window.__moveCursor(x, y, ms), [x, y, dur]);
  await page.mouse.move(x, y);
  return { x, y };
}
async function click(loc, opts = {}) {
  const { x, y } = await moveTo(loc, opts);
  await sleep(120);
  await page.evaluate(([x, y]) => window.__ripple(x, y), [x, y]);
  await page.mouse.click(x, y);
  await sleep(opts.after ?? 350);
}
async function type(loc, text, delay = 55) {
  await click(loc, { after: 150 });
  await page.keyboard.type(text, { delay });
  await sleep(250);
}
const btn = (name) => page.getByRole('button', { name, exact: true });
const btnLike = (name) => page.getByRole('button', { name });
const field = (label) => page.locator('.field').filter({ has: page.locator('label', { hasText: label }) }).locator('input, select').first();

// ---------- recorder ----------
const cdp = await context.newCDPSession(page);
let rec = null;
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  if (!rec) return;
  const i = rec.frames.length;
  const file = path.join(rec.dir, `f${String(i).padStart(5, '0')}.jpg`);
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  rec.frames.push({ file: path.basename(file), t: metadata.timestamp });
});
async function startRec(name) {
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  rec = { name, dir, frames: [], cursor: [], t0: Date.now() / 1000 };
  rec.cursor.push({ a: rec.t0, b: rec.t0, from: await page.evaluate(() => window.__cur), to: await page.evaluate(() => window.__cur) });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: VW * DPR, maxHeight: VH * DPR, everyNthFrame: 1 });
  await sleep(300);
}
async function stopRec() {
  await sleep(200);
  await cdp.send('Page.stopScreencast');
  const r = rec; rec = null;
  r.t1 = Date.now() / 1000;
  fs.writeFileSync(path.join(r.dir, 'frames.json'), JSON.stringify({ t0: r.t0, t1: r.t1, frames: r.frames, cursor: r.cursor }));
  console.log(`[${r.name}] ${r.frames.length} frames, ${(r.t1 - r.t0).toFixed(1)}s`);
}

// ---------- scenes ----------
const scenes = {
  async search() {
    await sleep(900);
    await type(field('Company name contains'), 'Solar');
    await type(field('Registered office location'), 'Manchester');
    await type(field('SIC codes'), '43210, 35110');
    await click(page.locator('.multi-check').filter({ hasText: 'Company status' }).locator('.multi-check-trigger'));
    await click(page.locator('.multi-check-option', { hasText: /^Active$/ }), { after: 300 });
    await click(page.locator('.multi-check').filter({ hasText: 'Company status' }).locator('.multi-check-trigger'));
    await click(field('Incorporated from'), { dx: 0.065, after: 100 });
    await page.keyboard.type('01012018', { delay: 70 });
    await sleep(300);
    await click(btn('Search'), { after: 1500 });
    await click(btn('Collapse'), { after: 400 });
    await page.locator('.app-main').evaluate((el) => el.scrollTo({ top: 0, behavior: 'smooth' }));
    await sleep(2200);
  },
  async filter() {
    await sleep(300);
    await type(page.locator('.filter-row th').nth(6).locator('input'), 'Stockport', 70);
    await sleep(1500);
    for (let i = 0; i < 9; i++) await page.keyboard.press('Backspace');
    await sleep(500);
    await click(btn('Export CSV'), { after: 1600 });
  },
  async detail() {
    // Each tab stays up long enough for the narration to name it as it's clicked.
    await click(page.locator('tbody tr.clickable-row').first().locator('.company-name-cell'), { after: 3200 });
    for (const t of ['Officers', 'Filing history', 'People with significant control', 'Charges']) {
      await click(btn(t), { after: 2500 });
    }
  },
  async reveal() {
    await sleep(500);
    const rows = page.locator('tbody tr.clickable-row');
    for (let i = 0; i < 5; i++) await click(rows.nth(i).locator('input[type=checkbox]'), { after: 120, ms: 380 });
    await sleep(300);
    await click(btnLike(/^Reveal email \(/), { after: 2600 });
    await click(btnLike(/^Reveal phone \(/), { after: 2800 });
    await moveTo(rows.nth(1).locator('td').nth(9), { ms: 700 });
    await sleep(1400);
  },
  async move() {
    await click(btnLike(/^Move to campaign \(/), { after: 900 });
    await click(btn('Move contacts'), { after: 1500 });
    await sleep(800);
  },
  async hub() {
    await sleep(600);
    await click(btn('Check for replies now'), { after: 2300 });
    await click(page.locator('.campaign-list-item').first().getByRole('button', { name: 'Open' }), { after: 1600 });
    await page.locator('.app-main').evaluate((el) => el.scrollTo({ top: 0, behavior: 'smooth' }));
    await sleep(900);
    await click(page.locator('tbody tr:visible').first().getByRole('button', { name: /Conversation/ }), { after: 1200 });
    // Scroll the thread so the client's reply is actually readable before answering it.
    await moveTo(page.locator('.conversation-message.conversation-incoming'), { dx: 0.85, dy: 0.3, ms: 700 });
    await page.locator('.conversation-thread').evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }));
    await sleep(3200);
    await click(page.locator('.ql-editor'), { after: 200 });
    await page.keyboard.type("Great to hear, Tom! Pricing attached — does Thursday at 2pm work for a quick call?", { delay: 28 });
    await sleep(500);
    await click(btn('Send'), { after: 900 });
    await page.locator('.conversation-thread').evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }));
    await sleep(2200);
    await click(btn('Close'), { after: 700 });
    await click(btn('Steps'), { after: 2200 });
  },
  async templates() {
    await click(btn('Templates'), { after: 1000 });
    await click(page.locator('tbody tr:visible').first().getByRole('button', { name: 'Edit' }), { after: 2600 });
    await moveTo(page.locator('.modal-copy', { hasText: 'Merge fields' }), { ms: 800 });
    await sleep(1500);
    await click(btn('Cancel'), { after: 500 });
  },
  async brand() {
    await click(page.locator('[data-tour="settings-button"]'), { after: 900 });
    await click(btn('Upload logo'), { after: 700 });
    await type(field(/^Company name$/), 'Northstar Partners', 60);
    await click(btn('Save company name'), { after: 1300 });
    await page.locator('.modal').evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }));
    await sleep(1800);
    await click(page.locator('.modal').getByRole('button', { name: 'Close', exact: true }), { after: 1600 });
  },
  async signin() {
    await click(page.locator('[data-tour="account-button"]'), { after: 900 });
    await click(btn('Sign in with Google'), { after: 2200 });
    await click(page.locator('[data-tour="account-button"]'), { after: 800 });
    await click(btn('Sync now'), { after: 2400 });
    await click(btn('Close'), { after: 500 });
  },
};

const pre = {
  async reveal() {
    await click(btn('← Back to results'), { after: 600 });
    await click(btn('Collapse'), { after: 2500 });
  },
};
const want = process.argv.slice(2);
// Scenes depend on app state built by earlier ones, so always run in order;
// only the requested ones are recorded.
for (const [name, fn] of Object.entries(scenes)) {
  const record = want.length === 0 || want.includes(name);
  if (name === 'hub') { /* move() already navigated to Email Hub */ }
  if (pre[name]) await pre[name]();
  if (record) await startRec(name);
  try { await fn(); } catch (e) {
    await page.screenshot({ path: path.join(OUT, `error-${name}.png`) });
    console.log('FAILED in', name, e.message.split('\n')[0]);
    console.log(await page.evaluate(() => document.querySelector('.app-main')?.innerText.slice(0, 1500)));
    process.exit(1);
  }
  if (record) await stopRec();
}
// Clean still of the branded header with Email Hub for the outro.
await page.screenshot({ path: path.join(OUT, 'final.png') });
await browser.close();
server.close();
