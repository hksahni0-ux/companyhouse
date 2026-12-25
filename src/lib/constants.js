export const COMPANY_STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'dissolved', label: 'Dissolved' },
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Closed' },
  { value: 'converted-closed', label: 'Converted / Closed' },
  { value: 'receivership', label: 'Receivership' },
  { value: 'administration', label: 'Administration' },
  { value: 'liquidation', label: 'Liquidation' },
  { value: 'insolvency-proceedings', label: 'Insolvency Proceedings' },
  { value: 'voluntary-arrangement', label: 'Voluntary Arrangement' },
  { value: 'registered', label: 'Registered' },
  { value: 'removed', label: 'Removed' },
];

export const COMPANY_TYPE_OPTIONS = [
  { value: 'ltd', label: 'Private limited company' },
  { value: 'plc', label: 'Public limited company' },
  { value: 'old-public-company', label: 'Old public company' },
  { value: 'private-unlimited', label: 'Private unlimited company' },
  { value: 'private-unlimited-nsc', label: 'Private unlimited (no share capital)' },
  { value: 'llp', label: 'Limited liability partnership' },
  { value: 'limited-partnership', label: 'Limited partnership' },
  { value: 'scottish-partnership', label: 'Scottish partnership' },
  { value: 'industrial-and-provident-society', label: 'Industrial and provident society' },
  { value: 'registered-society-non-jurisdictional', label: 'Registered society' },
  { value: 'royal-charter', label: 'Royal charter company' },
  { value: 'charitable-incorporated-organisation', label: 'Charitable incorporated organisation (CIO)' },
  { value: 'scottish-charitable-incorporated-organisation', label: 'Scottish CIO' },
  { value: 'investment-company-with-variable-capital', label: 'Investment company with variable capital' },
  { value: 'oversea-company', label: 'Overseas company' },
  { value: 'uk-establishment', label: 'UK establishment' },
  { value: 'european-public-limited-liability-company-se', label: 'European public limited liability company (SE)' },
  { value: 'eeig', label: 'European economic interest grouping (EEIG)' },
  { value: 'registered-overseas-entity', label: 'Registered overseas entity' },
  { value: 'other', label: 'Other' },
];

export const SORT_OPTIONS = [
  { value: '', label: 'Relevance' },
  { value: 'company_name', label: 'Company name' },
  { value: 'incorporation_date', label: 'Incorporation date' },
  { value: 'dissolution_date', label: 'Dissolution date' },
];

export const PAGE_SIZE = 20;

export const CH_API_KEY_SIGNUP_URL = 'https://developer.company-information.service.gov.uk/get-started';
export const CH_WEBSITE_BASE = 'https://find-and-update.company-information.service.gov.uk';
// Same Worker page for both a first-time purchase and a renewal — it shows
// the term/price options and bank details either way.
export const LICENSE_PAYMENT_URL = 'https://companylens-licensing.hksahni0.workers.dev/';
export const SUPPORT_EMAIL = 'hksahni0@gmail.com';
export const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('CompanyLens UK support')}`;
