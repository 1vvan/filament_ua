import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Catalog, ReviewsData } from './types';

/** Каталог під час збірки (той самий файл, що віддається клієнту) */
export function loadCatalog(): Catalog {
  const file = path.resolve(process.cwd(), 'public/data/catalog.json');
  if (!existsSync(file)) return { generatedAt: new Date().toISOString(), shops: [], products: [] };
  return JSON.parse(readFileSync(file, 'utf8'));
}

let reviewsCache: ReviewsData | null = null;
/** Відгуки для сторінок товарів (читаються під час збірки) */
export function loadReviews(): ReviewsData {
  if (reviewsCache) return reviewsCache;
  const file = path.resolve(process.cwd(), 'public/data/reviews.json');
  reviewsCache = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { themes: {}, byProduct: {}, groups: {}, brands: {} };
  return reviewsCache!;
}
