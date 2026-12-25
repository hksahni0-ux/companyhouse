import React, { useEffect, useState } from 'react';
import StepsFieldList from './StepsFieldList.jsx';

export default function CampaignStepsEditor({ campaign, onChanged }) {
  const [templates, setTemplates] = useState([]);
  const [steps, setSteps] = useState(campaign.steps || []);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    window.chBridge.templates.list().then(setTemplates);
  }, []);

  useEffect(() => {
    setSteps(campaign.steps || []);
  }, [campaign.id]);

  const save = async () => {
    setSaving(true);
    setStatus('');
    await window.chBridge.campaigns.updateSteps(campaign.id, steps);
    setSaving(false);
    setStatus('Saved.');
    onChanged();
  };

  return (
    <div>
      <StepsFieldList steps={steps} templates={templates} onChange={setSteps} />

      {templates.length > 0 && (
        <div className="modal-actions" style={{ justifyContent: 'flex-end' }}>
          {status && <span className="export-status">{status}</span>}
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save steps'}
          </button>
        </div>
      )}
    </div>
  );
}
