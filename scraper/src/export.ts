/**
 * Експорт з БД у статичні JSON для сайту:
 *   web/public/data/catalog.json      — товари, пропозиції, магазини
 *   web/public/data/history/<n>.json  — історія мін. ціни (шарди)
 */
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openDb, migrate, ROOT, kyivDay } from './db.js';
import { analyzeReview, THEMES } from './reviews.js';

const OUT = path.join(ROOT, 'web', 'public', 'data');
export const HISTORY_SHARDS = 32;
const shardOf = (key: string) => parseInt(createHash('md5').update(key).digest('hex').slice(0, 4), 16) % HISTORY_SHARDS;

interface OfferRow {
  id: string;
  shop_id: string;
  url: string;
  title: string;
  brand: string | null;
  material: string;
  tags: string;
  diameter: number;
  weight_g: number;
  price: number;
  old_price: number | null;
  price_per_kg: number;
  in_stock: number;
  image: string | null;
  color_name: string | null;
  color_key: string | null;
  color_hex: string | null;
  refill: number;
  nozzle_temp: string | null;
  bed_temp: string | null;
  product_key: string;
  first_seen: string;
}

const fmtWeight = (g: number) => (g >= 1000 ? `${+(g / 1000).toFixed(2)} кг` : `${g} г`);

async function main() {
  const db = openDb();
  await migrate(db);

  const shops = (await db.execute('SELECT * FROM shops ORDER BY name')).rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    url: String(r.url),
    city: r.city ? String(r.city) : null,
    platform: String(r.platform),
    status: String(r.status ?? 'pending'),
    note: r.note ? String(r.note) : null,
    lastOkAt: r.last_ok_at ? String(r.last_ok_at) : null,
    offersCount: Number(r.offers_count ?? 0),
  }));
  const shopIds = new Set(shops.map((s) => s.id));

  // Пропозиції, які не оновлювались понад 3 доби (магазин недоступний), не показуємо
  const freshSince = new Date(Date.now() - 3 * 864e5).toISOString();
  const rows = (await db.execute({ sql: 'SELECT * FROM offers WHERE active = 1 AND last_seen >= ?', args: [freshSince] })).rows as unknown as OfferRow[];

  // Ціна тиждень тому (для «знижок»)
  const weekAgo = kyivDay(new Date(Date.now() - 7 * 864e5));
  const prevPrice = new Map<string, number>();
  for (const r of (await db.execute({ sql: 'SELECT offer_id, price FROM price_history WHERE day = ?', args: [weekAgo] })).rows)
    prevPrice.set(String(r.offer_id), Number(r.price));

  const byKey = new Map<string, OfferRow[]>();
  for (const r of rows) {
    if (!shopIds.has(r.shop_id)) continue;
    const list = byKey.get(r.product_key) ?? [];
    list.push(r);
    byKey.set(r.product_key, list);
  }

  // ---- Відгуки ----
  interface ReviewOut { id: string; shop: string; url: string; author: string | null; rating: number | null; date: string | null; text: string; verified: boolean; themes: string[] }
  interface Stats { count: number; rated: number; avg: number | null; themes: Record<string, [number, number]> }
  const emptyStats = (): Stats => ({ count: 0, rated: 0, avg: null, themes: {} });
  const addTo = (st: Stats, rv: ReviewOut) => {
    st.count++;
    if (rv.rating) {
      st.avg = ((st.avg ?? 0) * st.rated + rv.rating) / (st.rated + 1);
      st.rated++;
    }
    for (const t of rv.themes) {
      const [id, sign] = [t.slice(1), t[0]];
      const c = (st.themes[id] ??= [0, 0]);
      c[sign === '+' ? 0 : 1]++;
    }
  };
  const reviewRows = (await db.execute('SELECT * FROM reviews ORDER BY COALESCE(date, first_seen) DESC')).rows;
  const reviewsByKey = new Map<string, ReviewOut[]>();
  const groupStats = new Map<string, Stats>();
  const brandStats = new Map<string, Stats>();
  const groupReviews = new Map<string, (ReviewOut & { keys: string[] })[]>();
  for (const row of reviewRows) {
    const text = String(row.text ?? '');
    const rv: ReviewOut = {
      id: String(row.id),
      shop: String(row.shop_id),
      url: String(row.page_url),
      // лише ім'я, без прізвища
      author: row.author ? String(row.author).split(/\s+/)[0].slice(0, 30) : null,
      rating: row.rating == null ? null : Number(row.rating),
      date: row.date ? String(row.date) : null,
      text,
      verified: !!row.verified,
      themes: analyzeReview(text).map((h) => (h.sentiment === 'pos' ? '+' : '-') + h.theme),
    };
    const keys: string[] = JSON.parse(String(row.product_keys));
    for (const k of keys) (reviewsByKey.get(k) ?? reviewsByKey.set(k, []).get(k)!).push(rv);
    if (row.brand) {
      const g = `${row.brand}|${row.material}`;
      addTo(groupStats.get(g) ?? groupStats.set(g, emptyStats()).get(g)!, rv);
      addTo(brandStats.get(String(row.brand)) ?? brandStats.set(String(row.brand), emptyStats()).get(String(row.brand))!, rv);
      (groupReviews.get(g) ?? groupReviews.set(g, []).get(g)!).push({ ...rv, keys });
    }
  }
  const roundStats = (st: Stats) => ({ ...st, avg: st.avg == null ? null : Math.round(st.avg * 10) / 10 });

  const products = [...byKey.entries()].map(([key, list]) => {
    list.sort((a, b) => b.in_stock - a.in_stock || a.price - b.price);
    const best = list[0];
    const inStock = list.filter((o) => o.in_stock);
    const priced = inStock.length ? inStock : list;
    const minPrice = Math.min(...priced.map((o) => o.price));
    const prevMin = Math.min(...priced.map((o) => prevPrice.get(o.id) ?? Infinity));
    const tags: string[] = JSON.parse(best.tags);
    const name =
      best.color_name || best.brand
        ? [best.brand, best.material, ...tags, best.color_name ?? '', fmtWeight(best.weight_g)].filter(Boolean).join(' ')
        : best.title;
    return {
      key,
      hs: shardOf(key),
      name,
      brand: best.brand,
      material: best.material,
      tags,
      colorName: best.color_name,
      colorKey: best.color_key,
      colorHex: best.color_hex,
      weightG: best.weight_g,
      diameter: best.diameter,
      refill: !!best.refill,
      nozzleTemp: list.find((o) => o.nozzle_temp)?.nozzle_temp ?? null,
      bedTemp: list.find((o) => o.bed_temp)?.bed_temp ?? null,
      image: list.find((o) => o.image)?.image ?? null,
      minPrice,
      minPricePerKg: Math.round((minPrice / best.weight_g) * 1000),
      inStock: inStock.length > 0,
      shopsCount: new Set(list.map((o) => o.shop_id)).size,
      priceDrop: Number.isFinite(prevMin) && prevMin > minPrice ? prevMin - minPrice : 0,
      ...(() => {
        const rv = (reviewsByKey.get(key) ?? []).filter((r) => r.rating);
        return rv.length ? { rating: Math.round((rv.reduce((s, r) => s + r.rating!, 0) / rv.length) * 10) / 10, reviews: reviewsByKey.get(key)!.length } : { rating: null, reviews: reviewsByKey.get(key)?.length ?? 0 };
      })(),
      firstSeen: list.map((o) => o.first_seen).sort()[0],
      offers: list.map((o) => ({
        shop: o.shop_id,
        url: o.url,
        title: o.title,
        price: o.price,
        oldPrice: o.old_price,
        inStock: !!o.in_stock,
      })),
    };
  });
  products.sort((a, b) => Number(b.inStock) - Number(a.inStock) || a.minPricePerKg - b.minPricePerKg);

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(path.join(OUT, 'history'), { recursive: true });
  const generatedAt = new Date().toISOString();
  writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify({ generatedAt, shops, products }));

  // Відгуки: окремий файл (потрібен лише під час збірки сторінок товарів)
  const productKeys = new Set(products.map((p) => p.key));
  const informative = (r: ReviewOut) => r.themes.length * 2 + Math.min(r.text.length, 400) / 100;
  writeFileSync(
    path.join(OUT, 'reviews.json'),
    JSON.stringify({
      themes: Object.fromEntries(THEMES.map((t) => [t.id, { pos: t.pos, neg: t.neg }])),
      byProduct: Object.fromEntries([...reviewsByKey].filter(([k]) => productKeys.has(k))),
      groups: Object.fromEntries(
        [...groupStats].map(([g, st]) => [
          g,
          {
            ...roundStats(st),
            // найзмістовніші відгуки про бренд+матеріал (для інших товарів цієї лінійки)
            top: (groupReviews.get(g) ?? [])
              .filter((r) => r.text.length >= 40)
              .sort((a, b) => informative(b) - informative(a))
              .slice(0, 12),
          },
        ]),
      ),
      brands: Object.fromEntries([...brandStats].map(([b, st]) => [b, roundStats(st)])),
    }),
  );

  // Історія: мінімальна ціна в наявності по днях (90 днів)
  const since = kyivDay(new Date(Date.now() - 90 * 864e5));
  const hist = (
    await db.execute({
      sql: `SELECT o.product_key AS k, h.day AS d, MIN(CASE WHEN h.in_stock = 1 THEN h.price END) AS p, MIN(h.price) AS pa
            FROM price_history h JOIN offers o ON o.id = h.offer_id
            WHERE h.day >= ? AND o.active = 1 GROUP BY o.product_key, h.day ORDER BY h.day`,
      args: [since],
    })
  ).rows;
  const shards: Record<string, [string, number][]>[] = Array.from({ length: HISTORY_SHARDS }, () => ({}));
  for (const r of hist) {
    const k = String(r.k);
    const s = shards[shardOf(k)];
    (s[k] ??= []).push([String(r.d), Number(r.p ?? r.pa)]);
  }
  shards.forEach((s, i) => writeFileSync(path.join(OUT, 'history', `${i}.json`), JSON.stringify(s)));

  // Маленький статус для коміту в репозиторій (keepalive GitHub Actions + журнал)
  const status = {
    generatedAt,
    products: products.length,
    offers: rows.length,
    shops: Object.fromEntries(shops.map((s) => [s.id, { status: s.status, offers: s.offersCount }])),
  };
  mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  writeFileSync(path.join(ROOT, 'data', 'status.json'), JSON.stringify(status, null, 2) + '\n');
  console.log(`Експортовано: ${products.length} товарів, ${rows.length} пропозицій, ${shops.length} магазинів, ${reviewRows.length} відгуків`);
}

main();
