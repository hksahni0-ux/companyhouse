import React, { useEffect, useMemo, useState } from 'react';
import { formatDate, titleCase, formatAddress } from '../lib/format.js';
import { toCsv } from '../lib/csv.js';
import MoveToCampaignModal from '../features/campaigns/MoveToCampaignModal.jsx';
import SelectAllMenu from './SelectAllMenu.jsx';

const MAX_OFFICER_NAMES = 3;

const COLUMNS = [
  { key: 'company_name', label: 'Company name' },
  { key: 'company_number', label: 'Number' },
  { key: 'company_status', label: 'Status' },
  { key: 'company_type', label: 'Type' },
  { key: 'date_of_creation', label: 'Incorporated' },
  { key: 'registered_office_address', label: 'Registered office' },
  { key: 'officer_names', label: 'Officers' },
  { key: 'nationality', label: 'Nationality' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone' },
];

function summarizeOfficers(res) {
  if (!res) return { loading: true, officer_names: 'Loading…', nationality: 'Loading…' };
  if (!res.ok) return { loading: false, error: res.error, officer_names: '—', nationality: '—' };
  const items = res.data?.items || [];
  const active = items.filter((o) => !o.resigned_on);
  const list = active.length > 0 ? active : items;
  const names = list.map((o) => o.name).filter(Boolean);
  const nationalities = [...new Set(list.map((o) => o.nationality).filter(Boolean))];
  const officer_names = names.length === 0
    ? '—'
    : names.length > MAX_OFFICER_NAMES
      ? `${names.slice(0, MAX_OFFICER_NAMES).join(', ')} +${names.length - MAX_OFFICER_NAMES} more`
      : names.join(', ');
  return {
    loading: false,
    officer_names,
    nationality: nationalities.length ? nationalities.join(', ') : '—',
  };
}

function revealText(revealStatus, contactState, field) {
  if (revealStatus === 'loading') return 'Searching…';
  if (revealStatus === 'error') return 'Lookup failed';
  if (revealStatus === 'revealed') return contactState?.[field] || 'Not found';
  return 'Not revealed';
}

export default function ResultsTable({
  results,
  startIndex,
  pageSize,
  loading,
  onPage,
  onSelect,
  contactData,
  setContactData,
  emailStatus,
  setEmailStatus,
  phoneStatus,
  setPhoneStatus,
  contactInFlight,
  onMovedToCampaign,
  onFetchPage,
  searchKey,
}) {
  const items = results?.items || [];
  const hits = results?.hits ?? items.length;
  const from = hits === 0 ? 0 : startIndex + 1;
  const to = Math.min(startIndex + pageSize, hits);

  const [enrichment, setEnrichment] = useState({});
  const [columnFilters, setColumnFilters] = useState({});
  const [exportStatus, setExportStatus] = useState('');
  // Map (not Set) so selections made via "select multiple/all pages" retain the
  // full company record for pages that aren't the currently displayed one.
  const [selectedItems, setSelectedItems] = useState(() => new Map());
  const [bulkRevealingEmail, setBulkRevealingEmail] = useState(false);
  const [bulkRevealingPhone, setBulkRevealingPhone] = useState(false);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const inFlight = contactInFlight;

  // Selection resets only on a genuinely new search (searchKey changes), not on
  // pagination of the same search — otherwise "select multiple/all pages" would
  // wipe itself out the moment the user pages through what they just selected.
  useEffect(() => {
    setSelectedItems(new Map());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey]);

  useEffect(() => {
    setColumnFilters({});
    setExportStatus('');
    if (items.length === 0) {
      setEnrichment({});
      return;
    }
    let cancelled = false;
    const loadingMap = {};
    items.forEach((item) => { loadingMap[item.company_number] = { loading: true, officer_names: 'Loading…', nationality: 'Loading…' }; });
    setEnrichment(loadingMap);

    items.forEach((item) => {
      window.chBridge.getOfficers(item.company_number, { itemsPerPage: 10 }).then((res) => {
        if (cancelled) return;
        setEnrichment((prev) => ({ ...prev, [item.company_number]: summarizeOfficers(res) }));
      });
    });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results]);

  // One shared fetch per company (Places lookup + email scrape happen together on the
  // backend), but "revealed" state for email/phone is tracked independently so clicking
  // one doesn't disclose the other.
  const fetchContact = (item) => {
    const num = item.company_number;
    if (inFlight.current[num]) return inFlight.current[num];
    const locality = item.registered_office_address?.locality || item.registered_office_address?.postal_code || '';
    const promise = window.chBridge.getContact(num, item.company_name, locality).then((res) => {
      const value = res.ok
        ? { status: 'done', phone: res.data.phone, email: res.data.email, website: res.data.website }
        : { status: 'error', error: res.error };
      setContactData((prev) => ({ ...prev, [num]: value }));
      delete inFlight.current[num];
      return value;
    });
    inFlight.current[num] = promise;
    return promise;
  };

  const revealEmail = async (item) => {
    setEmailStatus((s) => ({ ...s, [item.company_number]: 'loading' }));
    const result = await fetchContact(item);
    if (result.status === 'done') await window.chBridge.markContactRevealed(item.company_number, 'email');
    setEmailStatus((s) => ({ ...s, [item.company_number]: result.status === 'done' ? 'revealed' : 'error' }));
  };

  const revealPhone = async (item) => {
    setPhoneStatus((s) => ({ ...s, [item.company_number]: 'loading' }));
    const result = await fetchContact(item);
    if (result.status === 'done') await window.chBridge.markContactRevealed(item.company_number, 'phone');
    setPhoneStatus((s) => ({ ...s, [item.company_number]: result.status === 'done' ? 'revealed' : 'error' }));
  };

  const toggleSelected = (item) => {
    setSelectedItems((prev) => {
      const next = new Map(prev);
      if (next.has(item.company_number)) next.delete(item.company_number);
      else next.set(item.company_number, item);
      return next;
    });
  };

  const toggleSelectAll = (checked, visibleRows) => {
    setSelectedItems((prev) => {
      const next = new Map(prev);
      visibleRows.forEach((row) => {
        if (checked) next.set(row.company_number, row._item);
        else next.delete(row.company_number);
      });
      return next;
    });
  };

  const revealSelectedEmails = async () => {
    const targets = [...selectedItems.values()].filter((item) => emailStatus[item.company_number] !== 'revealed');
    if (targets.length === 0) return;
    setBulkRevealingEmail(true);
    await Promise.all(targets.map((item) => revealEmail(item)));
    setBulkRevealingEmail(false);
  };

  const revealSelectedPhones = async () => {
    const targets = [...selectedItems.values()].filter((item) => phoneStatus[item.company_number] !== 'revealed');
    if (targets.length === 0) return;
    setBulkRevealingPhone(true);
    await Promise.all(targets.map((item) => revealPhone(item)));
    setBulkRevealingPhone(false);
  };

  const moveEligibleContacts = [...selectedItems.values()]
    .filter((item) => emailStatus[item.company_number] === 'revealed')
    .map((item) => ({
      companyNumber: item.company_number,
      companyName: item.company_name,
      email: contactData[item.company_number]?.email || '',
    }))
    .filter((c) => c.email);
  const moveSkippedCount = selectedItems.size - moveEligibleContacts.length;

  const rows = useMemo(() => items.map((item) => {
    const e = enrichment[item.company_number] || {};
    const c = contactData[item.company_number];
    const eStatus = emailStatus[item.company_number];
    const pStatus = phoneStatus[item.company_number];
    return {
      company_number: item.company_number,
      company_name: item.company_name,
      company_status: titleCase(item.company_status),
      company_type: titleCase(item.company_type),
      date_of_creation: formatDate(item.date_of_creation),
      registered_office_address: formatAddress(item.registered_office_address),
      officer_names: e.officer_names ?? '',
      nationality: e.nationality ?? '',
      email: revealText(eStatus, c, 'email'),
      phone: revealText(pStatus, c, 'phone'),
      _statusRaw: item.company_status || 'unknown',
      _item: item,
      _contactState: c,
      _emailStatus: eStatus,
      _phoneStatus: pStatus,
    };
  }), [items, enrichment, contactData, emailStatus, phoneStatus]);

  const filteredRows = useMemo(() => rows.filter((row) => (
    COLUMNS.every(({ key }) => {
      const filterValue = columnFilters[key];
      if (!filterValue) return true;
      return String(row[key] ?? '').toLowerCase().includes(filterValue.toLowerCase());
    })
  )), [rows, columnFilters]);

  const hasActiveFilters = Object.values(columnFilters).some(Boolean);

  const handleExport = async () => {
    setExportStatus('Exporting…');
    const csv = toCsv(COLUMNS, filteredRows);
    const res = await window.chBridge.exportCsv('companies-house-search-results.csv', csv);
    if (res.ok) setExportStatus(`Saved to ${res.path}`);
    else if (res.canceled) setExportStatus('');
    else setExportStatus(`Export failed: ${res.error}`);
  };

  return (
    <div className="results-card">
      <div className="results-header">
        <span>{hits.toLocaleString()} result{hits === 1 ? '' : 's'}</span>
        <div className="pagination">
          <button className="btn btn-ghost btn-small" disabled={loading || startIndex === 0} onClick={() => onPage(-1)}>
            ← Previous
          </button>
          <span className="pagination-range">{hits === 0 ? '0 of 0' : `${from}–${to} of ${hits.toLocaleString()}`}</span>
          <button className="btn btn-ghost btn-small" disabled={loading || to >= hits} onClick={() => onPage(1)}>
            Next →
          </button>
        </div>
        <div className="export-controls">
          {exportStatus && <span className="export-status">{exportStatus}</span>}
          <button
            className="btn btn-ghost btn-small"
            disabled={selectedItems.size === 0 || bulkRevealingEmail}
            onClick={revealSelectedEmails}
          >
            {bulkRevealingEmail ? 'Revealing…' : `Reveal email (${selectedItems.size})`}
          </button>
          <button
            className="btn btn-ghost btn-small"
            disabled={selectedItems.size === 0 || bulkRevealingPhone}
            onClick={revealSelectedPhones}
          >
            {bulkRevealingPhone ? 'Revealing…' : `Reveal phone (${selectedItems.size})`}
          </button>
          <button
            className="btn btn-ghost btn-small"
            disabled={moveEligibleContacts.length === 0}
            onClick={() => setShowMoveModal(true)}
            title={selectedItems.size > 0 && moveEligibleContacts.length === 0 ? 'Reveal email for selected rows first' : undefined}
          >
            Move to campaign ({moveEligibleContacts.length})
          </button>
          <button className="btn btn-ghost btn-small" disabled={filteredRows.length === 0} onClick={handleExport}>
            Export CSV
          </button>
        </div>
      </div>

      {hasActiveFilters && (
        <div className="filter-note">
          Showing {filteredRows.length} of {rows.length} rows on this page. Column filters only apply to the
          currently loaded page — use Advanced Search above to narrow results across all pages.
        </div>
      )}

      <div className="table-wrap">
        <table className="results-table">
          <thead>
            <tr>
              <th className="checkbox-cell">
                <div className="checkbox-with-menu">
                  <input
                    type="checkbox"
                    checked={filteredRows.length > 0 && filteredRows.every((row) => selectedItems.has(row.company_number))}
                    onChange={(e) => toggleSelectAll(e.target.checked, filteredRows)}
                  />
                  <SelectAllMenu
                    pageSize={pageSize}
                    totalHits={hits}
                    currentPageRows={items}
                    onSelectItems={(newItems) => setSelectedItems(() => {
                      const next = new Map();
                      newItems.forEach((it) => next.set(it.company_number, it));
                      return next;
                    })}
                    onClearAll={() => setSelectedItems(new Map())}
                    fetchPage={onFetchPage}
                  />
                </div>
              </th>
              {COLUMNS.map((c) => <th key={c.key}>{c.label}</th>)}
            </tr>
            <tr className="filter-row">
              <th />
              {COLUMNS.map((c) => (
                <th key={c.key}>
                  <input
                    type="text"
                    className="filter-input"
                    placeholder="Filter…"
                    value={columnFilters[c.key] || ''}
                    onChange={(e) => setColumnFilters((f) => ({ ...f, [c.key]: e.target.value }))}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length + 1} className="empty-cell">
                  {rows.length === 0 ? 'No results. Try widening your filters.' : 'No rows match the column filters.'}
                </td>
              </tr>
            )}
            {filteredRows.map((row) => (
              <tr key={row.company_number} className="clickable-row" onClick={() => onSelect(row.company_number)}>
                <td className="checkbox-cell" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={selectedItems.has(row.company_number)}
                    onChange={() => toggleSelected(row._item)}
                  />
                </td>
                <td className="company-name-cell">{row.company_name}</td>
                <td className="mono">{row.company_number}</td>
                <td>
                  <span className={`status-pill status-${row._statusRaw}`}>{row.company_status}</span>
                </td>
                <td>{row.company_type}</td>
                <td>{row.date_of_creation}</td>
                <td className="address-cell">{row.registered_office_address}</td>
                <td>{row.officer_names}</td>
                <td>{row.nationality}</td>
                <td onClick={(e) => e.stopPropagation()}>
                  {!row._emailStatus && (
                    <button className="btn btn-ghost btn-small" onClick={() => revealEmail(row._item)}>
                      Reveal email
                    </button>
                  )}
                  {row._emailStatus === 'loading' && <span className="muted">Searching…</span>}
                  {row._emailStatus === 'error' && (
                    <span className="phone-error" title={row._contactState?.error}>Lookup failed</span>
                  )}
                  {row._emailStatus === 'revealed' && <span>{row.email}</span>}
                </td>
                <td onClick={(e) => e.stopPropagation()}>
                  {!row._phoneStatus && (
                    <button className="btn btn-ghost btn-small" onClick={() => revealPhone(row._item)}>
                      Reveal phone
                    </button>
                  )}
                  {row._phoneStatus === 'loading' && <span className="muted">Searching…</span>}
                  {row._phoneStatus === 'error' && (
                    <span className="phone-error" title={row._contactState?.error}>Lookup failed</span>
                  )}
                  {row._phoneStatus === 'revealed' && (
                    <span>
                      {row.phone}
                      {row._contactState?.website && (
                        <>
                          {' '}
                          <a
                            className="link"
                            href="#"
                            onClick={(ev) => { ev.preventDefault(); window.open(row._contactState.website, '_blank'); }}
                          >
                            (site)
                          </a>
                        </>
                      )}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showMoveModal && (
        <MoveToCampaignModal
          contacts={moveEligibleContacts}
          skippedCount={moveSkippedCount}
          onClose={() => setShowMoveModal(false)}
          onDone={() => {
            setShowMoveModal(false);
            onMovedToCampaign?.();
          }}
        />
      )}
    </div>
  );
}
