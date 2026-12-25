import React, { useEffect, useState, useCallback } from 'react';
import { formatDate, titleCase, formatAddress } from '../lib/format.js';
import { CH_WEBSITE_BASE } from '../lib/constants.js';

const TABS = ['Overview', 'Officers', 'Filing history', 'People with significant control', 'Charges'];

function Section({ title, children }) {
  return (
    <div className="detail-section">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

function KeyValue({ pairs }) {
  return (
    <dl className="kv-grid">
      {pairs.map(([label, value]) => (
        <React.Fragment key={label}>
          <dt>{label}</dt>
          <dd>{value ?? '—'}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

export default function CompanyDetail({ companyNumber, onBack }) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('Overview');
  const [tabData, setTabData] = useState({});
  const [tabLoading, setTabLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setProfile(null);
    setTabData({});
    setTab('Overview');
    window.chBridge.getCompanyProfile(companyNumber).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setProfile(res.data);
    });
    return () => { cancelled = true; };
  }, [companyNumber]);

  const loadTab = useCallback(async (name) => {
    if (tabData[name] || name === 'Overview') return;
    setTabLoading(true);
    let res;
    if (name === 'Officers') res = await window.chBridge.getOfficers(companyNumber, {});
    else if (name === 'Filing history') res = await window.chBridge.getFilingHistory(companyNumber, {});
    else if (name === 'People with significant control') res = await window.chBridge.getPSC(companyNumber, {});
    else if (name === 'Charges') res = await window.chBridge.getCharges(companyNumber);
    setTabLoading(false);
    if (!res) return;
    setTabData((d) => ({ ...d, [name]: res }));
  }, [companyNumber, tabData]);

  useEffect(() => { loadTab(tab); }, [tab, loadTab]);

  if (loading) return <div className="detail-card"><button className="btn btn-ghost" onClick={onBack}>← Back to results</button><p className="muted">Loading company…</p></div>;
  if (error) return <div className="detail-card"><button className="btn btn-ghost" onClick={onBack}>← Back to results</button><div className="banner banner-error">{error}</div></div>;
  if (!profile) return null;

  return (
    <div className="detail-card">
      <div className="detail-top">
        <button className="btn btn-ghost" onClick={onBack}>← Back to results</button>
        <a
          className="link"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            window.open(`${CH_WEBSITE_BASE}/company/${companyNumber}`, '_blank');
          }}
        >
          View on Companies House ↗
        </a>
      </div>

      <div className="detail-heading">
        <h2>{profile.company_name}</h2>
        <span className={`status-pill status-${profile.company_status || 'unknown'}`}>
          {titleCase(profile.company_status)}
        </span>
      </div>
      <div className="detail-subheading mono">{profile.company_number}</div>

      <div className="tab-bar">
        {TABS.map((t) => (
          <button
            key={t}
            className={`tab-button ${tab === t ? 'tab-active' : ''}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="tab-content">
        {tab === 'Overview' && (
          <>
            <Section title="Company details">
              <KeyValue pairs={[
                ['Type', titleCase(profile.type)],
                ['Incorporated on', formatDate(profile.date_of_creation)],
                ['Dissolved on', profile.date_of_cessation ? formatDate(profile.date_of_cessation) : null],
                ['Jurisdiction', titleCase(profile.jurisdiction)],
                ['Registered office', formatAddress(profile.registered_office_address)],
                ['SIC codes', profile.sic_codes?.join(', ') || null],
              ]} />
            </Section>
            <Section title="Filing & compliance">
              <KeyValue pairs={[
                ['Accounts next due', formatDate(profile.accounts?.next_due)],
                ['Accounts overdue', profile.accounts?.overdue ? 'Yes' : 'No'],
                ['Confirmation statement next due', formatDate(profile.confirmation_statement?.next_due)],
                ['Confirmation statement overdue', profile.confirmation_statement?.overdue ? 'Yes' : 'No'],
                ['Has insolvency history', profile.has_insolvency_history ? 'Yes' : 'No'],
                ['Has charges', profile.has_charges ? 'Yes' : 'No'],
              ]} />
            </Section>
            {profile.previous_company_names?.length > 0 && (
              <Section title="Previous names">
                <ul className="plain-list">
                  {profile.previous_company_names.map((n, i) => (
                    <li key={i}>{n.name} <span className="muted">({formatDate(n.effective_from)} – {formatDate(n.ceased_on)})</span></li>
                  ))}
                </ul>
              </Section>
            )}
          </>
        )}

        {tab === 'Officers' && (
          tabLoading ? <p className="muted">Loading officers…</p> :
          !tabData.Officers ? null :
          !tabData.Officers.ok ? <div className="banner banner-error">{tabData.Officers.error}</div> :
          (tabData.Officers.data?.items?.length ?? 0) === 0 ? <p className="muted">No officers on record.</p> :
          <ul className="record-list">
            {tabData.Officers.data.items.map((o, i) => (
              <li key={i} className="record-item">
                <div className="record-title">{o.name}</div>
                <div className="record-meta">
                  {titleCase(o.officer_role)} · Appointed {formatDate(o.appointed_on)}
                  {o.resigned_on ? ` · Resigned ${formatDate(o.resigned_on)}` : ''}
                </div>
                {o.occupation && <div className="record-detail">Occupation: {o.occupation}</div>}
                {o.nationality && <div className="record-detail">Nationality: {o.nationality}</div>}
              </li>
            ))}
          </ul>
        )}

        {tab === 'Filing history' && (
          tabLoading ? <p className="muted">Loading filing history…</p> :
          !tabData['Filing history'] ? null :
          !tabData['Filing history'].ok ? <div className="banner banner-error">{tabData['Filing history'].error}</div> :
          (tabData['Filing history'].data?.items?.length ?? 0) === 0 ? <p className="muted">No filings on record.</p> :
          <ul className="record-list">
            {tabData['Filing history'].data.items.map((f, i) => (
              <li key={i} className="record-item">
                <div className="record-title">{f.description || titleCase(f.type)}</div>
                <div className="record-meta">{formatDate(f.date)} · {titleCase(f.category)}</div>
              </li>
            ))}
          </ul>
        )}

        {tab === 'People with significant control' && (
          tabLoading ? <p className="muted">Loading PSC…</p> :
          !tabData['People with significant control'] ? null :
          !tabData['People with significant control'].ok ? <div className="banner banner-error">{tabData['People with significant control'].error}</div> :
          (tabData['People with significant control'].data?.items?.length ?? 0) === 0 ? <p className="muted">No PSC on record.</p> :
          <ul className="record-list">
            {tabData['People with significant control'].data.items.map((p, i) => (
              <li key={i} className="record-item">
                <div className="record-title">{p.name}</div>
                <div className="record-meta">{titleCase(p.kind)} · Notified {formatDate(p.notified_on)}</div>
                {p.natures_of_control?.length > 0 && (
                  <div className="record-detail">{p.natures_of_control.map(titleCase).join(', ')}</div>
                )}
              </li>
            ))}
          </ul>
        )}

        {tab === 'Charges' && (
          tabLoading ? <p className="muted">Loading charges…</p> :
          !tabData.Charges ? null :
          !tabData.Charges.ok ? <div className="banner banner-error">{tabData.Charges.error}</div> :
          (tabData.Charges.data?.items?.length ?? 0) === 0 ? <p className="muted">No charges on record.</p> :
          <ul className="record-list">
            {tabData.Charges.data.items.map((c, i) => (
              <li key={i} className="record-item">
                <div className="record-title">{c.classification?.description || `Charge ${c.charge_number}`}</div>
                <div className="record-meta">
                  {titleCase(c.status)} · Created {formatDate(c.created_on)} · Delivered {formatDate(c.delivered_on)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
