// Single source of truth for scene order, clip parts, captions, camera keys and
// narration. Imported by Video.jsx (render) and make-srt.mjs (subtitles).

export const FPS = 30;
export const VOICE = 'en-GB-RyanNeural';

export const partsLen = (clips, parts) => parts.reduce((a, p) => a + Math.round((clips[p.clip] / (p.rate || 1)) * FPS), 0);

export const SCENE_DEFS = [
  // Designed first frame so share previews/thumbnails aren't blank.
  { id: 'poster', base: 0.8 },
  { id: 'intro', base: 5,
    vo: [{ at: 0.4, text: 'Meet CompanyLens UK: the fastest way to find, qualify and reach UK companies.' }] },
  { id: 'problem', base: 8.6, swap: 6.0,
    vo: [
      { at: 0.2, text: 'Prospecting UK companies usually means endless tabs, spreadsheets, and guesswork.' },
      { at: 6.1, text: "There's a faster way." },
    ] },
  { id: 'search', parts: [{ clip: 'search', rate: 1.35 }],
    captions: [{ at: 0, kicker: '01 · Search', title: 'Search the entire Companies House register', sub: 'Name, location, SIC codes, status, type and date ranges — the full advanced search' }],
    cam: [{ t: 0, s: 1.3, x: 0.25, y: 0.3 }, { t: 8.6, s: 1.3, x: 0.6, y: 0.3 }, { t: 9.6, s: 1.0, x: 0.5, y: 0.5 }],
    vo: [
      { at: 0.4, text: 'Search the entire Companies House register using every advanced filter: name, location, SIC code, status and incorporation date.' },
      { at: 10.0, text: 'Results land in seconds, with officers pulled in automatically.' },
    ] },
  { id: 'filter', parts: [{ clip: 'filter', rate: 1.2 }],
    captions: [{ at: 0, kicker: 'Results', title: 'Filter any column. Export to CSV in one click.', sub: 'Officers and nationality are pulled in automatically for every row' }],
    cam: [{ t: 0, s: 1.08, x: 0.45, y: 0.55 }],
    vo: [{ at: 0.3, text: 'Filter any column, and export to CSV in one click.' }] },
  { id: 'detail', parts: [{ clip: 'detail', rate: 1.1 }],
    captions: [{ at: 0, kicker: '02 · Qualify', title: 'Full company intelligence in seconds', sub: 'Overview · Officers · Filing history · People with significant control · Charges' }],
    cam: [{ t: 0, s: 1.0, x: 0.5, y: 0.5 }, { t: 2.2, s: 1.0, x: 0.5, y: 0.5 }, { t: 3.0, s: 1.45, x: 0.35, y: 0.35 }],
    // Each tab is named as the cursor clicks it.
    vo: [
      { at: 0.3, text: 'Open any company to qualify it, starting with the overview.' },
      { at: 5.0, text: 'Its officers,' },
      { at: 8.0, text: 'filing history,' },
      { at: 10.9, text: 'people with significant control,' },
      { at: 13.8, text: 'and charges.' },
    ] },
  { id: 'reveal', parts: [{ clip: 'reveal', rate: 1.25 }],
    captions: [{ at: 0, kicker: '03 · Reveal', title: 'Phone & email, one click away', sub: 'Reveal per row or in bulk — every lookup is cached, never paid for twice' }],
    cam: [{ t: 0, s: 1.3, x: 0.2, y: 0.5 }, { t: 4.2, s: 1.3, x: 0.2, y: 0.5 }, { t: 5.8, s: 1.3, x: 0.85, y: 0.3 }, { t: 7.5, s: 1.45, x: 0.85, y: 0.62 }],
    // Timed to the row selections and the two bulk-reveal clicks.
    vo: [
      { at: 0.4, text: 'Select the companies you want,' },
      { at: 6.4, text: 'reveal their emails in one click,' },
      { at: 9.3, text: 'then their phone numbers.' },
      { at: 11.7, text: 'Every lookup is cached.' },
    ] },
  { id: 'hub', parts: [{ clip: 'move', rate: 1.1 }, { clip: 'hub', rate: 1.3 }],
    captions: [
      { at: 0, kicker: '04 · Reach out', title: 'Move contacts straight into a campaign', sub: 'No exporting, no copy-paste' },
      { at: 6.2, kicker: '05 · Track', title: 'Replies detected automatically', sub: 'Campaigns with replies float to the top — nothing gets missed' },
      { at: 12.2, kicker: '05 · Track', title: 'Reply from inside the conversation', sub: 'Full thread per contact, with attachments' },
      { at: 23.6, kicker: 'Sequences', title: 'Multi-step follow-ups on autopilot', sub: 'Pick a template and a delay for each step' },
    ],
    cam: [{ t: 0, s: 1.1, x: 0.5, y: 0.4 }, { t: 4.7, s: 1.0, x: 0.5, y: 0.5 }, { t: 5.5, s: 1.12, x: 0.55, y: 0.3 }, { t: 8.4, s: 1.0, x: 0.5, y: 0.5 }, { t: 11.2, s: 1.0, x: 0.5, y: 0.5 }, { t: 12, s: 1.22, x: 0.5, y: 0.45 }, { t: 23.4, s: 1.22, x: 0.5, y: 0.45 }, { t: 24.3, s: 1.05, x: 0.5, y: 0.4 }],
    vo: [
      { at: 0.3, text: 'Send them straight into a campaign. No exporting, no copy-paste.' },
      { at: 6.3, text: 'The Email Hub checks your inbox and flags replies automatically, so nothing slips through.' },
      { at: 12.4, text: "Read the client's reply, and answer it without ever leaving the app." },
      { at: 23.7, text: 'Then set multi-step follow-ups to run on autopilot.' },
    ] },
  { id: 'templates', parts: [{ clip: 'templates', rate: 1.3 }],
    captions: [{ at: 0, kicker: 'Templates', title: 'Rich-text templates with merge fields', sub: 'Personalise every email with {{company_name}}, {{contact_name}} and more' }],
    cam: [{ t: 0, s: 1.0, x: 0.5, y: 0.5 }, { t: 3.0, s: 1.0, x: 0.5, y: 0.5 }, { t: 3.7, s: 1.3, x: 0.5, y: 0.5 }],
    vo: [{ at: 0.3, text: 'Write rich-text templates with merge fields and attachments, to personalise every email.' }] },
  { id: 'brand', parts: [{ clip: 'brand', rate: 1.3 }],
    captions: [{ at: 0, kicker: 'White-label', title: 'Your brand, not ours', sub: 'Add your company name and logo — it looks like a tool your team built' }],
    cam: [{ t: 0, s: 1.25, x: 0.5, y: 0.35 }, { t: 8.5, s: 1.25, x: 0.5, y: 0.35 }, { t: 10, s: 1.55, x: 0.15, y: 0.05 }],
    vo: [{ at: 0.3, text: 'Make it yours. Add your company name and logo, and CompanyLens looks like a tool your own team built.' }] },
  { id: 'signin', parts: [{ clip: 'signin', rate: 1.3 }],
    captions: [{ at: 0, kicker: 'Teams', title: 'Sign in to sync across every device', sub: 'Optional — Google or a one-time email code. The app works fully without it.' }],
    cam: [{ t: 0, s: 1.2, x: 0.8, y: 0.15 }, { t: 1.5, s: 1.3, x: 0.5, y: 0.45 }, { t: 3.4, s: 1.3, x: 0.85, y: 0.1 }, { t: 4.6, s: 1.35, x: 0.75, y: 0.4 }],
    vo: [{ at: 0.3, text: "Sign in to sync campaigns across every device, or don't. The app works fully without it." }] },
  { id: 'portal', base: 7,
    vo: [{ at: 0.3, text: 'A self-service portal handles your license, your devices, and team invites.' }] },
  { id: 'trust', base: 6,
    vo: [{ at: 0.3, text: "It's a native app for Mac and Windows. Your data stays on your machine, and your API keys stay encrypted." }] },
  { id: 'outro', base: 7,
    vo: [{ at: 0.5, text: 'CompanyLens UK. Search, qualify, reveal, reach out and track, all in one app. Book a live demo: just email, or book a call.' }] },
  { id: 'creator', base: 9,
    vo: [{ at: 0.5, text: 'Designed and built by Prateek Sahni. Scan the QR code now to visit his website, and explore more of his work.' }] },
];

// Narration ids are `${sceneId}-${index}`; vo.json holds each clip's length in seconds.
export const voId = (sceneId, i) => `${sceneId}-${i}`;

// Scene length: the footage (or base length for title cards), extended if the
// narration would otherwise run past the end. Takes clips.json and vo.json.
export function buildTimeline(clips, vo) {
  let at = 0;
  const scenes = SCENE_DEFS.map((d) => {
    const footage = d.parts ? partsLen(clips, d.parts) : Math.round(d.base * FPS);
    const voEnd = Math.max(0, ...(d.vo || []).map((v, i) => Math.round((v.at + (vo[voId(d.id, i)] || 0) + 0.7) * FPS)));
    const dur = Math.max(footage, voEnd);
    const scene = { ...d, from: at, dur, footage };
    at += dur;
    return scene;
  });
  return { scenes, total: at };
}
