/**
 * Livcheers FAST Scraper - All Cities
 * Parallel scraping with proper volume/price pairs, rating, and image extraction
 * 
 * Usage:
 *   node scraper_fast.js              → scrape ALL cities
 *   node scraper_fast.js delhi        → scrape single city
 *   node scraper_fast.js delhi 8      → single city, 8 parallel tabs
 */
const { chromium } = require('playwright');
const fs = require('fs');

const BASE_URL = 'https://www.livcheers.com';
const CONCURRENCY = parseInt(process.argv[3]) || 6;

const ALL_CITIES = [
  'goa',
  'jaipur','jodhpur','kota','udaipur',
  'lucknow','agra','ghaziabad','kanpur','noida',
  'delhi',
  'gurgaon','faridabad',
  'kolkata','asansol',
  'bangalore','hubli-dharwad','mangalore','mysore',
  'hyderabad','warangal',
  'mumbai','nagpur','nashik','pune','thane',
  'bhopal','gwalior','indore','jabalpur',
];

const CATEGORIES = [
  'single-malts','gin','rum','vodka','beers',
  'blended-scotch','made-in-india-whisky','world-whisky',
  'brandy','tequila','liqueurs','ready-to-drink',
];

const delay = (ms) => new Promise(r => setTimeout(r, ms));
function getProgressFile(city) { return `scrape_progress_${city}.json`; }
function getOutputFile(city) { return `livcheers_${city}_full.json`; }

function loadProgress(city) {
  try {
    const f = getProgressFile(city);
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf-8'));
  } catch (e) {}
  return { completedCategories: [], products: [] };
}

function saveProgress(city, progress) {
  fs.writeFileSync(getProgressFile(city), JSON.stringify(progress), 'utf-8');
}

async function scrollToLoadAll(page) {
  let prev = 0, retries = 0;
  while (retries < 3) {
    const h = await page.evaluate(() => document.body.scrollHeight);
    if (h === prev) retries++; else { retries = 0; prev = h; }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await delay(800);
  }
}

async function getProductLinks(page, city, category) {
  const url = `${BASE_URL}/${city}/category/${category}`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
  await delay(1000);
  await scrollToLoadAll(page);
  return await page.evaluate((c) => {
    const set = new Set();
    document.querySelectorAll(`a[href*="/${c}/liquor/"]`).forEach(a => {
      const href = a.getAttribute('href');
      if (href) set.add(href.startsWith('http') ? href : `https://www.livcheers.com${href}`);
    });
    return [...set];
  }, city);
}

async function scrapeProduct(page, url) {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await delay(1000);
    return await page.evaluate((productUrl) => {
      const name = document.querySelector('h2')?.textContent?.trim() || '';
      const brandLink = document.querySelector('a[href*="/brand/"]');
      const brand = brandLink ? brandLink.textContent.replace('Brand:', '').trim() : '';

      // Rating
      let rating = null;
      const ratingEl = document.querySelector('a[href*="/reviews/"]');
      if (ratingEl) {
        const m = ratingEl.textContent.match(/(\d\.\d)/);
        if (m) rating = parseFloat(m[1]);
      }

      // Volumes (links styled as volume buttons)
      const volumes = [];
      document.querySelectorAll('a').forEach(a => {
        const text = a.textContent.trim();
        if (/^\d+ML$/i.test(text)) {
          const href = a.getAttribute('href') || '';
          const full = href.startsWith('http') ? href : `https://www.livcheers.com${href}`;
          const active = a.className.includes('font-semibold');
          volumes.push({ volume: text.toUpperCase(), url: full, is_current: active });
        }
      });

      // Price
      const priceMatch = document.body.innerText.match(/₹[\d,]+/);
      const price = priceMatch ? parseInt(priceMatch[0].replace(/[₹,]/g, '')) : null;

      // Current volume
      let volume = '';
      if (volumes.length > 0) {
        const active = volumes.find(v => v.is_current);
        volume = active ? active.volume : volumes[0].volume;
      } else {
        const vm = document.body.innerText.match(/(\d+)\s*ML/i);
        volume = vm ? vm[1] + 'ML' : '';
      }

      // Image
      let image_url = '';
      for (const img of document.querySelectorAll('img[src*="static.livcheers.com"]')) {
        const src = img.getAttribute('src') || '';
        if (src.includes('/liquor/')) { image_url = src; break; }
      }
      if (!image_url) {
        for (const img of document.querySelectorAll('img[src*="static.livcheers.com"]')) {
          const src = img.getAttribute('src') || '';
          if (src.includes('/content/') && !src.includes('/brand/') && !src.includes('/creator/') && !src.includes('/feeds/')) {
            image_url = src; break;
          }
        }
      }

      // Type, Origin, Description, Tasting Notes, Botanicals
      const body = document.body.innerText;
      let type = '';
      const tm = body.match(/Type:\s*\n?\s*(\w[\w\s&'-]*?)(?:\n|What)/i);
      if (tm) type = tm[1].trim();

      let origin = '';
      const flag = document.querySelector('img[src*="flagcdn.com"]');
      if (flag) origin = flag.getAttribute('alt') || '';

      let description = '';
      const dm = body.match(/Description[:\s]*([\s\S]*?)(?:\.\.\.see more|Tasting Notes|People also|Rate this)/i);
      if (dm) description = dm[1].trim().replace(/\s+/g, ' ');

      let tasting_notes = '';
      const tn = body.match(/Tasting Notes[:\s]*([\s\S]*?)(?:People also|Currently viewing|Rate this|$)/i);
      if (tn) tasting_notes = tn[1].trim().replace(/\s+/g, ' ').substring(0, 500);

      let botanicals = '';
      const bm = body.match(/Botanicals[:\s]*([\s\S]*?)(?:\n\n|Description|Tasting)/i);
      if (bm) botanicals = bm[1].trim().replace(/\s+/g, ' ');

      const other_volumes = volumes.filter(v => !v.is_current).map(v => ({ volume: v.volume, url: v.url }));

      return { name, brand, rating, price_inr: price, volume, type, origin, image_url, description, tasting_notes, botanicals, other_volumes, product_url: productUrl };
    }, url);
  } catch (e) {
    return null;
  }
}

async function scrapeVariantPrice(page, variantUrl) {
  try {
    await page.goto(variantUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await delay(500);
    return await page.evaluate(() => {
      const m = document.body.innerText.match(/₹[\d,]+/);
      return m ? parseInt(m[0].replace(/[₹,]/g, '')) : null;
    });
  } catch (e) { return null; }
}

async function scrapeInParallel(context, urls, category, city, progress) {
  const done_set = new Set(progress.products.map(p => p.product_url));
  const todo = urls.filter(u => !done_set.has(u));
  if (!todo.length) { console.log(`   All ${urls.length} already done`); return; }
  console.log(`   Scraping ${todo.length} products (${CONCURRENCY}x parallel)...`);

  for (let i = 0; i < todo.length; i += CONCURRENCY) {
    const batch = todo.slice(i, i + CONCURRENCY);
    const results = await Promise.all(batch.map(async (url) => {
      const page = await context.newPage();
      try {
        const product = await scrapeProduct(page, url);
        if (product && product.other_volumes && product.other_volumes.length > 0) {
          const variants = [{ volume: product.volume, price_inr: product.price_inr }];
          for (const v of product.other_volumes) {
            const p = await scrapeVariantPrice(page, v.url);
            variants.push({ volume: v.volume, price_inr: p });
          }
          product.variants = variants;
        } else if (product) {
          product.variants = [{ volume: product.volume, price_inr: product.price_inr }];
        }
        if (product) delete product.other_volumes;
        return product;
      } finally { await page.close(); }
    }));

    for (const p of results) {
      if (p && p.name) { p.category = category; progress.products.push(p); }
    }
    const done = Math.min(i + CONCURRENCY, todo.length);
    process.stdout.write(`\r   ✅ ${done}/${todo.length}`);
    if (done % 18 === 0 || done === todo.length) saveProgress(city, progress);
    await delay(200);
  }
  console.log('');
}

async function scrapeCity(city) {
  console.log(`\n${'='.repeat(50)}`);
  console.log(`🏙️  ${city.toUpperCase()}`);
  console.log('='.repeat(50));

  const progress = loadProgress(city);
  if (progress.products.length) console.log(`   Resume: ${progress.completedCategories.length} cats, ${progress.products.length} products`);

  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage'] });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1920, height: 1080 },
  });
  await context.addCookies([{ name: 'lc_ucs_livcheers', value: city, domain: 'www.livcheers.com', path: '/' }]);
  await context.addInitScript(() => { sessionStorage.setItem('ageValid', 'true'); });

  const mainPage = await context.newPage();

  for (const cat of CATEGORIES) {
    if (progress.completedCategories.includes(cat)) { console.log(`   ⏭️  ${cat}`); continue; }
    console.log(`   📂 ${cat}`);
    try {
      const links = await getProductLinks(mainPage, city, cat);
      console.log(`   Found ${links.length} products`);
      if (links.length) await scrapeInParallel(context, links, cat, city, progress);
      progress.completedCategories.push(cat);
      saveProgress(city, progress);
    } catch (e) { console.log(`   ❌ ${e.message}`); saveProgress(city, progress); }
  }

  await browser.close();

  // Write output
  const output = {
    source: `${BASE_URL}/${city}`, city: city.charAt(0).toUpperCase() + city.slice(1),
    scraped_date: new Date().toISOString().split('T')[0],
    disclaimer: 'Prices aggregated from multiple public sources. Actual prices may vary.',
    total_products: progress.products.length, categories: {},
  };
  for (const p of progress.products) {
    const c = p.category || 'other';
    if (!output.categories[c]) output.categories[c] = { name: c.replace(/-/g,' ').replace(/\b\w/g,x=>x.toUpperCase()), url: `${BASE_URL}/${city}/category/${c}`, products: [] };
    const { category, ...data } = p;
    output.categories[c].products.push(data);
  }
  for (const c of Object.values(output.categories)) c.product_count = c.products.length;

  fs.writeFileSync(getOutputFile(city), JSON.stringify(output, null, 2), 'utf-8');
  const pf = getProgressFile(city);
  if (fs.existsSync(pf)) fs.unlinkSync(pf);
  console.log(`   ✅ ${city}: ${progress.products.length} products → ${getOutputFile(city)}`);
  return progress.products.length;
}

async function main() {
  const start = Date.now();
  const arg = process.argv[2];
  const cities = (arg && arg !== 'all') ? [arg] : ALL_CITIES;

  console.log(`🍺 Livcheers Scraper | Cities: ${cities.length} | Concurrency: ${CONCURRENCY}`);
  let total = 0;
  for (const city of cities) {
    // Skip if already completed
    const outFile = getOutputFile(city);
    if (fs.existsSync(outFile) && fs.statSync(outFile).size > 500) {
      console.log(`⏭️  ${city} already done (${outFile})`);
      continue;
    }
    try { total += await scrapeCity(city); }
    catch (e) { console.log(`   ❌ ${city}: ${e.message}`); }
  }
  const mins = ((Date.now() - start) / 60000).toFixed(1);
  console.log(`\n🎉 DONE! ${total} products, ${cities.length} cities, ${mins} min`);
}

main().catch(e => { console.error('Fatal:', e); process.exit(1); });
