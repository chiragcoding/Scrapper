const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  await page.goto('https://www.livcheers.com/delhi/liquor/paul-john-nirvana-750ml', { waitUntil: 'networkidle', timeout: 30000 });
  
  // Dismiss age gate
  try {
    const btn = page.locator('text=Yes, Enter');
    if (await btn.isVisible({ timeout: 3000 })) {
      await btn.click();
      await new Promise(r => setTimeout(r, 2000));
    }
  } catch (e) {}

  await new Promise(r => setTimeout(r, 2000));

  // Debug: find rating element
  const result = await page.evaluate(() => {
    // Try various selectors
    const tests = {};
    
    // Test 1: a[href*="/reviews/"]
    const reviewLink = document.querySelector('a[href*="/reviews/"]');
    tests.reviewLink = reviewLink ? { text: reviewLink.textContent, href: reviewLink.href, innerHTML: reviewLink.innerHTML } : null;
    
    // Test 2: look for any element with rating-like content
    const allAnchors = document.querySelectorAll('a');
    tests.anchorsWithNumbers = [];
    allAnchors.forEach(a => {
      const text = a.textContent.trim();
      if (/^\d\.\d$/.test(text)) {
        tests.anchorsWithNumbers.push({ text, href: a.href, class: a.className });
      }
    });

    // Test 3: look for rating in aria labels or data attributes
    const ratingEls = document.querySelectorAll('[class*="rating"], [data-rating], [aria-label*="rating"]');
    tests.ratingElements = Array.from(ratingEls).map(el => ({ tag: el.tagName, text: el.textContent.trim().substring(0, 50), class: el.className }));

    // Test 4: regex on body text for rating pattern near brand
    const bodyText = document.body.innerText;
    const ratingMatch = bodyText.match(/Brand:.*?(\d\.\d)/s);
    tests.regexAfterBrand = ratingMatch ? ratingMatch[1] : null;

    // Test 5: look for the rating number near the brand link
    const brandLink = document.querySelector('a[href*="/brand/"]');
    if (brandLink) {
      const parent = brandLink.parentElement;
      const siblings = parent ? parent.parentElement.innerText : '';
      tests.brandParentText = siblings.substring(0, 200);
    }

    // Test 6: all text content around h2
    const h2 = document.querySelector('h2');
    if (h2) {
      const section = h2.parentElement;
      tests.h2ParentText = section ? section.innerText.substring(0, 300) : '';
    }

    return tests;
  });

  console.log(JSON.stringify(result, null, 2));
  await browser.close();
}

main().catch(console.error);
