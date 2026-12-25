// Mock window.chBridge for the marketing-video capture. Every company, person,
// email and phone number here is fictional demo data.
(() => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let seed = 42;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  // ---------- Companies ----------
  const FIRST = ['Northern Sun', 'Pennine', 'Irwell', 'Mersey Bright', 'Deansgate', 'Salford Quay', 'Brightwater', 'Red Rose', 'Peak Light', 'Ancoats', 'Castlefield', 'Trafford Park', 'Oldham Edge', 'Stockport Viaduct', 'Bolton Moor', 'Wigan Pier', 'Didsbury Green', 'Chorlton Leaf', 'Rochdale Canal', 'Altrincham Vale', 'Sale Water', 'Hyde Park Lane', 'Bury Market', 'Moss Side', 'Heaton Ridge'];
  const MID = ['Solar', 'Solar Installations', 'Solar & Battery', 'Solar Energy', 'Solar Systems', 'Solar Power', 'Solar Electrical', 'Solar Renewables'];
  const SUFFIX = ['Ltd', 'Ltd', 'Ltd', 'Limited', 'Ltd', 'Ltd'];
  const STREETS = ['Mill Lane', 'Portland Street', 'Oxford Road', 'Chapel Street', 'Bridgewater Way', 'Quay Street', 'Lever Street', 'Whitworth Street', 'Princess Street', 'Great Ancoats Street', 'Stockport Road', 'Wilmslow Road'];
  const TOWNS = [['Manchester', 'M1'], ['Manchester', 'M4'], ['Salford', 'M5'], ['Manchester', 'M15'], ['Stockport', 'SK4'], ['Manchester', 'M20'], ['Oldham', 'OL1'], ['Bolton', 'BL1'], ['Altrincham', 'WA14'], ['Manchester', 'M3']];
  const SURNAMES = ['FLETCHER', 'HARDING', 'PATEL', 'OKAFOR', 'WHITTAKER', 'CHEN', 'BRENNAN', 'KHAN', 'ASHWORTH', 'MORRIS', 'O\'NEILL', 'DOYLE', 'HUSSAIN', 'PEARSON', 'KOWALSKI', 'RHODES', 'BARLOW', 'NAZIR', 'HOLT', 'GREENWOOD'];
  const FORENAMES = ['Andrew John', 'Susan Marie', 'Rajesh Kumar', 'Chidi', 'Emma Louise', 'Wei', 'Liam Patrick', 'Aisha', 'Thomas', 'Rebecca Jane', 'Ciaran', 'Hannah', 'Imran', 'Laura', 'Piotr', 'James Edward', 'Sophie', 'Zara', 'Daniel', 'Megan'];
  const NATIONALITIES = ['British', 'British', 'British', 'British', 'Irish', 'Polish', 'Nigerian', 'Indian'];

  const HITS = 137;
  const companies = [];
  const used = new Set();
  // Hand-picked first rows so the hero shots read well.
  const featured = [
    ['PENNINE SOLAR INSTALLATIONS LTD', '11482093', '2018-03-14', ['Unit 4, Bridgewater Way', 'Manchester', 'M15 4LR']],
    ['NORTHERN SUN SOLAR & BATTERY LTD', '12207561', '2019-09-02', ['27 Lever Street', 'Manchester', 'M1 1BY']],
    ['IRWELL SOLAR ENERGY LTD', '11930447', '2019-04-18', ['3 Chapel Street', 'Salford', 'M3 5JZ']],
    ['RED ROSE SOLAR SYSTEMS LIMITED', '12655018', '2020-06-09', ['112 Stockport Road', 'Stockport', 'SK4 2DT']],
    ['ANCOATS SOLAR POWER LTD', '13018826', '2020-11-23', ['9 Great Ancoats Street', 'Manchester', 'M4 5AD']],
    ['CASTLEFIELD SOLAR RENEWABLES LTD', '13502314', '2021-07-05', ['Studio 2, Quay Street', 'Manchester', 'M3 4AE']],
  ];
  for (let i = 0; i < HITS; i++) {
    let name, number, date, addr;
    if (i < featured.length) {
      [name, number, date, addr] = featured[i];
    } else {
      do { name = `${pick(FIRST)} ${pick(MID)} ${pick(SUFFIX)}`.toUpperCase(); } while (used.has(name));
      number = String(11000000 + Math.floor(rand() * 4000000));
      date = `${2018 + Math.floor(rand() * 7)}-${String(1 + Math.floor(rand() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rand() * 27)).padStart(2, '0')}`;
      const [town, pc] = pick(TOWNS);
      addr = [`${1 + Math.floor(rand() * 180)} ${pick(STREETS)}`, town, `${pc} ${1 + Math.floor(rand() * 9)}${pick('ABDEFGHJLNPQRSTUWXYZ'.split(''))}${pick('ABDEFGHJLNPQRSTUWXYZ'.split(''))}`];
    }
    used.add(name);
    companies.push({
      company_name: name,
      company_number: number,
      company_status: 'active',
      company_type: 'ltd',
      date_of_creation: date,
      registered_office_address: { address_line_1: addr[0], locality: addr[1], postal_code: addr[2], country: 'England' },
      sic_codes: ['43210', '35110'],
    });
  }

  const officersFor = (num) => {
    let h = 0; for (const ch of num) h = (h * 31 + ch.charCodeAt(0)) % 100000;
    const n = 1 + (h % 3);
    const items = [];
    for (let k = 0; k < n; k++) {
      items.push({
        name: `${SURNAMES[(h + k * 7) % SURNAMES.length]}, ${FORENAMES[(h + k * 3) % FORENAMES.length]}`,
        officer_role: k === 2 ? 'secretary' : 'director',
        appointed_on: `${2018 + ((h + k) % 6)}-0${1 + ((h + k) % 9)}-1${k}`,
        nationality: NATIONALITIES[(h + k) % NATIONALITIES.length],
        occupation: k === 0 ? 'Electrical Engineer' : 'Director',
      });
    }
    return items;
  };
  officersFor('11482093'); // warm
  const OFFICER_OVERRIDES = {
    '11482093': [
      { name: 'WHITTAKER, Emma Louise', officer_role: 'director', appointed_on: '2018-03-14', nationality: 'British', occupation: 'Electrical Engineer' },
      { name: 'PATEL, Rajesh Kumar', officer_role: 'director', appointed_on: '2018-03-14', nationality: 'British', occupation: 'Company Director' },
      { name: 'OKAFOR, Chidi', officer_role: 'director', appointed_on: '2021-01-11', nationality: 'British', occupation: 'Operations Director' },
      { name: 'HOLT, Daniel', officer_role: 'secretary', appointed_on: '2019-06-01', nationality: 'British', occupation: null },
      { name: 'BARLOW, Megan', officer_role: 'director', appointed_on: '2018-03-14', resigned_on: '2020-12-31', nationality: 'British', occupation: 'Accountant' },
    ],
  };

  const slug = (name) => name.toLowerCase().replace(/\b(ltd|limited)\b/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '').slice(0, 40);
  const contactFor = (num, name) => {
    let h = 0; for (const ch of num) h = (h * 17 + ch.charCodeAt(0)) % 100000;
    const domain = `${slug(name)}.co.uk`;
    const area = ['0161', '0161', '0161', '0161 4', '01204', '0161 9'][h % 6];
    const phone = area.length === 4
      ? `${area} ${String(200 + (h % 700)).padStart(3, '0')} ${String(1000 + (h * 7) % 9000)}`
      : `${area.split(' ')[0]} ${String(400 + (h % 500))} ${String(1000 + (h * 7) % 9000)}`;
    const prefix = ['info', 'hello', 'sales', 'enquiries', 'contact'][h % 5];
    return { phone, email: `${prefix}@${domain}`, website: `https://www.${domain}` };
  };

  // ---------- Company detail (featured) ----------
  const profile = (num) => {
    const c = companies.find((x) => x.company_number === num) || companies[0];
    return {
      company_name: c.company_name,
      company_number: c.company_number,
      company_status: 'active',
      type: 'ltd',
      date_of_creation: c.date_of_creation,
      jurisdiction: 'england-wales',
      registered_office_address: c.registered_office_address,
      sic_codes: ['43210 - Electrical installation', '35110 - Production of electricity'],
      accounts: { next_due: '2027-03-31', overdue: false },
      confirmation_statement: { next_due: '2027-03-28', overdue: false },
      has_insolvency_history: false,
      has_charges: true,
      previous_company_names: num === '11482093' ? [{ name: 'PENNINE ELECTRICAL SERVICES LTD', effective_from: '2018-03-14', ceased_on: '2020-05-02' }] : [],
    };
  };
  const FILINGS = [
    ['Confirmation statement made on 14 March 2026 with no updates', '2026-03-20', 'confirmation-statement'],
    ['Total exemption full accounts made up to 30 June 2025', '2026-02-11', 'accounts'],
    ['Registration of charge 114820930002, created on 9 October 2025', '2025-10-14', 'mortgage'],
    ['Appointment of Mr Chidi Okafor as a director on 11 January 2021', '2025-01-15', 'officers'],
    ['Confirmation statement made on 14 March 2025 with updates', '2025-03-18', 'confirmation-statement'],
    ['Total exemption full accounts made up to 30 June 2024', '2025-02-03', 'accounts'],
    ['Change of registered office address', '2024-08-22', 'address'],
    ['Statement of capital following an allotment of shares', '2024-04-09', 'capital'],
  ];
  const PSC = [
    { name: 'Mrs Emma Louise Whittaker', kind: 'individual-person-with-significant-control', notified_on: '2018-03-14', natures_of_control: ['ownership-of-shares-25-to-50-percent', 'voting-rights-25-to-50-percent'] },
    { name: 'Mr Rajesh Kumar Patel', kind: 'individual-person-with-significant-control', notified_on: '2018-03-14', natures_of_control: ['ownership-of-shares-25-to-50-percent', 'right-to-appoint-and-remove-directors'] },
  ];
  const CHARGES = [
    { classification: { description: 'A registered charge' }, charge_number: 2, status: 'outstanding', created_on: '2025-10-09', delivered_on: '2025-10-14' },
    { classification: { description: 'Debenture' }, charge_number: 1, status: 'fully-satisfied', created_on: '2019-02-01', delivered_on: '2019-02-06' },
  ];

  // ---------- Campaigns / templates ----------
  const iso = (d) => new Date(d).toISOString();
  const templates = [
    { id: 't1', name: 'Initial outreach', subject: 'Quick question about {{company_name}}', body: '<p>Hi {{contact_name}},</p><p>I came across <strong>{{company_name}}</strong> on Companies House and noticed you\'re growing your installation team in Greater Manchester.</p><p>We help solar installers win more commercial rooftop work — would a 15-minute call next week be useful?</p><p>Best,<br>{{sender_name}}</p>', attachments: [{ id: 'a1', name: 'Northstar-Case-Study.pdf', size: 482113 }] },
    { id: 't2', name: 'Follow-up #1', subject: 'Re: Quick question about {{company_name}}', body: '<p>Hi {{contact_name}}, just bumping this up in case it got buried.</p>', attachments: [] },
    { id: 't3', name: 'Final nudge', subject: 'Should I close the file?', body: '<p>Hi {{contact_name}}, I\'ll leave it here for now.</p>', attachments: [] },
  ];
  let cid = 100;
  const mkContact = (companyName, email, status, step, nextSendAt, replies = [], contactName = '') => {
    const id = `c${cid++}`;
    const sentMessages = step > 0 || status !== 'pending' ? [{ id: `m${id}`, subject: `Quick question about ${companyName}`, html: `<p>Hi ${contactName || 'there'},</p><p>I came across <strong>${companyName}</strong> on Companies House and noticed you're growing your installation team in Greater Manchester.</p><p>We help solar installers win more commercial rooftop work — would a 15-minute call next week be useful?</p><p>Best,<br>Sarah Mitchell<br>Northstar Partners</p>`, sentAt: iso('2026-09-29T09:14:00'), attachments: [{ id: 'a1', name: 'Northstar-Case-Study.pdf' }] }] : [];
    return {
      id, companyName, contactName, email, status, currentStepIndex: step, nextSendAt,
      replies,
      sentMessages,
      history: sentMessages.map((m) => ({ stepIndex: 0, sentAt: m.sentAt, result: 'sent' })).concat(step > 1 ? [{ stepIndex: 1, sentAt: iso('2026-10-02T09:15:00'), result: 'sent' }] : []),
    };
  };
  const reply = (from, snippet, at) => [{ from, subject: 'Re: Quick question', snippet, receivedAt: iso(at) }];
  const toMap = (arr) => Object.fromEntries(arr.map((c) => [c.id, c]));
  const campaigns = [
    {
      id: 'k1', name: 'Manchester solar installers — Q4',
      steps: [{ templateId: 't1', delayDays: 0 }, { templateId: 't2', delayDays: 3 }, { templateId: 't3', delayDays: 5 }],
      contacts: toMap([
        mkContact('BRIGHTWATER SOLAR LTD', 'hello@brightwatersolar.co.uk', 'replied', 1, null, reply('Tom Rhodes <tom@brightwatersolar.co.uk>', 'Thanks Sarah — yes, good timing actually. We\'re bidding on two warehouse roofs in Trafford Park next month. Could you send pricing and a couple of times for a call?', '2026-09-30T14:22:00'), 'Tom'),
        mkContact('PEAK LIGHT SOLAR POWER LTD', 'enquiries@peaklightsolarpower.co.uk', 'replied', 2, null, reply('Aisha Khan <aisha@peaklightsolarpower.co.uk>', 'Hi, happy to chat. Thursday afternoon works for me.', '2026-10-03T10:05:00'), 'Aisha'),
        mkContact('DEANSGATE SOLAR SYSTEMS LTD', 'info@deansgatesolarsystems.co.uk', 'sent-waiting', 2, iso('2026-10-07T09:00:00')),
        mkContact('SALFORD QUAY SOLAR LTD', 'sales@salfordquaysolar.co.uk', 'sent-waiting', 1, iso('2026-10-08T09:00:00')),
        mkContact('MERSEY BRIGHT SOLAR ENERGY LTD', 'contact@merseybrightsolar.co.uk', 'sent-waiting', 1, iso('2026-10-08T09:00:00')),
        mkContact('OLDHAM EDGE SOLAR LTD', 'info@oldhamedgesolar.co.uk', 'bounced', 1, null),
        mkContact('HEATON RIDGE SOLAR RENEWABLES LTD', 'hello@heatonridgesolar.co.uk', 'pending', 0, iso('2026-10-07T09:00:00')),
      ]),
    },
    {
      id: 'k2', name: 'Yorkshire heating engineers',
      steps: [{ templateId: 't1', delayDays: 0 }, { templateId: 't2', delayDays: 4 }],
      contacts: toMap(Array.from({ length: 48 }, (_, i) => mkContact(`YORKSHIRE HEAT CO ${i + 1} LTD`, `info${i}@yorkheat.co.uk`, i < 1 ? 'replied' : i < 30 ? 'sent-waiting' : 'pending', 1, null, i < 1 ? reply('x', 'Interested', '2026-10-01T10:00:00') : []))),
    },
    {
      id: 'k3', name: 'Trade show follow-ups',
      steps: [{ templateId: 't2', delayDays: 0 }],
      contacts: toMap(Array.from({ length: 23 }, (_, i) => mkContact(`EXPO LEAD ${i + 1} LTD`, `lead${i}@expo.co.uk`, i < 1 ? 'replied' : 'completed', 1, null, i < 1 ? reply('x', 'Yes', '2026-09-20T10:00:00') : []))),
    },
  ];

  // ---------- State ----------
  const revealed = {}; // num -> {revealedEmail, revealedPhone, ...contact}
  let branding = { name: '', logoDataUrl: '' };
  let auth = { loggedIn: false, user: null };
  const LOGO = window.__DEMO_LOGO__ || '';

  window.open = () => null;
  window.confirm = () => true;

  window.chBridge = {
    updater: { onStatus: () => () => {}, download: async () => {}, quitAndInstall: async () => {} },
    auth: {
      getStatus: async () => auth,
      loginWithGoogle: async () => { await wait(1400); auth = { loggedIn: true, user: { email: 'sarah@northstarpartners.co.uk' } }; return { ok: true, user: auth.user }; },
      requestEmailCode: async () => ({ ok: true, sent: true }),
      submitEmailCode: async () => ({ ok: true, user: { email: 'sarah@northstarpartners.co.uk' } }),
      logout: async () => { auth = { loggedIn: false, user: null }; return { ok: true }; },
    },
    sync: { now: async () => { await wait(1300); return { ok: true, pushed: 24, pulled: 11 }; } },
    settings: {
      getLicenseStatus: async () => ({ valid: true, expiresAt: Date.now() + 200 * 864e5 }),
      setLicenseKey: async () => ({ valid: true }),
      getApiKeyStatus: async () => ({ hasKey: true }),
      setApiKey: async () => ({ hasKey: true }),
      getPlacesStatus: async () => ({ hasKey: true }),
      setPlacesApiKey: async () => ({ hasKey: true }),
      getBranding: async () => branding,
      setBrandingName: async (name) => { await wait(300); branding = { ...branding, name }; return branding; },
      pickBrandingLogo: async () => { await wait(250); branding = { ...branding, logoDataUrl: LOGO }; return { branding }; },
      clearBrandingLogo: async () => { branding = { ...branding, logoDataUrl: '' }; return branding; },
      getSmtpConfig: async () => ({ host: 'smtp.gmail.com', port: '587', user: 'sarah@northstarpartners.co.uk', fromName: 'Sarah Mitchell', fromEmail: 'sarah@northstarpartners.co.uk', imapHost: 'imap.gmail.com', imapPort: '993', hasPassword: true }),
      setSmtpConfig: async () => ({ hasPassword: true }),
      sendTestEmail: async () => { await wait(800); return { ok: true }; },
      getOnboardingState: async () => ({ seenVersion: '0.3.0', appVersion: '0.3.0' }),
      setOnboardingSeen: async () => {},
    },
    templates: {
      list: async () => templates.map((t) => ({ ...t })),
      create: async (t) => { const n = { ...t, id: `t${templates.length + 1}` }; templates.push(n); return n; },
      update: async (id, patch) => { const t = templates.find((x) => x.id === id); Object.assign(t, patch); return t; },
      remove: async () => ({ ok: true }),
    },
    campaigns: {
      list: async () => JSON.parse(JSON.stringify(campaigns)),
      get: async (id) => JSON.parse(JSON.stringify(campaigns.find((c) => c.id === id))),
      create: async ({ name }) => { const c = { id: `k${campaigns.length + 1}`, name, steps: [], contacts: {} }; campaigns.push(c); return c; },
      createWithContacts: async () => ({}),
      update: async () => ({}),
      remove: async () => ({}),
      updateSteps: async (id, steps) => { await wait(350); campaigns.find((c) => c.id === id).steps = steps; return {}; },
      addContacts: async (id, list) => {
        await wait(500);
        const camp = campaigns.find((c) => c.id === id);
        for (const x of list) {
          const c = mkContact(x.companyName, x.email, 'pending', 0, iso('2026-10-07T09:00:00'));
          c.sentMessages = []; c.history = [];
          camp.contacts = { [c.id]: c, ...camp.contacts };
        }
        return { added: list.length, skipped: 0 };
      },
      importCsv: async () => ({ added: 0, skipped: 0 }),
      removeContact: async () => ({}),
      setContactStatus: async () => ({}),
      checkRepliesNow: async () => { await wait(1500); return { checked: true, matchedCount: 2 }; },
      sendReply: async ({ contactId, campaignId, subject, html }) => {
        await wait(700);
        const message = { id: `r${Date.now()}`, subject, html, sentAt: new Date().toISOString(), attachments: [] };
        const camp = campaigns.find((c) => c.id === campaignId);
        camp.contacts[contactId].sentMessages.push(message);
        return { ok: true, message };
      },
      saveAttachments: async (files) => files.map((f, i) => ({ id: `att${i}`, name: f.name, size: f.data.length })),
    },
    advancedSearch: async (params) => {
      await wait(900);
      const start = params.start_index || 0;
      return { ok: true, data: { hits: HITS, items: companies.slice(start, start + (params.size || 20)) } };
    },
    getCompanyProfile: async (num) => { await wait(450); return { ok: true, data: profile(num) }; },
    getOfficers: async (num) => {
      await wait(250 + Math.floor(Math.random() * 900));
      return { ok: true, data: { items: OFFICER_OVERRIDES[num] || officersFor(num) } };
    },
    getFilingHistory: async () => { await wait(400); return { ok: true, data: { items: FILINGS.map(([description, date, category]) => ({ description, date, category })) } }; },
    getPSC: async () => { await wait(400); return { ok: true, data: { items: PSC } }; },
    getCharges: async () => { await wait(400); return { ok: true, data: { items: CHARGES } }; },
    exportCsv: async () => { await wait(500); return { ok: true, path: '~/Downloads/manchester-solar-installers.csv' }; },
    getContact: async (num, name) => {
      await wait(700 + Math.floor(Math.random() * 1100));
      return { ok: true, data: contactFor(num, name) };
    },
    markContactRevealed: async (num, field) => {
      const c = companies.find((x) => x.company_number === num);
      revealed[num] = { ...(revealed[num] || contactFor(num, c.company_name)), [field === 'email' ? 'revealedEmail' : 'revealedPhone']: true };
    },
    getRevealedContacts: async (nums) => Object.fromEntries(nums.filter((n) => revealed[n]).map((n) => [n, revealed[n]])),
  };
})();
