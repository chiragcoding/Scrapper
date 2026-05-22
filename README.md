# Livcheers Scraper

Scrapes liquor product data (name, brand, price, volume, rating, type, origin, image, description, tasting notes, ABV) from [livcheers.com](https://www.livcheers.com) for any supported city.

## Setup

```bash
npm install playwright
npx playwright install chromium
```

## Usage

```bash
# Scrape Delhi (default)
node scraper_fast.js

# Scrape any city
node scraper_fast.js mumbai
node scraper_fast.js bangalore
node scraper_fast.js gurgaon
node scraper_fast.js hyderabad

# Custom concurrency (default is 5 parallel tabs)
node scraper_fast.js mumbai 8
node scraper_fast.js delhi 10
```

## Available Cities

Check the city selector on [livcheers.com](https://www.livcheers.com/select-city) for the full list. Common ones:

| City | Slug |
|------|------|
| Delhi | `delhi` |
| Mumbai | `mumbai` |
| Bangalore | `bangalore` |
| Gurgaon | `gurgaon` |
| Hyderabad | `hyderabad` |
| Pune | `pune` |
| Chennai | `chennai` |
| Kolkata | `kolkata` |
| Goa | `goa` |

## Output

The scraper generates `livcheers_<city>_full.json` with this structure:

```json
{
  "source": "https://www.livcheers.com/delhi",
  "city": "Delhi",
  "scraped_date": "2026-05-22",
  "total_products": 701,
  "categories": {
    "single-malts": {
      "name": "Single Malts",
      "url": "https://www.livcheers.com/delhi/category/single-malts",
      "product_count": 54,
      "products": [
        {
          "name": "Paul John Nirvana",
          "brand": "Paul John",
          "price_inr": 2300,
          "volume": "750ML",
          "rating": 4.6,
          "type": "Indian",
          "origin": "India",
          "abv": "40%",
          "image_url": "https://static.livcheers.com/...",
          "description": "...",
          "tasting_notes": "...",
          "product_url": "https://www.livcheers.com/delhi/liquor/paul-john-nirvana-750ml"
        }
      ]
    }
  }
}
```

## Features

- **Parallel scraping** — 5 tabs by default, configurable up to 10
- **Resume support** — saves progress to `scrape_progress_<city>.json`. If interrupted, re-run the same command and it picks up where it left off
- **All categories** — Single Malts, Gin, Rum, Vodka, Beers, Blended Scotch, Made in India Whisky, World Whisky, Brandy, Tequila, Liqueurs, Ready to Drink

## Speed

| Concurrency | ~Time for 700 products |
|-------------|----------------------|
| 5 (default) | ~10-15 min |
| 8 | ~7-10 min |
| 10 | ~5-8 min |

Higher concurrency = faster but more likely to get rate-limited. 5 is safe.

## Files

| File | Purpose |
|------|---------|
| `scraper_fast.js` | Main scraper (use this) |
| `scraper.js` | Original sequential scraper (slower, kept as reference) |
| `generate_data.py` | Static data generator (282 products, no browser needed) |
| `livcheers_<city>_full.json` | Scraped output |

## Notes

- Prices are MRP/excise prices for the selected city and may vary at retail
- The site loads products via infinite scroll; the scraper handles this automatically
- Some products may have missing fields (description, tasting notes) if the site doesn't provide them
