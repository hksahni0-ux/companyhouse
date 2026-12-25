import React, { useState } from 'react';
import ModalPortal from '../../components/ModalPortal.jsx';

export default function NewCampaignModal({ onClose, onCreated }) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const create = async () => {
    if (!name.trim()) return;
    setSaving(true);
    setError('');
    const campaign = await window.chBridge.campaigns.create({ name: name.trim() });
    setSaving(false);
    if (campaign?.error) {
      setError(campaign.error);
      return;
    }
    onCreated(campaign);
  };

  return (
    <ModalPortal>
    <div className="modal-backdrop">
      <div className="modal">
        <h2>New campaign</h2>
        <div className="field" style={{ marginTop: '0.5rem' }}>
          <label>Name</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Q3 outreach - manufacturing" autoFocus />
        </div>
        {error && <div className="modal-status">{error}</div>}
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={create} disabled={saving || !name.trim()}>
            {saving ? 'Creating…' : 'Create campaign'}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
