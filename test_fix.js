const { chromium } = require('playwright');
const delay = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    viewport: { width: 1920, height: 1080 },
  });

  // Test: Johnnie Walker Black Label (has 750ML + 1000ML)
  const page = await context.newPage();
  const url = 'https://www.livcheers.com/delhi/liquor/johnnie-walker-black-label-750ml';
  
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  try {
    const btn = page.locator('text=Yes, Enter');
    if (await btn.isVisible({ timeout: 2000 })) { await btn.click(); await delay(500); }
  } catch(e) {}
  await delay(1500);

  const product = await page.evaluate(() => {
    const nameEl = document.querySelector('h2');
    const name = nameEl ? nameEl.textContent.trim() : '';
    const brandLink = document.querySelector('a[href*="/brand/"]');
    const brand = brandLink ? brandLink.textContent.replace('Brand:', '').trim() : '';

    // Rating
    let rating = null;
    const ratingEl = document.querySelector('a[href*="/reviews/"]');
    if (ratingEl) {
      const match = ratingEl.textContent.match(/(\d\.\d)/);
      if (match) rating = parseFloat(match[1]);
    }

    // Volumes
    const volumeLinks = document.querySelectorAll('a');
    const volumes = [];
    volumeLinks.forEach(a => {
      const text = a.textContent.trim();
      if (/^\d+ML$/i.test(text)) {
        const href = a.getAttribute('href') || '';
        const fullHref = href.startsWith('http') ? href : `https://www.livcheers.com${href}`;
        const isActive = a.className.includes('font-semibold');
        volumes.push({ volume: text.toUpperCase(), url: fullHref, is_current: isActive });
      }
    });

    const priceText = document.body.innerText.match(/₹[\d,]+/);
    const currentPrice = priceText ? parseInt(priceText[0].replace(/[₹,]/g, '')) : null;

    let currentVolume = '';
    if (volumes.length > 0) {
      const active = volumes.find(v => v.is_current);
      currentVolume = active ? active.volume : volumes[0].volume;
    }

    // Image
    let imageUrl = '';
    const imgs = document.querySelectorAll('img[src*="static.livcheers.com"]');
    for (const img of imgs) {
      const src = img.getAttribute('src') || '';
      if (src.includes('/liquor/')) { imageUrl = src; break; }
    }

    const otherVolumes = volumes.filter(v => !v.is_current).map(v => ({ volume: v.volume, url: v.url }));

    return { name, brand, rating, volume: currentVolume, price_inr: currentPrice, image_url: imageUrl, other_volumes: otherVolumes };
  });

  console.log('Product:', JSON.stringify(product, null, 2));

  // Now scrape the other volume price
  if (product.other_volumes.length > 0) {
    for (const variant of product.other_volumes) {
      await page.goto(variant.url, { waitUntil: 'domcontentloaded', timeout: 15000 });
      try {
        const btn = page.locator('text=Yes, Enter');
        if (await btn.isVisible({ timeout: 1500 })) { await btn.click(); await delay(300); }
      } catch(e) {}
      await delay(800);
      const price = await page.evaluate(() => {
        const priceText = document.body.innerText.match(/₹[\d,]+/);
        return priceText ? parseInt(priceText[0].replace(/[₹,]/g, '')) : null;
      });
      console.log(`\nVariant: ${variant.volume} → ₹${price}`);
    }
  }

  await browser.close();
  console.log('\n✅ Test passed!');
}

main().catch(console.error);
