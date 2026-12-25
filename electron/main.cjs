const { app, BrowserWindow, ipcMain, safeStorage, shell, dialog, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const chApi = require('./chApiClient.cjs');
const { findContactForCompany } = require('./companyEnrichment.cjs');
const campaignStore = require('./campaignStore.cjs');
const emailSender = require('./emailSender.cjs');
const replyChecker = require('./replyChecker.cjs');
const { startScheduler } = require('./campaignScheduler.cjs');
const { verifyLicenseKey } = require('./license.cjs');
const { writeJsonAtomic } = require('./atomicWrite.cjs');
const { loginWithGoogle } = require('./oauth.cjs');
const { runSync } = require('./sync.cjs');
const { autoUpdater } = require('electron-updater');

const SCHEDULER_INTERVAL_MS = 5 * 60 * 1000;
let schedulerHandle = null;

const isDev = process.env.NODE_ENV === 'development';
const CONFIG_PATH = path.join(app.getPath('userData'), 'config.json');
const CONTACT_CACHE_PATH = path.join(app.getPath('userData'), 'contact-cache.json');
const CAMPAIGNS_PATH = path.join(app.getPath('userData'), 'campaigns.json');
const ATTACHMENTS_DIR = path.join(app.getPath('userData'), 'attachments');

function genAttachmentId() {
  return `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(CONFIG_PATH);
    return JSON.parse(raw.toString());
  } catch {
    return {};
  }
}

function saveConfig(config) {
  writeJsonAtomic(CONFIG_PATH, config);
}

function getApiKey() {
  const config = loadConfig();
  if (!config.apiKey) return '';
  if (config.encrypted && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(config.apiKey, 'base64'));
    } catch {
      return '';
    }
  }
  return config.apiKey;
}

function setApiKey(key) {
  const config = loadConfig();
  if (safeStorage.isEncryptionAvailable()) {
    config.apiKey = safeStorage.encryptString(key).toString('base64');
    config.encrypted = true;
  } else {
    config.apiKey = key;
    config.encrypted = false;
  }
  saveConfig(config);
}

function getPlacesApiKey() {
  const config = loadConfig();
  if (!config.placesApiKey) return '';
  if (config.placesEncrypted && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(config.placesApiKey, 'base64'));
    } catch {
      return '';
    }
  }
  return config.placesApiKey;
}

function setPlacesApiKey(apiKey) {
  const config = loadConfig();
  if (safeStorage.isEncryptionAvailable()) {
    config.placesApiKey = safeStorage.encryptString(apiKey || '').toString('base64');
    config.placesEncrypted = true;
  } else {
    config.placesApiKey = apiKey || '';
    config.placesEncrypted = false;
  }
  saveConfig(config);
}

function getSmtpConfig() {
  const config = loadConfig();
  const smtp = config.smtp || {};
  let password = '';
  if (smtp.password) {
    if (smtp.encrypted && safeStorage.isEncryptionAvailable()) {
      try {
        password = safeStorage.decryptString(Buffer.from(smtp.password, 'base64'));
      } catch {
        password = '';
      }
    } else {
      password = smtp.password;
    }
  }
  return {
    host: smtp.host || '',
    port: smtp.port || '',
    user: smtp.user || '',
    fromName: smtp.fromName || '',
    fromEmail: smtp.fromEmail || '',
    imapHost: smtp.imapHost || '',
    imapPort: smtp.imapPort || '',
    password,
  };
}

// Returns the same shape as getSmtpConfig() minus the password, so the
// renderer never receives the decrypted secret back (mirrors getApiKeyStatus).
function getSmtpStatus() {
  const { password, ...rest } = getSmtpConfig();
  return { ...rest, hasPassword: Boolean(password) };
}

function setSmtpConfig({ host, port, user, password, fromName, fromEmail, imapHost, imapPort }) {
  const config = loadConfig();
  const smtp = {
    host: host || '', port: port || '', user: user || '',
    fromName: fromName || '', fromEmail: fromEmail || '',
    imapHost: imapHost || '', imapPort: imapPort || '',
  };
  if (password) {
    if (safeStorage.isEncryptionAvailable()) {
      smtp.password = safeStorage.encryptString(password).toString('base64');
      smtp.encrypted = true;
    } else {
      smtp.password = password;
      smtp.encrypted = false;
    }
  } else if (config.smtp) {
    // No new password supplied — keep whatever was already stored.
    smtp.password = config.smtp.password;
    smtp.encrypted = config.smtp.encrypted;
  }
  config.smtp = smtp;
  saveConfig(config);
  return getSmtpStatus();
}

const MAX_LOGO_DIMENSION = 240;

function getBranding() {
  const config = loadConfig();
  return {
    name: config.brandingName || '',
    logoDataUrl: config.brandingLogoDataUrl || '',
  };
}

function setBrandingName(name) {
  const config = loadConfig();
  config.brandingName = name || '';
  saveConfig(config);
  return getBranding();
}

function pickBrandingLogo(win) {
  return dialog
    .showOpenDialog(win, {
      title: 'Choose a logo image',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }],
    })
    .then(({ canceled, filePaths }) => {
      if (canceled || filePaths.length === 0) return { canceled: true };
      const image = nativeImage.createFromPath(filePaths[0]);
      const { width, height } = image.getSize();
      if (!width || !height) throw new Error('Could not read that image file.');
      const scale = Math.min(1, MAX_LOGO_DIMENSION / Math.max(width, height));
      const resized = scale < 1
        ? image.resize({ width: Math.round(width * scale), height: Math.round(height * scale) })
        : image;
      const dataUrl = `data:image/png;base64,${resized.toPNG().toString('base64')}`;
      const config = loadConfig();
      config.brandingLogoDataUrl = dataUrl;
      saveConfig(config);
      return { canceled: false, branding: getBranding() };
    });
}

function clearBrandingLogo() {
  const config = loadConfig();
  delete config.brandingLogoDataUrl;
  saveConfig(config);
  return getBranding();
}

// Keys are minted by the seller (scripts/generate-license-key.cjs, or the
// Worker's admin approval flow — see server/worker.js) after manually
// confirming a bank transfer, each with a ~35-day expiry baked in. Verifying
// one is entirely local — no server round-trip needed at app launch.
// The expiry check in verifyLicenseKey() trusts the system clock, which a
// customer could wind backward to dodge it. We can't prove the real time
// without a server, but we can at least remember the latest time we've ever
// legitimately seen — if the clock now reads earlier than that (past a small
// tolerance for NTP/DST drift), something's been rolled back.
const CLOCK_ROLLBACK_TOLERANCE_MS = 5 * 60 * 1000;

function getLicenseStatus() {
  const config = loadConfig();
  const now = Date.now();

  if (config.lastSeenAt && now < config.lastSeenAt - CLOCK_ROLLBACK_TOLERANCE_MS) {
    return { valid: false, error: 'Your system clock appears to have moved backward. Please correct your system clock and try again.' };
  }
  config.lastSeenAt = Math.max(now, config.lastSeenAt || 0);
  saveConfig(config);

  if (!config.licenseKey) return { valid: false };
  const result = verifyLicenseKey(config.licenseKey);
  return { valid: result.valid, customer: result.payload?.customer, error: result.error, expiresAt: result.payload?.exp };
}

// Every install gets a stable random ID the first time it needs one — used
// only to let the Worker count distinct machines against a key's device
// limit (see handleActivate in server/worker.js), never sent anywhere else.
function getOrCreateDeviceId() {
  const config = loadConfig();
  if (config.deviceId) return config.deviceId;
  const deviceId = crypto.randomUUID();
  config.deviceId = deviceId;
  saveConfig(config);
  return deviceId;
}

const LICENSE_WORKER_BASE = 'https://companylens-licensing.hksahni0.workers.dev';

// Signature/expiry verification is fully offline (see license.cjs) — this is
// the one online touchpoint, hit once when a key is first entered on a
// machine, so a per-key device limit can actually be enforced (nothing else
// in the app ever phones home). If the key has no device limit baked in
// (older/CLI-issued keys), the Worker allows it unconditionally.
async function setLicenseKey(key) {
  const result = verifyLicenseKey(key);
  if (!result.valid) return { valid: false, error: result.error };

  const deviceId = getOrCreateDeviceId();
  let activation;
  try {
    const res = await fetch(`${LICENSE_WORKER_BASE}/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ licenseKey: key, deviceId }),
    });
    activation = await res.json();
  } catch {
    return { valid: false, error: 'Could not reach the activation server. Check your internet connection and try again.' };
  }
  if (!activation?.ok) {
    return { valid: false, error: activation?.error || 'Activation failed.' };
  }

  const config = loadConfig();
  config.licenseKey = key;
  saveConfig(config);
  return { valid: true, customer: result.payload?.customer };
}

// --- accounts (optional — the app works fully without ever logging in) ---
// Same safeStorage encrypt/plaintext-fallback pattern as getApiKey/setApiKey.

function getAuthTokens() {
  const config = loadConfig();
  if (!config.authTokens) return null;
  try {
    const payload = config.authEncrypted && safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(Buffer.from(config.authTokens, 'base64'))
      : config.authTokens;
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

function setAuthTokens(tokens, user, orgId) {
  const config = loadConfig();
  if (!tokens) {
    delete config.authTokens;
    delete config.authEncrypted;
    delete config.authUser;
    delete config.authOrgId;
    delete config.syncState;
  } else {
    const payload = JSON.stringify({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
    if (safeStorage.isEncryptionAvailable()) {
      config.authTokens = safeStorage.encryptString(payload).toString('base64');
      config.authEncrypted = true;
    } else {
      config.authTokens = payload;
      config.authEncrypted = false;
    }
    config.authUser = user || config.authUser || null;
    if (orgId) config.authOrgId = orgId;
  }
  saveConfig(config);
}

function getAuthOrgId() {
  return loadConfig().authOrgId || null;
}

function getSyncState() {
  const config = loadConfig();
  return config.syncState || { lastSyncedAt: 0, lastSyncedRev: 0 };
}

function setSyncState(patch) {
  const config = loadConfig();
  config.syncState = { ...(config.syncState || {}), ...patch };
  saveConfig(config);
}

function getAuthStatus() {
  const config = loadConfig();
  const tokens = getAuthTokens();
  return { loggedIn: Boolean(tokens), user: tokens ? config.authUser || null : null };
}

async function loginWithGoogleAccount() {
  try {
    const result = await loginWithGoogle(LICENSE_WORKER_BASE);
    setAuthTokens(result, result.user, result.orgId);
    return { ok: true, user: result.user };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function requestEmailLoginCode(email) {
  try {
    const res = await fetch(`${LICENSE_WORKER_BASE}/auth/email/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Could not reach the server. Check your internet connection.' };
  }
}

async function submitEmailLoginCode(email, code) {
  try {
    const res = await fetch(`${LICENSE_WORKER_BASE}/auth/email/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code, surface: 'desktop' }),
    });
    const data = await res.json();
    if (data.ok) setAuthTokens(data, data.user, data.orgId);
    return data;
  } catch {
    return { ok: false, error: 'Could not reach the server. Check your internet connection.' };
  }
}

async function logoutAccount() {
  const tokens = getAuthTokens();
  if (tokens?.refreshToken) {
    try {
      await fetch(`${LICENSE_WORKER_BASE}/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });
    } catch {
      // best-effort server-side revoke — clearing the local tokens below is
      // what actually matters for this device.
    }
  }
  setAuthTokens(null);
  return { ok: true };
}

// No-ops (returns { ok: false, error: 'Not signed in.' }) when logged out —
// safe to call unconditionally from the scheduler tick and a manual button.
function syncNow() {
  return runSync({
    getAuthTokens,
    setAuthTokens,
    getAuthOrgId,
    getSyncState,
    setSyncState,
    withCampaignStore,
    saveStore: campaignStore.saveStore,
    storePath: CAMPAIGNS_PATH,
    getOrCreateDeviceId,
  });
}

// Tracks the last app version the user has clicked through the tour for, so
// App.jsx can decide between the full first-run walkthrough (no version
// recorded yet) and a shorter "what's new" tour (recorded version is older
// than the running one).
function getOnboardingState() {
  const config = loadConfig();
  return { seenVersion: config.onboardingSeenVersion || '', appVersion: app.getVersion() };
}

function setOnboardingSeen(version) {
  const config = loadConfig();
  config.onboardingSeenVersion = version;
  saveConfig(config);
  return getOnboardingState();
}

function loadContactCache() {
  try {
    return JSON.parse(fs.readFileSync(CONTACT_CACHE_PATH).toString());
  } catch {
    return {};
  }
}

function saveContactCache(cache) {
  writeJsonAtomic(CONTACT_CACHE_PATH, cache);
}

let mainWindow = null;

function sendUpdaterStatus(status, extra = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:status', { status, ...extra });
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 980,
    minHeight: 600,
    title: 'CompanyLens UK',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setMenuBarVisibility(false);
  mainWindow = win;
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  if (isDev) {
    win.loadURL('http://localhost:5173');
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  if (!isDev) {
    // The user decides whether to update, not us — checking is automatic
    // but downloading only happens after they click "Update now" in the
    // in-app banner (updater:download below triggers downloadUpdate()).
    autoUpdater.autoDownload = false;
    autoUpdater.on('update-available', (info) => sendUpdaterStatus('available', { version: info.version }));
    autoUpdater.on('download-progress', (progress) => sendUpdaterStatus('downloading', { percent: Math.round(progress.percent) }));
    autoUpdater.on('update-downloaded', (info) => sendUpdaterStatus('downloaded', { version: info.version }));
    autoUpdater.on('error', (err) => console.error('Auto-update error:', err));
    autoUpdater.checkForUpdates().catch((err) => console.error('Update check failed:', err));
  }
  schedulerHandle = startScheduler({
    intervalMs: SCHEDULER_INTERVAL_MS,
    withCampaignStore,
    saveStore: campaignStore.saveStore,
    storePath: CAMPAIGNS_PATH,
    getSmtpConfig,
    onSync: syncNow,
    onError: (err) => console.error('Campaign scheduler tick failed:', err),
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (schedulerHandle) clearInterval(schedulerHandle);
});

// --- IPC: license ---
ipcMain.handle('settings:getLicenseStatus', () => getLicenseStatus());
ipcMain.handle('settings:setLicenseKey', (_event, key) => setLicenseKey((key || '').trim()));

// --- IPC: accounts (optional login layer — Google or email code) ---
ipcMain.handle('auth:getStatus', () => getAuthStatus());
ipcMain.handle('auth:loginWithGoogle', () => loginWithGoogleAccount());
ipcMain.handle('auth:requestEmailCode', (_event, email) => requestEmailLoginCode((email || '').trim()));
ipcMain.handle('auth:submitEmailCode', (_event, email, code) => submitEmailLoginCode((email || '').trim(), (code || '').trim()));
ipcMain.handle('auth:logout', () => logoutAccount());
ipcMain.handle('sync:now', () => syncNow());

// --- IPC: onboarding / feature tour ---
ipcMain.handle('settings:getOnboardingState', () => getOnboardingState());
ipcMain.handle('settings:setOnboardingSeen', (_event, version) => setOnboardingSeen(version));

// --- IPC: auto-updater ---
ipcMain.handle('updater:download', () => autoUpdater.downloadUpdate());
ipcMain.handle('updater:quitAndInstall', () => autoUpdater.quitAndInstall());

// --- IPC: settings ---
ipcMain.handle('settings:getApiKeyStatus', () => ({ hasKey: Boolean(getApiKey()) }));
ipcMain.handle('settings:setApiKey', (_event, key) => {
  setApiKey(key || '');
  return { hasKey: Boolean(getApiKey()) };
});

ipcMain.handle('settings:getPlacesStatus', () => ({ hasKey: Boolean(getPlacesApiKey()) }));
ipcMain.handle('settings:setPlacesApiKey', (_event, apiKey) => {
  setPlacesApiKey(apiKey || '');
  return { hasKey: Boolean(getPlacesApiKey()) };
});

ipcMain.handle('settings:getSmtpConfig', () => getSmtpStatus());
ipcMain.handle('settings:setSmtpConfig', (_event, config) => setSmtpConfig(config || {}));
ipcMain.handle('settings:sendTestEmail', async (_event, toAddress) => {
  try {
    const smtpConfig = getSmtpConfig();
    await emailSender.sendMail(smtpConfig, {
      to: toAddress,
      subject: 'CompanyLens UK — test email',
      html: 'This is a test email from your CompanyLens UK email settings.',
      fromName: smtpConfig.fromName,
      fromEmail: smtpConfig.fromEmail,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

// --- IPC: white-label branding ---
ipcMain.handle('settings:getBranding', () => getBranding());
ipcMain.handle('settings:setBrandingName', (_event, name) => setBrandingName(name));
ipcMain.handle('settings:pickBrandingLogo', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  try {
    return await pickBrandingLogo(win);
  } catch (err) {
    return { canceled: false, error: err.message || String(err) };
  }
});
ipcMain.handle('settings:clearBrandingLogo', () => clearBrandingLogo());

// --- IPC: Companies House data ---
function withKey(fn) {
  return async (_event, ...args) => {
    const apiKey = getApiKey();
    try {
      const data = await fn(apiKey, ...args);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  };
}

ipcMain.handle('ch:advancedSearch', withKey((apiKey, params) => chApi.advancedSearch(apiKey, params)));
ipcMain.handle('ch:getCompanyProfile', withKey((apiKey, companyNumber) => chApi.getCompanyProfile(apiKey, companyNumber)));
ipcMain.handle('ch:getOfficers', withKey((apiKey, companyNumber, opts) => chApi.getOfficers(apiKey, companyNumber, opts)));
ipcMain.handle('ch:getFilingHistory', withKey((apiKey, companyNumber, opts) => chApi.getFilingHistory(apiKey, companyNumber, opts)));
ipcMain.handle('ch:getPSC', withKey((apiKey, companyNumber, opts) => chApi.getPersonsWithSignificantControl(apiKey, companyNumber, opts)));
ipcMain.handle('ch:getCharges', withKey((apiKey, companyNumber) => chApi.getCharges(apiKey, companyNumber)));

// --- IPC: contact enrichment (Google Places API phone + site-scraped email) ---
// All reads/writes of contact-cache.json go through this queue so concurrent
// bulk reveals (Promise.all over several rows) can't clobber each other's
// read-modify-write of the same file.
let contactCacheQueue = Promise.resolve();
function withContactCache(fn) {
  const result = contactCacheQueue.then(() => fn(loadContactCache()));
  contactCacheQueue = result.catch(() => {});
  return result;
}

// The network lookup (Places API + site scrape) runs OUTSIDE withContactCache
// so a bulk reveal of many rows fires those requests concurrently — only the
// cache file's read-modify-write is serialized, not the slow part.
ipcMain.handle('enrich:getContact', async (_event, { companyNumber, companyName, locality }) => {
  const cached = await withContactCache((cache) => cache[companyNumber] || null);
  if (cached) return { ok: true, data: { ...cached, cached: true } };

  const apiKey = getPlacesApiKey();
  if (!apiKey) {
    return { ok: false, error: 'Google Places API key not configured. Add it in Settings.' };
  }

  try {
    const result = await findContactForCompany({ apiKey, companyName, locality });
    await withContactCache((cache) => {
      cache[companyNumber] = result;
      saveContactCache(cache);
    });
    return { ok: true, data: { ...result, cached: false } };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

// Marks a field as having been shown to the user, persisted independently of
// the underlying data so revealing email never implies phone was revealed too.
ipcMain.handle('enrich:markRevealed', (_event, companyNumber, field) =>
  withContactCache((cache) => {
    if (!cache[companyNumber]) return { ok: false };
    if (field === 'email') cache[companyNumber].revealedEmail = true;
    if (field === 'phone') cache[companyNumber].revealedPhone = true;
    saveContactCache(cache);
    return { ok: true };
  })
);

// Bulk lookup used to re-hydrate the UI's reveal state for a page of results
// (on a fresh search, on pagination, and on app startup).
ipcMain.handle('enrich:getRevealed', (_event, companyNumbers) =>
  withContactCache((cache) => {
    const result = {};
    for (const num of companyNumbers) {
      const entry = cache[num];
      if (entry && (entry.revealedEmail || entry.revealedPhone)) result[num] = entry;
    }
    return result;
  })
);

// --- IPC: email campaigns ---
// Same queue-per-store pattern as withContactCache: serializes concurrent
// writes to campaigns.json (UI edits and, from Phase 4 on, scheduled sends).
let campaignQueue = Promise.resolve();
function withCampaignStore(fn) {
  const result = campaignQueue.then(() => fn(campaignStore.loadStore(CAMPAIGNS_PATH)));
  campaignQueue = result.catch(() => {});
  return result;
}

const MAX_CAMPAIGNS = 10;
const MAX_TOTAL_CAMPAIGN_CONTACTS = 100000;

// Truncates `contacts` to whatever still fits under the global cap and
// merges the overflow into the existing {added, skipped} shape so callers
// don't need a separate error path — the UI just sees a bigger skipped count
// plus a `limitReached` flag explaining why.
function addContactsWithLimit(store, campaignId, contacts) {
  const remaining = MAX_TOTAL_CAMPAIGN_CONTACTS - campaignStore.totalContactCount(store);
  const capped = remaining > 0 ? contacts.slice(0, remaining) : [];
  const result = campaignStore.addContactsToCampaign(store, campaignId, capped);
  const overLimitCount = contacts.length - capped.length;
  return { ...result, skipped: result.skipped + overLimitCount, limitReached: overLimitCount > 0 };
}

function toArray(obj) {
  return Object.values(obj);
}

ipcMain.handle('templates:list', () => withCampaignStore((store) => toArray(store.templates)));
ipcMain.handle('templates:create', (_event, tpl) =>
  withCampaignStore((store) => {
    const created = campaignStore.createTemplate(store, tpl);
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return created;
  })
);
ipcMain.handle('templates:update', (_event, id, patch) =>
  withCampaignStore((store) => {
    const before = store.templates[id];
    const droppedAttachments = patch.attachments && before
      ? (before.attachments || []).filter((old) => !patch.attachments.some((a) => a.id === old.id))
      : [];
    const updated = campaignStore.updateTemplate(store, id, patch);
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    for (const a of droppedAttachments) {
      fs.rm(path.dirname(a.path), { recursive: true, force: true }, () => {});
    }
    return updated;
  })
);
ipcMain.handle('templates:remove', (_event, id) =>
  withCampaignStore((store) => {
    const removed = campaignStore.deleteTemplate(store, id);
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return { ok: removed };
  })
);

ipcMain.handle('campaigns:list', () => withCampaignStore((store) => toArray(store.campaigns)));
ipcMain.handle('campaigns:get', (_event, id) => withCampaignStore((store) => store.campaigns[id] || null));
ipcMain.handle('campaigns:create', (_event, campaign) =>
  withCampaignStore((store) => {
    if (Object.keys(store.campaigns).length >= MAX_CAMPAIGNS) {
      return { error: `Campaign limit reached (${MAX_CAMPAIGNS} max). Delete an existing campaign to create a new one.` };
    }
    const created = campaignStore.createCampaign(store, campaign);
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return created;
  })
);
ipcMain.handle('campaigns:update', (_event, id, patch) =>
  withCampaignStore((store) => {
    const updated = campaignStore.updateCampaign(store, id, patch);
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return updated;
  })
);
ipcMain.handle('campaigns:remove', (_event, id) =>
  withCampaignStore((store) => {
    const removed = campaignStore.deleteCampaign(store, id);
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return { ok: removed };
  })
);
ipcMain.handle('campaigns:updateSteps', (_event, id, steps) =>
  withCampaignStore((store) => {
    const updated = campaignStore.updateSteps(store, id, steps);
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return updated;
  })
);
ipcMain.handle('campaigns:addContacts', (_event, id, contacts) =>
  withCampaignStore((store) => {
    const result = addContactsWithLimit(store, id, contacts);
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return result;
  })
);
ipcMain.handle('campaigns:importCsv', (_event, id, contacts) =>
  withCampaignStore((store) => {
    const result = addContactsWithLimit(store, id, contacts.map((c) => ({ ...c, source: 'csv' })));
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return result;
  })
);
ipcMain.handle('campaigns:removeContact', (_event, id, contactId) =>
  withCampaignStore((store) => {
    const removed = campaignStore.removeContact(store, id, contactId);
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return { ok: removed };
  })
);
ipcMain.handle('campaigns:setContactStatus', (_event, id, contactId, status) =>
  withCampaignStore((store) => {
    const updated = campaignStore.setContactStatus(store, id, contactId, status);
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return updated;
  })
);
// Manual trigger so the user doesn't have to wait up to 5 minutes for the
// scheduler's next tick, same rationale as "Send test email".
ipcMain.handle('campaigns:checkRepliesNow', () =>
  replyChecker.checkReplies({
    withCampaignStore,
    saveStore: campaignStore.saveStore,
    storePath: CAMPAIGNS_PATH,
    getSmtpConfig,
  })
);

// Bundles create + steps + contacts into one store write so a crash mid-wizard
// (in the renderer's CSV-import flow) can't leave a named-but-empty campaign.
ipcMain.handle('campaigns:createWithContacts', (_event, { name, steps, contacts }) =>
  withCampaignStore((store) => {
    if (Object.keys(store.campaigns).length >= MAX_CAMPAIGNS) {
      return { error: `Campaign limit reached (${MAX_CAMPAIGNS} max). Delete an existing campaign to create a new one.` };
    }
    const campaign = campaignStore.createCampaign(store, { name });
    campaignStore.updateSteps(store, campaign.id, steps || []);
    const result = addContactsWithLimit(store, campaign.id, contacts || []);
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return { campaign: store.campaigns[campaign.id], ...result };
  })
);

// The SMTP send runs OUTSIDE withCampaignStore (same reasoning as
// enrich:getContact above) — only the quick pre-read and post-send record are
// serialized, not the network round-trip.
ipcMain.handle('campaigns:sendReply', async (_event, { campaignId, contactId, subject, html, attachments }) => {
  const contact = await withCampaignStore((store) => store.campaigns[campaignId]?.contacts[contactId] || null);
  if (!contact) return { ok: false, error: 'Contact not found' };
  const smtpConfig = getSmtpConfig();
  try {
    await emailSender.sendMail(smtpConfig, {
      to: contact.email,
      subject,
      html,
      attachments,
      fromName: smtpConfig.fromName,
      fromEmail: smtpConfig.fromEmail,
    });
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
  const message = await withCampaignStore((store) => {
    const saved = campaignStore.addSentMessage(store, campaignId, contactId, { subject, html, attachments });
    campaignStore.saveStore(CAMPAIGNS_PATH, store);
    return saved;
  });
  return { ok: true, message };
});

// --- IPC: attachments ---
// Renderer sends raw bytes (Uint8Array, structured-cloned over IPC) rather
// than base64 — Electron 32+ removed File.path from renderer <input> file
// objects, so files are read client-side and written to disk here instead of
// referencing the original path.
ipcMain.handle('campaigns:saveAttachments', (_event, files) => {
  fs.mkdirSync(ATTACHMENTS_DIR, { recursive: true });
  return files.map(({ name, data }) => {
    const id = genAttachmentId();
    const dir = path.join(ATTACHMENTS_DIR, id);
    fs.mkdirSync(dir, { recursive: true });
    const safeName = name.replace(/[/\\]/g, '_');
    const filePath = path.join(dir, safeName);
    fs.writeFileSync(filePath, Buffer.from(data));
    return { id, name: safeName, path: filePath, size: fs.statSync(filePath).size };
  });
});

// --- IPC: file export ---
ipcMain.handle('file:exportCsv', async (event, { defaultName, content }) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Export CSV',
    defaultPath: defaultName || 'export.csv',
    filters: [{ name: 'CSV', extensions: ['csv'] }],
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  try {
    fs.writeFileSync(filePath, content, 'utf-8');
    return { ok: true, path: filePath };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});
