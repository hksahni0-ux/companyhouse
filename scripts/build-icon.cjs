const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const SIZES = [16, 24, 32, 48, 64, 128, 256];
const PNG_SIZE = 1024;
const OUT_DIR = path.join(__dirname, '..', 'build');
const SVG_PATH = path.join(OUT_DIR, 'icon.svg');

function buildIco(entries) {
  const headerSize = 6;
  const dirEntrySize = 16;
  let offset = headerSize + dirEntrySize * entries.length;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  const imageBuffers = [];
  for (const { size, buffer } of entries) {
    const entry = Buffer.alloc(dirEntrySize);
    const dim = size >= 256 ? 0 : size;
    entry.writeUInt8(dim, 0);
    entry.writeUInt8(dim, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(buffer.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += buffer.length;
    dirEntries.push(entry);
    imageBuffers.push(buffer);
  }

  return Buffer.concat([header, ...dirEntries, ...imageBuffers]);
}

app.whenReady().then(async () => {
  const svg = fs.readFileSync(SVG_PATH, 'utf-8');
  const html = `data:text/html;charset=utf-8,${encodeURIComponent(
    `<html><body style="margin:0;padding:0;background:transparent">${svg}</body></html>`,
  )}`;

  const win = new BrowserWindow({
    width: PNG_SIZE,
    height: PNG_SIZE,
    useContentSize: true,
    show: false,
    webPreferences: { offscreen: false },
  });

  await win.loadURL(html);
  await new Promise((resolve) => setTimeout(resolve, 300));
  const captured = await win.webContents.capturePage();

  const entries = SIZES.map((size) => ({
    size,
    buffer: captured.resize({ width: size, height: size }).toPNG(),
  }));

  fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), buildIco(entries));
  fs.writeFileSync(path.join(OUT_DIR, 'icon.png'), captured.resize({ width: PNG_SIZE, height: PNG_SIZE }).toPNG());

  console.log('Wrote build/icon.ico and build/icon.png from build/icon.svg');
  app.quit();
});
