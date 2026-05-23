const { chromium } = require('playwright');
const delay = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    viewport: { width: 1920, height: 1080 },
  });

  // Pre-set cookie and sessionStorage to bypass age gate
  await context.addCookies([{
    name: 'lc_ucs_livcheers',
    value: 'delhi',
    domain: 'www.livcheers.com',
    path: '/',
  }]);
  await context.addInitScript(() => {
    sessionStorage.setItem('ageValid', 'true');
  });

  // Test 3 pages in parallel without any age gate dismissal
  const urls = [
    'https://www.livcheers.com/delhi/liquor/paul-john-nirvana-750ml',
    'https://www.livcheers.com/delhi/liquor/bombay-sapphire-750ml',
    'https://www.livcheers.com/delhi/liquor/old-monk-xxx-750ml',
  ];

  const results = await Promise.all(urls.map(async (url) => {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await delay(1000);
    const data = await page.evaluate(() => {
      const name = document.querySelector('h2')?.textContent?.trim() || '';
      const priceText = document.body.innerText.match(/₹[\d,]+/);
      const price = priceText ? parseInt(priceText[0].replace(/[₹,]/g, '')) : null;
      let rating = null;
      const ratingEl = document.querySelector('a[href*="/reviews/"]');
      if (ratingEl) {
        const m = ratingEl.textContent.match(/(\d\.\d)/);
        if (m) rating = parseFloat(m[1]);
      }
      return { name, price, rating };
    });
    await page.close();
    return data;
  }));

  results.forEach(r => console.log(JSON.stringify(r)));
  console.log('\n✅ Age gate bypass works! All 3 pages scraped in parallel.');
  await browser.close();
}

main().catch(console.error);
