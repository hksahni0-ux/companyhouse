// Renders the web portal pages (same markup + PAGE_STYLE as server/portal.js
// and server/teams.js) with demo data, as stills for the video.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const src = fs.readFileSync('/Users/mac/Documents/companyhouse/server/portal.js', 'utf8');
const PAGE_STYLE = src.match(/const PAGE_STYLE = `([\s\S]*?)`;/)[1] + ' body { margin: 48px auto; }';
const nav = (active) => `<nav>${[['License'], ['Devices'], ['Team']].map(([l]) => l === active ? `<strong>${l}</strong>` : `<a href="#">${l}</a>`).join(' ')}
  <form class="inline" style="float:right"><button class="btn" type="button" style="background:#666">Sign out</button></form></nav>`;
const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${PAGE_STYLE}</style></head><body>${body}</body></html>`;
const pages = {
  license: page('Your license', `${nav('License')}<h1>Your license</h1><p class="muted">Signed in as sarah@northstarpartners.co.uk</p>
    <div class="card"><div class="card-row"><span>Status</span><strong>Active</strong></div><div class="card-row"><span>Expires</span><span>14 Apr 2027</span></div><div class="card-row"><span>Devices</span><span>4 / 7</span></div></div>
    <a class="btn" href="#">Renew / buy a license</a>`),
  devices: page('Your devices', `${nav('Devices')}<h1>Your devices</h1><p class="muted">Revoking a device frees its slot — the app on that machine will need the key re-entered (and a free slot) to work again.</p>
    <div class="card">${[['Sarah’s MacBook Pro', '06 Oct 2026'], ['Office PC — Reception', '06 Oct 2026'], ['James’s ThinkPad', '05 Oct 2026'], ['Old iMac (Sales)', '12 Jun 2026']].map(([l, d]) => `<div class="card-row"><span>${l} <span class="muted">— last seen ${d}</span></span><form class="inline"><button class="btn danger" type="button">Revoke</button></form></div>`).join('')}</div>`),
  team: page('Your team', `${nav('Team')}<h1>Your team</h1><p class="muted">Anyone who joins shares this license's device allocation — no separate seats to buy.</p>
    <div class="card"><p style="margin-top:0"><strong>Invite link created</strong> — share it with your teammate (expires in 7 days, one-time use):</p><code class="invite-link" style="word-break:break-all;font-size:.85em">https://companylens-licensing.hksahni0.workers.dev/invite/7f3c9a1e-52b8-4d0e-9b61-2c4f8e0a7d13</code></div>
    <div class="card">${[['sarah@northstarpartners.co.uk', 'owner'], ['james@northstarpartners.co.uk', 'member'], ['priya@northstarpartners.co.uk', 'member']].map(([e, r]) => `<div class="card-row"><span>${e}</span><span class="muted">${r}</span></div>`).join('')}</div>
    <button class="btn" type="button">Create invite link</button>`),
};
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 900, height: 620 }, deviceScaleFactor: 2 });
for (const [k, html] of Object.entries(pages)) { await p.setContent(html); await p.screenshot({ path: `portal/${k}.png` }); }
await b.close();
