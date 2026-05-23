const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  // Test products that likely have multiple volumes
  const urls = [
    'https://www.livcheers.com/delhi/liquor/johnnie-walker-black-label-750ml',
    'https://www.livcheers.com/delhi/liquor/kingfisher-premium-lager-can-500ml',
    'https://www.livcheers.com/delhi/liquor/old-monk-xxx-750ml',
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
      
      // Look for volume/ML patterns in the page
      const allVolumes = bodyText.match(/\d+\s*ML/gi);
      const allPrices = bodyText.match(/₹[\d,]+/g);
      
      // Check for volume selector buttons or links
      const volumeButtons = document.querySelectorAll('button, [role="button"], a');
      const volumeOptions = [];
      volumeButtons.forEach(el => {
        const text = el.textContent.trim();
        if (/^\d+ML$/i.test(text)) {
          volumeOptions.push({ text, tag: el.tagName, class: el.className, href: el.getAttribute('href') });
        }
      });

      // Look for links that contain ML in the same product family
      const mlLinks = document.querySelectorAll('a[href*="ml"]');
      const relatedLinks = [];
      const currentPath = window.location.pathname;
      const baseName = currentPath.replace(/-\d+ml$/, '');
      mlLinks.forEach(a => {
        const href = a.getAttribute('href') || '';
        if (href.includes(baseName.split('/').pop().replace(/-\d+ml/, ''))) {
          relatedLinks.push({ href, text: a.textContent.trim().substring(0, 50) });
        }
      });

      // Get the section around price/volume
      const priceIdx = bodyText.indexOf('₹');
      const addToCompareIdx = bodyText.indexOf('Add to compare');
      const section = (priceIdx > -1 && addToCompareIdx > -1) 
        ? bodyText.substring(priceIdx, addToCompareIdx) 
        : '';

      return {
        url: window.location.pathname,
        sectionAroundPrice: section,
        volumeOptions,
        allVolumesInPage: allVolumes ? allVolumes.slice(0, 10) : [],
        allPricesInPage: allPrices ? allPrices.slice(0, 5) : [],
        relatedLinks: relatedLinks.slice(0, 5),
      };
    });

    console.log('\n' + url.split('/').pop());
    console.log(JSON.stringify(result, null, 2));
    console.log('---');
  }

  await browser.close();
}

main().catch(console.error);
