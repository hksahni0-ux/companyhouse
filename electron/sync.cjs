const campaignStore = require('./campaignStore.cjs');

const SYNC_WORKER_BASE = 'https://companylens-licensing.hksahni0.workers.dev';

async function authorizedFetch(path, tokens, onTokensRefreshed, options = {}) {
  const doFetch = (accessToken) =>
    fetch(`${SYNC_WORKER_BASE}${path}`, {
      ...options,
      headers: { ...(options.headers || {}), Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    });

  let res = await doFetch(tokens.accessToken);
  if (res.status === 401 && tokens.refreshToken) {
    const refreshRes = await fetch(`${SYNC_WORKER_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: tokens.refreshToken }),
    });
    const refreshData = await refreshRes.json().catch(() => null);
    if (refreshData?.ok) {
      tokens.accessToken = refreshData.accessToken;
      tokens.refreshToken = refreshData.refreshToken;
      onTokensRefreshed(tokens);
      res = await doFetch(tokens.accessToken);
    }
  }
  return res;
}

function groupByTable(results) {
  const grouped = { templates: [], campaigns: [], contacts: [] };
  for (const r of results || []) {
    if (grouped[r.table]) grouped[r.table].push(r);
  }
  return grouped;
}

// Push local changes since the last sync, then pull anything new from other
// devices — local campaigns.json stays the source of truth either way; this
// only runs at all when the user is logged in (see main.cjs's runSync IPC
// handler and its scheduler-tick / manual-button callers).
async function runSync({ getAuthTokens, setAuthTokens, getAuthOrgId, getSyncState, setSyncState, withCampaignStore, saveStore, storePath, getOrCreateDeviceId }) {
  const tokens = getAuthTokens();
  const orgId = getAuthOrgId();
  if (!tokens || !orgId) return { ok: false, error: 'Not signed in.' };

  const deviceId = getOrCreateDeviceId();
  const onTokensRefreshed = (t) => setAuthTokens(t);

  return withCampaignStore(async (store) => {
    const syncState = getSyncState();
    const changes = campaignStore.gatherDirtyChanges(store, syncState.lastSyncedAt || 0);

    let pushedCount = 0;
    let rejectedCount = 0;
    if (changes.length > 0) {
      const pushRes = await authorizedFetch('/sync/push', tokens, onTokensRefreshed, {
        method: 'POST',
        body: JSON.stringify({ orgId, deviceId, changes }),
      });
      const pushData = await pushRes.json().catch(() => null);
      if (!pushData?.ok) return { ok: false, error: pushData?.error || 'Sync push failed.' };
      campaignStore.applyRemoteChanges(store, groupByTable(pushData.results));
      pushedCount = pushData.results.length;
      rejectedCount = pushData.rejected?.length || 0;
    }

    const pullRes = await authorizedFetch('/sync/pull', tokens, onTokensRefreshed, {
      method: 'POST',
      body: JSON.stringify({ orgId, sinceRev: syncState.lastSyncedRev || 0 }),
    });
    const pullData = await pullRes.json().catch(() => null);
    if (!pullData?.ok) return { ok: false, error: pullData?.error || 'Sync pull failed.' };
    campaignStore.applyRemoteChanges(store, pullData);

    saveStore(storePath, store);
    setSyncState({ lastSyncedAt: Date.now(), lastSyncedRev: pullData.maxRev });

    const pulledCount = pullData.templates.length + pullData.campaigns.length + pullData.contacts.length;
    return { ok: true, pushed: pushedCount, pulled: pulledCount, rejected: rejectedCount };
  });
}

module.exports = { runSync };
