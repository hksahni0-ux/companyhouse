import React, { useEffect, useState } from 'react';
import ModalPortal from '../../components/ModalPortal.jsx';

export default function MoveToCampaignModal({ contacts, skippedCount, onClose, onDone }) {
  const [campaigns, setCampaigns] = useState(null);
  const [campaignId, setCampaignId] = useState('');
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    window.chBridge.campaigns.list().then((list) => {
      setCampaigns(list);
      if (list.length > 0) setCampaignId(list[0].id);
    });
  }, []);

  const confirm = async () => {
    setSaving(true);
    setStatus('');
    let targetId = campaignId;
    if (!targetId) {
      if (!newName.trim()) {
        setSaving(false);
        setStatus('Enter a name for the new campaign.');
        return;
      }
      const created = await window.chBridge.campaigns.create({ name: newName.trim() });
      if (created?.error) {
        setSaving(false);
        setStatus(created.error);
        return;
      }
      targetId = created.id;
    }
    const result = await window.chBridge.campaigns.addContacts(targetId, contacts);
    setSaving(false);
    if (result.limitReached) {
      setStatus(`Added ${result.added}, skipped ${result.skipped} (contact limit reached across all campaigns — 100,000 max).`);
      return;
    }
    onDone(result);
  };

  return (
    <ModalPortal>
    <div className="modal-backdrop">
      <div className="modal">
        <h2>Move to campaign</h2>
        <p className="modal-copy">
          Moving {contacts.length} contact{contacts.length === 1 ? '' : 's'} with a revealed email.
          {skippedCount > 0 && ` ${skippedCount} selected row${skippedCount === 1 ? '' : 's'} without a revealed email will be skipped.`}
        </p>

        {campaigns === null ? (
          <p className="modal-copy">Loading campaigns…</p>
        ) : (
          <>
            {campaigns.length > 0 && (
              <div className="field">
                <label>Campaign</label>
                <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
                  {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  <option value="">+ New campaign</option>
                </select>
              </div>
            )}

            {(campaigns.length === 0 || !campaignId) && (
              <div className="field" style={{ marginTop: '0.75rem' }}>
                <label>New campaign name</label>
                <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Q3 outreach" autoFocus />
              </div>
            )}
          </>
        )}

        {status && <div className="modal-status">{status}</div>}

        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={confirm} disabled={saving || campaigns === null}>
            {saving ? 'Moving…' : 'Move contacts'}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
