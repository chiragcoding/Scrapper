/**
 * Livcheers Delhi FAST Scraper
 * Uses parallel tabs (concurrency) to scrape much faster
 * 
 * Usage: node scraper_fast.js
 * Output: livcheers_delhi_full.json
 */

const { chromium } = require('playwright');
const fs = require('fs');

const BASE_URL = 'https://www.livcheers.com';
const CITY = process.argv[2] || 'delhi'; // Pass city as argument: node scraper_fast.js mumbai
const CONCURRENCY = parseInt(process.argv[3]) || 5; // Optional concurrency: node scraper_fast.js delhi 8
const OUTPUT_FILE = `livcheers_${CITY}_full.json`;
const PROGRESS_FILE = `scrape_progress_${CITY}.json`;

const CATEGORIES = [
  'single-malts', 'gin', 'rum', 'vodka', 'beers',
  'blended-scotch', 'made-in-india-whisky', 'world-whisky',
  'brandy', 'tequila', 'liqueurs', 'ready-to-drink',
];

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function loadProgress() {
  try {
    if (fs.existsSync(PROGRESS_FILE)) {
      return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf-8'));
    }
  } catch (e) {}
  return { completedCategories: [], products: [] };
}

function saveProgress(progress) {
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify(progress), 'utf-8');
}

async function dismissAgeGate(page) {
  try {
    const btn = page.locator('text=Yes, Enter');
    if (await btn.isVisible({ timeout: 2000 })) {
      await btn.click();
      await delay(500);
    }
  } catch (e) {}
}

async function scrollToLoadAll(page) {
  let previousHeight = 0;
  let retries = 0;

  while (retries < 3) {
    const currentHeight = await page.evaluate(() => document.body.scrollHeight);
    if (currentHeight === previousHeight) {
      retries++;
    } else {
      retries = 0;
      previousHeight = currentHeight;
    }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await delay(1000);
  }
}

async function getProductLinksFromCategory(page, category) {
  const url = `${BASE_URL}/${CITY}/category/${category}`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await dismissAgeGate(page);
  await delay(1000);
  await scrollToLoadAll(page);

  const links = await page.evaluate((city) => {
    const anchors = document.querySelectorAll(`a[href*="/${city}/liquor/"]`);
    const uniqueLinks = new Set();
    anchors.forEach(a => {
      const href = a.getAttribute('href');
      if (href && href.includes('/liquor/')) {
        uniqueLinks.add(href.startsWith('http') ? href : `https://www.livcheers.com${href}`);
      }
    });
    return Array.from(uniqueLinks);
  }, CITY);

  return links;
}

async function scrapeProductPage(page, productUrl) {
  try {
    await page.goto(productUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await dismissAgeGate(page);
    await delay(800);

    const product = await page.evaluate((url) => {
      const nameEl = document.querySelector('h2');
      const name = nameEl ? nameEl.textContent.trim() : '';

      const priceText = document.body.innerText.match(/₹[\d,]+/);
      const price = priceText ? parseInt(priceText[0].replace(/[₹,]/g, '')) : null;

      const volumeMatch = document.body.innerText.match(/(\d+)\s*ML/i);
      const volume = volumeMatch ? volumeMatch[1] + 'ML' : '';

      const ratingEl = document.querySelector('a[href*="/reviews/"]');
      const rating = ratingEl ? parseFloat(ratingEl.textContent.trim()) : null;

      const brandLink = document.querySelector('a[href*="/brand/"]');
      const brand = brandLink ? brandLink.textContent.replace('Brand:', '').trim() : '';

      let imageUrl = '';
      const imgs = document.querySelectorAll('img[src*="static.livcheers.com"]');
      for (const img of imgs) {
        const src = img.getAttribute('src') || '';
        if (src.includes('/liquor/') || src.includes('/content/')) {
          imageUrl = src;
          break;
        }
      }

      const bodyText = document.body.innerText;

      let description = '';
      const descMatch = bodyText.match(/Description[:\s]*([\s\S]*?)(?:\.\.\.see more|Tasting Notes|Type:|People also|Rate this)/i);
      if (descMatch) description = descMatch[1].trim().replace(/\s+/g, ' ');

      let tastingNotes = '';
      const tastingMatch = bodyText.match(/Tasting Notes[:\s]*([\s\S]*?)(?:People also|Currently viewing|Rate this|$)/i);
      if (tastingMatch) tastingNotes = tastingMatch[1].trim().replace(/\s+/g, ' ').substring(0, 500);

      let type = '';
      const typeMatch = bodyText.match(/Type[:\s]*(\w[\w\s&]*?)(?:\n|\s{2,}|What|ABV)/i);
      if (typeMatch) type = typeMatch[1].trim();

      let origin = '';
      const flagImg = document.querySelector('img[src*="flagcdn.com"]');
      if (flagImg) origin = flagImg.getAttribute('alt') || '';

      let abv = '';
      const abvMatch = bodyText.match(/ABV[:\s]*([\d.]+%?)/i);
      if (abvMatch) abv = abvMatch[1].includes('%') ? abvMatch[1] : abvMatch[1] + '%';

      return { name, brand, price_inr: price, volume, rating, type, origin, abv, image_url: imageUrl, description, tasting_notes: tastingNotes, product_url: url };
    }, productUrl);

    return product;
  } catch (err) {
    return null;
  }
}

/**
 * Process URLs in parallel batches
 */
async function scrapeInParallel(context, urls, category, progress) {
  const results = [];
  const alreadyScraped = new Set(progress.products.map(p => p.product_url));
  const toScrape = urls.filter(u => !alreadyScraped.has(u));

  console.log(`   Scraping ${toScrape.length} new products (${urls.length - toScrape.length} already done)...`);

  for (let i = 0; i < toScrape.length; i += CONCURRENCY) {
    const batch = toScrape.slice(i, i + CONCURRENCY);
    
    const batchResults = await Promise.all(
      batch.map(async (url) => {
        const page = await context.newPage();
        try {
          const product = await scrapeProductPage(page, url);
          return product;
        } finally {
          await page.close();
        }
      })
    );

    for (const product of batchResults) {
      if (product && product.name) {
        product.category = category;
        progress.products.push(product);
        results.push(product);
      }
    }

    const done = Math.min(i + CONCURRENCY, toScrape.length);
    process.stdout.write(`\r   ✅ ${done}/${toScrape.length} products`);

    // Save progress every 20 products
    if (done % 20 === 0 || done === toScrape.length) {
      saveProgress(progress);
    }

    // Small delay between batches to not overwhelm the server
    await delay(500);
  }

  console.log('');
  return results;
}

async function main() {
  console.log(`🍺 Livcheers ${CITY.toUpperCase()} FAST Scraper (${CONCURRENCY}x parallel)`);
  console.log('==============================================\n');

  const progress = loadProgress();
  console.log(`Resume: ${progress.completedCategories.length} categories done, ${progress.products.length} products\n`);

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1920, height: 1080 },
  });

  const mainPage = await context.newPage();

  for (const category of CATEGORIES) {
    if (progress.completedCategories.includes(category)) {
      console.log(`⏭️  Skip: ${category} (done)`);
      continue;
    }

    console.log(`\n📂 ${category}`);
    try {
      const links = await getProductLinksFromCategory(mainPage, category);
      console.log(`   Found ${links.length} products`);

      await scrapeInParallel(context, links, category, progress);

      progress.completedCategories.push(category);
      saveProgress(progress);
      console.log(`   ✅ Done!`);
    } catch (err) {
      console.log(`   ❌ Error: ${err.message}`);
      saveProgress(progress);
    }
  }

  await browser.close();

  // Build final output
  const output = {
    source: `${BASE_URL}/${CITY}`,
    city: 'Delhi',
    scraped_date: new Date().toISOString().split('T')[0],
    disclaimer: 'Prices aggregated from multiple public sources. Actual prices may vary.',
    total_products: progress.products.length,
    categories: {},
  };

  for (const product of progress.products) {
    const cat = product.category || 'uncategorized';
    if (!output.categories[cat]) {
      output.categories[cat] = {
        name: cat.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
        url: `${BASE_URL}/${CITY}/category/${cat}`,
        products: [],
      };
    }
    const { category, ...productData } = product;
    output.categories[cat].products.push(productData);
  }

  for (const cat of Object.values(output.categories)) {
    cat.product_count = cat.products.length;
  }

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(output, null, 2), 'utf-8');

  console.log(`\n==============================================`);
  console.log(`✅ DONE! Output: ${OUTPUT_FILE}`);
  console.log(`📊 Total: ${progress.products.length} products`);
  for (const [key, cat] of Object.entries(output.categories)) {
    console.log(`   ${cat.name}: ${cat.product_count}`);
  }

  if (fs.existsSync(PROGRESS_FILE)) fs.unlinkSync(PROGRESS_FILE);
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
