import React, { useState } from 'react';
import CsvImportModal from './CsvImportModal.jsx';
import ConversationModal from './ConversationModal.jsx';

function formatWhen(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString();
}

export default function CampaignContactsTable({ campaign, onChanged }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [adding, setAdding] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importStatus, setImportStatus] = useState('');
  const [conversationContactId, setConversationContactId] = useState(null);

  // Most replies first, then no replies last — same rule as the campaign
  // list, applied one level down so the contacts needing a response surface
  // without scrolling through everyone who hasn't replied yet.
  const contacts = Object.values(campaign.contacts || {})
    .sort((a, b) => (b.replies?.length || 0) - (a.replies?.length || 0));
  const stepCount = (campaign.steps || []).length;
  // Looked up live (not a snapshot) so a reply detected while the modal is
  // open, or onSent's refresh, is reflected without closing/reopening it.
  const conversationContact = conversationContactId ? campaign.contacts[conversationContactId] : null;

  const addContact = async () => {
    if (!email.trim()) return;
    setAdding(true);
    const result = await window.chBridge.campaigns.addContacts(campaign.id, [{ email: email.trim(), contactName: name.trim(), source: 'manual' }]);
    setAdding(false);
    setName('');
    setEmail('');
    setImportStatus(result.limitReached ? 'Could not add — contact limit reached across all campaigns (100,000 max).' : '');
    onChanged();
  };

  const remove = async (contactId) => {
    await window.chBridge.campaigns.removeContact(campaign.id, contactId);
    onChanged();
  };

  const setStatus = async (contactId, status) => {
    await window.chBridge.campaigns.setContactStatus(campaign.id, contactId, status);
    onChanged();
  };

  return (
    <div>
      <div className="step-row">
        <div className="field">
          <label>Contact name (optional)</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Smith" />
        </div>
        <div className="field">
          <label>Email</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="jane@example.com" />
        </div>
        <button className="btn btn-primary btn-small" onClick={addContact} disabled={adding || !email.trim()}>
          {adding ? 'Adding…' : 'Add contact'}
        </button>
        <button className="btn btn-ghost btn-small" onClick={() => setShowImport(true)}>Import CSV</button>
      </div>

      {importStatus && <div className="filter-note">{importStatus}</div>}

      {contacts.length === 0 ? (
        <p className="modal-copy">
          No contacts yet. Add one above, or select rows in Company Explorer's results and use "Move to campaign".
        </p>
      ) : (
        <div className="table-wrap">
          <table className="results-table">
            <thead>
              <tr>
                <th>Company / name</th>
                <th>Email</th>
                <th>Status</th>
                <th>Step</th>
                <th>Next send</th>
                <th>Replies</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {contacts.map((c) => (
                <tr key={c.id}>
                  <td className="company-name-cell">{c.companyName || c.contactName || '—'}</td>
                  <td>{c.email}</td>
                  <td><span className={`status-pill status-${c.status}`}>{c.status}</span></td>
                  <td>{stepCount ? `${c.currentStepIndex + 1} / ${stepCount}` : '—'}</td>
                  <td>{formatWhen(c.nextSendAt)}</td>
                  <td>
                    <button className="btn btn-ghost btn-small" onClick={() => setConversationContactId(c.id)}>
                      Conversation{c.replies?.length > 0 ? ` (${c.replies.length})` : ''}
                    </button>
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {c.status === 'failed' && (
                      <button className="btn btn-ghost btn-small" onClick={() => setStatus(c.id, 'pending')}>Retry</button>
                    )}
                    {(c.status === 'pending' || c.status === 'sent-waiting') && (
                      <>
                        <button className="btn btn-ghost btn-small" onClick={() => setStatus(c.id, 'replied')}>Replied</button>{' '}
                        <button className="btn btn-ghost btn-small" onClick={() => setStatus(c.id, 'bounced')}>Bounced</button>{' '}
                      </>
                    )}
                    <button className="btn btn-ghost btn-small" onClick={() => remove(c.id)}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showImport && (
        <CsvImportModal
          campaignId={campaign.id}
          onClose={() => setShowImport(false)}
          onImported={(result) => {
            setShowImport(false);
            setImportStatus(
              result.limitReached
                ? `Imported ${result.added}, skipped ${result.skipped} (contact limit reached across all campaigns — 100,000 max).`
                : `Imported ${result.added}, skipped ${result.skipped} duplicate${result.skipped === 1 ? '' : 's'}.`
            );
            onChanged();
          }}
        />
      )}

      {conversationContact && (
        <ConversationModal
          campaignId={campaign.id}
          campaignName={campaign.name}
          contact={conversationContact}
          onClose={() => setConversationContactId(null)}
          onSent={onChanged}
        />
      )}
    </div>
  );
}
