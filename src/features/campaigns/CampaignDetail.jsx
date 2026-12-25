import React, { useCallback, useEffect, useState } from 'react';
import CampaignContactsTable from './CampaignContactsTable.jsx';
import CampaignStepsEditor from './CampaignStepsEditor.jsx';
import CampaignHistory from './CampaignHistory.jsx';

const TABS = ['Contacts', 'Steps', 'History'];

export default function CampaignDetail({ campaignId, active, refreshToken, onBack }) {
  const [campaign, setCampaign] = useState(null);
  const [tab, setTab] = useState('Contacts');

  const load = useCallback(() => {
    window.chBridge.campaigns.get(campaignId).then(setCampaign);
  }, [campaignId]);

  // Refetch on campaignId change, whenever this becomes visible again, and
  // whenever refreshToken bumps (a manual "Check for replies now" completed) —
  // the Hub stays mounted while inactive, so a scheduled send, an edit made
  // elsewhere, or a newly detected reply wouldn't otherwise be reflected here.
  useEffect(() => { if (active !== false) load(); }, [load, active, refreshToken]);

  if (!campaign) return <p className="modal-copy">Loading campaign…</p>;

  return (
    <div>
      <div className="detail-top">
        <div className="detail-heading">
          <button className="btn btn-ghost btn-small" onClick={onBack}>← Back</button>
          <h2>{campaign.name}</h2>
        </div>
      </div>

      <nav className="tab-bar">
        {TABS.map((t) => (
          <button
            key={t}
            className={`tab-button${tab === t ? ' tab-active' : ''}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>

      {tab === 'Contacts' && <CampaignContactsTable campaign={campaign} onChanged={load} />}
      {tab === 'Steps' && <CampaignStepsEditor campaign={campaign} onChanged={load} />}
      {tab === 'History' && <CampaignHistory campaign={campaign} />}
    </div>
  );
}
