/**
 * Livcheers Delhi Full Scraper
 * Scrapes all products from https://www.livcheers.com/delhi
 * Includes: name, brand, price, volume, rating, type, origin, image (webp), description
 * 
 * Usage:
 *   npm install
 *   npx playwright install chromium
 *   node scraper.js
 * 
 * Output: livcheers_delhi_full.json
 */

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://www.livcheers.com';
const CITY = 'delhi';

// All categories on the site
const CATEGORIES = [
  'single-malts',
  'gin',
  'rum',
  'vodka',
  'beers',
  'blended-scotch',
  'made-in-india-whisky',
  'world-whisky',
  'brandy',
  'tequila',
  'liqueurs',
  'ready-to-drink',
  'red-wine',
  'white-wine',
  'rose-wine',
  'sparkling-wine',
  'champagne',
  'sake',
];

const OUTPUT_FILE = 'livcheers_delhi_full.json';
const PROGRESS_FILE = 'scrape_progress.json';

// Delay helper
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Load progress if exists (resume support)
function loadProgress() {
  try {
    if (fs.existsSync(PROGRESS_FILE)) {
      return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf-8'));
    }
  } catch (e) {}
  return { completedCategories: [], products: [] };
}

function saveProgress(progress) {
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2), 'utf-8');
}

/**
 * Dismiss the age verification modal
 */
async function dismissAgeGate(page) {
  try {
    const btn = page.locator('text=Yes, Enter');
    if (await btn.isVisible({ timeout: 3000 })) {
      await btn.click();
      await delay(1000);
    }
  } catch (e) {
    // Already dismissed or not present
  }
}

/**
 * Scroll to bottom of category page to load all products (infinite scroll)
 */
async function scrollToLoadAll(page) {
  let previousHeight = 0;
  let retries = 0;
  const maxRetries = 5;

  while (retries < maxRetries) {
    const currentHeight = await page.evaluate(() => document.body.scrollHeight);
    
    if (currentHeight === previousHeight) {
      retries++;
      await delay(1500);
    } else {
      retries = 0;
      previousHeight = currentHeight;
    }

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await delay(2000);
  }
}

/**
 * Extract product links from a category page
 */
async function getProductLinksFromCategory(page, category) {
  const url = `${BASE_URL}/${CITY}/category/${category}`;
  console.log(`\n📂 Loading category: ${category}`);
  console.log(`   URL: ${url}`);

  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await dismissAgeGate(page);
  await delay(2000);

  // Scroll to load all products
  console.log(`   Scrolling to load all products...`);
  await scrollToLoadAll(page);

  // Extract all product links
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

  console.log(`   Found ${links.length} product links`);
  return links;
}

/**
 * Scrape individual product page for full details
 */
async function scrapeProductPage(page, productUrl) {
  try {
    await page.goto(productUrl, { waitUntil: 'networkidle', timeout: 30000 });
    await dismissAgeGate(page);
    await delay(1000);

    const product = await page.evaluate((url) => {
      const getText = (selector) => {
        const el = document.querySelector(selector);
        return el ? el.textContent.trim() : '';
      };

      // Product name - usually in h2
      const nameEl = document.querySelector('h2');
      const name = nameEl ? nameEl.textContent.trim() : '';

      // Price
      const priceText = document.body.innerText.match(/₹[\d,]+/);
      const price = priceText ? parseInt(priceText[0].replace(/[₹,]/g, '')) : null;

      // Volume - look for ML pattern
      const volumeMatch = document.body.innerText.match(/(\d+ML)/i);
      const volume = volumeMatch ? volumeMatch[1].toUpperCase() : '';

      // Rating - try multiple selectors
      let rating = null;
      const ratingEl = document.querySelector('a[href*="/reviews/"]');
      if (ratingEl) {
        const parsed = parseFloat(ratingEl.textContent.trim());
        if (!isNaN(parsed)) rating = parsed;
      }
      if (!rating) {
        const ratingMatch = document.body.innerText.match(/(\d\.\d)\s*$/m);
        if (ratingMatch) rating = parseFloat(ratingMatch[1]);
      }

      // Brand
      const brandLink = document.querySelector('a[href*="/brand/"]');
      const brand = brandLink ? brandLink.textContent.replace('Brand:', '').trim() : '';

      // Image - look for the product image (webp)
      let imageUrl = '';
      const imgs = document.querySelectorAll('img[src*="static.livcheers.com/static/content/images/liquor"]');
      if (imgs.length > 0) {
        imageUrl = imgs[0].getAttribute('src') || '';
      }

      // Description
      let description = '';
      const bodyText = document.body.innerText;
      const descMatch = bodyText.match(/Description:\s*([\s\S]*?)(?:\.\.\.see more|Tasting Notes:|People also)/);
      if (descMatch) {
        description = descMatch[1].trim().replace(/\s+/g, ' ');
      }

      // Tasting Notes
      let tastingNotes = '';
      const tastingMatch = bodyText.match(/Tasting Notes:\s*([\s\S]*?)(?:People also viewed|Currently viewing|Rate this)/);
      if (tastingMatch) {
        tastingNotes = tastingMatch[1].trim().replace(/\s+/g, ' ').replace(/\s*\.\.\.see more\s*$/, '');
      }

      // Type
      let type = '';
      const typeMatch = bodyText.match(/Type:\s*(\w[\w\s]*?)(?:\s{2,}|What|$)/);
      if (typeMatch) {
        type = typeMatch[1].trim();
      }

      // Origin / Country - look for flag image alt text or nearby text
      let origin = '';
      const flagImg = document.querySelector('img[src*="flagcdn.com"]');
      if (flagImg) {
        origin = flagImg.getAttribute('alt') || '';
      }

      return {
        name,
        brand,
        price_inr: price,
        volume,
        rating,
        type,
        origin,
        image_url: imageUrl,
        description,
        tasting_notes: tastingNotes,
        product_url: url,
      };
    }, productUrl);

    return product;
  } catch (err) {
    console.log(`   ⚠️  Error scraping ${productUrl}: ${err.message}`);
    return null;
  }
}

/**
 * Main scraper function
 */
async function main() {
  console.log('🍺 Livcheers Delhi Full Scraper');
  console.log('================================\n');

  // Load previous progress
  const progress = loadProgress();
  console.log(`Resuming from progress: ${progress.completedCategories.length} categories done, ${progress.products.length} products scraped\n`);

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1920, height: 1080 },
  });

  const page = await context.newPage();

  // Collect all product URLs by category
  const categoryData = {};
  let allProductUrls = new Set(progress.products.map(p => p.product_url));

  for (const category of CATEGORIES) {
    if (progress.completedCategories.includes(category)) {
      console.log(`⏭️  Skipping ${category} (already done)`);
      continue;
    }

    try {
      const links = await getProductLinksFromCategory(page, category);
      categoryData[category] = links;

      // Scrape each product in this category
      let count = 0;
      for (const link of links) {
        // Skip if already scraped
        if (allProductUrls.has(link)) {
          count++;
          continue;
        }

        const product = await scrapeProductPage(page, link);
        if (product && product.name) {
          product.category = category;
          progress.products.push(product);
          allProductUrls.add(link);
          count++;
          
          if (count % 10 === 0) {
            console.log(`   ✅ ${count}/${links.length} products scraped`);
            saveProgress(progress); // Save periodically
          }
        }

        // Be respectful - add delay between requests
        await delay(1500 + Math.random() * 1000);
      }

      progress.completedCategories.push(category);
      saveProgress(progress);
      console.log(`   ✅ Category ${category} complete: ${count} products`);

    } catch (err) {
      console.log(`   ❌ Error in category ${category}: ${err.message}`);
      saveProgress(progress); // Save what we have
    }
  }

  await browser.close();

  // Build final output
  const output = {
    source: `${BASE_URL}/${CITY}`,
    city: 'Delhi',
    scraped_date: new Date().toISOString().split('T')[0],
    disclaimer: 'Prices aggregated from multiple public sources. Actual prices may vary. Visit local retailers for latest information.',
    total_products: progress.products.length,
    categories: {},
  };

  // Group products by category
  for (const product of progress.products) {
    const cat = product.category || 'uncategorized';
    if (!output.categories[cat]) {
      output.categories[cat] = {
        name: cat.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
        url: `${BASE_URL}/${CITY}/category/${cat}`,
        products: [],
      };
    }
    // Remove category field from product (it's in the parent)
    const { category, ...productData } = product;
    output.categories[cat].products.push(productData);
  }

  // Add product count per category
  for (const cat of Object.values(output.categories)) {
    cat.product_count = cat.products.length;
  }

  // Write final JSON
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(output, null, 2), 'utf-8');

  console.log(`\n================================`);
  console.log(`✅ Scraping complete!`);
  console.log(`📁 Output: ${OUTPUT_FILE}`);
  console.log(`📊 Total products: ${progress.products.length}`);
  console.log(`📂 Categories: ${Object.keys(output.categories).length}`);
  console.log(`\nBreakdown:`);
  for (const [key, cat] of Object.entries(output.categories)) {
    console.log(`   ${cat.name}: ${cat.product_count} products`);
  }

  // Clean up progress file
  if (fs.existsSync(PROGRESS_FILE)) {
    fs.unlinkSync(PROGRESS_FILE);
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
