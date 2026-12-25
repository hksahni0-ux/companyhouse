// Steps shown to a brand-new user on their very first launch (no
// onboardingSeenVersion recorded yet at all).
// A step with `target` (a CSS selector) spotlights the real element on
// screen instead of just describing it; `feature` switches App's active tab
// first if the target lives on the other one. Steps with no target (e.g.
// contact reveal, which doesn't exist until a real search has run) fall
// back to a plain centered card.
export const ONBOARDING_STEPS = [
  {
    title: 'Welcome to CompanyLens UK',
    body: 'A quick tour of the main features before you get started — just a few steps.',
  },
  {
    title: 'Search Companies House',
    body: 'Search UK companies by name, number, status, type, and more from Company Explorer.',
    feature: 'explorer',
    target: '[data-tour="nav-explorer"]',
  },
  {
    title: 'Run an advanced search',
    body: 'Filter by status, type, SIC code, and incorporation dates, then hit Search — drill into full company details, officers, filings, PSCs, and charges from the results.',
    feature: 'explorer',
    target: '[data-tour="search-form"]',
  },
  {
    title: 'Reveal contact details',
    body: 'From a company\'s results row, reveal an enriched phone number and email where available — each reveal is cached so you only look it up once.',
  },
  {
    title: 'Run email campaigns',
    body: 'Switch to the Email Hub to build templates, add contacts from your search results or a CSV, and send multi-step outreach campaigns with automatic reply tracking.',
    feature: 'campaigns',
    target: '[data-tour="nav-campaigns"]',
  },
  {
    title: 'Set up Settings',
    body: 'Add your Companies House API key, optional Google Places key, and SMTP details in Settings — you can also white-label the app with your own name and logo.',
    target: '[data-tour="settings-button"]',
  },
];

// "What's new" steps to show after an update, keyed by the app version that
// introduced them. When shipping a release with a user-facing feature worth
// calling out, add an entry here: FEATURE_UPDATES['1.2.0'] = [{ title, body }, ...].
// Every version between what the user last saw and the running version is
// collected (in order) into a single tour — see collectNewFeatureSteps below.
export const FEATURE_UPDATES = {
  '0.3.0': [
    {
      title: 'Sign in — optional, but here if you want it',
      body: "New: sign in with Google or an email code to sync campaigns and contacts across your devices, manage your license from a web portal, and invite teammates onto the same license. Everything still works exactly as before if you'd rather not — signing in is entirely optional.",
      target: '[data-tour="account-button"]',
    },
  ],
};

function parseVersion(v) {
  return String(v || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
}

// Returns true if `a` is a newer version than `b`.
export function isVersionNewer(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

// Concatenates the FEATURE_UPDATES steps for every version newer than
// `seenVersion` and up to (and including) `appVersion`.
export function collectNewFeatureSteps(seenVersion, appVersion) {
  return Object.keys(FEATURE_UPDATES)
    .filter((version) => isVersionNewer(version, seenVersion) && !isVersionNewer(version, appVersion))
    .sort((a, b) => (isVersionNewer(a, b) ? 1 : isVersionNewer(b, a) ? -1 : 0))
    .flatMap((version) => FEATURE_UPDATES[version]);
}
