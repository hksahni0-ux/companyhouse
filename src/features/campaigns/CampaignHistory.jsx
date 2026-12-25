import React, { useMemo } from 'react';

export default function CampaignHistory({ campaign }) {
  const entries = useMemo(() => {
    const contacts = Object.values(campaign.contacts || {});
    const flat = [];
    for (const contact of contacts) {
      for (const h of contact.history || []) {
        flat.push({ ...h, contactLabel: contact.companyName || contact.contactName || contact.email, email: contact.email });
      }
    }
    return flat.sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt));
  }, [campaign]);

  if (entries.length === 0) {
    return <p className="modal-copy">No sends yet.</p>;
  }

  return (
    <ul className="record-list">
      {entries.map((e, i) => (
        <li key={i} className="record-item">
          <div className="record-title">{e.contactLabel} <span className="mono">({e.email})</span></div>
          <div className="record-meta">
            Step {e.stepIndex + 1} · {new Date(e.sentAt).toLocaleString()} ·{' '}
            <span className={`status-pill status-${e.result === 'sent' ? 'sent-waiting' : 'failed'}`}>{e.result}</span>
          </div>
          {e.error && <div className="record-detail phone-error">{e.error}</div>}
        </li>
      ))}
    </ul>
  );
}
