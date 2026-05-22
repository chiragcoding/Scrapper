/**
 * Quick test - scrape 3 products from single-malts to verify the scraper works
 */
const { chromium } = require('playwright');

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  console.log('Testing scraper on 3 products...\n');

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1920, height: 1080 },
  });
  const page = await context.newPage();

  // Test product pages
  const testUrls = [
    'https://www.livcheers.com/delhi/liquor/paul-john-nirvana-750ml',
    'https://www.livcheers.com/delhi/liquor/bombay-sapphire-750ml',
    'https://www.livcheers.com/delhi/liquor/old-monk-xxx-750ml',
  ];

  for (const url of testUrls) {
    console.log(`Scraping: ${url}`);
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    
    // Dismiss age gate
    try {
      const btn = page.locator('text=Yes, Enter');
      if (await btn.isVisible({ timeout: 3000 })) {
        await btn.click();
        await delay(1000);
      }
    } catch (e) {}

    await delay(2000);

    const product = await page.evaluate((productUrl) => {
      const nameEl = document.querySelector('h2');
      const name = nameEl ? nameEl.textContent.trim() : '';

      const priceText = document.body.innerText.match(/₹[\d,]+/);
      const price = priceText ? parseInt(priceText[0].replace(/[₹,]/g, '')) : null;

      const volumeMatch = document.body.innerText.match(/(\d+ML)/i);
      const volume = volumeMatch ? volumeMatch[1].toUpperCase() : '';

      const ratingEl = document.querySelector('a[href*="/reviews/"]');
      const rating = ratingEl ? parseFloat(ratingEl.textContent.trim()) : null;

      const brandLink = document.querySelector('a[href*="/brand/"]');
      const brand = brandLink ? brandLink.textContent.replace('Brand:', '').trim() : '';

      let imageUrl = '';
      const imgs = document.querySelectorAll('img[src*="static.livcheers.com/static/content/images/liquor"]');
      if (imgs.length > 0) {
        imageUrl = imgs[0].getAttribute('src') || '';
      }

      let description = '';
      const bodyText = document.body.innerText;
      const descMatch = bodyText.match(/Description:\s*([\s\S]*?)(?:\.\.\.see more|Tasting Notes:|Type:|People also)/);
      if (descMatch) {
        description = descMatch[1].trim().replace(/\s+/g, ' ');
      }

      let tastingNotes = '';
      const tastingMatch = bodyText.match(/Tasting Notes:\s*([\s\S]*?)(?:People also viewed|Currently viewing|Rate this)/);
      if (tastingMatch) {
        tastingNotes = tastingMatch[1].trim().replace(/\s+/g, ' ');
      }

      let type = '';
      const typeMatch = bodyText.match(/Type:\s*(\w[\w\s]*?)(?:\s{2,}|What|$)/);
      if (typeMatch) {
        type = typeMatch[1].trim();
      }

      let origin = '';
      const flagImg = document.querySelector('img[src*="flagcdn.com"]');
      if (flagImg) {
        origin = flagImg.getAttribute('alt') || '';
      }

      return { name, brand, price_inr: price, volume, rating, type, origin, image_url: imageUrl, description, tasting_notes: tastingNotes, product_url: productUrl };
    }, url);

    console.log(JSON.stringify(product, null, 2));
    console.log('---');
    await delay(2000);
  }

  await browser.close();
  console.log('\n✅ Test complete!');
}

main().catch(console.error);
