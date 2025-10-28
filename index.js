// index.js
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const axios = require('axios');
const Knex = require('knex');
const knexfile = require('./knexfile.js');
const sharp = require('sharp');

const env = process.env.NODE_ENV || 'development';
const knex = Knex(knexfile[env]);

const app = express();
app.use(express.json());

// configs from env (with sensible defaults)
const PORT = process.env.PORT || 3000;
const COUNTRIES_API = process.env.COUNTRIES_API || 'https://restcountries.com/v2/all?fields=name,capital,region,population,flag,currencies';
const EXCHANGE_API = process.env.EXCHANGE_API || 'https://open.er-api.com/v6/latest/USD';
const EXTERNAL_TIMEOUT_MS = Number(process.env.EXTERNAL_TIMEOUT_MS || 8000);
const CACHE_DIR = path.resolve(__dirname, 'cache');
if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR);

// utility: generate random integer between min and max inclusive
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// utility: compute estimated_gdp (population × multiplier ÷ exchange_rate)
function computeEstimatedGdp(population, exchange_rate) {
  if (exchange_rate === null || exchange_rate === undefined || exchange_rate === 0) return null;
  const multiplier = randInt(1000, 2000);
  return (Number(population) * multiplier) / Number(exchange_rate);
}

// helper: transform country item from restcountries
function extractCurrencyCode(country) {
  if (!country.currencies || !Array.isArray(country.currencies) || country.currencies.length === 0) return null;
  const first = country.currencies[0];
  if (!first || !first.code) return null;
  return first.code;
}

// POST /countries/refresh
// Transactional: only commit DB changes when external data fetched and processed.
app.post('/countries/refresh', async (req, res) => {
  // fetch external APIs in parallel but handle errors
  try {
    const [countriesResp, exchangeResp] = await Promise.all([
      axios.get(COUNTRIES_API, { timeout: EXTERNAL_TIMEOUT_MS }),
      axios.get(EXCHANGE_API, { timeout: EXTERNAL_TIMEOUT_MS })
    ]);

    if (!countriesResp.data || !Array.isArray(countriesResp.data)) {
      return res.status(503).json({ error: 'External data source unavailable', details: 'Could not fetch data from Countries API' });
    }
    if (!exchangeResp.data || !exchangeResp.data.rates) {
      return res.status(503).json({ error: 'External data source unavailable', details: 'Could not fetch data from Exchange API' });
    }

    const countriesData = countriesResp.data;
    const rates = exchangeResp.data.rates; // rates are keyed by currency code

    // begin transaction
    await knex.transaction(async trx => {
      const now = new Date().toISOString();

      for (const c of countriesData) {
        const name = c.name;
        const capital = c.capital || null;
        const region = c.region || null;
        const population = c.population || 0;
        const flag_url = c.flag || null;
        const currency_code = extractCurrencyCode(c); // may be null

        let exchange_rate = null;
        let estimated_gdp = null;

        if (currency_code) {
          // rates are keyed by code, e.g., rates['NGN']
          // Some APIs give numeric keys as strings; ensure uppercase
          const rate = rates[currency_code.toUpperCase()];
          if (rate !== undefined) {
            exchange_rate = Number(rate);
            estimated_gdp = computeEstimatedGdp(population, exchange_rate);
          } else {
            exchange_rate = null;
            estimated_gdp = null;
          }
        } else {
          // currencies empty
          exchange_rate = null;
          estimated_gdp = 0;
        }

        // upsert logic: match by name (case-insensitive)
        const existing = await trx('countries').whereRaw('lower(name) = ?', name.toLowerCase()).first();

        const payload = {
          name,
          capital,
          region,
          population,
          currency_code,
          exchange_rate,
          estimated_gdp,
          flag_url,
          last_refreshed_at: now
        };

        if (existing) {
          await trx('countries').where('id', existing.id).update(payload);
        } else {
          await trx('countries').insert(payload);
        }
      }

      // after processing, generate summary image and write it to cache/summary.png
      // Build a simple SVG that lists totals and top 5 by estimated_gdp, then convert to PNG with sharp

      // get summary from DB using transaction (reflects newly written data)
      const total = await trx('countries').count('* as count').first();
      const total_countries = Number(total.count || 0);
      const top5 = await trx('countries').whereNotNull('estimated_gdp').orderBy('estimated_gdp', 'desc').limit(5).select('name', 'estimated_gdp');

      // Build SVG
      const svgLines = [];
      svgLines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">`);
      svgLines.push(`<rect width="100%" height="100%" fill="#0f172a"/>`);
      svgLines.push(`<text x="50" y="70" fill="#fff" font-size="36" font-family="Arial">Countries Summary</text>`);
      svgLines.push(`<text x="50" y="120" fill="#9ca3af" font-size="20" font-family="Arial">Total countries: ${total_countries}</text>`);
      svgLines.push(`<text x="50" y="150" fill="#9ca3af" font-size="16" font-family="Arial">Last refreshed: ${new Date().toISOString()}</text>`);
      svgLines.push(`<text x="50" y="200" fill="#fff" font-size="22" font-family="Arial">Top 5 by estimated GDP</text>`);
      let y = 240;
      for (const r of top5) {
        svgLines.push(`<text x="70" y="${y}" fill="#e5e7eb" font-size="18" font-family="Arial">${r.name} — ${Number(r.estimated_gdp).toLocaleString(undefined, {maximumFractionDigits:2})}</text>`);
        y += 30;
      }
      svgLines.push(`</svg>`);
      const svg = svgLines.join('\n');

      // convert SVG to PNG and save
      const pngPath = path.join(CACHE_DIR, 'summary.png');
      await sharp(Buffer.from(svg)).png().toFile(pngPath);

      // commit happens automatically when trx function returns
      // but store last_refreshed_at maybe in a small metadata table? spec only needs to return in /status from DB.
    }); // transaction end

    // success: return summary status
    return res.json({ message: 'Refresh completed' });
  } catch (err) {
    console.error('Refresh error:', err.message || err);
    // If any external fetch failed, detect and return 503 (we never modified DB because we used transaction)
    // Distinguish which API failed where possible
    if (err.code === 'ECONNABORTED') {
      return res.status(503).json({ error: 'External data source unavailable', details: 'Request timed out' });
    }
    return res.status(503).json({ error: 'External data source unavailable', details: err.message || 'Fetch error' });
  }
});

// GET /countries with optional filters and sorting
// ?region=Africa | ?currency=NGN | ?sort=gdp_desc
app.get('/countries', async (req, res) => {
  try {
    const q = req.query;
    let query = knex('countries');

    if (q.region) query = query.where('region', q.region);
    if (q.currency) query = query.where('currency_code', q.currency);
    if (q.min_population) query = query.where('population', '>=', Number(q.min_population));
    if (q.sort === 'gdp_desc') query = query.orderBy('estimated_gdp', 'desc');

    const rows = await query.select('*');
    return res.json(rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});



app.get('/countries/image', (req, res) => {
  const pngPath = path.join(CACHE_DIR, 'summary.png');
  if (!fs.existsSync(pngPath)) {
    return res.status(404).json({ error: 'Summary image not found' });
  }
  res.setHeader('Content-Type', 'image/png');
  fs.createReadStream(pngPath).pipe(res);
});



// GET /countries/:name
app.get('/countries/:name', async (req, res) => {
  try {
    const name = req.params.name;
    const row = await knex('countries').whereRaw('lower(name) = ?', name.toLowerCase()).first();
    if (!row) return res.status(404).json({ error: 'Country not found' });
    return res.json(row);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /countries/:name
app.delete('/countries/:name', async (req, res) => {
  try {
    const name = req.params.name;
    const row = await knex('countries').whereRaw('lower(name) = ?', name.toLowerCase()).first();
    if (!row) return res.status(404).json({ error: 'Country not found' });
    await knex('countries').where('id', row.id).del();
    return res.status(204).send();
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /status
app.get('/status', async (req, res) => {
  try {
    const totalRow = await knex('countries').count('* as count').first();
    const lastRow = await knex('countries').max('last_refreshed_at as last').first();
    const total = Number(totalRow.count || 0);
    const last = lastRow.last ? new Date(lastRow.last).toISOString() : null;
    return res.json({ total_countries: total, last_refreshed_at: last });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});


// fallback
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
