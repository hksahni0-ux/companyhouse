import React, { useState } from 'react';
import { LICENSE_PAYMENT_URL, SUPPORT_MAILTO } from '../lib/constants.js';

export default function LicenseGate({ onActivated }) {
  const [key, setKey] = useState('');
  const [activating, setActivating] = useState(false);
  const [error, setError] = useState('');

  const activate = async () => {
    setActivating(true);
    setError('');
    const result = await window.chBridge.settings.setLicenseKey(key);
    setActivating(false);
    if (result.valid) {
      onActivated();
    } else {
      setError(result.error || 'Invalid license key.');
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h2 className="modal-subheading">Activate CompanyLens UK</h2>
        <p className="modal-copy">
          Paste the license key you received after your payment was confirmed. It's valid for a set
          period — you'll need a new one each time you pay for the next period.
        </p>
        <div className="field" style={{ marginTop: '0.75rem' }}>
          <textarea
            rows={4}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="Paste license key here"
          />
        </div>
        {error && <div className="modal-status">{error}</div>}
        <div className="modal-actions license-gate-actions">
          <button className="link" onClick={() => window.open(LICENSE_PAYMENT_URL, '_blank')}>
            Don't have a key yet? Get started →
          </button>
          <button className="btn btn-primary" onClick={activate} disabled={activating || !key.trim()}>
            {activating ? 'Activating…' : 'Activate'}
          </button>
        </div>
        <p className="license-gate-support">
          Having trouble?{' '}
          <button className="link" onClick={() => window.open(SUPPORT_MAILTO, '_blank')}>
            Contact support
          </button>
        </p>
      </div>
    </div>
  );
}
