const fs = require('fs');
const { writeJsonAtomic } = require('./atomicWrite.cjs');

const DAY_MS = 24 * 60 * 60 * 1000;

function emptyStore() {
  return { templates: {}, campaigns: {}, imapState: { uidValidity: null, lastUid: 0 } };
}

function loadStore(storePath) {
  try {
    const raw = JSON.parse(fs.readFileSync(storePath).toString());
    return {
      templates: raw.templates || {},
      campaigns: raw.campaigns || {},
      imapState: raw.imapState || { uidValidity: null, lastUid: 0 },
    };
  } catch {
    return emptyStore();
  }
}

function saveStore(storePath, store) {
  writeJsonAtomic(storePath, store);
}

function totalContactCount(store) {
  let total = 0;
  for (const campaign of Object.values(store.campaigns)) {
    total += Object.keys(campaign.contacts).length;
  }
  return total;
}

// --- sync (optional — only exercised when logged in; local JSON stays the
// primary read/write path either way, see electron/sync.cjs) ---

function unionByKey(a, b, keyFn) {
  const seen = new Map();
  for (const item of [...(a || []), ...(b || [])]) {
    const key = keyFn(item);
    if (!seen.has(key)) seen.set(key, item);
  }
  return [...seen.values()];
}

// Mirrors server/sync.js's mergeForSync exactly (duplicated rather than
// shared — the Worker is an ES module, this is CommonJS, and it's a small
// enough function that a shared package isn't worth it). Scalar fields
// last-write-wins (incoming — server or remote-device data — wins over
// local); append-only arrays (history/sentMessages/replies) are unioned by
// key so neither side's events get silently dropped.
function mergeRecord(local, incoming) {
  if (!local) return incoming;
  const merged = { ...local, ...incoming };
  if (local.history || incoming.history) merged.history = unionByKey(local.history, incoming.history, (h) => JSON.stringify(h));
  if (local.sentMessages || incoming.sentMessages) merged.sentMessages = unionByKey(local.sentMessages, incoming.sentMessages, (m) => m.id || JSON.stringify(m));
  if (local.replies || incoming.replies) merged.replies = unionByKey(local.replies, incoming.replies, (r) => r.uid || JSON.stringify(r));
  return merged;
}

// Collects every template/campaign/contact touched since `sinceMs` into the
// flat {table, id, campaignId?, data} shape server/sync.js's push expects.
// Campaign data never includes `contacts` — those sync as their own rows.
function gatherDirtyChanges(store, sinceMs) {
  const changes = [];
  for (const tpl of Object.values(store.templates)) {
    if (new Date(tpl.updatedAt || tpl.createdAt).getTime() > sinceMs) {
      changes.push({ table: 'templates', id: tpl.id, data: tpl });
    }
  }
  for (const camp of Object.values(store.campaigns)) {
    if (new Date(camp.updatedAt || camp.createdAt).getTime() > sinceMs) {
      const { contacts, ...campData } = camp;
      changes.push({ table: 'campaigns', id: camp.id, data: campData });
    }
    for (const contact of Object.values(camp.contacts)) {
      if (new Date(contact.updatedAt || contact.addedAt).getTime() > sinceMs) {
        changes.push({ table: 'contacts', id: contact.id, campaignId: camp.id, data: contact });
      }
    }
  }
  return changes;
}

// Applies push results (server-merged rows) or pull results (other devices'
// changes) onto the local store — same merge either direction.
function applyRemoteChanges(store, { templates = [], campaigns = [], contacts = [] }) {
  for (const t of templates) {
    store.templates[t.id] = mergeRecord(store.templates[t.id], t.data);
  }
  for (const c of campaigns) {
    const local = store.campaigns[c.id];
    const merged = mergeRecord(local, c.data);
    merged.contacts = local?.contacts || {};
    store.campaigns[c.id] = merged;
  }
  for (const c of contacts) {
    const campaign = store.campaigns[c.campaignId];
    if (!campaign) continue; // its campaign row hasn't arrived yet — will resolve on a later sync
    campaign.contacts[c.id] = mergeRecord(campaign.contacts[c.id], c.data);
  }
}

function genId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// --- templates ---

function createTemplate(store, { name, subject, body, attachments }) {
  const id = genId('tpl');
  const now = new Date().toISOString();
  const template = {
    id,
    name: name || '',
    subject: subject || '',
    body: body || '',
    attachments: attachments || [],
    createdAt: now,
    updatedAt: now,
  };
  store.templates[id] = template;
  return template;
}

function updateTemplate(store, id, patch) {
  const template = store.templates[id];
  if (!template) return null;
  Object.assign(template, patch, { updatedAt: new Date().toISOString() });
  return template;
}

function deleteTemplate(store, id) {
  const existed = Boolean(store.templates[id]);
  delete store.templates[id];
  return existed;
}

// --- campaigns ---

function createCampaign(store, { name, steps }) {
  const id = genId('camp');
  const now = new Date().toISOString();
  const campaign = { id, name: name || '', createdAt: now, updatedAt: now, steps: steps || [], contacts: {} };
  store.campaigns[id] = campaign;
  return campaign;
}

function updateCampaign(store, id, patch) {
  const campaign = store.campaigns[id];
  if (!campaign) return null;
  Object.assign(campaign, patch, { updatedAt: new Date().toISOString() });
  return campaign;
}

function deleteCampaign(store, id) {
  const existed = Boolean(store.campaigns[id]);
  delete store.campaigns[id];
  return existed;
}

function updateSteps(store, campaignId, steps) {
  const campaign = store.campaigns[campaignId];
  if (!campaign) return null;
  campaign.steps = (steps || []).map((step, i) => ({
    id: step.id || genId('step'),
    templateId: step.templateId,
    delayDays: Number.isFinite(step.delayDays) ? step.delayDays : 0,
  }));
  campaign.updatedAt = new Date().toISOString();
  return campaign;
}

// A first step's delay is measured from when the contact was added to the
// campaign; every later step's delay is measured from when the previous step
// actually sent (so a slow-to-open-the-app gap doesn't compress the sequence).
function computeNextSendAt(steps, stepIndex, anchorMs) {
  const step = steps[stepIndex];
  if (!step) return null;
  return new Date(anchorMs + step.delayDays * DAY_MS).toISOString();
}

function addContactsToCampaign(store, campaignId, contacts) {
  const campaign = store.campaigns[campaignId];
  if (!campaign) return { added: 0, skipped: 0 };
  const existingEmails = new Set(Object.values(campaign.contacts).map((c) => c.email.toLowerCase()));
  let added = 0;
  let skipped = 0;
  const now = new Date().toISOString();
  for (const raw of contacts) {
    const email = (raw.email || '').trim();
    if (!email || existingEmails.has(email.toLowerCase())) {
      skipped += 1;
      continue;
    }
    existingEmails.add(email.toLowerCase());
    const id = genId('contact');
    campaign.contacts[id] = {
      id,
      companyNumber: raw.companyNumber || '',
      companyName: raw.companyName || '',
      email,
      contactName: raw.contactName || '',
      status: 'pending',
      currentStepIndex: 0,
      nextSendAt: computeNextSendAt(campaign.steps, 0, Date.now()),
      addedAt: now,
      updatedAt: now,
      source: raw.source || 'explorer',
      history: [],
      replies: [],
      sentMessages: [],
    };
    added += 1;
  }
  return { added, skipped };
}

function removeContact(store, campaignId, contactId) {
  const campaign = store.campaigns[campaignId];
  if (!campaign) return false;
  const existed = Boolean(campaign.contacts[contactId]);
  delete campaign.contacts[contactId];
  return existed;
}

function setContactStatus(store, campaignId, contactId, status) {
  const campaign = store.campaigns[campaignId];
  const contact = campaign?.contacts[contactId];
  if (!contact) return null;
  contact.status = status;
  if (status === 'replied' || status === 'bounced') contact.nextSendAt = null;
  if (status === 'pending') {
    // Manual retry: make it due again immediately.
    contact.nextSendAt = new Date().toISOString();
  }
  contact.updatedAt = new Date().toISOString();
  return contact;
}

function findDueContacts(store, nowMs) {
  const due = [];
  for (const campaign of Object.values(store.campaigns)) {
    for (const contact of Object.values(campaign.contacts)) {
      if (!contact.nextSendAt) continue;
      if (contact.status !== 'pending' && contact.status !== 'sent-waiting') continue;
      if (new Date(contact.nextSendAt).getTime() <= nowMs) {
        due.push({ campaignId: campaign.id, contactId: contact.id });
      }
    }
  }
  return due;
}

// A contact's email can legitimately appear in more than one campaign; a reply
// is real signal for every campaign currently emailing that address, so we
// attach it to all matches rather than just the first.
function matchContactsForEmail(store, fromEmail) {
  const needle = (fromEmail || '').trim().toLowerCase();
  if (!needle) return [];
  const matches = [];
  for (const campaign of Object.values(store.campaigns)) {
    for (const contact of Object.values(campaign.contacts)) {
      if ((contact.email || '').toLowerCase() === needle) {
        matches.push({ campaignId: campaign.id, contactId: contact.id });
      }
    }
  }
  return matches;
}

function recordReply(store, campaignId, contactId, reply) {
  const contact = store.campaigns[campaignId]?.contacts[contactId];
  if (!contact) return null;
  if (!Array.isArray(contact.replies)) contact.replies = [];
  contact.replies.push(reply);
  // Mirrors the manual "Replied" button's effect — a bounced/completed/failed
  // contact keeps its status, but the reply is still recorded for visibility.
  if (contact.status === 'pending' || contact.status === 'sent-waiting') {
    contact.status = 'replied';
    contact.nextSendAt = null;
  }
  contact.updatedAt = new Date().toISOString();
  return contact;
}

// A manually-composed outgoing reply, distinct from `history` (automated
// drip-step sends) and `replies` (IMAP-detected incoming mail) — kept separate
// so the conversation thread can tell "you wrote this" from "they wrote this".
function addSentMessage(store, campaignId, contactId, { subject, html, attachments }) {
  const contact = store.campaigns[campaignId]?.contacts[contactId];
  if (!contact) return null;
  if (!Array.isArray(contact.sentMessages)) contact.sentMessages = [];
  const message = {
    id: genId('msg'),
    subject: subject || '',
    html: html || '',
    attachments: attachments || [],
    sentAt: new Date().toISOString(),
  };
  contact.sentMessages.push(message);
  contact.updatedAt = new Date().toISOString();
  return message;
}

function applyIncomingMessages(store, messages) {
  let matchedCount = 0;
  for (const msg of messages) {
    const matches = matchContactsForEmail(store, msg.from);
    for (const { campaignId, contactId } of matches) {
      recordReply(store, campaignId, contactId, {
        uid: msg.uid,
        from: msg.from,
        subject: msg.subject,
        snippet: msg.snippet || '',
        receivedAt: msg.receivedAt,
      });
      matchedCount += 1;
    }
  }
  return { matchedCount };
}

// Unknown {{fields}} resolve to '' rather than throwing — templates are
// free-form user text, not a schema-validated format.
function interpolate(template, contact, campaign, smtpConfig) {
  const fields = {
    company_name: contact.companyName || '',
    contact_name: contact.contactName || '',
    company_number: contact.companyNumber || '',
    sender_name: smtpConfig?.fromName || '',
    campaign_name: campaign?.name || '',
  };
  const fill = (s) => (s || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => (key in fields ? fields[key] : ''));
  return { subject: fill(template.subject), body: fill(template.body) };
}

module.exports = {
  loadStore,
  saveStore,
  totalContactCount,
  gatherDirtyChanges,
  applyRemoteChanges,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  updateSteps,
  computeNextSendAt,
  addContactsToCampaign,
  removeContact,
  setContactStatus,
  findDueContacts,
  interpolate,
  matchContactsForEmail,
  recordReply,
  addSentMessage,
  applyIncomingMessages,
};
