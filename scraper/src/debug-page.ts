// Діагностика: що витягується зі сторінки товару. npx tsx src/debug-page.ts <url> [shopId]
import { extractPage } from './adapters/pages.js';
import { normalize } from './normalize/index.js';
import { SHOPS } from './shops.js';
import { USER_AGENT } from './http.js';
const [url, shopId] = process.argv.slice(2);
const shop = SHOPS.find((s) => s.id === shopId) ?? { id: 'x', name: 'x', url, platform: 'html' as const };
const html = await (await fetch(url, { headers: { 'user-agent': USER_AGENT } })).text();
for (const r of extractPage(html, url, shop)) {
  console.log(JSON.stringify({ ...r, text: r.text?.slice(0, 200) }, null, 1));
  console.log('→', normalize(r, shop));
}
