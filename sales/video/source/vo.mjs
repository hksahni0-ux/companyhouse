// Generates narration (Microsoft neural TTS via edge-tts) for every line in the
// timeline, records each clip's length in src/vo.json, and writes a combined
// SRT subtitle file aligned to the final video. Usage: node vo.mjs [srt]
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { SCENE_DEFS, VOICE, voId, buildTimeline, FPS } from './src/timeline.mjs';
const EDGE = path.resolve('../../tts-venv/bin/edge-tts');
fs.mkdirSync('public/vo', { recursive: true });
const durOf = (f) => +execFileSync('npx', ['remotion', 'ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim();
const vo = {};
if (process.argv[2] !== 'srt') {
  for (const d of SCENE_DEFS) for (const [i, v] of (d.vo || []).entries()) {
    const id = voId(d.id, i);
    execFileSync(EDGE, ['--voice', VOICE, '--rate=+4%', '--text', v.text, '--write-media', `public/vo/${id}.mp3`, '--write-subtitles', `public/vo/${id}.srt`]);
    vo[id] = +durOf(`public/vo/${id}.mp3`).toFixed(3);
    console.log(id, vo[id]);
  }
  fs.writeFileSync('src/vo.json', JSON.stringify(vo, null, 2));
}
// ---- subtitles ----
const clips = JSON.parse(fs.readFileSync('src/clips.json'));
const { scenes } = buildTimeline(clips, JSON.parse(fs.readFileSync('src/vo.json')));
const parseT = (s) => { const [h, m, rest] = s.split(':'); return +h * 3600 + +m * 60 + +rest.replace(',', '.'); };
const fmt = (t) => { const ms = Math.round(t * 1000); const p = (n, w = 2) => String(n).padStart(w, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
const cues = [];
for (const s of scenes) for (const [i, v] of (s.vo || []).entries()) {
  const off = s.from / FPS + v.at;
  const raw = fs.readFileSync(`public/vo/${voId(s.id, i)}.srt`, 'utf8').trim().split(/\n\s*\n/);
  // edge-tts emits short word groups; merge them into readable ~8-word lines.
  let cur = null;
  for (const block of raw) {
    const lines = block.split('\n'); const [a, b] = lines[1].split(' --> ').map(parseT); const text = lines.slice(2).join(' ').trim();
    if (cur && (cur.text + ' ' + text).split(' ').length <= 9 && !/[.!?]$/.test(cur.text)) { cur.text += ' ' + text; cur.b = b; }
    else { if (cur) cues.push(cur); cur = { a, b, text, off }; }
  }
  if (cur) cues.push(cur);
}
// Split long cues into short, readable chunks (break after punctuation when
// possible), timing each chunk in proportion to its length.
const short = [];
for (const c of cues) {
  const words = c.text.split(' ');
  if (c.text.length <= 52) { short.push(c); continue; }
  const chunks = []; let cur = [];
  words.forEach((w, i) => {
    cur.push(w);
    const len = cur.join(' ').length;
    const left = words.length - i - 1;
    if ((len >= 28 && /[,:;.!?]$/.test(w)) || len >= 46 || left === 0) {
      if (left > 0 && left <= 2) return; // don't leave a tiny orphan
      chunks.push(cur.join(' ')); cur = [];
    }
  });
  if (cur.length) chunks.push(cur.join(' '));
  const total = chunks.reduce((a, x) => a + x.length, 0);
  let t = c.a;
  for (const x of chunks) { const d = (c.b - c.a) * x.length / total; short.push({ a: t, b: t + d, text: x, off: c.off }); t += d; }
}
cues.length = 0; cues.push(...short);
const srt = cues.map((c, i) => `${i + 1}\n${fmt(c.off + c.a)} --> ${fmt(c.off + c.b)}\n${c.text}\n`).join('\n');
fs.writeFileSync('captions.srt', srt);
fs.writeFileSync('src/captions.json', JSON.stringify(cues.map((c) => ({ a: +(c.off + c.a).toFixed(3), b: +(c.off + c.b).toFixed(3), text: c.text }))));
console.log('srt cues:', cues.length);
