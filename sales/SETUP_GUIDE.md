# CompanyLens UK — Setup Guide

This guide walks you through installing CompanyLens UK, activating your license, and connecting the accounts the app needs. Steps marked **(required)** are needed before you can search; everything else is optional and can be added later from Settings at any time.

---

## 1. Install the app

**Mac**
1. Open the `.dmg` file you were sent (there are two — pick `-arm64` for Apple Silicon Macs, or the plain one for Intel Macs; if you're not sure which chip you have, check  → About This Mac).
2. Drag **CompanyLens UK** into your **Applications** folder.
3. Open it from Applications. The first time, macOS may show an "unidentified developer" warning — right-click the app and choose **Open** to confirm you trust it.

**Windows**
1. Run the `Setup ....exe` installer you were sent and follow the prompts (or use the portable `.exe` if you'd rather not install it system-wide).
2. Launch **CompanyLens UK** from the Start menu (or the portable executable directly).

## 2. Activate your license **(required)**

On first launch you'll see the **Activate CompanyLens UK** screen.

![Activate CompanyLens UK screen](screenshots/activate-screen.png)

1. Paste the license key you received after your payment was confirmed into the box.
2. Click **Activate**.
3. Don't have a key yet, or need to buy one? Click **"Don't have a key yet? Get started →"** on that same screen — it opens the payment page.
4. Stuck on this screen for any reason? Click **"Contact support"** right below it — it opens an email to hksahni0@gmail.com.

Your key is valid for a set period (matching the term you paid for). Before it expires, the app shows an in-app banner with a **Renew** button — no need to remember the date yourself.

## 3. Take the quick guide

The first time you activate, a short guided tour starts automatically — it highlights the real search, contact-reveal, and email-campaign features directly in the app so your team can see where everything lives. You can skip it and revisit later; it won't show again once dismissed, except a short "what's new" version after any update that adds a feature worth knowing about.

## 4. Add your Companies House API key **(required)**

The app talks directly to the official Companies House public data API, and needs a free key to do it.

![Settings panel](screenshots/settings-panel.png)

1. In the app, click **Settings** (top right).
2. Under **Companies House API key**, follow the link to register a developer account at `developer.company-information.service.gov.uk/get-started` (free, takes a couple of minutes).
3. Create an application there and copy the REST API key it generates.
4. Paste it into the **Companies House API key** field in Settings and click **Save key**.

That's it — search will start working immediately.

## 5. (Optional) Add a Google Places API key for phone & email lookup

This powers the "Reveal phone" / "Reveal email" buttons on search results. Skip this step if you don't need contact enrichment.

1. In **Settings**, under **Phone & email lookup**, follow the link to Google Cloud Billing and attach a billing account to your Google Cloud project — Google requires this even to use the free tier.
2. Follow the second link to Google Maps Platform APIs, enable **"Places API (New)"**, then create an API key under Credentials (restrict it to Places API (New) for safety).
3. Paste the key into the **Google Places API key** field and click **Save Places API key**.

Free tier covers 1,000 lookups/month; results are cached locally so you're never charged twice for the same company.

## 6. (Optional) Connect email sending for the Email Hub

Needed only if you want to send campaigns and track replies from inside the app, rather than exporting contacts to your own email tool.

1. In **Settings**, under **Email sending (SMTP)**, enter the SMTP host, port, username, and password for the mailbox you want campaigns to send from. Most providers (Gmail, Outlook, Google Workspace) publish these under "SMTP settings" or "app passwords" in their account settings.
2. Enter a **From name** and **From email** for outgoing messages.
3. To enable automatic reply detection, also fill in the **IMAP host** and **IMAP port** for the same mailbox.
4. Click **Save SMTP settings**, then send yourself a test email using the field below it to confirm everything's connected.

## 7. (Optional) Add your branding

In **Settings → Your branding**, upload your company logo and enter your company name — they replace the default CompanyLens UK branding in the app header, so it looks like your own internal tool.

## 8. (Optional) Sign in for sync, the web portal, and team access

Everything above works fully without ever signing in. Signing in unlocks three extra things: your campaigns/contacts/templates sync automatically across every device on your license, you get access to the self-service web portal, and you can invite teammates.

1. Click **Sign in** in the top-right of the app.
2. Choose **Sign in with Google**, or click **"Or sign in with an email code →"** and enter your email — you'll get a 6-digit code to type back in.
3. That's it. From here, campaigns/contacts/templates sync automatically in the background (roughly every 5 minutes, or click **Sync now** from the account menu at any time).

Your license already covers a set number of devices (3, 7, or 10, chosen when you bought it) — signing in on more than that many machines will show a "device limit reached" message. See the portal below to check or free up a slot.

## 9. (Optional) The self-service portal

Once signed in, visit **companylens-licensing.hksahni0.workers.dev/portal** (sign in there the same way — Google or an email code) to:
- Check your license status and expiry
- See every device currently activated on your license, and **revoke** one to free up its slot for a new machine
- Renew your license

![Portal — license status](screenshots/portal-dashboard.png)
![Portal — devices](screenshots/portal-devices.png)

## 10. (Optional) Invite your team

From the portal, go to **Team** → **Create invite link**, then share the link with a colleague however you'd normally reach them (Slack, WhatsApp, email — no delivery built in, it's just a link). When they open it, they sign in (Google or email code) and are automatically added — no separate license to buy, they share your license's device allocation, and your campaigns/contacts stay in sync between you both.

## Renewing your license

When your license is close to expiring, a banner appears at the top of the app with the days remaining and a **Renew** button — it takes you straight to the payment page. Pricing and available terms (1, 3, 6, or 12 months, and 3/7/10 devices) are shown there. You can also renew from the self-service portal if you're signed in.

## Getting help

Click **Support** in the app header at any time — it opens an email to **hksahni0@gmail.com**. We're happy to help with setup, licensing, or anything that isn't working as expected.
