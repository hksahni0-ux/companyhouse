import React, { useState } from 'react';
import CampaignList from './CampaignList.jsx';
import CampaignDetail from './CampaignDetail.jsx';
import TemplateManager from './TemplateManager.jsx';

const TABS = ['Campaigns', 'Templates'];

export default function CampaignHub({ active }) {
  const [tab, setTab] = useState('Campaigns');
  const [selectedCampaignId, setSelectedCampaignId] = useState(null);
  const [checkingReplies, setCheckingReplies] = useState(false);
  const [replyCheckStatus, setReplyCheckStatus] = useState('');
  const [refreshToken, setRefreshToken] = useState(0);

  const changeTab = (t) => {
    setTab(t);
    setSelectedCampaignId(null);
  };

  // Checking is mailbox-wide (it matches against every campaign's contacts),
  // not scoped to whichever campaign happens to be open — hence living here
  // rather than inside CampaignDetail.
  const checkRepliesNow = async () => {
    setCheckingReplies(true);
    setReplyCheckStatus('');
    const result = await window.chBridge.campaigns.checkRepliesNow();
    setCheckingReplies(false);
    setReplyCheckStatus(
      result.error
        ? `Couldn't check: ${result.error}`
        : result.checked
          ? `Checked — ${result.matchedCount} new repl${result.matchedCount === 1 ? 'y' : 'ies'} found.`
          : 'IMAP not configured — add it in Settings.'
    );
    setRefreshToken((t) => t + 1);
  };

  return (
    <div className="results-card">
      <div className="results-header">
        <nav className="tab-bar" style={{ border: 'none', margin: 0 }}>
          {TABS.map((t) => (
            <button
              key={t}
              className={`tab-button${tab === t ? ' tab-active' : ''}`}
              onClick={() => changeTab(t)}
            >
              {t}
            </button>
          ))}
        </nav>
        <div className="export-controls">
          {replyCheckStatus && <span className="export-status">{replyCheckStatus}</span>}
          <button className="btn btn-ghost btn-small" onClick={checkRepliesNow} disabled={checkingReplies}>
            {checkingReplies ? 'Checking…' : 'Check for replies now'}
          </button>
        </div>
      </div>

      {tab === 'Campaigns' && (
        selectedCampaignId ? (
          <CampaignDetail
            campaignId={selectedCampaignId}
            active={active}
            refreshToken={refreshToken}
            onBack={() => setSelectedCampaignId(null)}
          />
        ) : (
          <CampaignList active={active} refreshToken={refreshToken} onOpen={setSelectedCampaignId} />
        )
      )}
      {tab === 'Templates' && <TemplateManager active={active} />}
    </div>
  );
}
