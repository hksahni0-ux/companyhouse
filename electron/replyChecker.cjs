const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const campaignStore = require('./campaignStore.cjs');

const SNIPPET_MAX_LEN = 200;

function stripHtml(html) {
  return html.replace(/<[^>]*>/g, ' ');
}

async function extractSnippet(rawSource) {
  if (!rawSource) return '';
  try {
    const parsed = await simpleParser(rawSource);
    const text = parsed.text || (parsed.html ? stripHtml(parsed.html) : '');
    return text.replace(/\s+/g, ' ').trim().slice(0, SNIPPET_MAX_LEN);
  } catch {
    return '';
  }
}

// Returns {checked, matchedCount, error?} — never throws, so a bad/missing
// IMAP config or a network hiccup can never crash the scheduler tick that
// calls this alongside the (independent) send scan.
async function checkReplies({ withCampaignStore, saveStore, storePath, getSmtpConfig }) {
  const smtpConfig = getSmtpConfig();
  if (!smtpConfig.imapHost || !smtpConfig.user || !smtpConfig.password) {
    return { checked: false, matchedCount: 0 };
  }

  const client = new ImapFlow({
    host: smtpConfig.imapHost,
    port: Number(smtpConfig.imapPort) || 993,
    secure: Number(smtpConfig.imapPort) !== 143,
    auth: { user: smtpConfig.user, pass: smtpConfig.password },
    logger: false,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const mailbox = client.mailbox;
      const currentValidity = String(mailbox.uidValidity);

      // One transaction, matching campaignScheduler.cjs's runScanTick: fetch,
      // parse, match, and save all inside a single withCampaignStore call so a
      // crash mid-way can't leave lastUid stale while replies were already
      // recorded (which would reprocess and duplicate them next run).
      const result = await withCampaignStore(async (store) => {
        if (!store.imapState) store.imapState = { uidValidity: null, lastUid: 0 };

        if (store.imapState.uidValidity !== currentValidity) {
          // First run, or the mailbox's UID epoch changed underneath us — every
          // previously-remembered UID is now meaningless. Resync the bookmark
          // to "now" rather than reprocessing history (see campaignStore.cjs).
          store.imapState = { uidValidity: currentValidity, lastUid: mailbox.uidNext - 1 };
          saveStore(storePath, store);
          return { matchedCount: 0 };
        }

        const range = `${store.imapState.lastUid + 1}:*`;
        let newLastUid = store.imapState.lastUid;
        const messages = [];
        for await (const msg of client.fetch(range, { uid: true, envelope: true, source: { maxLength: 4000 } })) {
          if (msg.uid <= store.imapState.lastUid) continue; // '*' can echo the last-known UID
          newLastUid = Math.max(newLastUid, msg.uid);
          messages.push({
            uid: msg.uid,
            from: msg.envelope?.from?.[0]?.address || '',
            subject: msg.envelope?.subject || '',
            receivedAt: msg.envelope?.date ? new Date(msg.envelope.date).toISOString() : new Date().toISOString(),
            // eslint-disable-next-line no-await-in-loop
            snippet: await extractSnippet(msg.source),
          });
        }

        const { matchedCount } = campaignStore.applyIncomingMessages(store, messages);
        store.imapState.lastUid = newLastUid;
        saveStore(storePath, store);
        return { matchedCount };
      });

      return { checked: true, matchedCount: result.matchedCount };
    } finally {
      lock.release();
    }
  } catch (err) {
    return { checked: false, matchedCount: 0, error: err.message || String(err) };
  } finally {
    try {
      await client.logout();
    } catch {
      // connection may already be dead
    }
  }
}

module.exports = { checkReplies };
