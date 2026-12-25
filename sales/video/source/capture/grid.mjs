import { chromium } from 'playwright-core';
import fs from 'node:fs'; import path from 'node:path';
const [out, ...files] = process.argv.slice(2);
const html = `<body style="margin:0;display:grid;grid-template-columns:1fr 1fr;gap:4px;background:#000">${files.map((f) => `<div style="position:relative"><img style="width:100%;display:block" src="file://${path.resolve(f)}"><b style="position:absolute;left:4px;top:4px;background:#ff0;font:16px sans-serif">${path.basename(f)}</b></div>`).join('')}</body>`;
fs.writeFileSync('grid.html', html);
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }); const p = await b.newPage({ viewport: { width: 1800, height: 400 } });
await p.goto('file://' + path.resolve('grid.html')); await p.waitForTimeout(500);
await p.screenshot({ path: out, fullPage: true }); await b.close();
