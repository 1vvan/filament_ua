import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Catalog } from './types';

/** Каталог під час збірки (той самий файл, що віддається клієнту) */
export function loadCatalog(): Catalog {
  const file = path.resolve(process.cwd(), 'public/data/catalog.json');
  if (!existsSync(file)) return { generatedAt: new Date().toISOString(), shops: [], products: [] };
  return JSON.parse(readFileSync(file, 'utf8'));
}
