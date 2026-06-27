/**
 * Fix Temu scraped data - extract proper titles from URLs
 * and clean up the data quality
 */
const fs = require('fs');

// Load the combined data
const data = JSON.parse(fs.readFileSync('temu_all_products.json', 'utf-8'));

console.log(`🔧 Fixing ${data.total_products} products...`);

let fixedTitles = 0;
let alreadyGood = 0;

const badTitles = ['quick look', 'open in new tab.', 'open in new tab', 'sign in', 'sign in / register', ''];

for (const product of data.products) {
  const titleLower = (product.title || '').toLowerCase().trim();
  
  // Check if title needs fixing
  if (badTitles.includes(titleLower) || titleLower.length < 5) {
    // Extract title from URL slug
    if (product.url) {
      // URL format: /ca/product-name-here-g-601234567890.html
      const match = product.url.match(/\/([^/]+)-g-\d+\.html/);
      if (match) {
        // Convert slug to title: "womens-elegant-short-sleeved-top" → "Womens Elegant Short Sleeved Top"
        const slug = match[1];
        const title = slug
          .replace(/-/g, ' ')
          .replace(/\b\w/g, c => c.toUpperCase())
          .replace(/\s+/g, ' ')
          .trim();
        product.title = title;
        fixedTitles++;
      }
    }
  } else {
    alreadyGood++;
  }

  // Clean up other fields
  // Remove empty specs/images arrays
  if (product.specifications && Object.keys(product.specifications).length === 0) {
    delete product.specifications;
  }
  if (product.images && product.images.length === 0) {
    delete product.images;
  }

  // Ensure price is a number
  if (product.price && typeof product.price === 'string') {
    product.price = parseFloat(product.price.replace(/[^\d.]/g, ''));
  }

  // Clean up sold_count format
  if (product.sold_count && typeof product.sold_count === 'string') {
    product.sold_count = product.sold_count.replace(/\s*sold\s*/i, '').trim();
  }
}

console.log(`   ✅ Fixed ${fixedTitles} bad titles`);
console.log(`   ✅ ${alreadyGood} titles were already good`);

// Save fixed combined file
fs.writeFileSync('temu_all_products.json', JSON.stringify(data, null, 2));
console.log(`   💾 Saved: temu_all_products.json`);

// Also fix per-category files
const categoryFiles = fs.readdirSync('.').filter(f => f.startsWith('temu_') && f.endsWith('_data.json'));
for (const file of categoryFiles) {
  const catData = JSON.parse(fs.readFileSync(file, 'utf-8'));
  let fixed = 0;

  for (const product of catData.products) {
    const titleLower = (product.title || '').toLowerCase().trim();
    if (badTitles.includes(titleLower) || titleLower.length < 5) {
      if (product.url) {
        const match = product.url.match(/\/([^/]+)-g-\d+\.html/);
        if (match) {
          product.title = match[1].replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).replace(/\s+/g, ' ').trim();
          fixed++;
        }
      }
    }
    if (product.specifications && Object.keys(product.specifications).length === 0) delete product.specifications;
    if (product.images && product.images.length === 0) delete product.images;
  }

  fs.writeFileSync(file, JSON.stringify(catData, null, 2));
  if (fixed > 0) console.log(`   Fixed ${fixed} titles in ${file}`);
}

// Print sample of fixed data
console.log('\n📋 Sample of fixed products:');
for (const p of data.products.slice(0, 5)) {
  console.log(`   • ${p.title}`);
  console.log(`     Price: ${p.price_text} | Sold: ${p.sold_count} | Rating: ${p.rating || 'N/A'}`);
  console.log('');
}

console.log('✅ Data cleanup complete!');
