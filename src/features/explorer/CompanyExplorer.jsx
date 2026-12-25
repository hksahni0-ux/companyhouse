import React, { useState, useCallback, useRef } from 'react';
import SearchForm from '../../components/SearchForm.jsx';
import ResultsTable from '../../components/ResultsTable.jsx';
import CompanyDetail from '../../components/CompanyDetail.jsx';
import { PAGE_SIZE } from '../../lib/constants.js';

export default function CompanyExplorer({ onNavigateToCampaigns }) {
  const [lastParams, setLastParams] = useState(null);
  const searchKey = lastParams ? JSON.stringify(lastParams) : null;
  const [startIndex, setStartIndex] = useState(0);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [selectedCompanyNumber, setSelectedCompanyNumber] = useState(null);

  // Lifted above ResultsTable so revealed emails/phones survive navigating to
  // CompanyDetail and back (ResultsTable unmounts on that transition).
  const [contactData, setContactData] = useState({});
  const [emailStatus, setEmailStatus] = useState({});
  const [phoneStatus, setPhoneStatus] = useState({});
  const contactInFlight = useRef({});

  const runSearch = useCallback(async (params, nextStartIndex = 0) => {
    setLoading(true);
    setError('');
    const res = await window.chBridge.advancedSearch({
      ...params,
      size: PAGE_SIZE,
      start_index: nextStartIndex,
    });
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      setResults(null);
      return;
    }
    setResults(res.data);
    setStartIndex(nextStartIndex);

    // Re-hydrate any email/phone already revealed for these companies in a past
    // session (persisted in contact-cache.json) so they show revealed immediately
    // instead of behind a "Reveal" button again.
    const companyNumbers = (res.data.items || []).map((item) => item.company_number);
    if (companyNumbers.length > 0) {
      const revealed = await window.chBridge.getRevealedContacts(companyNumbers);
      const entries = Object.entries(revealed);
      if (entries.length > 0) {
        setContactData((prev) => {
          const next = { ...prev };
          for (const [num, entry] of entries) {
            next[num] = { status: 'done', phone: entry.phone, email: entry.email, website: entry.website };
          }
          return next;
        });
        setEmailStatus((prev) => {
          const next = { ...prev };
          for (const [num, entry] of entries) if (entry.revealedEmail) next[num] = 'revealed';
          return next;
        });
        setPhoneStatus((prev) => {
          const next = { ...prev };
          for (const [num, entry] of entries) if (entry.revealedPhone) next[num] = 'revealed';
          return next;
        });
      }
    }
  }, []);

  const handleSearch = useCallback((params) => {
    setLastParams(params);
    setSelectedCompanyNumber(null);
    runSearch(params, 0);
  }, [runSearch]);

  const handlePage = useCallback((direction) => {
    if (!lastParams) return;
    const next = Math.max(0, startIndex + direction * PAGE_SIZE);
    runSearch(lastParams, next);
  }, [lastParams, startIndex, runSearch]);

  // Used by the results table's "select multiple/all pages" menu to fetch
  // other pages' company records without disturbing what's currently displayed.
  const fetchPage = useCallback(async (pageStartIndex) => {
    if (!lastParams) return [];
    const res = await window.chBridge.advancedSearch({
      ...lastParams,
      size: PAGE_SIZE,
      start_index: pageStartIndex,
    });
    return res.ok ? (res.data.items || []) : [];
  }, [lastParams]);

  return selectedCompanyNumber ? (
    <CompanyDetail
      companyNumber={selectedCompanyNumber}
      onBack={() => setSelectedCompanyNumber(null)}
    />
  ) : (
    <>
      <SearchForm onSearch={handleSearch} loading={loading} />
      {error && <div className="banner banner-error">{error}</div>}
      {results && (
        <ResultsTable
          results={results}
          startIndex={startIndex}
          pageSize={PAGE_SIZE}
          loading={loading}
          onPage={handlePage}
          onSelect={(companyNumber) => setSelectedCompanyNumber(companyNumber)}
          contactData={contactData}
          setContactData={setContactData}
          emailStatus={emailStatus}
          setEmailStatus={setEmailStatus}
          phoneStatus={phoneStatus}
          setPhoneStatus={setPhoneStatus}
          contactInFlight={contactInFlight}
          onMovedToCampaign={onNavigateToCampaigns}
          onFetchPage={fetchPage}
          searchKey={searchKey}
        />
      )}
    </>
  );
}
