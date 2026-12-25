import React, { useState } from 'react';
import { COMPANY_STATUS_OPTIONS, COMPANY_TYPE_OPTIONS, SORT_OPTIONS } from '../lib/constants.js';

const EMPTY = {
  company_name_includes: '',
  company_name_excludes: '',
  location: '',
  sic_codes: '',
  incorporated_from: '',
  incorporated_to: '',
  dissolved_from: '',
  dissolved_to: '',
  company_status: [],
  company_type: [],
  sort: '',
};

function MultiCheck({ label, options, values, onChange }) {
  const [open, setOpen] = useState(false);
  const toggle = (v) => {
    if (values.includes(v)) onChange(values.filter((x) => x !== v));
    else onChange([...values, v]);
  };
  return (
    <div className="field multi-check">
      <label>{label}</label>
      <button type="button" className="multi-check-trigger" onClick={() => setOpen((o) => !o)}>
        {values.length === 0 ? 'Any' : `${values.length} selected`}
        <span className="chevron">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="multi-check-panel">
          {options.map((opt) => (
            <label key={opt.value} className="multi-check-option">
              <input
                type="checkbox"
                checked={values.includes(opt.value)}
                onChange={() => toggle(opt.value)}
              />
              {opt.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SearchForm({ onSearch, loading }) {
  const [form, setForm] = useState(EMPTY);
  const [expanded, setExpanded] = useState(true);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = (e) => {
    e.preventDefault();
    onSearch({
      company_name_includes: form.company_name_includes.trim() || undefined,
      company_name_excludes: form.company_name_excludes.trim() || undefined,
      location: form.location.trim() || undefined,
      sic_codes: form.sic_codes.split(',').map((s) => s.trim()).filter(Boolean),
      incorporated_from: form.incorporated_from || undefined,
      incorporated_to: form.incorporated_to || undefined,
      dissolved_from: form.dissolved_from || undefined,
      dissolved_to: form.dissolved_to || undefined,
      company_status: form.company_status,
      company_type: form.company_type,
      sort: form.sort || undefined,
    });
  };

  const reset = () => setForm(EMPTY);

  return (
    <form className="search-card" data-tour="search-form" onSubmit={submit}>
      <div className="search-card-header">
        <h2>Advanced search</h2>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setExpanded((x) => !x)}>
          {expanded ? 'Collapse' : 'Expand'}
        </button>
      </div>

      {expanded && (
        <>
          <div className="field-grid">
            <div className="field">
              <label>Company name contains</label>
              <input type="text" value={form.company_name_includes} onChange={set('company_name_includes')} placeholder="e.g. Acme" />
            </div>
            <div className="field">
              <label>Company name excludes</label>
              <input type="text" value={form.company_name_excludes} onChange={set('company_name_excludes')} placeholder="e.g. Holdings" />
            </div>
            <div className="field">
              <label>Registered office location</label>
              <input type="text" value={form.location} onChange={set('location')} placeholder="e.g. London or SW1A" />
            </div>
            <div className="field">
              <label>SIC codes (comma separated)</label>
              <input type="text" value={form.sic_codes} onChange={set('sic_codes')} placeholder="e.g. 62012, 62020" />
            </div>

            <MultiCheck
              label="Company status"
              options={COMPANY_STATUS_OPTIONS}
              values={form.company_status}
              onChange={(v) => setForm((f) => ({ ...f, company_status: v }))}
            />
            <MultiCheck
              label="Company type"
              options={COMPANY_TYPE_OPTIONS}
              values={form.company_type}
              onChange={(v) => setForm((f) => ({ ...f, company_type: v }))}
            />

            <div className="field">
              <label>Incorporated from</label>
              <input type="date" value={form.incorporated_from} onChange={set('incorporated_from')} />
            </div>
            <div className="field">
              <label>Incorporated to</label>
              <input type="date" value={form.incorporated_to} onChange={set('incorporated_to')} />
            </div>
            <div className="field">
              <label>Dissolved from</label>
              <input type="date" value={form.dissolved_from} onChange={set('dissolved_from')} />
            </div>
            <div className="field">
              <label>Dissolved to</label>
              <input type="date" value={form.dissolved_to} onChange={set('dissolved_to')} />
            </div>

            <div className="field">
              <label>Sort by</label>
              <select value={form.sort} onChange={set('sort')}>
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="search-actions">
            <button type="button" className="btn btn-ghost" onClick={reset}>Clear</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Searching…' : 'Search'}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
