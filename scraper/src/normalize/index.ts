import { createHash } from 'node:crypto';
import type { Offer, RawOffer, ShopConfig } from '../types.js';
import { BRANDS, COLORS, MATERIALS, TAGS, u } from './dictionaries.js';

/** Не філамент: смоли, принтери, ручки, запчастини тощо */
const NOT_FILAMENT = u(
  /смол|resin|фотополім|фотополим|3d[\s-]?ручк|3д[\s-]?ручк|\bручка\b|принтер\s+\w+\s*$|сопло|nozzle|хотенд|hotend|сушарк|сушилк|dryer|\bams\b|подарунков|сертифікат|набір для 3d[\s-]?ручк|стіл|\bbed\b(?!.*temp)|клей|glue|лак\b/i,
);

/** Значення поля «бренд», які брендом не є */
const JUNK_BRAND = u(/власне виробництво|собственное производство|україна|украина|ukraine|китай|china|no ?name|без бренду|інше|другое|^\s*-?\s*$/i);

const num = (s: string) => Number(s.replace(',', '.'));

export function parseWeightG(s: string): number | null {
  const kg = s.match(u(/(\d+(?:[.,]\d+)?)\s*(?:кг|kg)\b/i));
  if (kg) {
    const v = num(kg[1]);
    if (v > 0 && v <= 10) return Math.round(v * 1000);
  }
  const g = s.match(u(/(\d{3,4})\s*(?:г|гр|g|грам\w*|gr)\b/i));
  if (g) {
    const v = num(g[1]);
    if (v >= 100 && v <= 10000) return v;
  }
  return null;
}

export function parseDiameter(s: string): number | null {
  const m = s.match(/(?<![\d.,])(1[.,]75|2[.,]85)(?!\d)/);
  if (m) return num(m[1]);
  // «3 мм» / «3.0 мм» — історична назва 2.85; без «мм» не беремо (плутається з «3,0 кг»)
  if (/(?<![\d.,])3(?:[.,]00?)?\s*(?:мм|mm)/i.test(s)) return 2.85;
  return null;
}

function parseTemp(s: string, kind: 'nozzle' | 'bed'): string | null {
  const ctx =
    kind === 'nozzle'
      ? /(?:сопл|екструд|экструд|друку|печати|nozzle|print(?:ing)?\s*temp|hotend)[^\d]{0,40}(\d{3})\s*(?:[-–—~]|до)\s*(\d{3})/i
      : /(?:стол|стіл|столу|платформ|bed|heatbed|plate)[^\d]{0,40}(\d{2,3})\s*(?:[-–—~]|до)\s*(\d{2,3})/i;
  const m = s.match(ctx);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (kind === 'nozzle' && (a < 150 || b > 450)) return null;
  if (kind === 'bed' && (b > 150 || a > b)) return null;
  return `${a}–${b} °C`;
}

export function detectMaterial(s: string): string | null {
  for (const m of MATERIALS) if (m.re.test(s)) return m.key;
  return null;
}

export function detectTags(s: string): string[] {
  return TAGS.filter((t) => t.re.test(s)).map((t) => t.key);
}

export function detectBrand(s: string): string | null {
  for (const b of BRANDS) if (b.re.test(s)) return b.name;
  return null;
}

export function detectColor(s: string): { key: string; name: string; hex: string } | null {
  // Колір шукаємо в назві, ігноруючи частини, що описують матеріал
  let best: { idx: number; c: (typeof COLORS)[number] } | null = null;
  for (const c of COLORS) {
    const m = s.match(c.re);
    if (m && m.index !== undefined && (best === null || m.index < best.idx)) best = { idx: m.index, c };
  }
  return best ? { key: best.c.key, name: best.c.name, hex: best.c.hex } : null;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/\+/g, 'plus')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function productKeyOf(o: Pick<Offer, 'brand' | 'material' | 'tags' | 'colorKey' | 'weightG' | 'diameter'>, title: string): string {
  const color = o.colorKey ?? 'x' + createHash('md5').update(title.toLowerCase()).digest('hex').slice(0, 6);
  return [slug(o.brand ?? 'nobrand'), slug(o.material), ...o.tags.map(slug).sort(), color, o.weightG + 'g', String(o.diameter).replace('.', '')]
    .filter(Boolean)
    .join('-');
}

/** Нормалізація: повертає null, якщо це не котушка філаменту */
export function normalize(raw: RawOffer, shop: ShopConfig): Offer | null {
  const attrsText = Object.entries(raw.attrs ?? {})
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');
  const title = raw.title.replace(/\s+/g, ' ').trim();
  const head = `${title} ${attrsText}`;
  const all = `${head} ${raw.text ?? ''}`;

  if (!raw.price || raw.price <= 0) return null;
  if (NOT_FILAMENT.test(title)) return null;

  const material = detectMaterial(title) ?? detectMaterial(attrsText);
  if (!material) return null;

  const weightG = parseWeightG(head) ?? parseWeightG(raw.text ?? '');
  if (!weightG || weightG < 250) return null; // набори для ручок, зразки

  const diameter = parseDiameter(head) ?? 1.75;
  if (![1.75, 2.85].includes(diameter)) return null;

  const rawBrand = raw.brand && !JUNK_BRAND.test(raw.brand) ? raw.brand.trim() : undefined;
  const brand = detectBrand(title) ?? detectBrand(rawBrand ?? '') ?? detectBrand(attrsText) ?? shop.defaultBrand ?? detectBrand((raw.text ?? '').slice(0, 300)) ?? rawBrand ?? null;

  // Теги — з назви та характеристик (не з довгого опису, щоб не ловити шум)
  const tags = detectTags(head).filter((t) => !(t === 'Translucent' && /\bnot\b/i.test(head)));

  const color = detectColor(title) ?? detectColor(attrsText);
  const refill = u(/refill|без котушк|без катушк|рефіл|рефил|змінн(ий|а) блок/i).test(head);

  const base = {
    brand,
    material,
    tags,
    colorKey: color?.key ?? null,
    weightG,
    diameter,
  };

  return {
    id: createHash('sha1').update(raw.url).digest('hex').slice(0, 16),
    shopId: shop.id,
    url: raw.url,
    title,
    price: Math.round(raw.price),
    oldPrice: raw.oldPrice && raw.oldPrice > raw.price ? Math.round(raw.oldPrice) : null,
    inStock: raw.inStock,
    image: raw.image ?? null,
    brand,
    material,
    tags,
    diameter,
    weightG,
    pricePerKg: Math.round((raw.price / weightG) * 1000),
    colorName: color?.name ?? null,
    colorKey: color?.key ?? null,
    colorHex: color?.hex ?? null,
    refill,
    nozzleTemp: parseTemp(all, 'nozzle'),
    bedTemp: parseTemp(all, 'bed'),
    productKey: productKeyOf(base, title) + (refill ? '-refill' : ''),
  };
}
