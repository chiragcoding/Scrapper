const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  await page.goto('https://www.livcheers.com/delhi/liquor/paul-john-nirvana-750ml', { waitUntil: 'networkidle', timeout: 30000 });
  
  try {
    const btn = page.locator('text=Yes, Enter');
    if (await btn.isVisible({ timeout: 3000 })) {
      await btn.click();
      await new Promise(r => setTimeout(r, 2000));
    }
  } catch (e) {}

  await new Promise(r => setTimeout(r, 2000));

  const result = await page.evaluate(() => {
    const bodyText = document.body.innerText;
    
    // Search for ABV patterns
    const tests = {};
    tests.abvMatch1 = bodyText.match(/ABV[:\s]*([\d.]+%?)/i);
    tests.abvMatch2 = bodyText.match(/(\d{2,3}\.?\d*)\s*%/);
    tests.abvMatch3 = bodyText.match(/alcohol[:\s]*([\d.]+)/i);
    
    // Get a chunk of text around where ABV might be
    const abvIndex = bodyText.indexOf('ABV');
    const alcIndex = bodyText.indexOf('Alcohol');
    const pctIndex = bodyText.indexOf('%');
    
    tests.abvContext = abvIndex > -1 ? bodyText.substring(abvIndex - 20, abvIndex + 50) : 'ABV not found in text';
    tests.alcContext = alcIndex > -1 ? bodyText.substring(alcIndex - 20, alcIndex + 50) : 'Alcohol not found in text';
    tests.pctContext = pctIndex > -1 ? bodyText.substring(pctIndex - 30, pctIndex + 10) : '% not found in text';
    
    // Look for all percentage values
    const allPcts = bodyText.match(/[\d.]+\s*%/g);
    tests.allPercentages = allPcts;

    // Check the section between Type and Description
    const typeIdx = bodyText.indexOf('Type:');
    const descIdx = bodyText.indexOf('Description:');
    if (typeIdx > -1 && descIdx > -1) {
      tests.betweenTypeAndDesc = bodyText.substring(typeIdx, descIdx);
    }

    return tests;
  });

  console.log(JSON.stringify(result, null, 2));
  await browser.close();
}

main().catch(console.error);
