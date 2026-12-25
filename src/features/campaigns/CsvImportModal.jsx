import React, { useState } from 'react';
import { fromCsv } from '../../lib/csv.js';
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

export default function CsvImportModal({ campaignId, onClose, onImported }) {
  const [parsed, setParsed] = useState(null);
  const [mapping, setMapping] = useState({});
  const [importing, setImporting] = useState(false);
  const [status, setStatus] = useState('');

  const handleFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = fromCsv(reader.result);
      setParsed(result);
      setMapping(guessMapping(result.headers));
      setStatus('');
    };
    reader.readAsText(file);
  };

  const doImport = async () => {
    if (!mapping.email) {
      setStatus('Map a column to Email before importing.');
      return;
    }
    setImporting(true);
    setStatus('');
    const contacts = parsed.rows
      .map((row) => ({
        email: (row[mapping.email] || '').trim(),
        companyName: mapping.companyName ? (row[mapping.companyName] || '').trim() : '',
        contactName: mapping.contactName ? (row[mapping.contactName] || '').trim() : '',
      }))
      .filter((c) => c.email);
    const result = await window.chBridge.campaigns.importCsv(campaignId, contacts);
    setImporting(false);
    onImported(result);
  };

  return (
    <ModalPortal>
    <div className="modal-backdrop">
      <div className="modal modal-wide">
        <h2>Import contacts from CSV</h2>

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

            {status && <div className="modal-status">{status}</div>}

            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setParsed(null)} disabled={importing}>Choose a different file</button>
              <button className="btn btn-primary" onClick={doImport} disabled={importing || !mapping.email}>
                {importing ? 'Importing…' : `Import ${parsed.rows.length} contacts`}
              </button>
            </div>
          </>
        )}

        <div className="modal-actions" style={{ marginTop: parsed ? 0 : '1.25rem' }}>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
