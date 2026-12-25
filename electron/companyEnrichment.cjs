const { findPlaceId, getPlaceContactDetails } = require('./placesClient.cjs');
const { scrapeEmailFromSite } = require('./emailScraper.cjs');

async function findContactForCompany({ apiKey, companyName, locality }) {
  const placeId = await findPlaceId(apiKey, companyName, locality);
  if (!placeId) return { website: null, phone: null, email: null };

  const { phone, website } = await getPlaceContactDetails(apiKey, placeId);
  let email = null;
  if (website) {
    try {
      email = await scrapeEmailFromSite(website);
    } catch {
      email = null;
    }
  }

  return { website, phone, email };
}

module.exports = { findContactForCompany };
