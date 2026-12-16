import type { InStatement } from '@libsql/client';
import { scrapeFeed } from './adapters/feed.js';
import { scrapePages } from './adapters/pages.js';
import { scrapeWooCommerce } from './adapters/woocommerce.js';
import { kyivDay, migrate, openDb } from './db.js';
import { BlockedError, mapLimit } from './http.js';
import { normalize } from './normalize/index.js';
import { SHOPS } from './shops.js';
import { isFakeReview, reviewId } from './reviews.js';
import type { Offer, RawOffer, RawReview, ShopConfig } from './types.js';

const only = (process.env.SHOPS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const dryRun = process.argv.includes('--dry');

async function scrapeShop(shop: ShopConfig, log: (m: string) => void): Promise<RawOffer[]> {
  switch (shop.platform) {
    case 'woocommerce':
      return scrapeWooCommerce(shop);
    case 'jsonld':
    case 'html':
      return scrapePages(shop, log);
    case 'feed':
      return scrapeFeed(shop);
  }
}

interface ReviewRow { id: string; r: RawReview; page: string; keys: Set<string>; brand: string | null; material: string }

/**
 * Відгуки зі сторінок магазину: прив'язка до товарів (productKey),
 * відсів SEO-«відгуків» і шаблонів, що повторюються на багатьох сторінках.
 */
function collectReviews(shop: ShopConfig, pairs: [RawOffer, Offer][]): ReviewRow[] {
  const byId = new Map<string, ReviewRow>();
  const pagesByText = new Map<string, Set<string>>();
  for (const [raw, o] of pairs) {
    for (const r of raw.reviews ?? []) {
      if (isFakeReview(r, { shopName: shop.name, description: raw.text })) continue;
      const id = reviewId(shop.id, r);
      const page = raw.url.replace(/[?#].*$/, '');
      const row = byId.get(id) ?? { id, r, page, keys: new Set<string>(), brand: o.brand, material: o.material };
      row.keys.add(o.productKey);
      byId.set(id, row);
      const t = r.text.toLowerCase().replace(/\s+/g, ' ').trim();
      if (t) (pagesByText.get(t) ?? pagesByText.set(t, new Set()).get(t)!).add(page);
    }
  }
  return [...byId.values()].filter((row) => {
    const t = row.r.text.toLowerCase().replace(/\s+/g, ' ').trim();
    return !t || (pagesByText.get(t)?.size ?? 0) <= 3;
  });
}

/** Одна позиція на (магазин, productKey): лишаємо ту, що в наявності і дешевша */
function dedupe(offers: Offer[]): Offer[] {
  const best = new Map<string, Offer>();
  for (const o of offers) {
    const prev = best.get(o.productKey);
    if (!prev || (o.inStock && !prev.inStock) || (o.inStock === prev.inStock && o.price < prev.price)) best.set(o.productKey, o);
  }
  return [...best.values()];
}

async function main() {
  const db = openDb();
  await migrate(db);
  const now = new Date().toISOString();
  const day = kyivDay();
  const run = await db.execute({ sql: 'INSERT INTO runs (started_at) VALUES (?)', args: [now] });
  const stats: Record<string, unknown> = {};

  // У CI (GitHub, IP дата-центру) пропускаємо магазини, які пускають лише українські IP
  const inCloud = !!process.env.CI && process.env.SCRAPER_LOCATION !== 'ua';
  const localOnlyRun = process.argv.includes('--local-only');
  const shops = SHOPS.filter((s) => (only.length ? only.includes(s.id) : true)).filter((s) => {
    if (localOnlyRun) return !!s.localOnly;
    if (inCloud && s.localOnly) {
      console.log(`[${s.id}] пропущено в CI: ${s.localOnly}`);
      return false;
    }
    return true;
  });

  // Реєстр магазинів (включно з вимкненими — для сторінки статусу)
  for (const s of SHOPS) {
    await db.execute({
      sql: `INSERT INTO shops (id, name, url, city, platform, status, note) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET name=excluded.name, url=excluded.url, city=excluded.city, platform=excluded.platform,
              status=CASE WHEN excluded.status='disabled' THEN 'disabled' WHEN shops.status='disabled' THEN 'pending' ELSE shops.status END,
              note=CASE WHEN excluded.status='disabled' THEN excluded.note ELSE shops.note END`,
      args: [s.id, s.name, s.url, s.city ?? null, s.platform, s.disabled ? 'disabled' : 'pending', s.disabled ?? null],
    });
  }

  await mapLimit(
    shops.filter((s) => !s.disabled),
    6,
    async (shop) => {
      const log = (m: string) => console.log(`[${shop.id}] ${m}`);
      const t0 = Date.now();
      try {
        const raw = await scrapeShop(shop, log);
        const pairs = raw.map((r) => [r, normalize(r, shop)] as const).filter((x): x is [RawOffer, Offer] => x[1] !== null);
        const offers = dedupe(pairs.map(([, o]) => o));
        const reviews = collectReviews(shop, pairs);
        log(`сирих ${raw.length} → філаменту ${offers.length}, відгуків ${reviews.length} (${((Date.now() - t0) / 1000).toFixed(0)} c)`);
        stats[shop.id] = { raw: raw.length, offers: offers.length, reviews: reviews.length };
        if (dryRun) {
          for (const rv of reviews.slice(0, 3)) log(`  ★${rv.r.rating ?? '-'} ${rv.r.author ?? ''} ${rv.r.date ?? ''}: ${rv.r.text.slice(0, 100)}`);
          for (const o of offers.slice(0, 5)) log(`  ${o.material} ${o.tags.join('/')} | ${o.brand} | ${o.colorName} | ${o.weightG}г | ${o.price}₴ | ${o.title}`);
          return;
        }

        const prev = await db.execute({ sql: 'SELECT offers_count FROM shops WHERE id = ?', args: [shop.id] });
        const prevCount = Number(prev.rows[0]?.offers_count ?? 0);
        // Захист: якщо раптом знайшли набагато менше — не деактивуємо старі позиції
        const trustful = offers.length > 0 && offers.length >= prevCount * 0.5;

        const stmts: InStatement[] = offers.flatMap((o) => [
          {
            sql: `INSERT INTO offers (id, shop_id, url, title, brand, material, tags, diameter, weight_g, price, old_price, price_per_kg,
                    in_stock, image, color_name, color_key, color_hex, refill, nozzle_temp, bed_temp, product_key, first_seen, last_seen, active)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)
                  ON CONFLICT(id) DO UPDATE SET title=excluded.title, brand=excluded.brand, material=excluded.material, tags=excluded.tags,
                    diameter=excluded.diameter, weight_g=excluded.weight_g, price=excluded.price, old_price=excluded.old_price,
                    price_per_kg=excluded.price_per_kg, in_stock=excluded.in_stock, image=excluded.image, color_name=excluded.color_name,
                    color_key=excluded.color_key, color_hex=excluded.color_hex, refill=excluded.refill, nozzle_temp=excluded.nozzle_temp,
                    bed_temp=excluded.bed_temp, product_key=excluded.product_key, last_seen=excluded.last_seen, active=1`,
            args: [o.id, o.shopId, o.url, o.title, o.brand, o.material, JSON.stringify(o.tags), o.diameter, o.weightG, o.price, o.oldPrice,
              o.pricePerKg, o.inStock ? 1 : 0, o.image, o.colorName, o.colorKey, o.colorHex, o.refill ? 1 : 0, o.nozzleTemp, o.bedTemp,
              o.productKey, now, now],
          },
          {
            sql: `INSERT INTO price_history (offer_id, day, price, in_stock) VALUES (?, ?, ?, ?)
                  ON CONFLICT(offer_id, day) DO UPDATE SET price=excluded.price, in_stock=excluded.in_stock`,
            args: [o.id, day, o.price, o.inStock ? 1 : 0],
          },
        ]);
        for (const rv of reviews)
          stmts.push({
            sql: `INSERT INTO reviews (id, shop_id, page_url, product_keys, brand, material, author, rating, date, text, verified, first_seen, last_seen)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                  ON CONFLICT(id) DO UPDATE SET product_keys=excluded.product_keys, brand=excluded.brand, material=excluded.material,
                    rating=excluded.rating, verified=excluded.verified, last_seen=excluded.last_seen`,
            args: [rv.id, shop.id, rv.page, JSON.stringify([...rv.keys]), rv.brand, rv.material, rv.r.author?.slice(0, 80) ?? null,
              rv.r.rating ?? null, rv.r.date ?? null, rv.r.text.slice(0, 2000), rv.r.verified ? 1 : 0, now, now],
          });
        if (trustful) stmts.push({ sql: 'UPDATE offers SET active = 0 WHERE shop_id = ? AND last_seen < ?', args: [shop.id, now] });
        stmts.push({
          sql: `UPDATE shops SET status=?, note=?, last_run_at=?, last_ok_at=?, offers_count=? WHERE id=?`,
          args: [offers.length ? 'ok' : 'error', offers.length ? null : 'не знайдено жодного філаменту', now, offers.length ? now : null, offers.length, shop.id],
        });
        for (let i = 0; i < stmts.length; i += 200) await db.batch(stmts.slice(i, i + 200), 'write');
      } catch (e) {
        const blocked = e instanceof BlockedError;
        const msg = e instanceof Error ? e.message : String(e);
        log(`ПОМИЛКА: ${msg}`);
        stats[shop.id] = { error: msg };
        if (!dryRun)
          await db.execute({
            sql: 'UPDATE shops SET status=?, note=?, last_run_at=? WHERE id=?',
            args: [blocked ? 'blocked' : 'error', msg.slice(0, 300), now, shop.id],
          });
      }
    },
  );

  await db.execute({ sql: 'UPDATE runs SET finished_at=?, stats=? WHERE id=?', args: [new Date().toISOString(), JSON.stringify(stats), run.lastInsertRowid ?? 0] });
  console.log('Готово:', JSON.stringify(stats));
  const okShops = Object.values(stats).filter((s) => (s as { offers?: number }).offers).length;
  if (okShops === 0) process.exitCode = 1;
}

main();
