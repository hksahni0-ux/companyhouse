import React, { useMemo, useState } from 'react';
import EmailComposer from './EmailComposer.jsx';
import ModalPortal from '../../components/ModalPortal.jsx';

export default function ConversationModal({ campaignId, campaignName, contact, onClose, onSent }) {
  const [subject, setSubject] = useState(`Re: ${campaignName}`);
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [localSent, setLocalSent] = useState([]);

  const thread = useMemo(() => {
    const persisted = contact.sentMessages || [];
    // localSent gives instant feedback before the parent's onSent refetch
    // lands; once a message shows up in the refreshed `contact` prop, drop
    // its optimistic copy so it isn't rendered twice.
    const stillPending = localSent.filter((m) => !persisted.some((p) => p.id === m.id));
    const incoming = (contact.replies || []).map((r) => ({ ...r, type: 'incoming', at: r.receivedAt }));
    const outgoing = [...persisted, ...stillPending].map((m) => ({ ...m, type: 'outgoing', at: m.sentAt }));
    return [...incoming, ...outgoing].sort((a, b) => new Date(a.at) - new Date(b.at));
  }, [contact, localSent]);

  const send = async () => {
    if (!body.trim()) return;
    setSending(true);
    setError('');
    const result = await window.chBridge.campaigns.sendReply({
      campaignId,
      contactId: contact.id,
      subject: subject.trim(),
      html: body,
      attachments,
    });
    setSending(false);
    if (!result.ok) {
      setError(result.error || 'Failed to send.');
      return;
    }
    setLocalSent((prev) => [...prev, result.message]);
    setBody('');
    setAttachments([]);
    onSent?.();
  };

  return (
    <ModalPortal>
    <div className="modal-backdrop">
      <div className="modal modal-wide conversation-modal">
        <h2>{contact.companyName || contact.contactName || contact.email}</h2>
        <p className="modal-copy">{contact.email}</p>

        <div className="conversation-thread">
          {thread.length === 0 ? (
            <p className="modal-copy">No messages yet — send one below.</p>
          ) : (
            thread.map((m, i) => (
              <div key={i} className={`conversation-message conversation-${m.type}`}>
                <div className="record-meta">
                  {m.type === 'incoming' ? m.from : 'You'} · {new Date(m.at).toLocaleString()}
                </div>
                <div className="record-title">{m.subject || '(no subject)'}</div>
                {m.type === 'incoming' ? (
                  m.snippet && <div className="record-detail">{m.snippet}</div>
                ) : (
                  <div className="record-detail conversation-html" dangerouslySetInnerHTML={{ __html: m.html }} />
                )}
                {m.attachments?.length > 0 && (
                  <div className="conversation-attachments">
                    {m.attachments.map((a) => <span className="attachment-chip" key={a.id}>{a.name}</span>)}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="conversation-compose">
          <div className="field">
            <label>Subject</label>
            <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <EmailComposer value={body} onChange={setBody} attachments={attachments} onAttachmentsChange={setAttachments} />
          {error && <div className="modal-status">{error}</div>}
        </div>

        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose}>Close</button>
          <button className="btn btn-primary" onClick={send} disabled={sending || !body.trim()}>
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
