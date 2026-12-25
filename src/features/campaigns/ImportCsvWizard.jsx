import React, { useEffect, useState } from 'react';
import { fromCsv } from '../../lib/csv.js';
import StepsFieldList from './StepsFieldList.jsx';
import ModalPortal from '../../components/ModalPortal.jsx';

const FIELDS = [
  { key: 'companyName', label: 'Company / name', guesses: ['company_name', 'companyname', 'company', 'name'] },
  { key: 'email', label: 'Email', guesses: ['email', 'e-mail', 'emailaddress'] },
  { key: 'contactName', label: 'Contact name (optional)', guesses: ['contact_name', 'contactname', 'contact'] },
];

function guessMapping(headers) {
  const mapping = {};
  for (const field of FIELDS) {
    const match = headers.find((h) => field.guesses.includes(h.trim().toLowerCase()));
    mapping[field.key] = match || '';
  }
  return mapping;
}

const STEPS = ['Import file', 'Name & steps', 'Confirm'];

export default function ImportCsvWizard({ onClose, onCreated }) {
  const [wizardStep, setWizardStep] = useState(0);
  const [parsed, setParsed] = useState(null);
  const [mapping, setMapping] = useState({});
  const [templates, setTemplates] = useState([]);
  const [name, setName] = useState('');
  const [steps, setSteps] = useState([]);
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState('');
  const [pendingCampaign, setPendingCampaign] = useState(null);

  useEffect(() => {
    window.chBridge.templates.list().then(setTemplates);
  }, []);

  const handleFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = fromCsv(reader.result);
      setParsed(result);
      setMapping(guessMapping(result.headers));
    };
    reader.readAsText(file);
  };

  const contacts = () => (parsed?.rows || [])
    .map((row) => ({
      email: (row[mapping.email] || '').trim(),
      companyName: mapping.companyName ? (row[mapping.companyName] || '').trim() : '',
      contactName: mapping.contactName ? (row[mapping.contactName] || '').trim() : '',
      source: 'csv',
    }))
    .filter((c) => c.email);

  const create = async () => {
    setCreating(true);
    setStatus('');
    const result = await window.chBridge.campaigns.createWithContacts({
      name: name.trim(),
      steps,
      contacts: contacts(),
    });
    setCreating(false);
    if (result.error) {
      setStatus(result.error);
      return;
    }
    if (result.limitReached) {
      setStatus(`Campaign created with ${result.added} contact${result.added === 1 ? '' : 's'} — ${result.skipped} skipped (contact limit reached across all campaigns — 100,000 max).`);
      setPendingCampaign(result.campaign);
      return;
    }
    onCreated(result.campaign);
  };

  return (
    <ModalPortal>
    <div className="modal-backdrop">
      <div className="modal modal-wide">
        <h2>Import contacts from CSV</h2>
        <div className="wizard-steps">
          {STEPS.map((s, i) => (
            <span key={s} className={`wizard-step${i === wizardStep ? ' wizard-step-active' : ''}${i < wizardStep ? ' wizard-step-done' : ''}`}>
              {i + 1}. {s}
            </span>
          ))}
        </div>

        {wizardStep === 0 && (
          <>
            {!parsed && (
              <div className="field">
                <label>CSV file</label>
                <input type="file" accept=".csv,text/csv" onChange={handleFile} />
              </div>
            )}
            {parsed && (
              <>
                <p className="modal-copy">{parsed.rows.length} row{parsed.rows.length === 1 ? '' : 's'} found. Map the columns below.</p>
                <div className="field-grid">
                  {FIELDS.map((field) => (
                    <div className="field" key={field.key}>
                      <label>{field.label}</label>
                      <select
                        value={mapping[field.key] || ''}
                        onChange={(e) => setMapping((m) => ({ ...m, [field.key]: e.target.value }))}
                      >
                        <option value="">— none —</option>
                        {parsed.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {wizardStep === 1 && (
          <>
            <div className="field">
              <label>Campaign name</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Q3 outreach - manufacturing" autoFocus />
            </div>
            <div style={{ marginTop: '0.75rem' }}>
              <StepsFieldList steps={steps} templates={templates} onChange={setSteps} />
              {templates.length === 0 && (
                <p className="modal-copy">You can skip steps for now and configure them later from the campaign's Steps tab.</p>
              )}
            </div>
          </>
        )}

        {wizardStep === 2 && (
          <>
            <p className="modal-copy">
              Creating <strong>{name || '(untitled)'}</strong> with <strong>{contacts().length}</strong> contact{contacts().length === 1 ? '' : 's'}
              {' '}and <strong>{steps.length}</strong> follow-up step{steps.length === 1 ? '' : 's'}.
            </p>
            {status && <div className="modal-status">{status}</div>}
          </>
        )}

        <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn-ghost" onClick={onClose} disabled={creating}>Cancel</button>
          <div style={{ display: 'flex', gap: '0.6rem' }}>
            {wizardStep > 0 && (
              <button className="btn btn-ghost" onClick={() => setWizardStep((s) => s - 1)} disabled={creating}>Back</button>
            )}
            {wizardStep < 2 && (
              <button
                className="btn btn-primary"
                onClick={() => setWizardStep((s) => s + 1)}
                disabled={wizardStep === 0 ? !mapping.email : !name.trim()}
              >
                Next
              </button>
            )}
            {wizardStep === 2 && pendingCampaign && (
              <button className="btn btn-primary" onClick={() => onCreated(pendingCampaign)}>
                Continue to campaign
              </button>
            )}
            {wizardStep === 2 && !pendingCampaign && (
              <button className="btn btn-primary" onClick={create} disabled={creating}>
                {creating ? 'Creating…' : 'Create campaign'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
