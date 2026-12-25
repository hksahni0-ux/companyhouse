import React, { useCallback, useEffect, useState } from 'react';
import TemplateEditor from './TemplateEditor.jsx';

export default function TemplateManager({ active }) {
  const [templates, setTemplates] = useState(null);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    window.chBridge.templates.list().then(setTemplates);
  }, []);

  useEffect(() => { if (active !== false) load(); }, [active, load]);

  const remove = async (id) => {
    await window.chBridge.templates.remove(id);
    load();
  };

  const closeEditor = () => {
    setEditing(null);
    setCreating(false);
  };

  const handleSaved = () => {
    closeEditor();
    load();
  };

  if (templates === null) return <p className="modal-copy">Loading templates…</p>;

  return (
    <div>
      <div className="results-header">
        <span>{templates.length} template{templates.length === 1 ? '' : 's'}</span>
        <button className="btn btn-primary btn-small" onClick={() => setCreating(true)}>New template</button>
      </div>

      {templates.length === 0 ? (
        <p className="modal-copy">No templates yet. Create one to use in a campaign's follow-up steps.</p>
      ) : (
        <div className="table-wrap">
          <table className="results-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Subject</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {templates.map((t) => (
                <tr key={t.id}>
                  <td className="company-name-cell">{t.name}</td>
                  <td>{t.subject}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button className="btn btn-ghost btn-small" onClick={() => setEditing(t)}>Edit</button>{' '}
                    <button className="btn btn-ghost btn-small" onClick={() => remove(t.id)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(creating || editing) && (
        <TemplateEditor template={editing} onClose={closeEditor} onSaved={handleSaved} />
      )}
    </div>
  );
}
