# CompanyLens UK

A white-label Windows/macOS desktop app (Electron + React) that reproduces the
[Companies House advanced search](https://find-and-update.company-information.service.gov.uk/advanced-search)
locally: fill in the same filters, browse results in a table, and drill into a
company's full profile, officers, filing history, PSC and charges — without
opening the website. Each install can carry its own company name and logo
(**Settings → Your branding**), so it can be sold and re-skinned per client.

Data comes from the official [Companies House public data API](https://developer.company-information.service.gov.uk/),
not by scraping the site.

## 1. Get a free API key

1. Go to https://developer.company-information.service.gov.uk/get-started and register.
2. Create an application, then create a **REST API key** (live).
3. Keep the key handy — you'll paste it into the app's Settings on first run.

The key is stored only on your machine (`app.getPath('userData')/config.json`),
encrypted with the OS keychain via Electron's `safeStorage` where available.
It never leaves the app except in requests to `api.company-information.service.gov.uk`.

## 2. Run it in development

```bash
npm install
npm run dev            # starts the Vite dev server (renderer)
npm run dev:electron   # in a second terminal: launches Electron pointed at it
```

On first launch, click **Settings** and paste your API key.

## 3. Build an installer

Both can be built from the same machine; a Mac can build the Windows target too
(no Wine required for an unsigned NSIS/portable build), but only macOS can build
the `.dmg`.

```bash
npm run dist:win   # → release/*.exe (NSIS installer) and a portable .exe
npm run dist:mac   # → release/*.dmg
```

Output goes to `release/` (kept separate from `dist/`, which is the renderer's
build output — `directories.output` in `package.json`'s `build` config controls this).

**Before selling these to clients:** both installers are currently **unsigned**.
Windows will show a SmartScreen "Unknown publisher" warning; macOS Gatekeeper will
refuse to open the `.dmg` with a normal double-click at all. Fixing this needs a
code-signing certificate (Windows, ~$70–400/yr from a CA) and an Apple Developer
account + notarization (macOS, $99/yr) — real purchases I can't make on your
behalf, but the `electron-builder` config is ready to wire up signing once you
have either.

## White-label branding

Each installed copy can carry its own company name and logo instead of the
default "CompanyLens UK" mark:

- **Settings → Your branding** — upload a logo (any image; it's downscaled and
  stored as a small PNG data URL in the local config, max 240px) and set a
  company name. Both apply immediately to the app header.
- This is per-install, per-machine — it's stored in the same local `config.json`
  as the API keys, not baked into the installer. Every client sets their own.
- The window/taskbar icon and installer branding stay as "CompanyLens UK" — only
  the in-app header changes. See `build/icon.svg` (source) → `build/icon.ico` /
  `icon.png`, regenerated via:
  ```bash
  env -u ELECTRON_RUN_AS_NODE node_modules/electron/dist/Electron.app/Contents/MacOS/Electron scripts/build-icon.cjs
  ```
  (The `env -u ELECTRON_RUN_AS_NODE` prefix is only needed in sandboxed shells
  where that variable is force-set; a normal terminal can just run
  `electron scripts/build-icon.cjs`.)

## Project layout

- `electron/main.cjs` — app window, encrypted API key storage, branding storage, IPC handlers
- `electron/preload.cjs` — the only bridge exposed to the renderer (`window.chBridge`)
- `electron/chApiClient.cjs` — thin wrapper around the Companies House REST API
- `electron/placesClient.cjs` / `emailScraper.cjs` / `siteFetch.cjs` / `companyEnrichment.cjs` —
  optional phone/email lookup (see below)
- `src/` — React renderer: `SearchForm`, `ResultsTable`, `CompanyDetail`, `SettingsModal`
- `build/icon.svg` / `icon.ico` / `icon.png` — the product's own app/window icon (not client branding)
- `scripts/build-icon.cjs` — regenerates the `.ico`/`.png` from `icon.svg`

## Phone & email lookup (optional)

Companies House has no phone number or email field anywhere in its data — it's
simply never collected. The **Email** and **Phone** columns are a best-effort
enrichment built on a different, optional data source:

1. **Look up the company's Google Business listing** — `electron/placesClient.cjs`
   calls the Google Places API (New): Text Search on `"{company name} {locality}"`
   to resolve a `place_id`, then Place Details (Enterprise SKU fields) to get a
   structured `nationalPhoneNumber`/`internationalPhoneNumber` and `websiteUri`.
   This is the **Phone** column — a real API field, not scraped.
2. **Scrape that website for an email** — Places has no email field at all, so
   `electron/emailScraper.cjs` fetches the homepage and common contact paths
   (`/contact`, `/about`, …), preferring `<a href="mailto:...">` links, falling
   back to a regex scan of the page text. This is the **Email** column.

Email and phone are revealed independently in the UI (**Reveal email** /
**Reveal phone**, per-row or via the bulk "Reveal email/phone (N selected)"
buttons after checking rows) — but both share one underlying lookup per company,
so revealing one doesn't cost a second API call when you reveal the other.

This is opt-in rather than automatic, because:

- **Cost** — Places API's free tier is 1,000 lookups/month (phone requires the
  Enterprise SKU), then ~2¢ each beyond that. A full 20-row page would add up if
  fetched automatically on every search.
- **Billing requirement** — unlike the other keys in this app, Google Maps Platform
  requires a billing account attached to the Cloud project even to use the free tier.
- **Accuracy** — company name → place matching is heuristic, and Places listings can
  be stale or for the wrong branch/location. Treat results as a lead, not verified fact.
- **JS-rendered sites** — the email scraper reads static HTML only; addresses
  injected by client-side JavaScript won't be found.

Results are cached locally (`contact-cache.json` in the app's user-data folder)
once found, so the same company is never re-looked-up.

To use it, add a Google Places API key in **Settings** (instructions and links are
in the modal). Without it, the columns still work — clicking Reveal just returns
a clear "not configured" error.

## Notes & limits

- Companies House rate-limits API keys to 600 requests / 5 minutes; the app
  surfaces a clear error if you hit that.
- The advanced search endpoint returns up to 20 results per page by default;
  pagination in the app uses `start_index` to page through `hits`.
- SIC codes are entered as a comma-separated list (e.g. `62012, 62020`) — see
  the [SIC code list](https://resources.companieshouse.gov.uk/sic/) for reference.
- No auto-update mechanism yet — shipping a fix means re-sending clients a new
  installer. `electron-updater` is the natural next step if/when you need this.
