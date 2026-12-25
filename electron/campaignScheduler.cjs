const campaignStore = require('./campaignStore.cjs');
const emailSender = require('./emailSender.cjs');
const replyChecker = require('./replyChecker.cjs');

// Runs inside withCampaignStore so a scheduler tick and a manual UI edit
// (add contact, change steps) can never race on campaigns.json.
async function runScanTick({ withCampaignStore, saveStore, storePath, getSmtpConfig }) {
  await withCampaignStore(async (store) => {
    const due = campaignStore.findDueContacts(store, Date.now());
    for (const { campaignId, contactId } of due) {
      const campaign = store.campaigns[campaignId];
      const contact = campaign.contacts[contactId];
      const step = campaign.steps[contact.currentStepIndex];
      const template = step ? store.templates[step.templateId] : null;

      if (!step || !template) {
        contact.status = 'failed';
        contact.nextSendAt = null;
        contact.history.push({
          stepIndex: contact.currentStepIndex,
          templateId: step?.templateId || null,
          sentAt: new Date().toISOString(),
          result: 'failed',
          error: 'Missing step or template',
        });
        contact.updatedAt = new Date().toISOString();
        saveStore(storePath, store);
        continue;
      }

      const smtpConfig = getSmtpConfig();
      const { subject, body } = campaignStore.interpolate(template, contact, campaign, smtpConfig);
      try {
        await emailSender.sendMail(smtpConfig, {
          to: contact.email,
          subject,
          html: body,
          attachments: template.attachments,
          fromName: smtpConfig.fromName,
          fromEmail: smtpConfig.fromEmail,
        });
        contact.history.push({
          stepIndex: contact.currentStepIndex,
          templateId: step.templateId,
          sentAt: new Date().toISOString(),
          result: 'sent',
          error: null,
        });
        const nextIndex = contact.currentStepIndex + 1;
        if (nextIndex < campaign.steps.length) {
          contact.currentStepIndex = nextIndex;
          contact.status = 'sent-waiting';
          contact.nextSendAt = campaignStore.computeNextSendAt(campaign.steps, nextIndex, Date.now());
        } else {
          contact.status = 'completed';
          contact.nextSendAt = null;
        }
      } catch (err) {
        contact.history.push({
          stepIndex: contact.currentStepIndex,
          templateId: step.templateId,
          sentAt: new Date().toISOString(),
          result: 'failed',
          error: err.message || String(err),
        });
        contact.status = 'failed';
        contact.nextSendAt = null;
      }
      contact.updatedAt = new Date().toISOString();
      saveStore(storePath, store);
    }
  });
}

function startScheduler({ intervalMs, withCampaignStore, saveStore, storePath, getSmtpConfig, onSync, onError }) {
  const tick = () => {
    runScanTick({ withCampaignStore, saveStore, storePath, getSmtpConfig }).catch((err) => onError?.(err));
    // Independent of the send scan — both only touch shared state through
    // withCampaignStore's serializing queue, so firing them without awaiting
    // each other is safe (checkReplies also catches its own errors internally;
    // this .catch is a last-resort net, not the primary error path).
    replyChecker.checkReplies({ withCampaignStore, saveStore, storePath, getSmtpConfig }).catch((err) => onError?.(err));
    // Optional — only does anything when the user is logged in (see
    // electron/sync.cjs's runSync, which no-ops otherwise); same
    // fire-and-forget treatment as the other two.
    onSync?.().catch((err) => onError?.(err));
  };
  tick(); // catch up on anything due since the app was last closed
  return setInterval(tick, intervalMs);
}

module.exports = { startScheduler, runScanTick };
