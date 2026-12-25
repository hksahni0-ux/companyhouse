import React, { useState } from 'react';

export const MAX_BULK_SELECT = 1000;

export default function SelectAllMenu({ pageSize, totalHits, currentPageRows, onSelectItems, onClearAll, fetchPage }) {
  const [open, setOpen] = useState(false);
  const [pageCount, setPageCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');

  const close = () => setOpen(false);

  const selectThisPage = () => {
    onSelectItems(currentPageRows);
    close();
  };

  const selectPages = async (requestedPages) => {
    const cappedPages = Math.min(requestedPages, Math.ceil(MAX_BULK_SELECT / pageSize));
    setBusy(true);
    let collected = [];
    for (let p = 0; p < cappedPages; p++) {
      setProgress(`Fetching page ${p + 1} of ${cappedPages}…`);
      // eslint-disable-next-line no-await-in-loop
      const items = await fetchPage(p * pageSize);
      if (!items || items.length === 0) break;
      collected = collected.concat(items);
      if (collected.length >= MAX_BULK_SELECT) break;
    }
    onSelectItems(collected.slice(0, MAX_BULK_SELECT));
    setBusy(false);
    setProgress('');
    close();
  };

  const selectAllPages = () => {
    const totalPages = Math.ceil(Math.min(totalHits, MAX_BULK_SELECT) / pageSize);
    selectPages(totalPages);
  };

  return (
    <div className="select-all-menu">
      <button
        type="button"
        className="chevron-btn"
        onClick={() => setOpen((o) => !o)}
        disabled={busy}
        title="Selection options"
      >
        ▾
      </button>
      {open && (
        <div className="multi-check-panel select-all-panel">
          <button className="multi-check-option select-all-option" onClick={selectThisPage} disabled={busy}>
            This page ({currentPageRows.length})
          </button>
          <div className="multi-check-option select-all-multi-row">
            <span>First</span>
            <input
              type="number"
              min="1"
              value={pageCount}
              onChange={(e) => setPageCount(Math.max(1, Number(e.target.value) || 1))}
              disabled={busy}
            />
            <span>pages</span>
            <button className="btn btn-ghost btn-small" onClick={() => selectPages(pageCount)} disabled={busy}>Go</button>
          </div>
          <button className="multi-check-option select-all-option" onClick={selectAllPages} disabled={busy}>
            All matching (up to {MAX_BULK_SELECT.toLocaleString()})
          </button>
          <button className="multi-check-option select-all-option" onClick={() => { onClearAll(); close(); }} disabled={busy}>
            Clear selection
          </button>
          {busy && <div className="select-all-progress">{progress}</div>}
        </div>
      )}
    </div>
  );
}
