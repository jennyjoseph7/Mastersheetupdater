#!/usr/bin/env node
/**
 * Scrapes upcoming vehicle launches for production brands from CarWale, BikeWale,
 * and Google News RSS (for US / heavy-equipment / fallback brands).
 * Outputs structured JSON to public/data/vehicle-launches.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_PATH = path.join(ROOT, 'public', 'data', 'vehicle-launches.json');

const RAW_PRODUCTION_BRANDS = [
  'Volkswagen',
  'Honda Cars India',
  'Maruti Suzuki Nexa',
  'Chevrolet',
  'Toyota USA',
  'Hyundai Motor America',
  'MG',
  'Maruti Suzuki Arena',
  'KIA',
  'Citroen',
  'Tata Motors',
  'Mahindra',
  'Nissan',
  'TVS',
  'Byd',
  'General Motors Truck Company',
  'Royal Enfield',
  'Hyundai Motor India',
  'Triumph',
  'Suzuki Motorcycle India Pvt Ltd',
  'Bajaj',
  'Skoda',
  'Toyota Kirloskar Motor',
  'Jeep',
  'Mercedes-Benz',
  'Suzuki Motorcycle India Pvt Ltd',
  'Ford',
  'Hewlett-Packard Incorporated',
  'Yamaha Motor Corporation',
  'Hewlett-Packard Incorporated',
  'Honda Motor Corporation',
  'Volkswagen',
  'JCB India Limited',
];

const BRAND_CONFIG = {
  'Volkswagen': { market: 'IN-4W', carwaleSlug: 'volkswagen', newsQuery: 'Volkswagen new car launch 2026 2027' },
  'Honda Cars India': { market: 'IN-4W', carwaleSlug: 'honda', newsQuery: 'Honda Cars India upcoming launch 2026 2027' },
  'Maruti Suzuki Nexa': { market: 'IN-4W', carwaleSlug: 'maruti-suzuki', newsQuery: 'Maruti Suzuki Nexa upcoming car launch 2026 2027' },
  'Maruti Suzuki Arena': { market: 'IN-4W', carwaleSlug: 'maruti-suzuki', newsQuery: 'Maruti Suzuki Arena upcoming car launch 2026 2027' },
  'Chevrolet': { market: 'US-4W', newsQuery: 'Chevrolet 2026 OR 2027 new model launch reveal', region: 'US' },
  'Toyota USA': { market: 'US-4W', newsQuery: 'Toyota 2026 OR 2027 USA new model launch reveal', region: 'US' },
  'Hyundai Motor America': { market: 'US-4W', newsQuery: 'Hyundai 2026 OR 2027 USA new model launch reveal', region: 'US' },
  'MG': { market: 'IN-4W', carwaleSlug: 'mg', newsQuery: 'MG Motor India upcoming car launch 2026 2027' },
  'KIA': { market: 'IN-4W', carwaleSlug: 'kia', newsQuery: 'Kia India upcoming car launch 2026 2027' },
  'Citroen': { market: 'IN-4W', carwaleSlug: 'citroen', newsQuery: 'Citroen India upcoming car launch 2026 2027' },
  'Tata Motors': { market: 'IN-4W', carwaleSlug: 'tata', newsQuery: 'Tata Motors upcoming car launch 2026 2027' },
  'Mahindra': { market: 'IN-4W', carwaleSlug: 'mahindra', newsQuery: 'Mahindra upcoming SUV launch 2026 2027' },
  'Nissan': { market: 'IN-4W', carwaleSlug: 'nissan', newsQuery: 'Nissan India upcoming car launch 2026 2027' },
  'TVS': { market: 'IN-2W', bikewaleSlug: 'tvs', newsQuery: 'TVS Motor upcoming bike scooter launch 2026 2027' },
  'Byd': { market: 'IN-4W', carwaleSlug: 'byd', newsQuery: 'BYD India upcoming EV car launch 2026 2027' },
  'General Motors Truck Company': { market: 'US-4W', newsQuery: 'GMC 2026 OR 2027 new truck SUV launch reveal', region: 'US' },
  'Royal Enfield': { market: 'IN-2W', bikewaleSlug: 'royalenfield', newsQuery: 'Royal Enfield upcoming bike launch 2026 2027' },
  'Hyundai Motor India': { market: 'IN-4W', carwaleSlug: 'hyundai', newsQuery: 'Hyundai India upcoming car launch 2026 2027' },
  'Triumph': { market: 'IN-2W', bikewaleSlug: 'triumph', newsQuery: 'Triumph upcoming motorcycle launch 2026 2027' },
  'Suzuki Motorcycle India Pvt Ltd': { market: 'IN-2W', bikewaleSlug: 'suzuki', newsQuery: 'Suzuki Motorcycle India upcoming bike scooter launch 2026 2027' },
  'Bajaj': { market: 'IN-2W', bikewaleSlug: 'bajaj', newsQuery: 'Bajaj upcoming bike scooter launch 2026 2027' },
  'Skoda': { market: 'IN-4W', carwaleSlug: 'skoda', newsQuery: 'Skoda India upcoming car launch 2026 2027' },
  'Toyota Kirloskar Motor': { market: 'IN-4W', carwaleSlug: 'toyota', newsQuery: 'Toyota India upcoming car launch 2026 2027' },
  'Jeep': { market: 'IN-4W', carwaleSlug: 'jeep', newsQuery: 'Jeep India upcoming SUV launch 2026 2027' },
  'Mercedes-Benz': { market: 'IN-4W', carwaleSlug: 'mercedes-benz', newsQuery: 'Mercedes-Benz India upcoming car launch 2026 2027' },
  'Ford': { market: 'US-4W', carwaleSlug: 'ford', newsQuery: 'Ford 2026 OR 2027 new model launch reveal', region: 'US' },
  'Hewlett-Packard Incorporated': { market: 'NON-AUTO', nonAutomotive: true },
  'Yamaha Motor Corporation': { market: 'IN-2W', bikewaleSlug: 'yamaha', newsQuery: 'Yamaha upcoming bike scooter launch 2026 2027' },
  'Honda Motor Corporation': { market: 'IN-2W', bikewaleSlug: 'honda', newsQuery: 'Honda upcoming motorcycle scooter launch 2026 2027' },
  'JCB India Limited': { market: 'IN-CE', newsQuery: 'JCB India new machine launch 2026 2027', region: 'IN' },
};

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};
const sourceWarnings = new Set();

function currentYearQuery(query) {
  const year = new Date().getUTCFullYear();
  return query.replace(/\b2026\b|\b2027\b/g, (match) => String(match === '2026' ? year : year + 1));
}

function noteSourceWarning(url, reason) {
  const hostname = new URL(url).hostname.replace(/^www\./, '');
  sourceWarnings.add(`${hostname}: ${reason}`);
}

function headlineMentionsBrand(headline, brand) {
  const aliases = brand === 'General Motors Truck Company'
    ? ['GMC', 'General Motors']
    : brand === 'Chevrolet'
      ? ['Chevrolet', 'Chevy']
      : [brand, brand.replace(/\s+(?:Cars India|Motor India|Motor America|Motor Corporation|Kirloskar Motor|India Limited|USA|Truck Company|Nexa|Arena|Motorcycle India Pvt Ltd|Motors?)$/i, '')];
  const text = headline.toLowerCase();
  return aliases.some((alias) => {
    const position = alias ? text.indexOf(alias.toLowerCase()) : -1;
    return position >= 0 && position <= 32;
  });
}

function headlineMatchesMarket(headline, market) {
  const fourWheel = /\b(car|automobile|vehicle|suv|crossover|truck|pickup|sedan|hatchback|electric|hybrid|ev)\b/i.test(headline);
  const twoWheel = /\b(motorcycle|motorbike|bike|scooter|moped|two-wheeler)\b/i.test(headline);
  const equipment = /\b(excavator|construction equipment|construction machine|loader|backhoe|crane|tractor)\b/i.test(headline);
  const modelEvent = /\b(new|facelift|teaser|teased|redesign|generation|debut|debuted|unveil|unveiled|reveal|revealed)\b/i.test(headline);
  if (market === 'IN-2W') return twoWheel || (modelEvent && !fourWheel && !equipment);
  if (market === 'IN-CE') return equipment || (modelEvent && !fourWheel && !twoWheel);
  return fourWheel || (modelEvent && !twoWheel && !equipment);
}

function parseLaunchedOn(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const m = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return null;
  const [, mm, dd, yyyy] = m;
  const year = Number(yyyy);
  const month = Number(mm);
  const day = Number(dd);
  if (year < 2020 || year > 2035 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return {
    launchDate: `${yyyy}-${mm}-${dd}`,
    launchMonth: `${yyyy}-${mm}`,
    year,
  };
}

function extractModelYear(modelName, parsedDate) {
  const yearMatch = String(modelName || '').match(/\b(202[4-9]|203[0-5])\b/);
  if (yearMatch) return Number(yearMatch[1]);
  if (parsedDate) return parsedDate.year;
  return null;
}

async function fetchInitialState(url) {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
    if (!res.ok) {
      noteSourceWarning(url, `HTTP ${res.status}`);
      return null;
    }
    const html = await res.text();
    const match = html.match(/<script[^>]*id="initial-state"[^>]*>([\s\S]*?)<\/script>/i);
    if (!match) {
      noteSourceWarning(url, 'launch data was not found');
      return null;
    }
    return JSON.parse(match[1]);
  } catch {
    noteSourceWarning(url, 'request or page data could not be read');
    return null;
  }
}

function findArrayByKeys(obj, candidateKeys) {
  if (!obj || typeof obj !== 'object') return [];
  for (const key of candidateKeys) {
    if (Array.isArray(obj[key]) && obj[key].length > 0) return obj[key];
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const found = findArrayByKeys(val, candidateKeys);
      if (found.length > 0) return found;
    }
  }
  return [];
}

async function scrapeCarWaleAll() {
  const url = 'https://www.carwale.com/upcoming-cars/';
  const state = await fetchInitialState(url);
  if (!state) return [];
  const items = findArrayByKeys(state, ['upcomingCars', 'upcomingModels']);
  if (items.length === 0) noteSourceWarning(url, 'upcoming list was not found in page data');
  return items;
}

async function scrapeBikeWaleAll() {
  const url = 'https://www.bikewale.com/upcoming-bikes/';
  const state = await fetchInitialState(url);
  if (!state) return [];
  const items = findArrayByKeys(state, ['upcomingModels', 'upcomingBikes', 'upcomingCars']);
  if (items.length === 0) noteSourceWarning(url, 'upcoming list was not found in page data');
  return items;
}

function mapCarWaleItems(list, fallbackUrl) {
  return list.map((item) => {
    const parsed = parseLaunchedOn(item.launchedOn);
    const modelName = String(item.modelName || '').trim();
    if (!modelName) return null;
    const makeSlug = item.makeMaskingName || '';
    const modelSlug = item.modelMaskingName || '';
    const sourceUrl = makeSlug && modelSlug
      ? `https://www.carwale.com/${makeSlug}-cars/${modelSlug}/`
      : fallbackUrl;
    return {
      vehicleModel: modelName,
      modelYear: extractModelYear(modelName, parsed),
      launchDate: parsed ? parsed.launchDate : null,
      launchMonth: parsed ? parsed.launchMonth : null,
      source: 'CarWale',
      sourceUrl,
    };
  }).filter(Boolean);
}

function mapBikeWaleItems(list, fallbackUrl) {
  return list.map((item) => {
    const parsed = parseLaunchedOn(item.launchedOn);
    const modelName = String(item.modelName || '').trim();
    if (!modelName) return null;
    const makeSlug = item.makeMaskingName || '';
    const modelSlug = item.modelMaskingName || '';
    const sourceUrl = makeSlug && modelSlug
      ? `https://www.bikewale.com/${makeSlug}-bikes/${modelSlug}/`
      : fallbackUrl;
    return {
      vehicleModel: modelName,
      modelYear: extractModelYear(modelName, parsed),
      launchDate: parsed ? parsed.launchDate : null,
      launchMonth: parsed ? parsed.launchMonth : null,
      source: 'BikeWale',
      sourceUrl,
    };
  }).filter(Boolean);
}

async function addBikeWaleConfidence(items) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      if (!item?.sourceUrl) continue;
      try {
        const res = await fetch(item.sourceUrl, { headers: HEADERS, signal: AbortSignal.timeout(10000) });
        if (!res.ok) continue;
        const html = await res.text();
        const text = html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ');
        const match = text.match(/Launch confidence\s*:?\s*(Low|Medium|High)/i);
        if (match) item.confidence = match[1].toLowerCase();
      } catch {
        // Confidence is optional source metadata; launch listings remain usable.
      }
    }
  });
  await Promise.all(workers);
  return items;
}

async function scrapeCarWaleSlug(slug, allCarWale) {
  const url = `https://www.carwale.com/${slug}-cars/upcoming/`;
  const state = await fetchInitialState(url);
  const perBrand = state ? findArrayByKeys(state, ['upcomingCars', 'upcomingModels']) : [];
  const fromAll = allCarWale.filter((x) => String(x.makeMaskingName || '').toLowerCase() === slug.toLowerCase());
  return mapCarWaleItems([...perBrand, ...fromAll], url);
}

async function scrapeBikeWaleSlug(slug, allBikeWale) {
  const url = `https://www.bikewale.com/${slug}-bikes/upcoming/`;
  const state = await fetchInitialState(url);
  const perBrand = state ? findArrayByKeys(state, ['upcomingModels', 'upcomingBikes', 'upcomingCars']) : [];
  const fromAll = allBikeWale.filter((x) => String(x.makeMaskingName || '').toLowerCase() === slug.toLowerCase());
  return mapBikeWaleItems([...perBrand, ...fromAll], url);
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function scrapeGoogleNewsRss(brand, query, market, region = 'IN', limit = 6) {
  const gl = region === 'US' ? 'US' : 'IN';
  const ceid = region === 'US' ? 'US:en' : 'IN:en';
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(currentYearQuery(query))}&hl=en-${gl}&gl=${gl}&ceid=${ceid}`;
  try {
    await new Promise((resolve) => setTimeout(resolve, 700));
    let res = await fetch(rssUrl, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
    if (res.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      res = await fetch(rssUrl, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
    }
    if (!res.ok) {
      noteSourceWarning(rssUrl, `HTTP ${res.status}`);
      return [];
    }
    const xml = await res.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
    const results = [];
    const reportCutoff = Date.now() - 180 * 24 * 60 * 60 * 1000;
    for (const match of items) {
      const block = match[1];
      const title = (block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
      const link = (block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '';
      const pubDate = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '';
      const hasLaunchSignal = /\b(launch|unveil|reveal|debut|upcoming|introduc|teas|confirm|spotted|arriv|expected)\w*/i.test(title);
      if (!hasLaunchSignal || !headlineMatchesMarket(title, market)) continue;
      const headlineWithSource = decodeXmlEntities(title).trim();
      const source = decodeXmlEntities((block.match(/<source[^>]*>([\s\S]*?)<\/source>/i) || [])[1] || '').trim();
      const headline = source && headlineWithSource.toLowerCase().endsWith(` - ${source}`.toLowerCase())
        ? headlineWithSource.slice(0, -source.length - 3).trim()
        : headlineWithSource;
      const published = pubDate ? new Date(pubDate) : null;
      if (!headline || !headlineMentionsBrand(headline, brand) || !published || Number.isNaN(published.getTime()) || published.getTime() < reportCutoff || !link.trim()) continue;
      results.push({
        headline,
        publishedAt: published.toISOString(),
        publisher: source,
        source: 'Google News',
        sourceUrl: decodeXmlEntities(link.trim()),
      });
      if (results.length >= limit) break;
    }
    return results;
  } catch {
    noteSourceWarning(rssUrl, 'request could not be completed');
    return [];
  }
}

async function fetchWindowInitialState(url) {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const html = await res.text();
    const match =
      html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});\s*<\/script>/i) ||
      html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});/i);
    if (!match) return null;
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function parseTextDate(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/(\d+)(st|nd|rd|th)\b/gi, '$1').replace(/,/g, '').trim();
  const d = new Date(cleaned);
  if (!Number.isNaN(d.getTime()) && d.getFullYear() >= 2020 && d.getFullYear() <= 2035) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return { launchDate: `${yyyy}-${mm}-${dd}`, launchMonth: `${yyyy}-${mm}`, year: yyyy };
  }
  const ym = cleaned.match(/\b(202[5-9]|203[0-5])\b/);
  if (ym) {
    return { launchDate: null, launchMonth: null, year: Number(ym[1]) };
  }
  return null;
}

async function scrapeCarDekhoAll() {
  const state = await fetchWindowInitialState('https://www.cardekho.com/upcomingcars');
  return state && Array.isArray(state.items) ? state.items : [];
}

async function scrapeBikeDekhoAll() {
  const state = await fetchWindowInitialState('https://www.bikedekho.com/upcoming-bikes');
  return state && Array.isArray(state.items) ? state.items : [];
}

function mapDekhoItems(items, slug, baseHost, sourceName) {
  const target = slug.toLowerCase();
  return items
    .filter((x) => String(x.brandSlug || '').toLowerCase() === target)
    .map((item) => {
      const modelName = String(item.name || item.modelName || '').trim();
      if (!modelName) return null;
      const parsed = parseTextDate(item.launchedAt || item.startDate);
      const pathPart = item.upcomingCarUrl || item.modelUrl || '';
      const sourceUrl = pathPart ? `${baseHost}${pathPart}` : baseHost;
      return {
        vehicleModel: modelName,
        modelYear: extractModelYear(modelName, parsed),
        launchDate: parsed ? parsed.launchDate : null,
        launchMonth: parsed ? parsed.launchMonth : null,
        dateType: 'expected',
        source: sourceName,
        sourceUrl,
        confidence: parsed && parsed.launchDate ? 'exact_date' : 'estimated',
      };
    })
    .filter(Boolean);
}

async function scrapeCarTradeAll() {
  const state = await fetchWindowInitialState('https://www.cartrade.com/upcoming-cars/');
  if (!state) return [];
  return findArrayByKeys(state, ['upcomingCars', 'upcomingModels']);
}

async function scrapeHtAutoAll() {
  try {
    const res = await fetch('https://auto.hindustantimes.com/new-cars/upcoming-cars', {
      headers: HEADERS,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!match) return [];
    const data = JSON.parse(match[1]);
    return data?.props?.pageProps?.data?.searchResult?.content || [];
  } catch {
    return [];
  }
}

function mapHtAutoItems(items, slug) {
  const target = slug.toLowerCase().replace(/-/g, '');
  return items
    .filter((x) => String(x.manufacturerSlugName || '').toLowerCase().replace(/-/g, '') === target)
    .map((item) => {
      const modelName = String(item.modelName || '').trim();
      if (!modelName) return null;
      const parsed = parseTextDate(item.launchDate);
      const modelSlug = item.modelSlugName || '';
      const makeSlug = item.manufacturerSlugName || slug;
      const sourceUrl = modelSlug
        ? `https://auto.hindustantimes.com/new-cars/${makeSlug}/${modelSlug}`
        : 'https://auto.hindustantimes.com/new-cars/upcoming-cars';
      return {
        vehicleModel: modelName,
        modelYear: extractModelYear(modelName, parsed),
        launchDate: parsed ? parsed.launchDate : null,
        launchMonth: parsed ? parsed.launchMonth : null,
        dateType: 'expected',
        source: 'HT Auto',
        sourceUrl,
        confidence: parsed && parsed.launchDate ? 'exact_date' : 'estimated',
      };
    })
    .filter(Boolean);
}

async function fetchRssFeedItems(url, sourceName, marketScope) {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
    return items.map((m) => {
      const block = m[1];
      const title = decodeXmlEntities((block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i) || [])[1] || '').trim();
      const link = decodeXmlEntities((block.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i) || [])[1] || '').trim();
      const pubDate = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '';
      return { title, link, pubDate, sourceName, marketScope };
    });
  } catch {
    return [];
  }
}

function matchBrandReports(feedItems, brand, market, limit = 4) {
  const out = [];
  const reportCutoff = Date.now() - 180 * 24 * 60 * 60 * 1000;
  for (const item of feedItems) {
    if (item.marketScope && !item.marketScope.includes(market)) continue;
    const hasLaunchSignal = /\b(launch|unveil|reveal|debut|upcoming|introduc|teas|confirm|spotted|arriv|expected|2026|2027)\w*/i.test(item.title);
    if (!hasLaunchSignal || !headlineMentionsBrand(item.title, brand) || !headlineMatchesMarket(item.title, market)) continue;
    const published = item.pubDate ? new Date(item.pubDate) : null;
    if (!published || Number.isNaN(published.getTime()) || published.getTime() < reportCutoff || !item.link) continue;
    out.push({
      headline: item.title,
      publishedAt: published.toISOString(),
      publisher: item.sourceName,
      source: item.sourceName,
      sourceUrl: item.link,
    });
    if (out.length >= limit) break;
  }
  return out;
}

const RSS_FEED_SPECS = [
  ['https://www.caranddriver.com/rss/all.xml/', 'Car and Driver', ['US-4W', 'IN-4W']],
  ['https://www.motor1.com/rss/news/all/', 'Motor1', ['US-4W', 'IN-4W']],
  ['https://www.carscoops.com/feed/', 'Carscoops', ['US-4W', 'IN-4W']],
  ['https://www.thedrive.com/feed', 'The Drive', ['US-4W']],
  ['https://www.jalopnik.com/rss', 'Jalopnik', ['US-4W']],
  ['https://insideevs.com/rss/news/all/', 'InsideEVs', ['US-4W', 'IN-4W']],
  ['https://electrek.co/feed/', 'Electrek', ['US-4W', 'IN-4W']],
  ['https://cleantechnica.com/feed/', 'CleanTechnica', ['US-4W', 'IN-4W']],
  ['https://topelectricsuv.com/feed/', 'TopElectricSUV', ['US-4W', 'IN-4W']],
  ['https://gaadiwaadi.com/feed/', 'GaadiWaadi', ['IN-4W', 'IN-2W']],
  ['https://www.rushlane.com/feed/', 'RushLane', ['IN-4W', 'IN-2W']],
  ['https://www.motorbeam.com/feed/', 'MotorBeam', ['IN-4W', 'IN-2W']],
  ['https://www.motorindiaonline.in/feed/', 'Motorindia', ['IN-CE']],
  ['https://www.rideapart.com/rss/news/all/', 'RideApart', ['IN-2W']],
];

async function main() {
  const uniqueBrands = [...new Set(RAW_PRODUCTION_BRANDS)];
  const [allCarWale, allBikeWale, allCarDekho, allBikeDekho, allCarTrade, allHtAuto, ...rssFeedResults] = await Promise.all([
    scrapeCarWaleAll(),
    scrapeBikeWaleAll(),
    scrapeCarDekhoAll(),
    scrapeBikeDekhoAll(),
    scrapeCarTradeAll(),
    scrapeHtAutoAll(),
    ...RSS_FEED_SPECS.map(([url, name, scope]) => fetchRssFeedItems(url, name, scope)),
  ]);
  const allRssItems = rssFeedResults.flat();
  const carwaleCache = new Map();
  const bikewaleCache = new Map();

  const brandSummaries = [];
  const allLaunches = [];
  const newsReports = [];

  for (const brand of uniqueBrands) {
    const cfg = BRAND_CONFIG[brand] || { market: 'OTHER', newsQuery: `${brand} upcoming vehicle launch 2026 2027` };
    if (cfg.nonAutomotive) {
      brandSummaries.push({
        brand,
        market: cfg.market,
        nonAutomotive: true,
        count: 0,
        status: 'skipped_non_automotive',
      });
      continue;
    }

    let items = [];
    let brandReports = [];

    if (cfg.carwaleSlug) {
      if (!carwaleCache.has(cfg.carwaleSlug)) {
        carwaleCache.set(cfg.carwaleSlug, await scrapeCarWaleSlug(cfg.carwaleSlug, allCarWale));
      }
      items.push(...carwaleCache.get(cfg.carwaleSlug));
      items.push(...mapDekhoItems(allCarDekho, cfg.carwaleSlug, 'https://www.cardekho.com', 'CarDekho'));
      items.push(
        ...mapCarWaleItems(
          allCarTrade.filter((x) => String(x.makeMaskingName || '').toLowerCase() === cfg.carwaleSlug.toLowerCase()),
          'https://www.cartrade.com/upcoming-cars/'
        ).map((x) => ({
          ...x,
          source: 'CarTrade',
          sourceUrl: x.sourceUrl.replace('https://www.carwale.com', 'https://www.cartrade.com'),
        }))
      );
      items.push(...mapHtAutoItems(allHtAuto, cfg.carwaleSlug));
    }

    if (cfg.bikewaleSlug) {
      if (!bikewaleCache.has(cfg.bikewaleSlug)) {
        bikewaleCache.set(cfg.bikewaleSlug, await scrapeBikeWaleSlug(cfg.bikewaleSlug, allBikeWale));
      }
      items.push(...bikewaleCache.get(cfg.bikewaleSlug));
      items.push(...mapDekhoItems(allBikeDekho, cfg.bikedekhoSlug || cfg.bikewaleSlug, 'https://www.bikedekho.com', 'BikeDekho'));
    }

    items = await addBikeWaleConfidence(items.filter((item) => item.source === 'BikeWale'))
      .then((enrichedBikeWaleItems) => [
        ...items.filter((item) => item.source !== 'BikeWale'),
        ...enrichedBikeWaleItems,
      ]);

    if (cfg.newsQuery) brandReports = await scrapeGoogleNewsRss(brand, cfg.newsQuery, cfg.market, cfg.region || 'IN', 6);
    brandReports.push(...matchBrandReports(allRssItems, brand, cfg.market, 6));

    const dedup = new Map();
    for (const item of items) {
      const key = `${item.vehicleModel.toLowerCase()}::${item.modelYear}`;
      if (!dedup.has(key)) {
        dedup.set(key, {
          brand,
          market: cfg.market,
          vehicleModel: item.vehicleModel,
          modelYear: item.modelYear,
          launchDate: item.launchDate,
          launchMonth: item.launchMonth,
          dateType: item.dateType || 'expected',
          source: item.source,
          sourceUrl: item.sourceUrl,
          confidence: item.confidence,
        });
      }
    }

    const finalItems = [...dedup.values()];
    allLaunches.push(...finalItems);
    brandReports.forEach((report) => newsReports.push({ brand, market: cfg.market, ...report }));
    brandSummaries.push({
      brand,
      market: cfg.market,
      nonAutomotive: false,
      count: finalItems.length,
      reportCount: brandReports.length,
      status: finalItems.length > 0 ? 'launches_found' : brandReports.length > 0 ? 'news_only' : 'no_upcoming_found',
    });

    console.log(`[scrape] ${brand} (${cfg.market}): ${finalItems.length} vehicles`);
  }

  allLaunches.sort((a, b) => {
    const da = a.launchDate || '9999-12-31';
    const db = b.launchDate || '9999-12-31';
    return da.localeCompare(db) || a.brand.localeCompare(b.brand);
  });

  newsReports.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  if (allLaunches.length === 0 && sourceWarnings.size > 0) {
    throw new Error('No sources returned usable data; the existing dataset was left unchanged.');
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    totalRawBrands: RAW_PRODUCTION_BRANDS.length,
    totalUniqueBrands: uniqueBrands.length,
    totalVehicles: allLaunches.length,
    totalReports: newsReports.length,
    brands: brandSummaries,
    launches: allLaunches,
    reports: newsReports,
    sourceWarnings: [...sourceWarnings],
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`\nWrote ${allLaunches.length} launches and ${newsReports.length} reports across ${uniqueBrands.length} brands -> ${OUT_PATH}`);
  if (sourceWarnings.size > 0) console.warn(`[scrape] ${sourceWarnings.size} source warning(s) recorded in the dataset`);
}

main().catch((err) => {
  console.error('[scrape] Fatal error:', err);
  process.exit(1);
});
