const https = require('https');

const API_BASE = 'api.company-information.service.gov.uk';

/**
 * Companies House public data API requires HTTP Basic Auth with the
 * API key as the username and an empty password.
 */
function request(path, apiKey) {
  return new Promise((resolve, reject) => {
    if (!apiKey) {
      reject(new Error('No API key configured. Open Settings and add your Companies House API key.'));
      return;
    }

    const auth = Buffer.from(`${apiKey}:`).toString('base64');
    const options = {
      hostname: API_BASE,
      path,
      method: 'GET',
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json',
      },
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        const status = res.statusCode || 0;
        let parsed = null;
        try {
          parsed = body ? JSON.parse(body) : null;
        } catch (err) {
          // fall through with parsed = null
        }

        if (status === 401) {
          reject(new Error('Companies House rejected the API key (401 Unauthorized). Check the key in Settings.'));
          return;
        }
        if (status === 404) {
          resolve(null);
          return;
        }
        if (status === 429) {
          reject(new Error('Rate limit exceeded (429). Companies House allows 600 requests per 5 minutes per key. Wait a moment and retry.'));
          return;
        }
        if (status >= 400) {
          reject(new Error(`Companies House API error ${status}: ${parsed?.error || body || 'unknown error'}`));
          return;
        }
        resolve(parsed);
      });
    });

    req.on('error', (err) => reject(err));
    req.end();
  });
}

function buildQuery(params) {
  const usp = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    if (Array.isArray(value)) {
      value.filter(Boolean).forEach((v) => usp.append(key, v));
    } else {
      usp.append(key, value);
    }
  });
  return usp.toString();
}

async function advancedSearch(apiKey, params) {
  const query = buildQuery(params);
  return request(`/advanced-search/companies?${query}`, apiKey);
}

async function getCompanyProfile(apiKey, companyNumber) {
  return request(`/company/${encodeURIComponent(companyNumber)}`, apiKey);
}

async function getOfficers(apiKey, companyNumber, { startIndex = 0, itemsPerPage = 35 } = {}) {
  return request(
    `/company/${encodeURIComponent(companyNumber)}/officers?${buildQuery({ start_index: startIndex, items_per_page: itemsPerPage })}`,
    apiKey,
  );
}

async function getFilingHistory(apiKey, companyNumber, { startIndex = 0, itemsPerPage = 35, category } = {}) {
  return request(
    `/company/${encodeURIComponent(companyNumber)}/filing-history?${buildQuery({ start_index: startIndex, items_per_page: itemsPerPage, category })}`,
    apiKey,
  );
}

async function getPersonsWithSignificantControl(apiKey, companyNumber, { startIndex = 0, itemsPerPage = 35 } = {}) {
  return request(
    `/company/${encodeURIComponent(companyNumber)}/persons-with-significant-control?${buildQuery({ start_index: startIndex, items_per_page: itemsPerPage })}`,
    apiKey,
  );
}

async function getCharges(apiKey, companyNumber) {
  return request(`/company/${encodeURIComponent(companyNumber)}/charges`, apiKey);
}

module.exports = {
  advancedSearch,
  getCompanyProfile,
  getOfficers,
  getFilingHistory,
  getPersonsWithSignificantControl,
  getCharges,
};
