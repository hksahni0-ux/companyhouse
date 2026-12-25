import React, { useEffect, useState } from 'react';
import CompanyExplorer from './features/explorer/CompanyExplorer.jsx';
import CampaignHub from './features/campaigns/CampaignHub.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import LicenseGate from './components/LicenseGate.jsx';
import TourGuide from './components/TourGuide.jsx';
import AccountModal from './components/AccountModal.jsx';
import { LICENSE_PAYMENT_URL, SUPPORT_MAILTO } from './lib/constants.js';
import { ONBOARDING_STEPS, collectNewFeatureSteps } from './lib/tourSteps.js';
import defaultLogo from '../build/icon.png';

const DEFAULT_PRODUCT_NAME = 'CompanyLens UK';
const RENEWAL_WARNING_DAYS = 7;

const FEATURES = [
  { key: 'explorer', label: 'Company Explorer' },
  { key: 'campaigns', label: 'Email Hub' },
];

export default function App() {
  const [hasKey, setHasKey] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [branding, setBranding] = useState({ name: '', logoDataUrl: '' });
  const [activeFeature, setActiveFeature] = useState('explorer');
  const [licensed, setLicensed] = useState(null);
  const [licenseExpiresAt, setLicenseExpiresAt] = useState(null);
  const [tour, setTour] = useState(null); // { heading, steps, appVersion } | null
  const [updateStatus, setUpdateStatus] = useState(null); // { status: 'available'|'downloaded', version } | null
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [authStatus, setAuthStatus] = useState({ loggedIn: false, user: null });
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => {
    const unsubscribe = window.chBridge.updater.onStatus((data) => {
      setUpdateStatus(data);
      setUpdateDismissed(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    window.chBridge.settings.getApiKeyStatus().then(({ hasKey: has }) => {
      setHasKey(has);
      if (!has) setSettingsOpen(true);
    });
    window.chBridge.settings.getBranding().then(setBranding);
    window.chBridge.settings.getLicenseStatus().then(({ valid, expiresAt }) => {
      setLicensed(valid);
      setLicenseExpiresAt(expiresAt || null);
    });
    window.chBridge.auth.getStatus().then(setAuthStatus);
  }, []);

  useEffect(() => {
    if (!licensed) return;
    window.chBridge.settings.getOnboardingState().then(({ seenVersion, appVersion }) => {
      if (!seenVersion) {
        setTour({ heading: 'Quick guide', steps: ONBOARDING_STEPS, appVersion });
        return;
      }
      if (seenVersion === appVersion) return;
      const newSteps = collectNewFeatureSteps(seenVersion, appVersion);
      if (newSteps.length > 0) {
        setTour({ heading: "What's new", steps: newSteps, appVersion });
      } else {
        // Nothing new to show, but still bump the recorded version so we
        // don't keep re-checking on every launch.
        window.chBridge.settings.setOnboardingSeen(appVersion);
      }
    });
  }, [licensed]);

  if (licensed === null) return null;
  if (!licensed) return <LicenseGate onActivated={() => setLicensed(true)} />;

  const daysRemaining = licenseExpiresAt ? Math.ceil((licenseExpiresAt - Date.now()) / (24 * 60 * 60 * 1000)) : null;
  const showRenewalBanner = daysRemaining !== null && daysRemaining <= RENEWAL_WARNING_DAYS;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-brand">
          <img
            src={branding.logoDataUrl || defaultLogo}
            alt={branding.name || DEFAULT_PRODUCT_NAME}
            className="app-logo"
          />
          <div className="app-title">
            <span className="app-title-main">{branding.name || DEFAULT_PRODUCT_NAME}</span>
            <span className="app-title-sub">
              {branding.name && `Powered by ${DEFAULT_PRODUCT_NAME} · `}
              Companies House Explorer · Advanced search &amp; company detail lookup
            </span>
          </div>
        </div>
        <div className="app-header-actions">
          <button className="btn btn-ghost" data-tour="account-button" onClick={() => setAccountOpen(true)}>
            {authStatus.loggedIn ? authStatus.user?.email : 'Sign in'}
          </button>
          <button className="btn btn-ghost" onClick={() => window.open(SUPPORT_MAILTO, '_blank')}>
            Support
          </button>
          <button className="btn btn-ghost" data-tour="settings-button" onClick={() => setSettingsOpen(true)}>
            Settings{!hasKey ? ' · API key needed' : ''}
          </button>
        </div>
      </header>

      {showRenewalBanner && (
        <div className="banner banner-warn">
          <span>
            {daysRemaining > 0
              ? `Your license expires in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}.`
              : 'Your license has expired.'}
          </span>
          <button className="btn btn-primary btn-small" onClick={() => window.open(LICENSE_PAYMENT_URL, '_blank')}>
            Renew
          </button>
        </div>
      )}

      {updateStatus && !updateDismissed && (
        <div className="banner banner-update">
          <span>
            {updateStatus.status === 'available' &&
              `Update${updateStatus.version ? ` v${updateStatus.version}` : ''} available.`}
            {updateStatus.status === 'downloading' &&
              `Downloading update${updateStatus.version ? ` v${updateStatus.version}` : ''}${
                updateStatus.percent != null ? ` — ${updateStatus.percent}%` : '…'
              }`}
            {updateStatus.status === 'downloaded' &&
              `Update${updateStatus.version ? ` v${updateStatus.version}` : ''} ready to install.`}
          </span>
          <div className="banner-actions">
            {updateStatus.status === 'available' && (
              <button className="btn btn-primary btn-small" onClick={() => window.chBridge.updater.download()}>
                Update now
              </button>
            )}
            {updateStatus.status === 'downloaded' && (
              <button className="btn btn-primary btn-small" onClick={() => window.chBridge.updater.quitAndInstall()}>
                Restart &amp; Update
              </button>
            )}
            {updateStatus.status !== 'downloading' && (
              <button className="btn btn-ghost btn-small" onClick={() => setUpdateDismissed(true)}>
                {updateStatus.status === 'downloaded' ? 'Later' : 'Skip'}
              </button>
            )}
          </div>
        </div>
      )}

      <main className="app-main">
        <nav className="tab-bar feature-nav">
          {FEATURES.map((f) => (
            <button
              key={f.key}
              data-tour={`nav-${f.key}`}
              className={`tab-button${activeFeature === f.key ? ' tab-active' : ''}`}
              onClick={() => setActiveFeature(f.key)}
            >
              {f.label}
            </button>
          ))}
        </nav>

        {/* Both features stay mounted so switching between them doesn't lose search
            results, revealed contacts, or campaign edit state — only visibility toggles. */}
        <div style={{ display: activeFeature === 'explorer' ? 'contents' : 'none' }}>
          <CompanyExplorer onNavigateToCampaigns={() => setActiveFeature('campaigns')} />
        </div>
        <div style={{ display: activeFeature === 'campaigns' ? 'contents' : 'none' }}>
          <CampaignHub active={activeFeature === 'campaigns'} />
        </div>
      </main>

      {settingsOpen && (
        <SettingsModal
          onClose={(has) => {
            setHasKey(has);
            setSettingsOpen(false);
          }}
          onBrandingChange={setBranding}
        />
      )}

      {accountOpen && (
        <AccountModal
          status={authStatus}
          onClose={() => setAccountOpen(false)}
          onChanged={setAuthStatus}
        />
      )}

      {tour && (
        <TourGuide
          heading={tour.heading}
          steps={tour.steps}
          activeFeature={activeFeature}
          onNavigate={setActiveFeature}
          onFinish={() => {
            window.chBridge.settings.setOnboardingSeen(tour.appVersion);
            setTour(null);
          }}
        />
      )}
    </div>
  );
}
