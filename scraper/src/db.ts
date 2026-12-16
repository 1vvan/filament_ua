import { createClient, type Client } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function openDb(): Client {
  const url = process.env.TURSO_DATABASE_URL;
  if (url) return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  if (process.env.CI) throw new Error('У CI потрібна база Turso: задайте секрети TURSO_DATABASE_URL і TURSO_AUTH_TOKEN');
  mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  return createClient({ url: 'file:' + path.join(ROOT, 'data', 'local.db').replace(/\\/g, '/') });
}

export async function migrate(db: Client) {
  await db.batch(
    [
      `CREATE TABLE IF NOT EXISTS shops (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        city TEXT,
        platform TEXT,
        status TEXT,            -- ok | error | blocked | disabled
        note TEXT,
        last_run_at TEXT,
        last_ok_at TEXT,
        offers_count INTEGER DEFAULT 0
      )`,
      `CREATE TABLE IF NOT EXISTS offers (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        brand TEXT,
        material TEXT NOT NULL,
        tags TEXT NOT NULL,        -- JSON
        diameter REAL NOT NULL,
        weight_g INTEGER NOT NULL,
        price INTEGER NOT NULL,
        old_price INTEGER,
        price_per_kg INTEGER NOT NULL,
        in_stock INTEGER NOT NULL,
        image TEXT,
        color_name TEXT,
        color_key TEXT,
        color_hex TEXT,
        refill INTEGER NOT NULL DEFAULT 0,
        nozzle_temp TEXT,
        bed_temp TEXT,
        product_key TEXT NOT NULL,
        first_seen TEXT NOT NULL,
        last_seen TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1
      )`,
      `CREATE INDEX IF NOT EXISTS offers_product ON offers(product_key)`,
      `CREATE INDEX IF NOT EXISTS offers_shop ON offers(shop_id)`,
      `CREATE TABLE IF NOT EXISTS price_history (
        offer_id TEXT NOT NULL,
        day TEXT NOT NULL,         -- YYYY-MM-DD (Київ)
        price INTEGER NOT NULL,
        in_stock INTEGER NOT NULL,
        PRIMARY KEY (offer_id, day)
      )`,
      `CREATE TABLE IF NOT EXISTS reviews (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL,
        page_url TEXT NOT NULL,
        product_keys TEXT NOT NULL,  -- JSON: товари, до яких відгук стосується
        brand TEXT,
        material TEXT NOT NULL,
        author TEXT,
        rating INTEGER,
        date TEXT,
        text TEXT NOT NULL,
        verified INTEGER NOT NULL DEFAULT 0,
        first_seen TEXT NOT NULL,
        last_seen TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS reviews_bm ON reviews(brand, material)`,
      `CREATE TABLE IF NOT EXISTS runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        stats TEXT
      )`,
    ],
    'write',
  );
}

export const kyivDay = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
