import React, { useCallback, useEffect, useMemo, useState } from 'react';
import NewCampaignModal from './NewCampaignModal.jsx';
import ImportCsvWizard from './ImportCsvWizard.jsx';

// Mirrors MAX_CAMPAIGNS in electron/main.cjs — the real enforcement lives
// there; this is just so the UI can disable "New campaign" proactively
// instead of only erroring after the modal opens.
const MAX_CAMPAIGNS = 10;

function summarize(campaign) {
  const contacts = Object.values(campaign.contacts || {});
  const pending = contacts.filter((c) => c.status === 'pending' || c.status === 'sent-waiting').length;
  // Counted by "has at least one reply", not by status === 'replied' — a
  // contact that already bounced/completed before replying keeps that status
  // (see campaignStore.recordReply), but the reply is still worth surfacing.
  const replied = contacts.filter((c) => c.replies?.length > 0).length;
  return { total: contacts.length, pending, replied };
}

export default function CampaignList({ active, refreshToken, onOpen }) {
  const [campaigns, setCampaigns] = useState(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);

  const load = useCallback(() => {
    window.chBridge.campaigns.list().then(setCampaigns);
  }, []);

  const remove = async (id, name) => {
    if (!window.confirm(`Delete campaign "${name}"? This removes all its contacts and history and can't be undone.`)) return;
    await window.chBridge.campaigns.remove(id);
    load();
  };

  // Refetch whenever this becomes visible again (not just on first mount) —
  // the Hub stays mounted while inactive, so contacts moved in from Explorer
  // (or a reply just detected via "Check for replies now", tracked by
  // refreshToken) while this was hidden wouldn't otherwise show up.
  useEffect(() => { if (active) load(); }, [active, refreshToken, load]);

  // Campaigns with replies waiting float to the top (most replies first) so a
  // reply never gets lost further down the list — a stable sort otherwise
  // preserves whatever order campaigns.list() returned.
  const sorted = useMemo(() => {
    if (!campaigns) return null;
    return campaigns
      .map((c) => ({ campaign: c, summary: summarize(c) }))
      .sort((a, b) => b.summary.replied - a.summary.replied);
  }, [campaigns]);

  if (sorted === null) return <p className="modal-copy">Loading campaigns…</p>;

  return (
    <div>
      <div className="results-header">
        <span>{campaigns.length} campaign{campaigns.length === 1 ? '' : 's'}</span>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            className="btn btn-ghost btn-small"
            onClick={() => setImporting(true)}
            disabled={campaigns.length >= MAX_CAMPAIGNS}
            title={campaigns.length >= MAX_CAMPAIGNS ? `Campaign limit reached (${MAX_CAMPAIGNS} max)` : undefined}
          >
            Import CSV
          </button>
          <button
            className="btn btn-primary btn-small"
            onClick={() => setCreating(true)}
            disabled={campaigns.length >= MAX_CAMPAIGNS}
            title={campaigns.length >= MAX_CAMPAIGNS ? `Campaign limit reached (${MAX_CAMPAIGNS} max)` : undefined}
          >
            New campaign
          </button>
        </div>
      </div>

      {campaigns.length === 0 ? (
        <p className="modal-copy">
          No campaigns yet. Create one, then move contacts into it from Company Explorer's results table.
        </p>
      ) : (
        <div>
          {sorted.map(({ campaign: c, summary: { total, pending, replied } }) => {
            return (
              <div key={c.id} className="campaign-list-item">
                <div>
                  <div className="campaign-list-name">{c.name}</div>
                  <div className="campaign-list-meta">
                    {total} contact{total === 1 ? '' : 's'} · {pending} pending
                    {replied > 0 && <> · <span className="replied-badge">{replied} replied</span></>}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button className="btn btn-ghost btn-small" onClick={() => onOpen(c.id)}>Open</button>
                  <button className="btn btn-ghost btn-small" onClick={() => remove(c.id, c.name)}>Delete</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {creating && (
        <NewCampaignModal
          onClose={() => setCreating(false)}
          onCreated={(campaign) => {
            setCreating(false);
            load();
            if (campaign?.id) onOpen(campaign.id);
          }}
        />
      )}

      {importing && (
        <ImportCsvWizard
          onClose={() => setImporting(false)}
          onCreated={(campaign) => {
            setImporting(false);
            load();
            if (campaign?.id) onOpen(campaign.id);
          }}
        />
      )}
    </div>
  );
}
