import { fetchText } from '../http.js';
import type { RawOffer, RawReview, ShopConfig } from '../types.js';
import { normalizeDate } from '../reviews.js';

interface WcTerm { name: string; slug: string }
interface WcProduct {
  id: number;
  name: string;
  permalink: string;
  sku?: string;
  short_description?: string;
  description?: string;
  is_in_stock: boolean;
  is_purchasable?: boolean;
  prices: {
    price: string;
    regular_price: string;
    sale_price: string;
    currency_code: string;
    currency_minor_unit: number;
    price_range?: { min_amount: string; max_amount: string } | null;
  };
  images?: { src: string }[];
  categories?: WcTerm[];
  brands?: WcTerm[];
  attributes?: { name: string; taxonomy?: string; terms: WcTerm[]; has_variations?: boolean }[];
  variations?: { id: number; attributes: { name: string; value: string }[] }[];
  type: string;
}

const stripHtml = (s = '') => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** Посилання на конкретну варіацію: ?attribute_pa_vaga=1-kg&… (стандарт WooCommerce) */
function variationUrl(p: WcProduct, v: { id: number; attributes: { name: string; value: string }[] }): string {
  const q = new URLSearchParams();
  for (const a of v.attributes) {
    const tax = p.attributes?.find((x) => x.name === a.name)?.taxonomy;
    if (tax && a.value) q.set(`attribute_${tax}`, a.value);
  }
  const qs = q.toString();
  return qs ? `${p.permalink}${p.permalink.includes('?') ? '&' : '?'}${qs}` : `${p.permalink}#v${v.id}`;
}

const toUah = (amount: string, minor: number) => Number(amount) / 10 ** minor;

interface WcReview { product_id: number; reviewer: string; review: string; rating: number; verified: boolean; date_created: string }

/** Усі відгуки магазину одним списком (Store API) → за id товару */
async function fetchReviews(base: string, shop: ShopConfig): Promise<Map<number, RawReview[]>> {
  const byProduct = new Map<number, RawReview[]>();
  for (let page = 1; page <= 20; page++) {
    let list: WcReview[];
    try {
      list = JSON.parse(await fetchText(`${base}/wp-json/wc/store/v1/products/reviews?per_page=100&page=${page}`, { delayMs: shop.delayMs, accept: 'application/json' }));
    } catch {
      break; // відгуки — необов'язкові
    }
    if (!Array.isArray(list) || !list.length) break;
    for (const r of list) {
      const arr = byProduct.get(r.product_id) ?? [];
      arr.push({ author: r.reviewer || undefined, rating: r.rating || undefined, date: normalizeDate(r.date_created), text: stripHtml(r.review), verified: r.verified || undefined });
      byProduct.set(r.product_id, arr);
    }
    if (list.length < 100) break;
  }
  return byProduct;
}

/**
 * WooCommerce Store API (/wp-json/wc/store/v1/products) — публічний
 * структурований JSON. Варіативні товари розгортаємо по варіаціях.
 */
export async function scrapeWooCommerce(shop: ShopConfig): Promise<RawOffer[]> {
  const base = shop.url.replace(/\/$/, '');
  const out: RawOffer[] = [];
  const variableParents: WcProduct[] = [];
  const reviews = await fetchReviews(base, shop);

  for (let page = 1; page <= 50; page++) {
    const q = new URLSearchParams({ per_page: '100', page: String(page) });
    if (shop.wcCategory) q.set('category', shop.wcCategory);
    let list: WcProduct[];
    try {
      const txt = await fetchText(`${base}/wp-json/wc/store/v1/products?${q}`, {
        delayMs: shop.delayMs,
        accept: 'application/json',
      });
      list = JSON.parse(txt);
    } catch (e) {
      // WooCommerce повертає 400 для сторінки за межами діапазону
      if (page > 1 && e instanceof Error && /HTTP 400/.test(e.message)) break;
      throw e;
    }
    if (!Array.isArray(list) || list.length === 0) break;

    for (const p of list) {
      if (p.prices.currency_code && p.prices.currency_code !== 'UAH') continue;
      const minor = p.prices.currency_minor_unit ?? 2;
      const attrs: Record<string, string> = {};
      for (const a of p.attributes ?? []) attrs[a.name] = a.terms.map((t) => t.name).join(', ');
      const text = [stripHtml(p.short_description), stripHtml(p.description).slice(0, 3000), (p.categories ?? []).map((c) => c.name).join(', ')].join(' | ');
      const common = {
        image: p.images?.[0]?.src,
        sku: p.sku || undefined,
        brand: p.brands?.[0]?.name,
        text,
        reviews: reviews.get(p.id),
      };

      const varyingAttrs = (p.attributes ?? []).filter((a) => a.has_variations && a.terms.length > 1);
      if (p.type === 'variable' && varyingAttrs.length > 0 && (p.variations?.length ?? 0) > 1) {
        variableParents.push(p);
        continue;
      }
      out.push({
        url: p.permalink,
        title: p.name,
        price: toUah(p.prices.price, minor),
        oldPrice: p.prices.regular_price !== p.prices.price ? toUah(p.prices.regular_price, minor) : undefined,
        inStock: p.is_in_stock,
        attrs,
        ...common,
      });
    }
    if (list.length < 100) break;
  }

  // Варіації: окремий запит на кожну (ціна в кожної своя)
  for (const p of variableParents) {
    for (const v of p.variations ?? []) {
      try {
        const txt = await fetchText(`${base}/wp-json/wc/store/v1/products/${v.id}`, {
          delayMs: shop.delayMs,
          accept: 'application/json',
        });
        const vp = JSON.parse(txt) as WcProduct;
        const minor = vp.prices.currency_minor_unit ?? 2;
        const attrs: Record<string, string> = {};
        for (const a of p.attributes ?? []) attrs[a.name] = a.terms.map((t) => t.name).join(', ');
        for (const a of v.attributes) {
          const term = p.attributes?.find((x) => x.name === a.name)?.terms.find((t) => t.slug === a.value);
          attrs[a.name] = term?.name ?? a.value;
        }
        const suffix = v.attributes
          .map((a) => p.attributes?.find((x) => x.name === a.name)?.terms.find((t) => t.slug === a.value)?.name ?? a.value)
          .join(', ');
        out.push({
          url: variationUrl(p, v),
          title: `${p.name} (${suffix})`,
          price: toUah(vp.prices.price, minor),
          oldPrice: vp.prices.regular_price !== vp.prices.price ? toUah(vp.prices.regular_price, minor) : undefined,
          inStock: vp.is_in_stock,
          image: vp.images?.[0]?.src ?? p.images?.[0]?.src,
          sku: vp.sku || p.sku || undefined,
          attrs,
          text: [stripHtml(p.short_description), (p.categories ?? []).map((c) => c.name).join(', ')].join(' | '),
          reviews: reviews.get(p.id),
        });
      } catch {
        /* пропускаємо окрему варіацію */
      }
    }
  }
  return out;
}
