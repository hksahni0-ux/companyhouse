import React, { useEffect, useState } from 'react';
import { CH_API_KEY_SIGNUP_URL } from '../lib/constants.js';
import ModalPortal from './ModalPortal.jsx';

const PLACES_CONSOLE_URL = 'https://console.cloud.google.com/google/maps-apis/api-list';
const PLACES_BILLING_URL = 'https://console.cloud.google.com/billing';

export default function SettingsModal({ onClose, onBrandingChange }) {
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  const [placesKey, setPlacesKey] = useState('');
  const [placesSaving, setPlacesSaving] = useState(false);
  const [placesStatus, setPlacesStatus] = useState('');

  const [brandName, setBrandName] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState('');
  const [brandSaving, setBrandSaving] = useState(false);
  const [brandStatus, setBrandStatus] = useState('');

  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('');
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpFromName, setSmtpFromName] = useState('');
  const [smtpFromEmail, setSmtpFromEmail] = useState('');
  const [smtpImapHost, setSmtpImapHost] = useState('');
  const [smtpImapPort, setSmtpImapPort] = useState('');
  const [smtpHasPassword, setSmtpHasPassword] = useState(false);
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpStatus, setSmtpStatus] = useState('');
  const [testEmailTo, setTestEmailTo] = useState('');
  const [testSending, setTestSending] = useState(false);
  const [testStatus, setTestStatus] = useState('');

  useEffect(() => {
    window.chBridge.settings.getBranding().then((b) => {
      setBrandName(b.name);
      setLogoDataUrl(b.logoDataUrl);
    });
    window.chBridge.settings.getSmtpConfig().then((s) => {
      setSmtpHost(s.host);
      setSmtpPort(s.port);
      setSmtpUser(s.user);
      setSmtpFromName(s.fromName);
      setSmtpFromEmail(s.fromEmail);
      setSmtpImapHost(s.imapHost);
      setSmtpImapPort(s.imapPort);
      setSmtpHasPassword(s.hasPassword);
    });
  }, []);

  const saveSmtp = async () => {
    setSmtpSaving(true);
    setSmtpStatus('');
    const res = await window.chBridge.settings.setSmtpConfig({
      host: smtpHost.trim(),
      port: smtpPort,
      user: smtpUser.trim(),
      password: smtpPassword,
      fromName: smtpFromName.trim(),
      fromEmail: smtpFromEmail.trim(),
      imapHost: smtpImapHost.trim(),
      imapPort: smtpImapPort,
    });
    setSmtpSaving(false);
    setSmtpPassword('');
    setSmtpHasPassword(res.hasPassword);
    setSmtpStatus('Saved.');
  };

  const sendTestEmail = async () => {
    setTestSending(true);
    setTestStatus('');
    const res = await window.chBridge.settings.sendTestEmail(testEmailTo.trim());
    setTestSending(false);
    setTestStatus(res.ok ? 'Test email sent.' : `Failed: ${res.error}`);
  };

  const saveBrandName = async () => {
    setBrandSaving(true);
    setBrandStatus('');
    const branding = await window.chBridge.settings.setBrandingName(brandName.trim());
    setBrandSaving(false);
    setBrandStatus('Saved.');
    onBrandingChange?.(branding);
  };

  const uploadLogo = async () => {
    setBrandStatus('');
    const res = await window.chBridge.settings.pickBrandingLogo();
    if (res.canceled) return;
    if (res.error) {
      setBrandStatus(`Couldn't use that image: ${res.error}`);
      return;
    }
    setLogoDataUrl(res.branding.logoDataUrl);
    onBrandingChange?.(res.branding);
  };

  const removeLogo = async () => {
    const branding = await window.chBridge.settings.clearBrandingLogo();
    setLogoDataUrl('');
    onBrandingChange?.(branding);
  };

  const save = async () => {
    setSaving(true);
    setStatus('');
    const res = await window.chBridge.settings.setApiKey(key.trim());
    setSaving(false);
    if (res.hasKey) {
      setStatus('Saved.');
      setTimeout(() => onClose(true), 400);
    } else {
      setStatus('Key cleared.');
    }
  };

  const savePlaces = async () => {
    setPlacesSaving(true);
    setPlacesStatus('');
    const res = await window.chBridge.settings.setPlacesApiKey(placesKey.trim());
    setPlacesSaving(false);
    setPlacesStatus(res.hasKey ? 'Saved.' : 'Key cleared.');
  };

  return (
    <ModalPortal>
    <div className="modal-backdrop">
      <div className="modal modal-wide">
        <h2>Settings</h2>

        <h2 className="modal-subheading">Your branding</h2>
        <p className="modal-copy">
          Add your company's name and logo — they'll replace the default branding in the app header.
        </p>

        <div className="branding-row">
          <div className="branding-preview">
            {logoDataUrl ? (
              <img src={logoDataUrl} alt="Your logo" className="branding-preview-img" />
            ) : (
              <span className="branding-preview-empty">No logo</span>
            )}
          </div>
          <div className="branding-controls">
            <button className="btn btn-ghost btn-small" onClick={uploadLogo}>
              {logoDataUrl ? 'Change logo' : 'Upload logo'}
            </button>
            {logoDataUrl && (
              <button className="btn btn-ghost btn-small" onClick={removeLogo}>Remove</button>
            )}
          </div>
        </div>

        <div className="field" style={{ marginTop: '0.75rem' }}>
          <label>Company name</label>
          <input
            type="text"
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            placeholder="e.g. Acme Ltd"
          />
        </div>

        {brandStatus && <div className="modal-status">{brandStatus}</div>}

        <div className="modal-actions">
          <button className="btn btn-primary" onClick={saveBrandName} disabled={brandSaving}>
            {brandSaving ? 'Saving…' : 'Save company name'}
          </button>
        </div>

        <hr className="modal-divider" />

        <h2 className="modal-subheading">Companies House API key</h2>
        <p className="modal-copy">
          This app talks directly to the official Companies House public data API. You need a free
          API key to use it.
        </p>
        <ol className="modal-steps">
          <li>Register a developer account and application at the link below.</li>
          <li>Copy the REST API key it generates.</li>
          <li>Paste it here — it's stored locally on this machine only, encrypted where the OS supports it.</li>
        </ol>
        <a
          className="link"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            window.open(CH_API_KEY_SIGNUP_URL, '_blank');
          }}
        >
          {CH_API_KEY_SIGNUP_URL}
        </a>

        <div className="field" style={{ marginTop: '1rem' }}>
          <label>Companies House API key</label>
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="Paste your API key"
            autoFocus
          />
        </div>

        {status && <div className="modal-status">{status}</div>}

        <div className="modal-actions">
          <button className="btn btn-primary" onClick={save} disabled={saving || !key.trim()}>
            {saving ? 'Saving…' : 'Save key'}
          </button>
        </div>

        <hr className="modal-divider" />

        <h2 className="modal-subheading">Phone &amp; email lookup (optional)</h2>
        <p className="modal-copy">
          Best-effort: looks up each company's Google Business listing via the Google Places API to
          get a structured phone number and website, then scrapes that website's contact page for an
          email address (Places has no email field). Not authoritative — some companies have no
          listing or website, and name matches can occasionally be wrong.
        </p>
        <p className="modal-copy">
          Free tier is <strong>1,000 lookups/month</strong>, then roughly 2¢ each beyond that.
          Unlike the Companies House key, this requires a <strong>billing account</strong> attached
          to the Google Cloud project — you won't be charged within the free allowance, but Google
          requires a card on file to enable the API at all. Results are cached locally once found,
          so the same company won't be re-looked-up.
        </p>
        <ol className="modal-steps">
          <li>
            In{' '}
            <a className="link" href="#" onClick={(e) => { e.preventDefault(); window.open(PLACES_BILLING_URL, '_blank'); }}>
              Google Cloud Billing
            </a>{' '}
            attach a billing account to your project (required even for free-tier usage).
          </li>
          <li>
            In{' '}
            <a className="link" href="#" onClick={(e) => { e.preventDefault(); window.open(PLACES_CONSOLE_URL, '_blank'); }}>
              Google Maps Platform APIs
            </a>{' '}
            enable <strong>"Places API (New)"</strong>, then create an API key under Credentials
            (restrict it to Places API (New) for safety).
          </li>
          <li>Paste the key below.</li>
        </ol>

        <div className="field">
          <label>Google Places API key</label>
          <input
            type="password"
            value={placesKey}
            onChange={(e) => setPlacesKey(e.target.value)}
            placeholder="Paste your API key"
          />
        </div>

        {placesStatus && <div className="modal-status">{placesStatus}</div>}

        <div className="modal-actions">
          <button
            className="btn btn-primary"
            onClick={savePlaces}
            disabled={placesSaving || !placesKey.trim()}
          >
            {placesSaving ? 'Saving…' : 'Save Places API key'}
          </button>
        </div>

        <hr className="modal-divider" />

        <h2 className="modal-subheading">Email sending (SMTP)</h2>
        <p className="modal-copy">
          Used by the Email Campaign Hub to send follow-up emails and — via the IMAP fields below —
          check that same mailbox for replies. Enter the details for the mailbox you want campaigns
          to send from — most providers (Gmail, Outlook, Google Workspace, your own mail server)
          publish these under "SMTP/IMAP settings" or "app passwords".
        </p>

        <div className="field-grid">
          <div className="field">
            <label>SMTP host</label>
            <input type="text" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.gmail.com" />
          </div>
          <div className="field">
            <label>Port</label>
            <input type="number" value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)} placeholder="587" />
          </div>
          <div className="field">
            <label>Username</label>
            <input type="text" value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} placeholder="you@example.com" />
          </div>
          <div className="field">
            <label>Password {smtpHasPassword && '(saved — leave blank to keep it)'}</label>
            <input type="password" value={smtpPassword} onChange={(e) => setSmtpPassword(e.target.value)} placeholder={smtpHasPassword ? '••••••••' : ''} />
          </div>
          <div className="field">
            <label>From name</label>
            <input type="text" value={smtpFromName} onChange={(e) => setSmtpFromName(e.target.value)} placeholder="Your Company" />
          </div>
          <div className="field">
            <label>From email</label>
            <input type="email" value={smtpFromEmail} onChange={(e) => setSmtpFromEmail(e.target.value)} placeholder="you@example.com" />
          </div>
          <div className="field">
            <label>IMAP host (for detecting replies)</label>
            <input type="text" value={smtpImapHost} onChange={(e) => setSmtpImapHost(e.target.value)} placeholder="imap.gmail.com" />
          </div>
          <div className="field">
            <label>IMAP port</label>
            <input type="number" value={smtpImapPort} onChange={(e) => setSmtpImapPort(e.target.value)} placeholder="993" />
          </div>
        </div>

        {smtpStatus && <div className="modal-status">{smtpStatus}</div>}

        <div className="modal-actions">
          <button className="btn btn-primary" onClick={saveSmtp} disabled={smtpSaving || !smtpHost.trim()}>
            {smtpSaving ? 'Saving…' : 'Save SMTP settings'}
          </button>
        </div>

        <div className="field" style={{ marginTop: '0.75rem' }}>
          <label>Send a test email to</label>
          <input type="email" value={testEmailTo} onChange={(e) => setTestEmailTo(e.target.value)} placeholder="you@example.com" />
        </div>
        {testStatus && <div className="modal-status">{testStatus}</div>}
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={sendTestEmail} disabled={testSending || !testEmailTo.trim()}>
            {testSending ? 'Sending…' : 'Send test email'}
          </button>
        </div>

        <div className="modal-actions" style={{ marginTop: '0.5rem' }}>
          <button className="btn btn-ghost" onClick={() => onClose(true)}>Close</button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
