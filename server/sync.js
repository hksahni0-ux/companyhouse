import { requireDesktopAuth } from './auth.js';

// Mirrors the local caps in electron/main.cjs (MAX_CAMPAIGNS,
// MAX_TOTAL_CAMPAIGN_CONTACTS) — re-checked here because a stale device
// could otherwise push past the cap without seeing the org's true count.
const MAX_CAMPAIGNS = 10;
const MAX_TOTAL_CONTACTS = 100000;

const TABLES = { templates: 'sync_templates', campaigns: 'sync_campaigns', contacts: 'sync_contacts' };

// Known v1 limitation: local deletes (removeContact/deleteCampaign) are hard
// deletes with no local tombstone, so nothing ever pushes `deleted: true` —
// a delete on one device does not currently propagate to others. The
// deleted_at column exists for when that's built; unused for now.

async function getUserOrgIds(env, userId) {
  const { results } = await env.DB.prepare('SELECT org_id FROM org_members WHERE user_id = ?').bind(userId).all();
  return results.map((r) => r.org_id);
}

async function nextRev(env, orgId) {
  const row = await env.DB.prepare(
    'UPDATE org_rev_counters SET next_rev = next_rev + 1 WHERE org_id = ? RETURNING next_rev - 1 as rev'
  ).bind(orgId).first();
  return row.rev;
}

async function countActive(env, table, orgId) {
  const row = await env.DB.prepare(`SELECT COUNT(*) as n FROM ${table} WHERE org_id = ? AND deleted_at IS NULL`).bind(orgId).first();
  return row?.n || 0;
}

function unionByKey(a, b, keyFn) {
  const seen = new Map();
  for (const item of [...(a || []), ...(b || [])]) {
    const key = keyFn(item);
    if (!seen.has(key)) seen.set(key, item);
  }
  return [...seen.values()];
}

// Scalar fields last-write-wins (incoming wins — the caller only reaches
// here for a record that already exists, and the push is always the
// device's latest known local state); append-only arrays are unioned by key
// so two devices logging different history/replies/sends between syncs
// don't clobber each other. Best-effort, not a provably-correct CRDT.
function mergeForSync(current, incoming) {
  const merged = { ...current, ...incoming };
  if (current.history || incoming.history) merged.history = unionByKey(current.history, incoming.history, (h) => JSON.stringify(h));
  if (current.sentMessages || incoming.sentMessages) merged.sentMessages = unionByKey(current.sentMessages, incoming.sentMessages, (m) => m.id || JSON.stringify(m));
  if (current.replies || incoming.replies) merged.replies = unionByKey(current.replies, incoming.replies, (r) => r.uid || JSON.stringify(r));
  return merged;
}

// POST /sync/push — body {orgId, deviceId, changes: [{table, id, campaignId?, data}]}
export async function syncPush(request, env) {
  const { user, response } = await requireDesktopAuth(request, env);
  if (response) return response;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Malformed request.' }, 400);
  }
  const { orgId, deviceId, changes } = body || {};
  if (!orgId || !deviceId || !Array.isArray(changes)) return json({ ok: false, error: 'Missing orgId, deviceId, or changes.' }, 400);

  const memberOrgIds = await getUserOrgIds(env, user.id);
  if (!memberOrgIds.includes(orgId)) return json({ ok: false, error: 'Not a member of this org.' }, 403);

  const results = [];
  const rejected = [];
  const now = Date.now();

  for (const change of changes) {
    const table = TABLES[change.table];
    if (!table || !change.id || !change.data) {
      rejected.push({ table: change.table, id: change.id, reason: 'Invalid change.' });
      continue;
    }

    const existing = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ? AND org_id = ?`).bind(change.id, orgId).first();

    if (!existing) {
      if (change.table === 'campaigns' && (await countActive(env, table, orgId)) >= MAX_CAMPAIGNS) {
        rejected.push({ table: change.table, id: change.id, reason: `Campaign limit reached (${MAX_CAMPAIGNS} max).` });
        continue;
      }
      if (change.table === 'contacts' && (await countActive(env, table, orgId)) >= MAX_TOTAL_CONTACTS) {
        rejected.push({ table: change.table, id: change.id, reason: `Contact limit reached (${MAX_TOTAL_CONTACTS} max).` });
        continue;
      }
      const rev = await nextRev(env, orgId);
      if (change.table === 'contacts') {
        await env.DB.prepare(
          'INSERT INTO sync_contacts (id, org_id, campaign_id, email, rev, updated_at, updated_by_device_id, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(change.id, orgId, change.campaignId || '', change.data.email || '', rev, now, deviceId, JSON.stringify(change.data)).run();
      } else {
        await env.DB.prepare(
          `INSERT INTO ${table} (id, org_id, rev, updated_at, updated_by_device_id, data) VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(change.id, orgId, rev, now, deviceId, JSON.stringify(change.data)).run();
      }
      results.push({ table: change.table, id: change.id, rev, data: change.data });
      continue;
    }

    const merged = mergeForSync(JSON.parse(existing.data), change.data);
    const rev = await nextRev(env, orgId);
    await env.DB.prepare(`UPDATE ${table} SET rev = ?, updated_at = ?, updated_by_device_id = ?, data = ? WHERE id = ? AND org_id = ?`)
      .bind(rev, now, deviceId, JSON.stringify(merged), change.id, orgId).run();
    results.push({ table: change.table, id: change.id, rev, data: merged });
  }

  return json({ ok: true, results, rejected });
}

// POST /sync/pull — body {orgId, sinceRev}
export async function syncPull(request, env) {
  const { user, response } = await requireDesktopAuth(request, env);
  if (response) return response;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Malformed request.' }, 400);
  }
  const { orgId } = body || {};
  const since = Number(body?.sinceRev) || 0;
  if (!orgId) return json({ ok: false, error: 'Missing orgId.' }, 400);

  const memberOrgIds = await getUserOrgIds(env, user.id);
  if (!memberOrgIds.includes(orgId)) return json({ ok: false, error: 'Not a member of this org.' }, 403);

  const [templates, campaigns, contacts, counter] = await Promise.all([
    env.DB.prepare('SELECT * FROM sync_templates WHERE org_id = ? AND rev > ?').bind(orgId, since).all(),
    env.DB.prepare('SELECT * FROM sync_campaigns WHERE org_id = ? AND rev > ?').bind(orgId, since).all(),
    env.DB.prepare('SELECT * FROM sync_contacts WHERE org_id = ? AND rev > ?').bind(orgId, since).all(),
    env.DB.prepare('SELECT next_rev FROM org_rev_counters WHERE org_id = ?').bind(orgId).first(),
  ]);

  return json({
    ok: true,
    maxRev: Math.max(since, (counter?.next_rev || 1) - 1),
    templates: templates.results.map(rowToChange),
    campaigns: campaigns.results.map(rowToChange),
    contacts: contacts.results.map((r) => ({ ...rowToChange(r), campaignId: r.campaign_id })),
  });
}

function rowToChange(row) {
  return { id: row.id, rev: row.rev, data: JSON.parse(row.data) };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
