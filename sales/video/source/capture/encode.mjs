import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const MAXGAP = 2.0, manifest = {}, cursors = {};
const HOLD = { hub: 3.5, brand: 1.5, signin: 1.5 };
for (const scene of ['search', 'filter', 'detail', 'reveal', 'move', 'hub', 'templates', 'brand', 'signin']) {
  const dir = path.resolve('frames', scene);
  const { frames, cursor = [] } = JSON.parse(fs.readFileSync(path.join(dir, 'frames.json')));
  let list = 'ffconcat version 1.0\n', total = 0;
  frames.forEach((f, i) => {
    const d = i < frames.length - 1 ? Math.min(MAXGAP, Math.max(0.001, frames[i + 1].t - f.t)) : (HOLD[scene] || 1.0);
    total += d; list += `file '${path.join(dir, f.file)}'\nduration ${d.toFixed(4)}\n`;
  });
  list += `file '${path.join(dir, frames.at(-1).file)}'\n`;
  fs.writeFileSync(path.join(dir, 'list.txt'), list);
  const out = path.resolve('studio/public/clips', scene + '.mp4');
  execFileSync('npx', ['remotion', 'ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-fps_mode', 'cfr', '-r', '30', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', out], { cwd: path.resolve('studio'), stdio: 'inherit' });
  manifest[scene] = +total.toFixed(2);
  // Map wall-clock cursor moves onto clip time (idle gaps were clamped above).
  const starts = []; let acc = 0;
  frames.forEach((f, i) => { starts.push(acc); acc += i < frames.length - 1 ? Math.min(MAXGAP, Math.max(0.001, frames[i + 1].t - f.t)) : 0; });
  const toClip = (t) => {
    if (t <= frames[0].t) return 0;
    let i = frames.findIndex((f) => f.t > t) - 1; if (i < 0) i = frames.length - 1;
    const gap = i < frames.length - 1 ? frames[i + 1].t - frames[i].t : Infinity;
    return starts[i] + Math.min(t - frames[i].t, Math.min(MAXGAP, gap));
  };
  cursors[scene] = cursor.map((c) => ({ a: +toClip(c.a).toFixed(3), b: +toClip(c.b).toFixed(3), from: c.from, to: c.to }));
  console.log(scene, total.toFixed(1) + 's');
}
fs.writeFileSync('studio/src/clips.json', JSON.stringify(manifest, null, 2));
fs.writeFileSync('studio/src/cursor.json', JSON.stringify(cursors));
