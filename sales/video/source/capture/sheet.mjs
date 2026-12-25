// Contact sheet: N evenly spaced frames per scene, tiled, via headless Chromium.
import { chromium } from 'playwright-core';
import fs from 'node:fs'; import path from 'node:path';
const [scene, n = 8] = process.argv.slice(2);
const dir = path.resolve('frames', scene);
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'frames.json')));
const picks = Array.from({ length: +n }, (_, i) => meta.frames[Math.floor((meta.frames.length - 1) * i / (n - 1))]);
const html = `<body style="margin:0;display:grid;grid-template-columns:1fr 1fr;gap:4px;background:#000">${picks.map((f) => `<div style="position:relative"><img style="width:100%;display:block" src="file://${dir}/${f.file}"><b style="position:absolute;left:4px;top:4px;background:#ff0;font:14px sans-serif">${(f.t - meta.frames[0].t).toFixed(1)}s</b></div>`).join('')}</body>`;
fs.writeFileSync('/tmp/x.html', '');
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }); const p = await b.newPage({ viewport: { width: 1600, height: 400 } });
const f = path.resolve('sheet.html'); fs.writeFileSync(f, html);
await p.goto('file://' + f); await p.waitForTimeout(500);
await p.screenshot({ path: `sheet-${scene}.png`, fullPage: true }); await b.close();
