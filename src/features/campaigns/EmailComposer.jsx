import React, { useRef } from 'react';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

// No image button: Quill's default image tool inline-embeds base64 image data
// into the HTML body, which would bloat campaigns.json (fully read/written on
// every store operation). Images go through the attachment picker instead.
const TOOLBAR = [
  [{ header: [false, 1, 2, 3] }],
  ['bold', 'italic', 'underline', 'strike'],
  [{ list: 'ordered' }, { list: 'bullet' }],
  ['blockquote', 'link'],
  ['clean'],
];

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function EmailComposer({ value, onChange, attachments, onAttachmentsChange }) {
  const fileInputRef = useRef(null);

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    const payloads = await Promise.all(files.map(async (f) => ({
      name: f.name,
      data: new Uint8Array(await f.arrayBuffer()),
    })));
    const saved = await window.chBridge.campaigns.saveAttachments(payloads);
    onAttachmentsChange([...(attachments || []), ...saved]);
  };

  const removeAttachment = (id) => {
    onAttachmentsChange((attachments || []).filter((a) => a.id !== id));
  };

  return (
    <div className="email-composer">
      <ReactQuill theme="snow" value={value} onChange={onChange} modules={{ toolbar: TOOLBAR }} />
      <div className="attachment-row">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          style={{ display: 'none' }}
          onChange={handleFiles}
        />
        <button type="button" className="btn btn-ghost btn-small" onClick={() => fileInputRef.current?.click()}>
          Attach files
        </button>
        {(attachments || []).map((a) => (
          <span className="attachment-chip" key={a.id}>
            {a.name} <span className="attachment-size">({formatSize(a.size)})</span>
            <button type="button" className="attachment-remove" onClick={() => removeAttachment(a.id)} title="Remove attachment">×</button>
          </span>
        ))}
      </div>
    </div>
  );
}
