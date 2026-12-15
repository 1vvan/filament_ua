import * as cheerio from 'cheerio';
import { fetchText } from '../http.js';
import type { RawOffer, ShopConfig } from '../types.js';

/**
 * YML (Yandex Market Language) / XML-фід — формат, який українські
 * магазини віддають Hotline, Rozetka, Prom. Магазин дає посилання
 * на фід за домовленістю: це найнадійніше джерело.
 */
export async function scrapeFeed(shop: ShopConfig): Promise<RawOffer[]> {
  if (!shop.feedUrl) throw new Error('feedUrl не задано');
  const xml = await fetchText(shop.feedUrl, { accept: 'application/xml,text/xml', delayMs: 0 });
  return parseYml(xml);
}

export function parseYml(xml: string): RawOffer[] {
  const $ = cheerio.load(xml, { xml: true });
  const cats = new Map<string, string>();
  $('category').each((_, c) => {
    cats.set($(c).attr('id') ?? '', $(c).text().trim());
  });
  const out: RawOffer[] = [];
  $('offer, item').each((_, el) => {
    const o = $(el);
    const t = (sel: string) => o.children(sel).first().text().trim();
    const currency = t('currencyId') || 'UAH';
    if (!/UAH|грн/i.test(currency)) return;
    const attrs: Record<string, string> = {};
    o.children('param').each((_, p) => {
      const name = $(p).attr('name');
      if (name) attrs[name] = `${$(p).text().trim()} ${$(p).attr('unit') ?? ''}`.trim();
    });
    const price = Number((t('price') || '0').replace(',', '.'));
    const old = Number((t('oldprice') || t('price_old') || '0').replace(',', '.'));
    const available = o.attr('available');
    out.push({
      url: t('url'),
      title: t('name') || [t('typePrefix'), t('vendor'), t('model')].filter(Boolean).join(' '),
      price,
      oldPrice: old > price ? old : undefined,
      inStock: available === undefined ? !/false|0|out/i.test(t('stock') || t('availability')) : available === 'true',
      image: t('picture') || t('image') || undefined,
      sku: t('vendorCode') || o.attr('id'),
      brand: t('vendor') || undefined,
      attrs,
      text: `${cats.get(t('categoryId')) ?? ''} ${t('description').replace(/<[^>]+>/g, ' ')}`.slice(0, 3000),
    });
  });
  return out.filter((r) => r.url && r.title && r.price > 0);
}
