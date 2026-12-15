/**
 * Ввічливий HTTP-клієнт: чесний User-Agent, повага до robots.txt
 * (Disallow і Crawl-delay), паузи між запитами, повтори з backoff.
 * Захисти від ботів (Cloudflare challenge тощо) НЕ обходимо: такий
 * магазин позначається як «потрібен фід».
 */
export const USER_AGENT = `Mozilla/5.0 (compatible; FilamentUA-PriceBot/1.0${
  process.env.BOT_INFO_URL ? '; +' + process.env.BOT_INFO_URL : ''
})`;

export class BlockedError extends Error {
  constructor(url: string, reason: string) {
    super(`Blocked: ${reason} (${url})`);
  }
}

interface Robots {
  disallow: string[];
  allow: string[];
  crawlDelayMs: number;
}

const robotsCache = new Map<string, Promise<Robots>>();
const lastHit = new Map<string, number>();

function parseRobots(txt: string): Robots {
  const r: Robots = { disallow: [], allow: [], crawlDelayMs: 0 };
  let applies = false;
  let seenStar = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([\w-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === 'user-agent') {
      applies = val === '*';
      if (applies) seenStar = true;
    } else if (applies) {
      if (key === 'disallow' && val) r.disallow.push(val);
      if (key === 'allow' && val) r.allow.push(val);
      if (key === 'crawl-delay') r.crawlDelayMs = Math.min(10, Number(val) || 0) * 1000;
    }
  }
  if (!seenStar) return { disallow: [], allow: [], crawlDelayMs: 0 };
  return r;
}

function ruleToRegex(rule: string): RegExp {
  const esc = rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp('^' + (esc.endsWith('\\$') ? esc.slice(0, -2) + '$' : esc));
}

function isAllowed(robots: Robots, path: string): boolean {
  // Найдовше правило перемагає (як у Google)
  let best = { len: -1, allow: true };
  for (const a of robots.allow) if (ruleToRegex(a).test(path) && a.length > best.len) best = { len: a.length, allow: true };
  for (const d of robots.disallow) if (ruleToRegex(d).test(path) && d.length > best.len) best = { len: d.length, allow: false };
  return best.allow;
}

async function getRobots(origin: string): Promise<Robots> {
  if (!robotsCache.has(origin)) {
    robotsCache.set(
      origin,
      (async () => {
        try {
          const res = await fetch(origin + '/robots.txt', { headers: { 'user-agent': USER_AGENT } });
          if (!res.ok) return parseRobots('');
          return parseRobots(await res.text());
        } catch {
          return parseRobots('');
        }
      })(),
    );
  }
  return robotsCache.get(origin)!;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Черга на хост: послідовні запити з паузою */
const hostQueue = new Map<string, Promise<unknown>>();

export interface FetchOpts {
  delayMs?: number;
  accept?: string;
  retries?: number;
  /** Ключ черги замість хоста: магазини однієї платформи з лімітом на IP */
  queue?: string;
}

export async function fetchText(url: string, opts: FetchOpts = {}): Promise<string> {
  const u = new URL(url);
  const robots = await getRobots(u.origin);
  if (!isAllowed(robots, u.pathname + u.search)) throw new BlockedError(url, 'robots.txt');
  const delay = Math.max(opts.delayMs ?? 700, robots.crawlDelayMs);

  const q = opts.queue ?? u.host;
  const prev = hostQueue.get(q) ?? Promise.resolve();
  const job = prev.catch(() => {}).then(async () => {
    const wait = (lastHit.get(q) ?? 0) + delay - Date.now();
    if (wait > 0) await sleep(wait);
    lastHit.set(q, Date.now());
    return doFetch(url, opts);
  });
  hostQueue.set(q, job);
  return job;
}

async function doFetch(url: string, opts: FetchOpts): Promise<string> {
  const retries = opts.retries ?? 3;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 30_000);
      const res = await fetch(url, {
        headers: {
          'user-agent': USER_AGENT,
          accept: opts.accept ?? 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'accept-language': 'uk-UA,uk;q=0.9,ru;q=0.8',
        },
        signal: ctrl.signal,
      }).finally(() => clearTimeout(t));
      const body = await res.text();
      if (res.status === 403 || res.status === 503) {
        if (/just a moment|cf-challenge|challenge_passed/i.test(body)) throw new BlockedError(url, 'anti-bot challenge');
      }
      if (/challenge_passed=/.test(body) && body.length < 2000) throw new BlockedError(url, 'anti-bot challenge');
      if (res.status === 429) {
        // Магазин просить зменшити частоту: чекаємо (Retry-After або наростаючу паузу)
        const ra = Number(res.headers.get('retry-after'));
        await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra, 120) * 1000 : 15_000 * (attempt + 1));
        lastErr = new Error(`HTTP 429 ${url}`);
        continue;
      }
      if (res.status === 404) throw new Error(`HTTP 404 ${url}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return body;
    } catch (e) {
      if (e instanceof BlockedError) throw e;
      if (e instanceof Error && e.message.startsWith('HTTP 404')) throw e;
      lastErr = e;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastErr;
}

export async function fetchJson<T>(url: string, opts: FetchOpts = {}): Promise<T> {
  const txt = await fetchText(url, { ...opts, accept: 'application/json' });
  return JSON.parse(txt) as T;
}

/** Обхід sitemap (з індексами) → список URL */
export async function sitemapUrls(url: string, filter?: RegExp, depth = 0): Promise<string[]> {
  const xml = await fetchText(url, { accept: 'application/xml,text/xml' });
  const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) =>
    m[1].replace(/&amp;/g, '&'),
  );
  if (/<sitemapindex/i.test(xml) && depth < 3) {
    const out: string[] = [];
    for (const l of locs) out.push(...(await sitemapUrls(l, filter, depth + 1)));
    return out;
  }
  return filter ? locs.filter((l) => filter.test(l)) : locs;
}

/** Обмеження паралельності */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}
