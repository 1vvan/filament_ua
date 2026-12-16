import * as cheerio from 'cheerio';
import { fetchText, mapLimit, sitemapUrls, BlockedError } from '../http.js';
import type { RawOffer, ShopConfig } from '../types.js';
import { extractReviews } from '../reviews.js';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const clean = (s?: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();

export function parsePrice(s: string | number | undefined | null): number {
  if (typeof s === 'number') return s;
  if (!s) return 0;
  const m = String(s).replace(/\s|&nbsp;| /g, '').match(/(\d+(?:[.,]\d{1,2})?)/);
  return m ? Number(m[1].replace(',', '.')) : 0;
}

function flattenLd(node: Json, out: Json[] = []): Json[] {
  if (Array.isArray(node)) node.forEach((n) => flattenLd(n, out));
  else if (node && typeof node === 'object') {
    out.push(node);
    if (node['@graph']) flattenLd(node['@graph'], out);
  }
  return out;
}

const isType = (n: Json, t: string) => n?.['@type'] === t || (Array.isArray(n?.['@type']) && n['@type'].includes(t));

const inStockOf = (availability: unknown) =>
  typeof availability === 'string' ? /InStock|LimitedAvailability|PreOrder|OnlineOnly/i.test(availability) : true;

/** Товар(и) зі schema.org Product у JSON-LD. Один URL може містити кілька варіантів. */
export function extractJsonLd(html: string, url: string): RawOffer[] {
  const $ = cheerio.load(html);
  const nodes: Json[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      flattenLd(JSON.parse($(el).text()), nodes);
    } catch {
      /* битий JSON-LD — пропускаємо */
    }
  });
  const products = nodes.filter((n) => isType(n, 'Product'));
  const groups = nodes.filter((n) => isType(n, 'ProductGroup'));
  for (const g of groups) for (const v of [].concat(g.hasVariant ?? [])) products.push(v);

  const out: RawOffer[] = [];
  for (const p of products) {
    const offers = [].concat(p.offers ?? []).flatMap((o: Json) => (isType(o, 'AggregateOffer') ? [].concat(o.offers ?? o) : [o]));
    const attrs: Record<string, string> = {};
    for (const ap of [].concat(p.additionalProperty ?? [])) {
      const a = ap as Json;
      if (a?.name && a?.value != null) attrs[clean(a.name)] = clean(String(a.value));
    }
    if (p.weight?.value) attrs['Вага'] = `${p.weight.value} ${p.weight.unitText ?? p.weight.unitCode ?? ''}`;
    if (p.color) attrs['Колір'] = clean(String(p.color));
    if (p.material) attrs['Матеріал'] = clean(String(p.material));
    const brand = typeof p.brand === 'string' ? p.brand : p.brand?.name;
    const image = Array.isArray(p.image) ? (typeof p.image[0] === 'string' ? p.image[0] : p.image[0]?.url) : typeof p.image === 'string' ? p.image : p.image?.url;

    for (const o of offers.length ? offers : [{}]) {
      const offer = o as Json;
      const currency = offer.priceCurrency ?? 'UAH';
      if (currency !== 'UAH') continue;
      const price = parsePrice(offer.price ?? offer.lowPrice);
      if (!price) continue;
      out.push({
        url: offer.url && offers.length > 1 ? new URL(offer.url, url).href : url,
        title: clean(offer.name ?? p.name),
        price,
        inStock: inStockOf(offer.availability),
        image: image ? new URL(image, url).href : undefined,
        sku: p.sku ?? offer.sku,
        brand: brand ? clean(brand) : undefined,
        attrs,
        text: clean(p.description).slice(0, 3000),
      });
    }
  }
  // Дедуп однакових URL (лишаємо дешевший)
  const byUrl = new Map<string, RawOffer>();
  for (const r of out) if (!byUrl.has(r.url + r.title) || byUrl.get(r.url + r.title)!.price > r.price) byUrl.set(r.url + r.title, r);
  return [...byUrl.values()];
}

/** schema.org microdata (itemprop) — запасний варіант */
export function extractMicrodata(html: string, url: string): RawOffer[] {
  const $ = cheerio.load(html);
  const scope = $('[itemtype*="schema.org/Product"]').first();
  if (!scope.length) return [];
  const prop = (name: string) => {
    const el = scope.find(`[itemprop="${name}"]`).first();
    return clean(el.attr('content') ?? el.attr('href') ?? el.text());
  };
  const price = parsePrice(prop('price'));
  if (!price) return [];
  const img = scope.find('[itemprop="image"]').first();
  return [
    {
      url,
      title: clean($('h1').first().text()) || prop('name'),
      price,
      inStock: inStockOf(prop('availability') || 'InStock'),
      image: (img.attr('content') ?? img.attr('src')) ? new URL((img.attr('content') ?? img.attr('src'))!, url).href : undefined,
      brand: prop('brand') || undefined,
      text: [clean($('meta[name="keywords"]').attr('content')), prop('description')].join(' | ').slice(0, 3000),
    },
  ];
}

/** Конфігуровані CSS-селектори для магазинів без розмітки */
export function extractSelectors(html: string, url: string, sel: NonNullable<ShopConfig['selectors']>): RawOffer[] {
  const $ = cheerio.load(html);
  const title = clean($(sel.title).first().text());
  const price = parsePrice($(sel.price).first().text() || $(sel.price).first().attr('content'));
  if (!title || !price) return [];
  const attrs: Record<string, string> = {};
  if (sel.attrs) {
    $(sel.attrs).each((_, row) => {
      const cells = $(row).find('td, th, dt, dd, span');
      if (cells.length >= 2) attrs[clean(cells.eq(0).text()).replace(/:$/, '')] = clean(cells.eq(1).text());
    });
  }
  let inStock = true;
  if (sel.outOfStock && $(sel.outOfStock).length) inStock = false;
  if (sel.inStock) inStock = $(sel.inStock).length > 0;
  const img = sel.image ? $(sel.image).first() : null;
  const imgSrc = img?.attr('data-src') ?? img?.attr('src') ?? $('meta[property="og:image"]').attr('content');
  return [
    {
      url,
      title,
      price,
      oldPrice: sel.oldPrice ? parsePrice($(sel.oldPrice).first().text()) || undefined : undefined,
      inStock,
      image: imgSrc ? new URL(imgSrc, url).href : undefined,
      attrs,
      text: [clean($('meta[name="keywords"]').attr('content')), sel.text ? clean($(sel.text).first().text()) : ''].join(' | ').slice(0, 3000),
    },
  ];
}

const OUT_OF_STOCK = /немає в наявності|нема в наявності|відсутн|нет в наличии|закінчил|закончил|очікується|ожидается|під замовлення|под заказ|out of stock|sold out|розпродано/i;

/**
 * Евристика для сайтів без розмітки (OpenCart тощо): h1 + перша
 * «ціна» на сторінці + og-метатеги + таблиця характеристик.
 */
export function extractGeneric(html: string, url: string): RawOffer[] {
  const $ = cheerio.load(html);
  const title = clean($('h1').first().text()) || clean($('meta[property="og:title"]').attr('content'));
  if (!title) return [];
  let price = parsePrice($('meta[property="product:price:amount"]').attr('content'));
  if (!price) {
    const scope = $('h1').first().closest('main, #content, .product-info, .product, body');
    const candidates = scope.find('[data-price], .price-new, .autocalc-product-special, .price, [class*="price"]').filter((_, e) => {
      const cls = ($(e).attr('class') ?? '') + ' ' + ($(e).parent().attr('class') ?? '');
      return !/old|wholesale|opt|bulk|tax|cart|module|related|similar/i.test(cls);
    });
    for (const el of candidates.toArray()) {
      const $el = $(el);
      const v = parsePrice($el.attr('data-price') ?? $el.clone().find('.price-old, s, del').remove().end().text());
      if (v >= 50 && v < 100000) {
        price = v;
        break;
      }
    }
  }
  if (!price) return [];
  const attrs: Record<string, string> = {};
  $('table tr, .attribute tr, .product-attributes li, dl.attrs > div').each((_, row) => {
    const cells = $(row).children('td, th, dt, dd, span');
    if (cells.length >= 2) {
      const k = clean(cells.eq(0).text()).replace(/:$/, '');
      if (k && k.length < 50) attrs[k] = clean(cells.eq(1).text()).slice(0, 120);
    }
  });
  const stockText = clean($('.stock, .availability, [class*="stock"], [class*="avail"], [class*="nalich"], [class*="nayavn"]').first().text());
  const oldPrice = parsePrice($('.price-old, .old-price, [class*="price-old"], [class*="old-price"]').first().text());
  const img = $('meta[property="og:image"]').attr('content');
  const desc = clean($('#tab-description, .product-description, [itemprop="description"], .description').first().text());
  return [
    {
      url,
      title,
      price,
      oldPrice: oldPrice > price ? oldPrice : undefined,
      inStock: stockText ? !OUT_OF_STOCK.test(stockText) : true,
      image: img ? new URL(img, url).href : undefined,
      attrs,
      text: [clean($('meta[name="keywords"]').attr('content')), desc].join(' | ').slice(0, 3000),
    },
  ];
}

export function extractPage(html: string, url: string, shop: ShopConfig): RawOffer[] {
  if (shop.selectors) {
    const r = extractSelectors(html, url, shop.selectors);
    if (r.length) return r;
  }
  const ld = extractJsonLd(html, url);
  if (ld.length) return ld;
  const md = extractMicrodata(html, url);
  if (md.length) return md;
  return extractGeneric(html, url);
}

/** Обхід категорій і пагінації → URL товарів */
async function crawlProductUrls(shop: ShopConfig, log: (m: string) => void): Promise<string[]> {
  const c = shop.crawl!;
  const queue = [...c.start];
  const seen = new Set<string>(queue);
  const products = new Set<string>();
  let pages = 0;
  while (queue.length && pages < (c.maxCategoryPages ?? 80)) {
    const pageUrl = queue.shift()!;
    pages++;
    let html: string;
    try {
      html = await fetchText(pageUrl, { delayMs: shop.delayMs, queue: shop.rateGroup });
    } catch (e) {
      log(`категорія недоступна: ${pageUrl} (${e instanceof Error ? e.message : e})`);
      continue;
    }
    const $ = cheerio.load(html);
    const base = $('base').attr('href') ?? pageUrl;
    $('a[href]').each((_, a) => {
      let href: string;
      try {
        href = new URL($(a).attr('href')!, base).href.replace(/#.*$/, '');
      } catch {
        return;
      }
      if (c.productUrl.test(href)) products.add(href.replace(/\?.*$/, ''));
      else if (!seen.has(href) && ((c.categoryUrl && c.categoryUrl.test(href)) || /[?&]page=\d+/.test(href) && href.startsWith(pageUrl.replace(/[?#].*$/, '').replace(/\/$/, '')))) {
        seen.add(href);
        queue.push(href);
      }
    });
  }
  log(`обійдено ${pages} сторінок категорій`);
  return [...products];
}

/** Обхід сторінок товарів із sitemap */
export async function scrapePages(shop: ShopConfig, log: (m: string) => void): Promise<RawOffer[]> {
  let urls: string[];
  if (shop.crawl) {
    urls = await crawlProductUrls(shop, log);
    log(`${urls.length} URL товарів з каталогу`);
  } else {
    const sitemap = shop.sitemap ?? new URL('/sitemap.xml', shop.url).href;
    urls = [...new Set(await sitemapUrls(sitemap, shop.productUrl))];
    log(`${urls.length} URL товарів у sitemap`);
  }
  let blocked = 0;
  let failed = 0;
  const res = await mapLimit(urls, 2, async (u) => {
    if (blocked >= 3) return [];
    try {
      const html = await fetchText(u, { delayMs: shop.delayMs, queue: shop.rateGroup });
      const offers = extractPage(html, u, shop);
      if (offers.length) {
        const reviews = extractReviews(html);
        if (reviews.length) for (const o of offers) o.reviews = reviews;
      }
      return offers;
    } catch (e) {
      if (e instanceof BlockedError) blocked++;
      else failed++;
      return [];
    }
  });
  if (blocked >= 3) throw new BlockedError(shop.url, 'anti-bot / robots на сторінках товарів');
  if (failed) log(`не вдалося завантажити ${failed} сторінок`);
  return res.flat();
}
