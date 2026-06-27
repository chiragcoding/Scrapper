/**
 * Temu Comprehensive Scraper v5 (Interactive)
 * 
 * Strategy:
 *   1. Opens browser and waits for you to solve CAPTCHA + login manually
 *   2. Once logged in, scrapes across all categories automatically
 *   3. Uses both DOM extraction and API interception for maximum data
 * 
 * Usage:
 *   node temu_scraper.js                     → scrape with manual login
 *   node temu_scraper.js 3                   → 3 parallel tabs
 *   node temu_scraper.js 3 100              → 3 tabs, max 100 per search term
 * 
 * Output: temu_all_products.json (combined) + per-category files
 */
const { chromium } = require('playwright');
const fs = require('fs');

const BASE_URL = 'https://www.temu.com';
const CONCURRENCY = parseInt(process.argv[2]) || 2;
const MAX_PRODUCTS_PER_SEARCH = parseInt(process.argv[3]) || 100;

// Comprehensive search terms to cover all major categories
const SEARCH_TERMS = [
  // Fashion
  { name: "Women's Dresses", search: "women dresses" },
  { name: "Women's Tops & Blouses", search: "women tops blouses" },
  { name: "Women's Pants & Leggings", search: "women pants leggings" },
  { name: "Women's Activewear", search: "women activewear yoga" },
  { name: "Men's T-Shirts", search: "men t-shirts casual" },
  { name: "Men's Shirts", search: "men shirts formal" },
  { name: "Men's Pants", search: "men pants jeans" },
  { name: "Men's Jackets", search: "men jackets coats" },
  // Shoes & Accessories
  { name: "Women's Shoes", search: "women shoes heels sandals" },
  { name: "Men's Sneakers", search: "men sneakers shoes" },
  { name: "Handbags & Purses", search: "handbags purses crossbody" },
  { name: "Backpacks", search: "backpacks bags travel" },
  { name: "Jewelry & Necklaces", search: "jewelry necklace ring" },
  { name: "Watches", search: "watches smart watch digital" },
  { name: "Sunglasses", search: "sunglasses eyewear fashion" },
  // Electronics
  { name: "Wireless Earbuds", search: "wireless earbuds headphones bluetooth" },
  { name: "Phone Cases", search: "phone case iphone samsung" },
  { name: "Chargers & Cables", search: "charger cable usb type-c" },
  { name: "Smart Watches", search: "smart watch fitness tracker" },
  { name: "Speakers & Audio", search: "bluetooth speaker portable" },
  { name: "LED & Lights", search: "LED strip lights fairy lights" },
  { name: "Tablets & Accessories", search: "tablet accessories stand" },
  // Home & Kitchen
  { name: "Home Decor", search: "home decor wall art canvas" },
  { name: "Kitchen Gadgets", search: "kitchen gadgets tools organizer" },
  { name: "Bedding & Pillows", search: "bedding duvet cover pillowcase" },
  { name: "Bathroom Accessories", search: "bathroom accessories organizer" },
  { name: "Storage & Organization", search: "storage boxes organizer bins" },
  // Beauty & Health
  { name: "Skincare", search: "skincare serum moisturizer" },
  { name: "Makeup", search: "makeup foundation lipstick eyeshadow" },
  { name: "Hair Tools", search: "hair straightener curler dryer" },
  { name: "Nail Art", search: "nail art gel polish stickers" },
  // Sports & Outdoors
  { name: "Fitness Equipment", search: "fitness equipment dumbbells resistance" },
  { name: "Yoga & Pilates", search: "yoga mat pilates accessories" },
  { name: "Camping Gear", search: "camping tent sleeping bag outdoor" },
  { name: "Cycling", search: "cycling accessories bike lights gloves" },
  // Others
  { name: "Toys & Games", search: "toys games puzzles kids" },
  { name: "Baby & Kids Clothing", search: "baby clothes kids clothing" },
  { name: "Pet Supplies", search: "pet dog cat toys accessories" },
  { name: "Car Accessories", search: "car accessories interior gadgets" },
  { name: "Tools & Hardware", search: "power tools drill screwdriver" },
  { name: "Office & Stationery", search: "office supplies stationery desk" },
];

const delay = (ms) => new Promise(r => setTimeout(r, ms + Math.random() * 500));
function getSlug(name) { return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

/**
 * Creates stealth browser context
 */
async function createStealthContext(browser) {
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    viewport: null,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    extraHTTPHeaders: { 'Accept-Language': 'en-US,en;q=0.9' },
    storageState: fs.existsSync('temu_session.json') ? 'temu_session.json' : undefined,
  });

  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
    Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
    window.chrome = { runtime: {} };
  });

  return context;
}

/**
 * Dismiss popups
 */
async function dismissPopups(page) {
  for (let i = 0; i < 3; i++) {
    try { await page.keyboard.press('Escape'); await delay(300); } catch(e) {}
  }
  try {
    const btns = await page.$$('[aria-label="Close"], [aria-label="close"]');
    for (const b of btns) { try { await b.click({ timeout: 500 }); } catch(e) {} }
  } catch(e) {}
}

/**
 * Wait for the user to complete verification + login
 */
async function waitForUserReady(page) {
  console.log('\n' + '='.repeat(60));
  console.log('🔐 ACTION REQUIRED IN THE BROWSER WINDOW:');
  console.log('='.repeat(60));
  console.log('   1. Solve the CAPTCHA/verification if shown');
  console.log('   2. Log in to your Temu account (or create one)');
  console.log('   3. Make sure you can see the homepage with products');
  console.log('');
  console.log('   ⏳ The scraper will automatically detect when you\'re ready...');
  console.log('   (Maximum wait: 10 minutes)');
  console.log('='.repeat(60));

  // Wait until URL is no longer verification or login page
  const maxWait = 600000; // 10 minutes
  const startTime = Date.now();
  
  while (Date.now() - startTime < maxWait) {
    const url = page.url();
    
    // Check if URL is past verification/login
    const isOnBlockedPage = url.includes('verification') || url.includes('login') || url.includes('bgn_');
    
    if (!isOnBlockedPage) {
      // We're past login! Give page a moment to load
      await delay(3000);
      console.log('\n   ✅ Login successful! Products detected. Starting scrape...\n');
      // Save session for future runs
      try {
        const state = await page.context().storageState();
        fs.writeFileSync('temu_session.json', JSON.stringify(state));
        console.log('   💾 Session saved (won\'t need login next time)\n');
      } catch(e) {}
      return true;
    }
    
    // Also check if products appeared on the page (some logins redirect back with products)
    const hasProducts = await page.evaluate(() => {
      let count = 0;
      document.querySelectorAll('a[href]').forEach(a => {
        const href = a.getAttribute('href') || '';
        if (/g-\d{6,}\.html/.test(href)) count++;
      });
      return count > 3;
    }).catch(() => false);
    
    if (hasProducts) {
      console.log('\n   ✅ Products detected on page! Starting scrape...\n');
      try {
        const state = await page.context().storageState();
        fs.writeFileSync('temu_session.json', JSON.stringify(state));
        console.log('   💾 Session saved (won\'t need login next time)\n');
      } catch(e) {}
      return true;
    }
    
    await delay(2000);
  }

  console.log('\n   ⚠️ Timeout waiting for login. Attempting to continue anyway...\n');
  return false;
}

/**
 * Scroll and collect products from a page
 */
async function scrollAndCollect(page, maxProducts) {
  const allProducts = new Map();
  let noNewCount = 0;

  for (let scroll = 0; scroll < 50; scroll++) {
    const products = await extractProducts(page);
    
    let newAdded = 0;
    for (const p of products) {
      const key = p.product_id || p.url;
      if (key && !allProducts.has(key)) {
        allProducts.set(key, p);
        newAdded++;
      }
    }

    if (allProducts.size >= maxProducts) break;
    if (newAdded === 0) {
      noNewCount++;
      if (noNewCount >= 5) break;
    } else {
      noNewCount = 0;
    }

    await page.evaluate(() => window.scrollBy(0, window.innerHeight * 0.8));
    await delay(1000 + Math.random() * 500);

    if (scroll % 3 === 0) {
      await page.mouse.move(200 + Math.random() * 1000, 200 + Math.random() * 500);
    }
  }

  return [...allProducts.values()];
}

/**
 * Extract product data from current page
 */
async function extractProducts(page) {
  return await page.evaluate(() => {
    const products = [];
    const seenUrls = new Set();

    // Find all links with Temu product URL pattern
    document.querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href') || '';
      
      // Temu product URLs: contain "g-" followed by digits + .html
      // Or various other patterns with goods/product IDs
      if (!(href.includes('.html') && /g-\d{6,}/.test(href))) return;
      
      const fullUrl = href.startsWith('http') ? href.split('?')[0] : `https://www.temu.com${href}`.split('?')[0];
      if (seenUrls.has(fullUrl)) return;
      seenUrls.add(fullUrl);

      const idMatch = href.match(/g-(\d+)\.html/);
      const goodsId = idMatch ? idMatch[1] : null;

      // Get the product card (walk up DOM)
      let container = a;
      for (let i = 0; i < 5; i++) {
        if (container.parentElement && container.parentElement.tagName !== 'BODY') {
          container = container.parentElement;
        }
      }

      const product = { url: fullUrl };
      if (goodsId) product.product_id = goodsId;

      const text = container.innerText || '';

      // Title (non-price, non-navigation text)
      const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 5);
      const titleLines = lines.filter(l =>
        l.length > 8 && l.length < 200 &&
        !l.match(/^[\$€£₹CA\d%.,\s\-]+$/i) &&
        !l.match(/^\d+[Kk+]?\s*(sold|bought|reviews?)/i) &&
        !l.match(/^(free|ship|return|deliver|sign|login|cart|add)/i)
      );
      if (titleLines.length > 0) product.title = titleLines[0];

      // Prices (handle CA$, $, etc.)
      const prices = text.match(/(?:CA\s*\$|\$|€|£|₹)\s*[\d,.]+/g) || [];
      if (prices.length >= 1) {
        product.price_text = prices[0].trim();
        product.price = parseFloat(prices[0].replace(/[^\d.]/g, ''));
      }
      if (prices.length >= 2) {
        const p2 = parseFloat(prices[1].replace(/[^\d.]/g, ''));
        if (p2 > (product.price || 0)) product.original_price = p2;
      }

      // Discount
      const discMatch = text.match(/(\d+)%\s*off/i) || text.match(/-(\d+)%/);
      if (discMatch) product.discount = discMatch[0];

      // Sold count
      const soldMatch = text.match(/([\d,.]+[Kk+]*)\s*(?:sold|bought)/i);
      if (soldMatch) product.sold_count = soldMatch[1];

      // Rating
      const rateMatch = text.match(/(\d\.\d)\s/);
      if (rateMatch && parseFloat(rateMatch[1]) >= 1 && parseFloat(rateMatch[1]) <= 5) {
        product.rating = parseFloat(rateMatch[1]);
      }

      // Image
      const imgs = container.querySelectorAll('img[src]');
      for (const img of imgs) {
        const src = img.getAttribute('src') || '';
        if ((src.includes('img.kwcdn.com') || src.includes('commimg')) &&
            !src.includes('icon') && !src.includes('logo') && !src.includes('avatar') && !src.includes('payment')) {
          product.image_url = src;
          break;
        }
      }

      if (product.title || product.price) {
        products.push(product);
      }
    });

    return products;
  });
}

/**
 * Setup API interception
 */
function setupApiCapture(page) {
  const captured = [];
  
  page.on('response', async (response) => {
    try {
      const url = response.url();
      const ct = response.headers()['content-type'] || '';
      if (!ct.includes('json') || response.status() !== 200) return;
      
      if (url.includes('/api/') && (url.includes('goods') || url.includes('search') || url.includes('recommend') || url.includes('feed') || url.includes('list'))) {
        const body = await response.json().catch(() => null);
        if (body) extractApiProducts(body, captured);
      }
    } catch(e) {}
  });

  return captured;
}

function extractApiProducts(obj, results, depth = 0) {
  if (depth > 8 || !obj) return;
  
  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (item && typeof item === 'object') {
        const title = item.goods_name || item.goodsName || item.title || item.name || '';
        const id = item.goods_id || item.goodsId || item.id || '';
        if (title.length > 5 && id) {
          const product = {
            product_id: String(id),
            title,
            url: `https://www.temu.com/g-${id}.html`,
          };
          
          const price = item.price || item.salePrice || item.sale_price || item.minPrice;
          if (price) product.price = price > 500 ? price / 100 : price;
          
          const orig = item.originalPrice || item.original_price || item.marketPrice;
          if (orig) product.original_price = orig > 500 ? orig / 100 : orig;
          
          if (item.image || item.imageUrl || item.thumb) {
            product.image_url = item.image || item.imageUrl || item.thumb;
          }
          if (item.soldNum || item.sales || item.salesTip) {
            product.sold_count = item.soldNum || item.sales || item.salesTip;
          }
          if (item.rating || item.score) {
            product.rating = item.rating || item.score;
          }
          
          if (!results.find(p => p.product_id === product.product_id)) {
            results.push(product);
          }
        }
        extractApiProducts(item, results, depth + 1);
      }
    }
  } else if (typeof obj === 'object') {
    for (const key of Object.keys(obj)) {
      if (obj[key] && typeof obj[key] === 'object') {
        extractApiProducts(obj[key], results, depth + 1);
      }
    }
  }
}

/**
 * Scrape product detail page
 */
async function scrapeProductDetail(page, url) {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await delay(2500);
    await dismissPopups(page);

    return await page.evaluate((productUrl) => {
      const data = { product_url: productUrl };
      const body = document.body.innerText || '';

      // Title
      const h1 = document.querySelector('h1');
      if (h1) data.title = h1.textContent.trim();

      // Prices
      const prices = body.match(/(?:CA\s*\$|\$|€|£|₹)\s*[\d,.]+/g) || [];
      if (prices.length >= 1) {
        data.price = parseFloat(prices[0].replace(/[^\d.]/g, ''));
        data.price_text = prices[0].trim();
      }
      if (prices.length >= 2) {
        const p2 = parseFloat(prices[1].replace(/[^\d.]/g, ''));
        if (p2 > (data.price || 0)) data.original_price = p2;
      }

      // Discount
      const disc = body.match(/(\d+)%\s*off/i);
      if (disc) data.discount = disc[0];

      // Rating & Reviews
      const rate = body.match(/(\d\.\d)\s*(?:out of|\(|★)/i);
      if (rate) data.rating = parseFloat(rate[1]);
      const rev = body.match(/([\d,]+)\s*reviews?/i);
      if (rev) data.review_count = parseInt(rev[1].replace(/,/g, ''));

      // Sold
      const sold = body.match(/([\d,.]+[Kk+]*)\s*(?:sold|bought)/i);
      if (sold) data.sold_count = sold[1];

      // Images
      data.images = [];
      document.querySelectorAll('img[src*="img.kwcdn.com"]').forEach(img => {
        const src = (img.getAttribute('src') || '').split('?')[0];
        if (src && !src.includes('avatar') && !src.includes('icon') && !src.includes('logo')) {
          if (!data.images.includes(src)) data.images.push(src);
        }
      });
      data.images = data.images.slice(0, 10);

      // Description
      const desc = body.match(/(?:Description|About this item)[:\s]*\n?([\s\S]{20,500}?)(?:\n\n|Spec|Review|Ship|Similar)/i);
      if (desc) data.description = desc[1].trim().replace(/\s+/g, ' ').substring(0, 500);

      // Specifications
      data.specifications = {};
      const specMatch = body.match(/(?:Specifications?|Details?)[:\s]*\n([\s\S]{10,1500}?)(?:\n\n\n|Reviews?|Shipping|Similar|You may)/i);
      if (specMatch) {
        specMatch[1].split('\n').forEach(line => {
          const parts = line.split(/[:\uff1a]/);
          if (parts.length >= 2) {
            const k = parts[0].trim(), v = parts.slice(1).join(':').trim();
            if (k.length > 1 && k.length < 40 && v.length > 0 && v.length < 200) {
              data.specifications[k] = v;
            }
          }
        });
      }

      // Shipping
      const ship = body.match(/(Free shipping[^\n]*|Estimated delivery[^\n]*|Delivers? by[^\n]*)/i);
      if (ship) data.shipping_info = ship[0].trim();
      if (body.toLowerCase().includes('free return')) data.free_returns = true;

      return data;
    }, url);
  } catch(e) { return null; }
}

/**
 * Main
 */
async function main() {
  const start = Date.now();

  console.log('🛒 Temu Scraper v5 (Interactive)');
  console.log(`   Concurrency: ${CONCURRENCY}`);
  console.log(`   Max products/search: ${MAX_PRODUCTS_PER_SEARCH}`);
  console.log(`   Categories: ${SEARCH_TERMS.length}`);
  console.log('='.repeat(60));

  const browser = await chromium.launch({
    headless: false,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled',
      '--start-maximized',
    ],
  });

  const context = await createStealthContext(browser);
  const mainPage = await context.newPage();
  const apiProducts = setupApiCapture(mainPage);

  // ═══════════════════════════════════════════════════════════
  // STEP 1: Load Temu and wait for user to login
  // ═══════════════════════════════════════════════════════════
  console.log('\n🌐 Opening Temu...');
  await mainPage.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await delay(3000);

  // Check if we need user intervention
  const currentUrl = mainPage.url();
  if (currentUrl.includes('verification') || currentUrl.includes('login') || currentUrl.includes('bgn_')) {
    await waitForUserReady(mainPage);
  } else {
    console.log('   ✅ No verification needed!');
    await dismissPopups(mainPage);
  }

  await delay(2000);
  await dismissPopups(mainPage);

  // ═══════════════════════════════════════════════════════════
  // STEP 2: Scrape homepage feed first
  // ═══════════════════════════════════════════════════════════
  console.log('\n📍 Scraping homepage feed...');
  
  // Make sure we're on the homepage
  if (!mainPage.url().includes('temu.com')) {
    await mainPage.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await delay(3000);
  }

  const homeProducts = await scrollAndCollect(mainPage, MAX_PRODUCTS_PER_SEARCH);
  console.log(`   Homepage: ${homeProducts.length} products from DOM, ${apiProducts.length} from API`);

  // Collect all products
  const allProducts = new Map();
  for (const p of homeProducts) {
    const key = p.product_id || p.url;
    if (key) { p.source = 'Homepage'; allProducts.set(key, p); }
  }
  for (const p of apiProducts) {
    const key = p.product_id || p.url;
    if (key && !allProducts.has(key)) { p.source = 'Homepage API'; allProducts.set(key, p); }
  }
  console.log(`   Total unique after homepage: ${allProducts.size}`);

  // ═══════════════════════════════════════════════════════════
  // STEP 3: Search each category
  // ═══════════════════════════════════════════════════════════
  console.log(`\n📍 Searching ${SEARCH_TERMS.length} categories...`);
  
  let searchesCompleted = 0;
  for (const cat of SEARCH_TERMS) {
    console.log(`\n   🔍 [${++searchesCompleted}/${SEARCH_TERMS.length}] ${cat.name}: "${cat.search}"`);
    
    const catApiProducts = setupApiCapture(mainPage);
    
    try {
      const searchUrl = `${BASE_URL}/search_result.html?search_key=${encodeURIComponent(cat.search)}&search_method=user`;
      await mainPage.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await delay(3000);
      
      // Check if redirected to login
      if (mainPage.url().includes('login') || mainPage.url().includes('verification')) {
        console.log('      ⚠️ Session expired. Please log in again in the browser...');
        await waitForUserReady(mainPage);
        // Retry the search
        await mainPage.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await delay(3000);
      }

      await dismissPopups(mainPage);
      
      // Scroll and collect
      const searchProducts = await scrollAndCollect(mainPage, MAX_PRODUCTS_PER_SEARCH);
      
      let newCount = 0;
      for (const p of [...searchProducts, ...catApiProducts]) {
        const key = p.product_id || p.url;
        if (key && !allProducts.has(key)) {
          p.source = cat.name;
          allProducts.set(key, p);
          newCount++;
        }
      }
      console.log(`      ✅ Found ${searchProducts.length} | New: ${newCount} | Total: ${allProducts.size}`);
    } catch(e) {
      console.log(`      ❌ ${e.message}`);
    }

    // Random delay between searches
    await delay(2000 + Math.random() * 3000);
  }

  // ═══════════════════════════════════════════════════════════
  // STEP 4: Scrape product details
  // ═══════════════════════════════════════════════════════════
  const productsArray = [...allProducts.values()];
  const withUrls = productsArray.filter(p => p.url);
  const toDetail = withUrls.slice(0, Math.min(withUrls.length, MAX_PRODUCTS_PER_SEARCH * 3));

  if (toDetail.length > 0) {
    console.log(`\n📍 Scraping ${toDetail.length} product detail pages (${CONCURRENCY}x parallel)...`);
    
    for (let i = 0; i < toDetail.length; i += CONCURRENCY) {
      const batch = toDetail.slice(i, i + CONCURRENCY);

      const results = await Promise.all(batch.map(async (product) => {
        const page = await context.newPage();
        try {
          const detail = await scrapeProductDetail(page, product.url);
          return detail ? { ...product, ...detail } : product;
        } finally {
          await page.close();
        }
      }));

      for (const r of results) {
        if (r) {
          const key = r.product_id || r.url;
          if (key) allProducts.set(key, r);
        }
      }

      const done = Math.min(i + CONCURRENCY, toDetail.length);
      process.stdout.write(`\r   ✅ ${done}/${toDetail.length}`);
      await delay(1500 + Math.random() * 1500);
    }
    console.log('');
  }

  await mainPage.close();
  await browser.close();

  // ═══════════════════════════════════════════════════════════
  // SAVE DATA
  // ═══════════════════════════════════════════════════════════
  const finalProducts = [...allProducts.values()];
  
  // Group by source/category
  const bySource = {};
  for (const p of finalProducts) {
    const src = p.source || 'Other';
    if (!bySource[src]) bySource[src] = [];
    bySource[src].push(p);
  }

  // Save per-category files
  for (const [source, products] of Object.entries(bySource)) {
    const slug = getSlug(source);
    const output = {
      source: BASE_URL,
      category: source,
      scraped_date: new Date().toISOString(),
      total_products: products.length,
      products,
    };
    fs.writeFileSync(`temu_${slug}_data.json`, JSON.stringify(output, null, 2));
  }

  // Save combined file
  const combined = {
    source: BASE_URL,
    scraped_date: new Date().toISOString(),
    total_products: finalProducts.length,
    total_categories: Object.keys(bySource).length,
    category_summary: Object.fromEntries(Object.entries(bySource).map(([k, v]) => [k, v.length])),
    products: finalProducts,
  };
  fs.writeFileSync('temu_all_products.json', JSON.stringify(combined, null, 2));

  // Summary
  const mins = ((Date.now() - start) / 60000).toFixed(1);
  console.log(`\n${'='.repeat(60)}`);
  console.log('🎉 SCRAPING COMPLETE!');
  console.log(`${'='.repeat(60)}`);
  console.log(`   📊 Total products: ${finalProducts.length}`);
  console.log(`   📁 Categories: ${Object.keys(bySource).length}`);
  for (const [src, prods] of Object.entries(bySource)) {
    console.log(`      • ${src}: ${prods.length}`);
  }
  console.log(`   ⏱️  Time: ${mins} minutes`);
  console.log(`   💾 Files saved:`);
  console.log(`      • temu_all_products.json (combined)`);
  for (const source of Object.keys(bySource)) {
    console.log(`      • temu_${getSlug(source)}_data.json`);
  }
}

main().catch(e => { console.error('Fatal:', e); process.exit(1); });
