const express = require('express');
const axios = require('axios');
const router = express.Router();

// GET /api/config/public
// OAuth client IDs are public identifiers; private provider keys stay on the backend.
router.get('/public', (req, res) => {
  res.status(200).json({
    googleClientId: process.env.GOOGLE_CLIENT_ID || '',
    microsoftClientId: process.env.MICROSOFT_CLIENT_ID || '',
    appleClientId: process.env.APPLE_CLIENT_ID || ''
  });
});

function getGeoapifyKey(res) {
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({ message: 'Address search is not configured on the server.' });
    return null;
  }
  return apiKey;
}

function isValidKenyaCoordinates(lat, lon) {
  return Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -5.5 &&
    lat <= 5.5 &&
    lon >= 33.5 &&
    lon <= 42.5;
}

// Keep the Geoapify key server-side; only expose constrained Kenya geocoding operations.
router.get('/geocode/autocomplete', async (req, res) => {
  const query = typeof req.query.text === 'string' ? req.query.text.trim() : '';
  if (query.length < 3 || query.length > 200) {
    return res.status(400).json({ message: 'Search text must be between 3 and 200 characters.' });
  }

  const apiKey = getGeoapifyKey(res);
  if (!apiKey) return;

  const params = new URLSearchParams({
    text: query,
    filter: 'countrycode:ke',
    limit: '5',
    format: 'json',
    apiKey
  });

  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (isValidKenyaCoordinates(lat, lon)) {
    params.set('bias', `proximity:${lon},${lat}`);
  }

  try {
    const response = await axios.get(
      `https://api.geoapify.com/v1/geocode/autocomplete?${params.toString()}`,
      { timeout: 8000 }
    );
    const results = Array.isArray(response.data?.results)
      ? response.data.results.map((place) => ({
          formatted: place.formatted,
          address_line1: place.address_line1,
          address_line2: place.address_line2,
          county: place.county,
          state: place.state,
          city: place.city,
          lat: place.lat,
          lon: place.lon
        }))
      : [];
    return res.status(200).json({ results });
  } catch (err) {
    console.error('Geoapify autocomplete request failed:', err.message);
    return res.status(502).json({ message: 'Address search is temporarily unavailable.' });
  }
});

router.get('/geocode/reverse', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!isValidKenyaCoordinates(lat, lon)) {
    return res.status(400).json({ message: 'Coordinates must be within Kenya.' });
  }

  const apiKey = getGeoapifyKey(res);
  if (!apiKey) return;

  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    format: 'json',
    apiKey
  });

  try {
    const response = await axios.get(
      `https://api.geoapify.com/v1/geocode/reverse?${params.toString()}`,
      { timeout: 8000 }
    );
    const results = Array.isArray(response.data?.results)
      ? response.data.results.slice(0, 1).map((place) => ({
          formatted: place.formatted,
          address_line1: place.address_line1,
          address_line2: place.address_line2,
          county: place.county,
          state: place.state,
          city: place.city,
          lat: place.lat,
          lon: place.lon
        }))
      : [];
    return res.status(200).json({ results });
  } catch (err) {
    console.error('Geoapify reverse geocoding request failed:', err.message);
    return res.status(502).json({ message: 'Address lookup is temporarily unavailable.' });
  }
});

module.exports = router;
