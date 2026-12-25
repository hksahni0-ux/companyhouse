const https = require('https');

function request(method, path, apiKey, fieldMask, body) {
  return new Promise((resolve, reject) => {
    if (!apiKey) {
      reject(new Error('Google Places API key not configured. Add it in Settings.'));
      return;
    }

    const payload = body ? JSON.stringify(body) : null;
    const options = {
      hostname: 'places.googleapis.com',
      path,
      method,
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': fieldMask,
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed = null;
        try { parsed = data ? JSON.parse(data) : null; } catch { /* noop */ }
        const status = res.statusCode || 0;
        if (status === 401 || status === 403) {
          reject(new Error(`Google Places API rejected the request (${status}). Check the API key and that "Places API (New)" is enabled with billing on the Cloud project.`));
          return;
        }
        if (status === 429) {
          reject(new Error('Google Places API quota exceeded.'));
          return;
        }
        if (status >= 400) {
          reject(new Error(`Google Places API error ${status}: ${parsed?.error?.message || data}`));
          return;
        }
        resolve(parsed);
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function findPlaceId(apiKey, companyName, locality) {
  const textQuery = locality ? `${companyName} ${locality}` : companyName;
  const result = await request('POST', '/v1/places:searchText', apiKey, 'places.id,places.displayName', {
    textQuery,
  });
  return result?.places?.[0]?.id || null;
}

async function getPlaceContactDetails(apiKey, placeId) {
  const result = await request(
    'GET',
    `/v1/places/${encodeURIComponent(placeId)}`,
    apiKey,
    'nationalPhoneNumber,internationalPhoneNumber,websiteUri',
  );
  return {
    phone: result?.nationalPhoneNumber || result?.internationalPhoneNumber || null,
    website: result?.websiteUri || null,
  };
}

module.exports = { findPlaceId, getPlaceContactDetails };
