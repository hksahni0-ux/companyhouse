import React, { useState } from 'react';
import ModalPortal from './ModalPortal.jsx';

export default function AccountModal({ status, onClose, onChanged }) {
  const [mode, setMode] = useState('choice'); // 'choice' | 'email-request' | 'email-verify'
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  // Which signed-in action is running, so only that button shows its
  // in-progress label (both are still disabled while either runs).
  const [pendingAction, setPendingAction] = useState(null); // 'sync' | 'signout' | null
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const loginWithGoogle = async () => {
    setLoading(true);
    setError('');
    const result = await window.chBridge.auth.loginWithGoogle();
    setLoading(false);
    if (result.ok) {
      onChanged({ loggedIn: true, user: result.user });
      onClose();
    } else {
      setError(result.error || 'Google sign-in failed.');
    }
  };

  const requestCode = async () => {
    if (!email.trim()) return;
    setLoading(true);
    setError('');
    const result = await window.chBridge.auth.requestEmailCode(email.trim());
    setLoading(false);
    if (result.ok) {
      setMode('email-verify');
      setInfo(
        result.sent
          ? 'Check your email for the code.'
          : "We couldn't confirm the email was delivered — if it doesn't arrive shortly, contact support."
      );
    } else {
      setError(result.error || 'Could not send a code.');
    }
  };

  const verifyCode = async () => {
    if (!code.trim()) return;
    setLoading(true);
    setError('');
    const result = await window.chBridge.auth.submitEmailCode(email.trim(), code.trim());
    setLoading(false);
    if (result.ok) {
      onChanged({ loggedIn: true, user: result.user });
      onClose();
    } else {
      setError(result.error || 'Invalid code.');
    }
  };

  const signOut = async () => {
    setLoading(true);
    setPendingAction('signout');
    await window.chBridge.auth.logout();
    setLoading(false);
    setPendingAction(null);
    onChanged({ loggedIn: false, user: null });
    onClose();
  };

  const syncNow = async () => {
    setLoading(true);
    setPendingAction('sync');
    setError('');
    setInfo('');
    const result = await window.chBridge.sync.now();
    setLoading(false);
    setPendingAction(null);
    if (result.ok) {
      setInfo(`Synced — ${result.pushed} sent, ${result.pulled} received.`);
    } else {
      setError(result.error || 'Sync failed.');
    }
  };

  if (status.loggedIn) {
    return (
      <ModalPortal>
        <div className="modal-backdrop">
          <div className="modal">
            <h2>Your account</h2>
            <p className="modal-copy">
              Signed in as <strong>{status.user?.email}</strong>
            </p>
            {info && <div className="modal-status">{info}</div>}
            {error && <div className="modal-status">{error}</div>}
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={onClose}>Close</button>
              <button className="btn btn-ghost" onClick={syncNow} disabled={loading}>
                {pendingAction === 'sync' ? 'Syncing…' : 'Sync now'}
              </button>
              <button className="btn btn-primary" onClick={signOut} disabled={loading}>
                {pendingAction === 'signout' ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          </div>
        </div>
      </ModalPortal>
    );
  }

  return (
    <ModalPortal>
      <div className="modal-backdrop">
        <div className="modal">
          <h2>Sign in</h2>
          <p className="modal-copy">
            Optional — sign in to sync campaigns across your devices and manage your license from the web portal. The app works fully without it.
          </p>

          {mode === 'choice' && (
            <>
              <div className="modal-actions" style={{ justifyContent: 'flex-start' }}>
                <button className="btn btn-primary" onClick={loginWithGoogle} disabled={loading}>
                  {loading ? 'Opening browser…' : 'Sign in with Google'}
                </button>
              </div>
              <p className="modal-copy" style={{ marginTop: '0.75rem' }}>
                <button className="link" onClick={() => setMode('email-request')}>
                  Or sign in with an email code →
                </button>
              </p>
            </>
          )}

          {mode === 'email-request' && (
            <div className="field" style={{ marginTop: '0.5rem' }}>
              <label>Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoFocus />
              <div className="modal-actions">
                <button className="btn btn-ghost" onClick={() => setMode('choice')} disabled={loading}>Back</button>
                <button className="btn btn-primary" onClick={requestCode} disabled={loading || !email.trim()}>
                  {loading ? 'Sending…' : 'Send code'}
                </button>
              </div>
            </div>
          )}

          {mode === 'email-verify' && (
            <div className="field" style={{ marginTop: '0.5rem' }}>
              <label>6-digit code sent to {email}</label>
              <input type="text" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" autoFocus />
              {info && <div className="modal-status">{info}</div>}
              <div className="modal-actions">
                <button className="btn btn-ghost" onClick={() => setMode('email-request')} disabled={loading}>Back</button>
                <button className="btn btn-primary" onClick={verifyCode} disabled={loading || !code.trim()}>
                  {loading ? 'Verifying…' : 'Verify'}
                </button>
              </div>
            </div>
          )}

          {error && <div className="modal-status">{error}</div>}

          <div className="modal-actions" style={{ marginTop: '0.5rem' }}>
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
