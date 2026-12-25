import React from 'react';
import {
  AbsoluteFill, Sequence, OffthreadVideo, Img, Audio, Freeze, staticFile, useCurrentFrame, useVideoConfig,
  interpolate, spring, Easing,
} from 'remotion';
import { loadFont } from '@remotion/google-fonts/Inter';
import clips from './clips.json';
import contacts from './contacts.json';
import cursors from './cursor.json';
import vo from './vo.json';
import captions from './captions.json';
import { buildTimeline, voId } from './timeline.mjs';

const { fontFamily } = loadFont('normal', { weights: ['400', '500', '600', '700', '800'], subsets: ['latin'] });
const FPS = 30;
const NAVY = '#0f2444';
const GREEN = '#1c7a3c';
const GOLD = '#f7b233';
const PINK = '#e8437f';

// ---------- shared pieces ----------
const Background = () => {
  const f = useCurrentFrame();
  const drift = (a, s) => Math.sin(f / s + a) * 4;
  return (
    <AbsoluteFill style={{
      backgroundColor: '#0b1a33',
      backgroundImage: `
        radial-gradient(circle at ${12 + drift(0, 90)}% ${15 + drift(1, 110)}%, rgba(232,67,127,.30), transparent 42%),
        radial-gradient(circle at ${88 + drift(2, 100)}% ${8 + drift(3, 80)}%, rgba(247,178,51,.24), transparent 40%),
        radial-gradient(circle at ${80 + drift(4, 120)}% ${85 + drift(5, 95)}%, rgba(28,122,60,.45), transparent 45%),
        radial-gradient(circle at ${20 + drift(6, 105)}% ${90 + drift(7, 85)}%, rgba(40,90,170,.35), transparent 45%)`,
    }} />
  );
};

const fadeInOut = (f, dur, len = 10) =>
  interpolate(f, [0, len, dur - len, dur], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

const rise = (f, delay = 0, fps = FPS) => {
  const s = spring({ frame: f - delay, fps, config: { damping: 200 } });
  return { opacity: s, transform: `translateY(${(1 - s) * 28}px)` };
};

const ZOOM_STRENGTH = 0.5;

// Camera: keyframes [{t (sec into scene), s, x, y}] — x/y = focus point as a fraction of the screen.
function camera(keys, sec, W, H) {
  let a = keys[0], b = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i++) if (sec >= keys[i].t && sec <= keys[i + 1].t) { a = keys[i]; b = keys[i + 1]; break; }
  if (sec < keys[0].t) b = a;
  const p = a === b ? (sec >= b.t ? 1 : 0) : Easing.inOut(Easing.cubic)((sec - a.t) / (b.t - a.t));
  const lerp = (k) => a[k] + (b[k] - a[k]) * Math.min(1, Math.max(0, p));
  // Full-bleed footage is already large, so keyframed zooms are applied at half strength.
  const s = 1 + (lerp('s') - 1) * ZOOM_STRENGTH, x = lerp('x'), y = lerp('y');
  const tx = Math.min(0, Math.max(W - W * s, W / 2 - x * W * s));
  const ty = Math.min(0, Math.max(H - H * s, H / 2 - y * H * s));
  return { s, tx, ty };
}

// Clip scenes play the app full-bleed at the video's size (1440x810 recording, scaled up).
const APP_W = 1920, APP_H = 1080;

const Caption = ({ kicker, title, sub, f }) => (
  <div style={{ position: 'absolute', left: 225, right: 225, top: 42, display: 'flex', alignItems: 'baseline', gap: 22 }}>
    <div style={{ ...rise(f, 0), color: GOLD, fontWeight: 800, fontSize: 22, letterSpacing: 2, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{kicker}</div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ ...rise(f, 4), color: '#fff', fontWeight: 800, fontSize: 46, letterSpacing: -1, lineHeight: 1.05 }}>{title}</div>
      {sub && <div style={{ ...rise(f, 9), color: 'rgba(255,255,255,.75)', fontWeight: 500, fontSize: 23 }}>{sub}</div>}
    </div>
  </div>
);

// One app clip (or several back-to-back) inside the window, with captions and camera.

// Cursor position (screen px of the 1440x810 recording) at clip time t. Logged
// move times run ~0.5s ahead of the screencast frames, so shift them back.
const CURSOR_LAG = 0.5;
function cursorAt(track, t) {
  if (!track || track.length === 0) return null;
  t -= CURSOR_LAG;
  let ev = track[0];
  for (const e of track) if (e.a <= t) ev = e; else break;
  if (t >= ev.b || ev.b === ev.a) return ev.to;
  const k = Easing.inOut(Easing.cubic)((t - ev.a) / (ev.b - ev.a));
  return { x: ev.from.x + (ev.to.x - ev.from.x) * k, y: ev.from.y + (ev.to.y - ev.from.y) * k };
}

// Which part is playing at scene time `sec`, and the clip-local time within it.
function partAt(parts, sec) {
  let start = 0;
  for (let i = 0; i < parts.length; i++) {
    const len = clips[parts[i].clip] / (parts[i].rate || 1);
    if (sec < start + len || i === parts.length - 1) return { part: parts[i], t: Math.min(clips[parts[i].clip], (sec - start) * (parts[i].rate || 1)) };
    start += len;
  }
}

// Keyframed camera, nudged (and smoothed over the next ~1s, so it moves before the cursor does) so the cursor — and
// whatever it is about to click — never sits outside the visible frame.
function followCamera(cam, parts, sec, W, H) {
  const base = camera(cam, sec, W, H);
  const M = 200;
  const need = (t) => {
    const b = camera(cam, t, W, H);
    const { part, t: ct } = partAt(parts, Math.max(0, t));
    const c = cursorAt(cursors[part.clip], ct);
    if (!c) return { dx: 0, dy: 0 };
    const cx = (c.x / 1440) * W * b.s, cy = (c.y / 810) * H * b.s;
    const fit = (v, pos, size) => Math.min(Math.max(v, M - pos), size - M - pos) - v;
    const clampT = (v, size) => Math.min(0, Math.max(size - size * b.s, v));
    return { dx: clampT(b.tx + fit(b.tx, cx, W), W) - b.tx, dy: clampT(b.ty + fit(b.ty, cy, H), H) - b.ty };
  };
  let dx = 0, dy = 0; const N = 11;
  for (let i = 0; i < N; i++) { const r = need(sec - 0.2 + i / (N - 1)); dx += r.dx; dy += r.dy; }
  const tx = Math.min(0, Math.max(W - W * base.s, base.tx + dx / N));
  const ty = Math.min(0, Math.max(H - H * base.s, base.ty + dy / N));
  return `translate(${tx}px, ${ty}px) scale(${base.s})`;
}

const partLen = (p) => Math.round((clips[p.clip] / (p.rate || 1)) * FPS);

// One app clip (or several back-to-back) filling the whole frame, with a
// cursor-following camera. No on-screen titles: narration + subtitles carry it.
const ClipScene = ({ parts, cam = [{ t: 0, s: 1, x: 0.5, y: 0.5 }], dur, footage }) => {
  const f = useCurrentFrame();
  const sec = f / FPS;
  let offset = 0;
  const last = parts[parts.length - 1];
  const video = (p) => <OffthreadVideo src={staticFile(`clips/${p.clip}.mp4`)} playbackRate={p.rate || 1} muted style={{ width: APP_W, height: APP_H, position: 'absolute', inset: 0 }} />;
  return (
    <AbsoluteFill style={{ opacity: fadeInOut(f, dur, 8), overflow: 'hidden' }}>
      <div style={{ width: APP_W, height: APP_H, transformOrigin: '0 0', transform: followCamera(cam, parts, Math.min(sec, footage / FPS - 0.01), APP_W, APP_H) }}>
        {parts.map((p) => {
          const len = partLen(p);
          const el = <Sequence key={p.clip} from={offset} durationInFrames={len} layout="none">{video(p)}</Sequence>;
          offset += len;
          return el;
        })}
        {dur > footage && (
          <Sequence from={footage} layout="none">
            <Freeze frame={partLen(last) - 1}>{video(last)}</Freeze>
          </Sequence>
        )}
      </div>
    </AbsoluteFill>
  );
};

// Poster: the video's first frame (and the exported thumbnail). Fully drawn
// from frame 0 — no fade-in — so share previews never show a blank frame.
export const PosterArt = () => (
  <AbsoluteFill style={{ fontFamily, backgroundColor: '#0b1a33' }}>
    <Img src={staticFile('poster-bg.jpg')} style={{ position: 'absolute', right: -120, top: 90, width: 1500, borderRadius: 24, transform: 'perspective(1800px) rotateY(-14deg) rotateX(4deg)', boxShadow: '0 50px 120px rgba(0,0,0,.6)', opacity: 0.95 }} />
    <AbsoluteFill style={{ background: 'linear-gradient(90deg, rgba(11,26,51,.98) 0%, rgba(11,26,51,.92) 38%, rgba(11,26,51,.35) 70%, rgba(11,26,51,.1) 100%)' }} />
    <AbsoluteFill style={{ backgroundImage: 'radial-gradient(circle at 10% 15%, rgba(232,67,127,.28), transparent 40%), radial-gradient(circle at 20% 95%, rgba(28,122,60,.35), transparent 45%)' }} />
    <div style={{ position: 'absolute', left: 120, top: 0, bottom: 0, width: 900, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <Img src={staticFile('icon.png')} style={{ width: 120, height: 120, borderRadius: 28, boxShadow: '0 20px 50px rgba(0,0,0,.5)' }} />
      <div style={{ marginTop: 34, color: '#fff', fontSize: 104, fontWeight: 800, letterSpacing: -4, lineHeight: 1, whiteSpace: 'nowrap' }}>CompanyLens <span style={{ color: GOLD }}>UK</span></div>
      <div style={{ marginTop: 22, color: 'rgba(255,255,255,.9)', fontSize: 40, fontWeight: 600, lineHeight: 1.25 }}>Find, qualify and reach UK companies —<br />from one screen.</div>
      <div style={{ marginTop: 34, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {['Search', 'Qualify', 'Reveal', 'Reach out', 'Track'].map((t) => (
          <div key={t} style={{ padding: '10px 22px', borderRadius: 999, background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.25)', color: '#fff', fontSize: 26, fontWeight: 700 }}>{t}</div>
        ))}
      </div>
      <div style={{ marginTop: 40, alignSelf: 'flex-start', padding: '12px 24px', borderRadius: 14, background: GREEN, color: '#fff', fontSize: 26, fontWeight: 800, letterSpacing: 1 }}>▶ PRODUCT DEMO</div>
    </div>
  </AbsoluteFill>
);

const Poster = ({ dur }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ opacity: interpolate(f, [dur - 9, dur], [1, 0], { extrapolateLeft: 'clamp' }) }}>
      <PosterArt />
    </AbsoluteFill>
  );
};

const Intro = ({ dur }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: f - 4, fps, config: { damping: 12, stiffness: 120 } });
  return (
    <AbsoluteFill style={{ opacity: fadeInOut(f, dur, 12), alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 30 }}>
      <Img src={staticFile('icon.png')} style={{ width: 190, height: 190, borderRadius: 42, transform: `scale(${pop})`, boxShadow: '0 30px 70px rgba(0,0,0,.5)' }} />
      <div style={{ ...rise(f, 14), color: '#fff', fontSize: 100, fontWeight: 800, letterSpacing: -3 }}>CompanyLens <span style={{ color: GOLD }}>UK</span></div>
      <div style={{ ...rise(f, 24), color: 'rgba(255,255,255,.82)', fontSize: 36, fontWeight: 500 }}>
        Find, qualify and reach UK companies — from one screen.
      </div>
    </AbsoluteFill>
  );
};

const Problem = ({ dur, swapAt = 3.2 }) => {
  const f = useCurrentFrame();
  const items = ['Searching Companies House one record at a time', 'Copying details into spreadsheets', 'Guessing phone numbers and emails', 'Switching to another tool to send — and chase replies'];
  const swap = Math.round(swapAt * FPS);
  return (
    <AbsoluteFill style={{ opacity: fadeInOut(f, dur, 12), alignItems: 'center', justifyContent: 'center' }}>
      {f < swap ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 26, opacity: interpolate(f, [swap - 10, swap], [1, 0], { extrapolateLeft: 'clamp' }) }}>
          <div style={{ ...rise(f, 0), color: GOLD, fontSize: 26, fontWeight: 800, letterSpacing: 3 }}>PROSPECTING UK COMPANIES TODAY</div>
          {items.map((t, i) => {
            const strike = interpolate(f, [16 + i * 14 + 10, 16 + i * 14 + 22], [0, 100], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            return (
              <div key={t} style={{ ...rise(f, 6 + i * 14), position: 'relative', color: 'rgba(255,255,255,.9)', fontSize: 50, fontWeight: 700, alignSelf: 'flex-start' }}>
                {t}
                <div style={{ position: 'absolute', left: 0, top: '54%', height: 5, width: `${strike}%`, background: PINK, borderRadius: 3 }} />
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 34 }}>
          <div style={{ ...rise(f, swap), color: '#fff', fontSize: 74, fontWeight: 800, letterSpacing: -2 }}>There's a faster way.</div>
          <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
            {['Search', 'Qualify', 'Reveal', 'Reach out', 'Track'].map((t, i) => (
              <React.Fragment key={t}>
                {i > 0 && <div style={{ ...rise(f, swap + 8 + i * 5), color: GOLD, fontSize: 34, fontWeight: 800 }}>→</div>}
                <div style={{ ...rise(f, swap + 8 + i * 5), padding: '14px 26px', borderRadius: 999, background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.25)', color: '#fff', fontSize: 32, fontWeight: 700 }}>{t}</div>
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

const Portal = ({ dur }) => {
  const f = useCurrentFrame();
  const shots = [['license', 'Your license'], ['devices', 'Your devices'], ['team', 'Your team']];
  return (
    <AbsoluteFill style={{ opacity: fadeInOut(f, dur) }}>
      {shots.map(([k, t], i) => {
        const s = spring({ frame: f - 10 - i * 12, fps: FPS, config: { damping: 18 } });
        const rot = (i - 1) * 4;
        return (
          <div key={k} style={{
            position: 'absolute', top: 190 + Math.abs(i - 1) * 30, left: 960 - 330 + (i - 1) * 560, width: 660, borderRadius: 14, overflow: 'hidden',
            background: '#fff', boxShadow: '0 30px 70px rgba(0,0,0,.5)',
            transform: `translateY(${(1 - s) * 400}px) rotate(${rot * s}deg)`, opacity: s,
          }}>
            <div style={{ height: 38, background: '#e9edf3', display: 'flex', alignItems: 'center', gap: 7, padding: '0 12px' }}>
              {['#ff5f57', '#febc2e', '#28c840'].map((c) => <div key={c} style={{ width: 11, height: 11, borderRadius: 6, background: c }} />)}
              <div style={{ flex: 1, marginLeft: 10, height: 24, borderRadius: 6, background: '#fff', color: '#55607a', fontSize: 14, display: 'flex', alignItems: 'center', paddingLeft: 10 }}>
                companylens-licensing…/portal{k === 'license' ? '' : '/' + k}
              </div>
            </div>
            <Img src={staticFile(`portal/${k}.png`)} style={{ width: 660, display: 'block' }} />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

const Trust = ({ dur }) => {
  const f = useCurrentFrame();
  const tiles = [
    ['💻', 'Mac & Windows', 'Native desktop app — Intel and Apple Silicon'],
    ['🔒', 'Local-first', 'Searches, contacts and campaigns stay on your machine'],
    ['🔑', 'Encrypted keys', 'API keys stored encrypted by the OS keychain'],
    ['🏛️', 'Official data', 'Straight from the Companies House public API'],
  ];
  return (
    <AbsoluteFill style={{ opacity: fadeInOut(f, dur), alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 60 }}>
      <div style={{ ...rise(f, 0), color: '#fff', fontSize: 64, fontWeight: 800, letterSpacing: -2 }}>Built for how your team works</div>
      <div style={{ display: 'flex', gap: 28 }}>
        {tiles.map(([icon, t, s], i) => (
          <div key={t} style={{ ...rise(f, 8 + i * 6), width: 360, padding: '34px 30px', borderRadius: 22, background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.22)' }}>
            <div style={{ fontSize: 52 }}>{icon}</div>
            <div style={{ color: '#fff', fontSize: 34, fontWeight: 800, marginTop: 14 }}>{t}</div>
            <div style={{ color: 'rgba(255,255,255,.75)', fontSize: 23, fontWeight: 500, marginTop: 8, lineHeight: 1.35 }}>{s}</div>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

const HANDLES = {
  Email: 'hksahni0@gmail.com',
  LinkedIn: 'linkedin.com/in/prateek-sahni-meng',
  GitHub: 'github.com/hksahni0-ux',
  Instagram: '@prateek_lee',
  'X (Twitter)': '@prateek_lee',
  'Book a call': 'calendly.com/prateeksahni/catchup',
};
// Shorter forms for the compact contact grid (the platform name sits above each).
const SHORT_HANDLES = {
  Email: 'hksahni0@gmail.com',
  LinkedIn: 'in/prateek-sahni-meng',
  GitHub: '@hksahni0-ux',
  Instagram: '@prateek_lee',
  'X (Twitter)': '@prateek_lee',
  'Book a call': 'calendly/prateeksahni',
};
const ACCENT = '#b49cff';


// Line icons for the demo page, drawn in the page's gold accent.
const MAIL_ICON = <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={GOLD} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m3.5 7 8.5 6 8.5-6" /></svg>;
const CAL_ICON = <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={GOLD} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4" /><path d="m9 15 2 2 4-4" /></svg>;

const ContactPill = ({ icon, text }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '13px 26px 13px 20px', borderRadius: 999, background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.24)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.1)' }}>
    {icon}
    <span style={{ color: '#fff', fontSize: 28, fontWeight: 600, letterSpacing: -0.2 }}>{text}</span>
  </div>
);

// Outro, page 1: the product and how to book a demo.
const Outro = ({ dur }) => {
  const f = useCurrentFrame();
  const pop = spring({ frame: f - 2, fps: FPS, config: { damping: 14 } });
  return (
    <AbsoluteFill style={{ opacity: fadeInOut(f, dur, 12), alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 24 }}>
      <Img src={staticFile('icon.png')} style={{ width: 150, height: 150, borderRadius: 34, transform: `scale(${pop})` }} />
      <div style={{ ...rise(f, 8), color: '#fff', fontSize: 86, fontWeight: 800, letterSpacing: -3 }}>CompanyLens <span style={{ color: GOLD }}>UK</span></div>
      <div style={{ ...rise(f, 16), color: 'rgba(255,255,255,.85)', fontSize: 34, fontWeight: 500 }}>Search · Qualify · Reveal · Reach out · Track</div>
      <div style={{ ...rise(f, 26), marginTop: 22, padding: '20px 52px', borderRadius: 999, background: GREEN, color: '#fff', fontSize: 40, fontWeight: 800, boxShadow: '0 16px 40px rgba(28,122,60,.45)' }}>
        Book a live demo
      </div>
      <div style={{ ...rise(f, 32), display: 'flex', gap: 16, alignItems: 'center' }}>
        <ContactPill icon={MAIL_ICON} text="hksahni0@gmail.com" />
        <div style={{ color: 'rgba(255,255,255,.55)', fontSize: 24, fontWeight: 600 }}>or</div>
        <ContactPill icon={CAL_ICON} text="calendly.com/prateeksahni/catchup" />
      </div>
      <div style={{ ...rise(f, 40), marginTop: 8, color: 'rgba(255,255,255,.7)', fontSize: 24, fontWeight: 500 }}>Licenses for 3, 7 or 10 devices · Mac & Windows</div>
      <div style={{ position: 'absolute', bottom: 12, color: 'rgba(255,255,255,.45)', fontSize: 16 }}>Product shown with sample data for illustration. Not affiliated with Companies House.</div>
    </AbsoluteFill>
  );
};

// Outro, page 2: who built it, with the website and every contact link.
const Creator = ({ dur }) => {
  const f = useCurrentFrame();
  const photo = spring({ frame: f - 4, fps: FPS, config: { damping: 16 } });
  return (
    <AbsoluteFill style={{ opacity: interpolate(f, [0, 14], [0, 1], { extrapolateRight: 'clamp' }) }}>
      <div style={{ ...rise(f, 0), position: 'absolute', top: 70, width: '100%', textAlign: 'center', color: ACCENT, fontSize: 24, fontWeight: 800, letterSpacing: 4 }}>
        DESIGNED &amp; BUILT BY
      </div>
      <div style={{ position: 'absolute', left: 150, top: 175, width: 760, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ width: 330, height: 330, borderRadius: '50%', padding: 7, background: `conic-gradient(from ${f * 2}deg, ${ACCENT}, ${GOLD}, ${PINK}, ${ACCENT})`, transform: `scale(${photo})`, boxShadow: '0 30px 80px rgba(0,0,0,.55)' }}>
          <Img src={staticFile('prateek.png')} style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover', display: 'block' }} />
        </div>
        <div style={{ ...rise(f, 10), marginTop: 34, color: '#fff', fontSize: 66, fontWeight: 800, letterSpacing: -2 }}>Prateek Sahni<span style={{ color: 'rgba(255,255,255,.55)', fontSize: 36, fontWeight: 600 }}>, MEng</span></div>
        <div style={{ ...rise(f, 15), marginTop: 6, color: ACCENT, fontSize: 30, fontWeight: 700 }}>AI Software Builder</div>
        <div style={{ ...rise(f, 20), marginTop: 18, color: 'rgba(255,255,255,.78)', fontSize: 24, fontWeight: 500, textAlign: 'center', lineHeight: 1.45, maxWidth: 680 }}>
          Builds AI-powered software — CRMs, automation and AI agents. Built CompanyLens UK end to end: desktop app, licensing and cloud sync.
        </div>
        <div style={{ ...rise(f, 24), marginTop: 18, color: 'rgba(255,255,255,.6)', fontSize: 24, fontStyle: 'italic' }}>“Asking why. Building what's useful.”</div>
      </div>

      <div style={{ position: 'absolute', left: 980, top: 168, width: 800, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22 }}>
        {/* The QR code is the call to action on this page, so it gets the space. */}
        <div style={{ ...rise(f, 12), width: 420, padding: '20px 26px 22px', borderRadius: 26, background: 'rgba(255,255,255,.08)', border: `2px solid ${ACCENT}`, boxShadow: '0 30px 80px rgba(0,0,0,.35)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ color: ACCENT, fontSize: 18, fontWeight: 800, letterSpacing: 4 }}>SCAN TO VISIT</div>
          <div style={{ marginTop: 14, padding: 12, borderRadius: 18, background: '#fff', boxShadow: '0 12px 30px rgba(0,0,0,.3)' }}>
            <Img src={staticFile('qr-site.png')} style={{ width: 250, height: 250, display: 'block' }} />
          </div>
          <div style={{ marginTop: 16, color: '#fff', fontSize: 32, fontWeight: 800, letterSpacing: -0.5 }}>prateeksahni.pages.dev</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14, width: 780 }}>
          {contacts.map((c, i) => (
            <div key={c.label} style={{ ...rise(f, 22 + i * 3), display: 'flex', alignItems: 'center', gap: 16, padding: '14px 18px', borderRadius: 18, background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.16)', minWidth: 0 }}>
              <div style={{ width: 60, height: 60, flex: 'none', borderRadius: 16, background: c.bg, color: '#fff', display: 'grid', placeItems: 'center' }}>
                <div style={{ width: 30, height: 30 }} dangerouslySetInnerHTML={{ __html: c.svg.replace('<svg ', '<svg width="30" height="30" ') }} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ color: '#fff', fontSize: 24, fontWeight: 800 }}>{c.label}</div>
                <div style={{ color: 'rgba(255,255,255,.75)', fontSize: 19, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{SHORT_HANDLES[c.label]}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// Burned-in subtitles for the narration (same cues as the .srt file): frosted
// navy glass to match the app window, with the word being spoken in gold.
const Subtitles = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const cue = captions.find((c) => t >= c.a && t < c.b);
  if (!cue) return null;
  const k = interpolate(t, [cue.a, cue.a + 0.15], [0, 1], { extrapolateRight: 'clamp' });
  const words = cue.text.split(' ');
  // Word timing isn't exact, so estimate it from each word's share of the characters.
  const total = words.reduce((n, w) => n + w.length + 1, 0);
  const spoken = ((t - cue.a) / (cue.b - cue.a)) * total;
  let acc = 0;
  return (
    <div style={{ position: 'absolute', bottom: 46, width: '100%', display: 'flex', justifyContent: 'center', opacity: k, transform: `translateY(${(1 - k) * 8}px)` }}>
      <div style={{
        maxWidth: 1350, padding: '12px 28px', borderRadius: 18,
        background: 'linear-gradient(135deg, rgba(15,36,68,.78), rgba(20,48,60,.72))',
        border: '1px solid rgba(255,255,255,.18)', boxShadow: '0 14px 40px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.12)',
        backdropFilter: 'blur(14px)', fontSize: 36, fontWeight: 700, lineHeight: 1.3, textAlign: 'center', letterSpacing: -0.3,
      }}>
        {words.map((w, i) => {
          const start = acc; acc += w.length + 1;
          const state = spoken >= acc ? 'done' : spoken >= start ? 'now' : 'next';
          return (
            <span key={i} style={{ color: state === 'now' ? GOLD : state === 'done' ? '#fff' : 'rgba(255,255,255,.55)', textShadow: state === 'now' ? '0 0 18px rgba(247,178,51,.35)' : 'none' }}>
              {w}{i < words.length - 1 ? ' ' : ''}
            </span>
          );
        })}
      </div>
    </div>
  );
};

// ---------- timeline ----------
const TITLE_SCENES = { poster: Poster, intro: Intro, problem: Problem, portal: Portal, trust: Trust, outro: Outro, creator: Creator };
export const { scenes: SCENES, total: TOTAL } = buildTimeline(clips, vo);

// Background music ducks under the narration: louder in the gaps, quieter
// while the voiceover speaks, with short ramps either side.
const VO_SPANS = SCENES.flatMap((sc) => (sc.vo || []).map((v, i) => [sc.from / FPS + v.at, sc.from / FPS + v.at + vo[voId(sc.id, i)]]));
const MUSIC_UP = 0.26, MUSIC_DUCKED = 0.085, RAMP = 0.5;
const musicVolume = (f) => {
  const t = f / FPS;
  const dist = Math.min(...VO_SPANS.map(([a, b]) => (t < a ? a - t : t > b ? t - b : 0)));
  const duck = MUSIC_DUCKED + (MUSIC_UP - MUSIC_DUCKED) * Math.min(1, dist / RAMP);
  const fade = Math.min(1, t / 1.5, (TOTAL / FPS - t) / 2.5);
  return Math.max(0, duck * fade);
};

export const Video = () => (
  <AbsoluteFill style={{ fontFamily }}>
    <Background />
    {SCENES.map((sc) => {
      const C = TITLE_SCENES[sc.id];
      return (
        <Sequence key={sc.id} from={sc.from} durationInFrames={sc.dur} name={sc.id}>
          {C ? <C dur={sc.dur} swapAt={sc.swap} /> : <ClipScene {...sc} />}
          {(sc.vo || []).map((v, i) => (
            <Sequence key={i} from={Math.round(v.at * FPS)} layout="none">
              <Audio src={staticFile(`vo/${voId(sc.id, i)}.mp3`)} />
            </Sequence>
          ))}
        </Sequence>
      );
    })}
    <Audio src={staticFile('music.wav')} volume={musicVolume} />
    <Subtitles />
  </AbsoluteFill>
);
