const { chromium } = require('playwright');
const delay = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  
  await page.goto('https://www.livcheers.com/delhi/liquor/paul-john-nirvana-750ml', { waitUntil: 'networkidle', timeout: 30000 });
  
  // Click age gate
  const btn = page.locator('text=Yes, Enter');
  await btn.click();
  await delay(2000);

  // Check cookies after dismissing
  const cookies = await context.cookies();
  console.log('COOKIES after age gate:');
  cookies.forEach(c => console.log(`  ${c.name} = ${c.value} (domain: ${c.domain})`));

  // Check localStorage
  const storage = await page.evaluate(() => {
    const items = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      items[key] = localStorage.getItem(key);
    }
    return items;
  });
  console.log('\nLOCALSTORAGE:');
  Object.entries(storage).forEach(([k, v]) => console.log(`  ${k} = ${v}`));

  // Check sessionStorage
  const session = await page.evaluate(() => {
    const items = {};
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      items[key] = sessionStorage.getItem(key);
    }
    return items;
  });
  console.log('\nSESSIONSTORAGE:');
  Object.entries(session).forEach(([k, v]) => console.log(`  ${k} = ${v}`));

  await browser.close();
}

main().catch(console.error);
