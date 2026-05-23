const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  // Try a few different products
  const urls = [
    'https://www.livcheers.com/delhi/liquor/bombay-sapphire-750ml',
    'https://www.livcheers.com/delhi/liquor/old-monk-xxx-750ml',
    'https://www.livcheers.com/delhi/liquor/johnnie-walker-black-label-750ml',
  ];

  for (const url of urls) {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    try {
      const btn = page.locator('text=Yes, Enter');
      if (await btn.isVisible({ timeout: 2000 })) {
        await btn.click();
        await new Promise(r => setTimeout(r, 1000));
      }
    } catch (e) {}
    await new Promise(r => setTimeout(r, 2000));

    const result = await page.evaluate(() => {
      const bodyText = document.body.innerText;
      const html = document.body.innerHTML;
      
      // Check for ABV/alcohol in HTML (maybe hidden or in meta)
      const abvInHtml = html.match(/abv|alcohol.*?content|proof/gi);
      const pctInText = bodyText.match(/[\d.]+\s*%/g);
      
      // Get full page text between price and description
      const priceIdx = bodyText.indexOf('₹');
      const descIdx = bodyText.indexOf('Description');
      const section = (priceIdx > -1 && descIdx > -1) ? bodyText.substring(priceIdx, descIdx) : '';
      
      // Check meta tags
      const metas = document.querySelectorAll('meta');
      const metaContent = Array.from(metas).map(m => m.getAttribute('content')).filter(c => c && c.includes('%'));

      return {
        url: window.location.href,
        pctInText,
        abvInHtml: abvInHtml ? abvInHtml.slice(0, 5) : null,
        sectionBetweenPriceAndDesc: section.substring(0, 300),
        metaWithPct: metaContent,
      };
    });

    console.log(url.split('/').pop());
    console.log(JSON.stringify(result, null, 2));
    console.log('---');
  }

  await browser.close();
}

main().catch(console.error);
