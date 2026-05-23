import json

d = json.load(open('livcheers_delhi_full.json', 'r', encoding='utf-8'))
nulls = [p for cat in d['categories'].values() for p in cat['products'] if p.get('rating') is None]
total = d['total_products']
print(f"Null ratings: {len(nulls)}/{total}")
print("\nSample products with null rating:")
for p in nulls[:10]:
    print(f"  {p['name']} | {p['product_url']}")
