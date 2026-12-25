import React, { useState } from 'react';
import EmailComposer from './EmailComposer.jsx';
import ModalPortal from '../../components/ModalPortal.jsx';

const MERGE_FIELDS = ['company_name', 'contact_name', 'company_number', 'sender_name', 'campaign_name'];

export default function TemplateEditor({ template, onClose, onSaved }) {
  const [name, setName] = useState(template?.name || '');
  const [subject, setSubject] = useState(template?.subject || '');
  const [body, setBody] = useState(template?.body || '');
  const [attachments, setAttachments] = useState(template?.attachments || []);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  const save = async () => {
    setSaving(true);
    setStatus('');
    const payload = { name: name.trim(), subject: subject.trim(), body, attachments };
    const saved = template
      ? await window.chBridge.templates.update(template.id, payload)
      : await window.chBridge.templates.create(payload);
    setSaving(false);
    onSaved(saved);
  };

  return (
    <ModalPortal>
    <div className="modal-backdrop">
      <div className="modal modal-wide">
        <h2>{template ? 'Edit template' : 'New template'}</h2>

        <div className="field" style={{ marginTop: '0.5rem' }}>
          <label>Name</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Initial outreach" autoFocus />
        </div>

        <div className="field" style={{ marginTop: '0.75rem' }}>
          <label>Subject</label>
          <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Quick question about {{company_name}}" />
        </div>

        <div className="field" style={{ marginTop: '0.75rem' }}>
          <label>Body</label>
          <EmailComposer value={body} onChange={setBody} attachments={attachments} onAttachmentsChange={setAttachments} />
        </div>

        <p className="modal-copy" style={{ marginTop: '0.5rem' }}>
          Merge fields: {MERGE_FIELDS.map((f) => `{{${f}}}`).join(', ')}
        </p>

        {status && <div className="modal-status">{status}</div>}

        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={saving || !name.trim() || !subject.trim()}>
            {saving ? 'Saving…' : 'Save template'}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
