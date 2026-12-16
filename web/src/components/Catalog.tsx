import { useEffect, useMemo, useState } from 'react';
import type { Catalog as CatalogData, Product } from '../lib/types';
import { TAG_LABELS, dateTime, plural, uah, weight } from '../lib/format';
import Spool from './Spool';

type Sort = 'ppk' | 'price' | 'drop' | 'new' | 'shops' | 'reviews';
const SORTS: { id: Sort; label: string }[] = [
  { id: 'ppk', label: 'Ціна за кг' },
  { id: 'price', label: 'Ціна за котушку' },
  { id: 'drop', label: 'Найбільше подешевшало' },
  { id: 'shops', label: 'Більше магазинів' },
  { id: 'reviews', label: 'Більше відгуків' },
  { id: 'new', label: 'Нові' },
];

interface Filters {
  q: string;
  mat: string[];
  tag: string[];
  brand: string[];
  color: string[];
  w: string[];
  d: string[];
  shop: string[];
  all: boolean; // показувати і відсутні
  refill: boolean; // показувати рефіли
  max: string;
  sort: Sort;
}

const EMPTY: Filters = { q: '', mat: [], tag: [], brand: [], color: [], w: [], d: [], shop: [], all: false, refill: true, max: '', sort: 'ppk' };
const LIST_KEYS = ['mat', 'tag', 'brand', 'color', 'w', 'd', 'shop'] as const;
type ListKey = (typeof LIST_KEYS)[number];

function readUrl(): Filters {
  if (typeof window === 'undefined') return EMPTY;
  const p = new URLSearchParams(location.search);
  const f: Filters = { ...EMPTY };
  for (const k of LIST_KEYS) f[k] = p.get(k)?.split(',').filter(Boolean) ?? [];
  f.q = p.get('q') ?? '';
  f.all = p.get('all') === '1';
  f.refill = p.get('refill') !== '0';
  f.max = p.get('max') ?? '';
  f.sort = (p.get('sort') as Sort) || 'ppk';
  return f;
}

function writeUrl(f: Filters) {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  for (const k of LIST_KEYS) if (f[k].length) p.set(k, f[k].join(','));
  if (f.all) p.set('all', '1');
  if (!f.refill) p.set('refill', '0');
  if (f.max) p.set('max', f.max);
  if (f.sort !== 'ppk') p.set('sort', f.sort);
  const qs = p.toString();
  history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}+]+/gu, ' ').trim();

function searchText(p: Product, shopNames: Map<string, string>) {
  return norm(
    [p.name, p.brand, p.material, p.colorName, ...p.tags, ...p.tags.map((t) => TAG_LABELS[t] ?? ''), ...p.offers.map((o) => o.title), ...p.offers.map((o) => shopNames.get(o.shop) ?? '')].join(' '),
  );
}

/** Значення фасетів товару */
function facet(p: Product, k: ListKey): string[] {
  switch (k) {
    case 'mat':
      return [p.material];
    case 'tag':
      return p.tags;
    case 'brand':
      return [p.brand ?? 'Інші'];
    case 'color':
      return [p.colorKey ?? 'other'];
    case 'w':
      return [String(p.weightG)];
    case 'd':
      return [String(p.diameter)];
    case 'shop':
      return p.offers.map((o) => o.shop);
  }
}

export default function Catalog() {
  const [data, setData] = useState<CatalogData | null>(null);
  const [error, setError] = useState(false);
  const [f, setF] = useState<Filters>(EMPTY);
  const [limit, setLimit] = useState(48);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    setF(readUrl());
    fetch('/data/catalog.json')
      .then((r) => r.json())
      .then(setData)
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    if (data) writeUrl(f);
    setLimit(48);
  }, [f, data]);

  const shopNames = useMemo(() => new Map((data?.shops ?? []).map((s) => [s.id, s.name])), [data]);
  const index = useMemo(() => (data ? data.products.map((p) => ({ p, text: searchText(p, shopNames) })) : []), [data, shopNames]);

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((x) => ({ ...x, [k]: v }));
  const toggle = (k: ListKey, v: string) => setF((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));

  /** Товар проходить фільтри, крім `skip` (для підрахунку фасетів) */
  const passes = (p: Product, text: string, skip?: ListKey) => {
    if (!f.all && !p.inStock) return false;
    if (!f.refill && p.refill) return false;
    if (f.max && p.minPricePerKg > Number(f.max)) return false;
    for (const k of LIST_KEYS) {
      if (k === skip || !f[k].length) continue;
      const vals = facet(p, k);
      if (k === 'tag' ? !f.tag.every((t) => vals.includes(t)) : !vals.some((v) => f[k].includes(v))) return false;
    }
    if (f.q) {
      const words = norm(f.q).split(' ');
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  };

  const results = useMemo(() => {
    const list = index.filter(({ p, text }) => passes(p, text)).map((x) => x.p);
    const cmp: Record<Sort, (a: Product, b: Product) => number> = {
      ppk: (a, b) => a.minPricePerKg - b.minPricePerKg,
      price: (a, b) => a.minPrice - b.minPrice,
      drop: (a, b) => b.priceDrop - a.priceDrop || a.minPricePerKg - b.minPricePerKg,
      reviews: (a, b) => b.reviews - a.reviews || (b.rating ?? 0) - (a.rating ?? 0) || a.minPricePerKg - b.minPricePerKg,
      shops: (a, b) => b.shopsCount - a.shopsCount || a.minPricePerKg - b.minPricePerKg,
      new: (a, b) => b.firstSeen.localeCompare(a.firstSeen),
    };
    return list.sort((a, b) => Number(b.inStock) - Number(a.inStock) || cmp[f.sort](a, b));
  }, [index, f]);

  const facets = useMemo(() => {
    const out = {} as Record<ListKey, Map<string, number>>;
    for (const k of LIST_KEYS) {
      const m = new Map<string, number>();
      for (const { p, text } of index) {
        if (!passes(p, text, k)) continue;
        for (const v of new Set(facet(p, k))) m.set(v, (m.get(v) ?? 0) + 1);
      }
      // вибрані значення лишаємо видимими навіть з нулем
      for (const v of f[k]) if (!m.has(v)) m.set(v, 0);
      out[k] = m;
    }
    return out;
  }, [index, f]);

  const colorMeta = useMemo(() => {
    const m = new Map<string, { name: string; hex: string | null }>();
    for (const p of data?.products ?? []) if (p.colorKey && !m.has(p.colorKey)) m.set(p.colorKey, { name: p.colorName ?? p.colorKey, hex: p.colorHex });
    m.set('other', { name: 'Інші / без кольору', hex: null });
    return m;
  }, [data]);

  const activeCount = LIST_KEYS.reduce((n, k) => n + f[k].length, 0) + (f.max ? 1 : 0) + (f.all ? 1 : 0) + (f.refill ? 0 : 1);

  if (error) return <div className="card p-10 text-center text-zinc-500">Не вдалося завантажити каталог. Спробуйте оновити сторінку.</div>;

  const sorted = (m: Map<string, number>, byCount = true) =>
    [...m.entries()].sort((a, b) => (byCount ? b[1] - a[1] : 0) || a[0].localeCompare(b[0], 'uk', { numeric: true }));

  const filtersPanel = data && (
    <div className="space-y-7">
      <Section title="Матеріал">
        <div className="flex flex-wrap gap-1.5">
          {sorted(facets.mat).map(([v, n]) => (
            <button key={v} className="chip" aria-pressed={f.mat.includes(v)} onClick={() => toggle('mat', v)}>
              {v} <Count n={n} />
            </button>
          ))}
        </div>
      </Section>
      <Section title="Колір">
        <div className="flex flex-wrap gap-2">
          {sorted(facets.color).map(([v, n]) => {
            const c = colorMeta.get(v);
            const on = f.color.includes(v);
            return (
              <button
                key={v}
                title={`${c?.name ?? v} (${n})`}
                aria-label={c?.name ?? v}
                aria-pressed={on}
                onClick={() => toggle('color', v)}
                className={`relative grid size-8 place-items-center rounded-full ring-offset-2 ring-offset-zinc-50 transition dark:ring-offset-zinc-950 ${on ? 'ring-2 ring-accent-500' : 'hover:scale-110'} ${n === 0 && !on ? 'opacity-30' : ''}`}
              >
                <span
                  className="size-full rounded-full border border-black/10 dark:border-white/10"
                  style={{ background: c?.hex ?? 'repeating-linear-gradient(45deg,#d4d4d8 0 4px,#f4f4f5 4px 8px)' }}
                />
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="Особливості">
        <div className="flex flex-wrap gap-1.5">
          {sorted(facets.tag).map(([v, n]) => (
            <button key={v} className="chip" aria-pressed={f.tag.includes(v)} onClick={() => toggle('tag', v)}>
              {TAG_LABELS[v] ?? v} <Count n={n} />
            </button>
          ))}
        </div>
      </Section>
      <Section title="Вага котушки">
        <div className="flex flex-wrap gap-1.5">
          {sorted(facets.w, false)
            .sort((a, b) => Number(a[0]) - Number(b[0]))
            .map(([v, n]) => (
              <button key={v} className="chip" aria-pressed={f.w.includes(v)} onClick={() => toggle('w', v)}>
                {weight(Number(v))} <Count n={n} />
              </button>
            ))}
        </div>
      </Section>
      <Section title="Бренд">
        <CheckList items={sorted(facets.brand)} selected={f.brand} onToggle={(v) => toggle('brand', v)} />
      </Section>
      <Section title="Магазин">
        <CheckList items={sorted(facets.shop)} selected={f.shop} onToggle={(v) => toggle('shop', v)} label={(v) => shopNames.get(v) ?? v} />
      </Section>
      <Section title="Ціна за кг, до">
        <div className="relative">
          <input className="input pr-10" inputMode="numeric" placeholder="напр. 600" value={f.max} onChange={(e) => set('max', e.target.value.replace(/\D/g, ''))} />
          <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-sm text-zinc-400">₴</span>
        </div>
      </Section>
      <Section title="Діаметр">
        <div className="flex flex-wrap gap-1.5">
          {sorted(facets.d, false).map(([v, n]) => (
            <button key={v} className="chip" aria-pressed={f.d.includes(v)} onClick={() => toggle('d', v)}>
              {v} мм <Count n={n} />
            </button>
          ))}
        </div>
      </Section>
      <div className="space-y-3">
        <Toggle checked={f.all} onChange={(v) => set('all', v)} label="Показувати відсутні" />
        <Toggle checked={f.refill} onChange={(v) => set('refill', v)} label="Рефіли (без котушки)" />
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
      {/* Фільтри: сайдбар на десктопі */}
      <aside className="hidden lg:block">
        <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto pr-2 pb-8 [scrollbar-width:thin]">
          {data ? filtersPanel : <SkeletonFilters />}
          {activeCount > 0 && (
            <button className="btn btn-ghost mt-6 w-full" onClick={() => setF({ ...EMPTY, sort: f.sort })}>
              Скинути фільтри
            </button>
          )}
        </div>
      </aside>

      <section className="min-w-0">
        {/* Пошук і сортування */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <svg className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-zinc-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input className="input !py-3 pl-10 text-base" type="search" placeholder="Пошук: PETG чорний, Bambu, шовк…" value={f.q} onChange={(e) => set('q', e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex lg:block">
            <button className="btn min-w-0 border border-zinc-200 bg-white lg:hidden dark:border-zinc-800 dark:bg-zinc-900" onClick={() => setSheet(true)}>
              Фільтри{activeCount > 0 && <span className="rounded-full bg-accent-500 px-1.5 text-xs text-white">{activeCount}</span>}
            </button>
            <select className="input min-w-0 cursor-pointer sm:!w-auto" value={f.sort} onChange={(e) => set('sort', e.target.value as Sort)} aria-label="Сортування">
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Швидкі матеріали */}
        {data && (
          <div className="-mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:hidden">
            {sorted(facets.mat).slice(0, 10).map(([v]) => (
              <button key={v} className="chip shrink-0" aria-pressed={f.mat.includes(v)} onClick={() => toggle('mat', v)}>
                {v}
              </button>
            ))}
          </div>
        )}

        <div className="mt-5 mb-4 flex items-baseline justify-between text-sm text-zinc-500">
          {data ? (
            <span>
              <b className="font-semibold text-zinc-900 dark:text-white">{results.length}</b> {plural(results.length, 'товар', 'товари', 'товарів')}
            </span>
          ) : (
            <span className="skeleton h-4 w-24 rounded" />
          )}
          {data && <span className="hidden sm:inline">Оновлено {dateTime(data.generatedAt)}</span>}
        </div>

        {!data ? (
          <SkeletonGrid />
        ) : results.length === 0 ? (
          <div className="card grid place-items-center gap-3 p-14 text-center">
            <Spool hex={null} className="size-16 opacity-60" />
            <p className="font-semibold">Нічого не знайдено</p>
            <p className="text-sm text-zinc-500">Спробуйте прибрати частину фільтрів або змінити запит.</p>
            <button className="btn btn-primary mt-2" onClick={() => setF({ ...EMPTY })}>
              Скинути все
            </button>
          </div>
        ) : (
          <>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {results.slice(0, limit).map((p) => (
                <li key={p.key}>
                  <ProductCard p={p} shopNames={shopNames} />
                </li>
              ))}
            </ul>
            {results.length > limit && (
              <div className="mt-8 text-center">
                <button className="btn border border-zinc-200 bg-white px-6 dark:border-zinc-800 dark:bg-zinc-900" onClick={() => setLimit((l) => l + 48)}>
                  Показати ще {Math.min(48, results.length - limit)}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Фільтри: нижня шторка на мобільних */}
      {sheet && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setSheet(false)} />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-3xl bg-zinc-50 dark:bg-zinc-950">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
              <b className="text-lg">Фільтри</b>
              <button className="text-sm font-medium text-zinc-500" onClick={() => setF({ ...EMPTY, sort: f.sort })}>
                Скинути
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-5">{filtersPanel}</div>
            <div className="border-t border-zinc-200 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] dark:border-zinc-800">
              <button className="btn btn-primary w-full !py-3.5 text-base" onClick={() => setSheet(false)}>
                Показати {results.length} {plural(results.length, 'товар', 'товари', 'товарів')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProductCard({ p, shopNames }: { p: Product; shopNames: Map<string, string> }) {
  const cheapest = p.offers.find((o) => o.inStock && o.price === p.minPrice) ?? p.offers[0];
  return (
    <a
      href={`/p/${p.key}`}
      className={`card group flex h-full gap-4 p-4 transition hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-lg hover:shadow-zinc-900/5 dark:hover:border-zinc-700 ${p.inStock ? '' : 'opacity-60'}`}
    >
      <Spool hex={p.colorHex} tags={p.tags} className="size-20 transition group-hover:rotate-12" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-1">
          <span className="badge !bg-accent-500/10 !text-accent-700 dark:!text-accent-400">{p.material}</span>
          {p.tags.slice(0, 2).map((t) => (
            <span key={t} className="badge">
              {TAG_LABELS[t] ?? t}
            </span>
          ))}
          {p.refill && <span className="badge">Рефіл</span>}
        </div>
        <h3 className="mt-1.5 line-clamp-2 text-[15px] leading-snug font-semibold">{p.name}</h3>
        <div className="mt-auto flex items-end justify-between gap-2 pt-3">
          <div>
            <div className="text-xl font-bold tracking-tight">
              {uah(p.minPricePerKg)}
              <span className="text-sm font-medium text-zinc-400">/кг</span>
            </div>
            <div className="text-xs text-zinc-500">
              {uah(p.minPrice)} за {weight(p.weightG)} · {shopNames.get(cheapest.shop) ?? cheapest.shop}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1 text-right">
            {p.priceDrop > 0 && <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">−{uah(p.priceDrop)}</span>}
            {p.reviews > 0 && (
              <span className="text-xs font-medium text-zinc-500" title={`${p.reviews} ${plural(p.reviews, 'відгук', 'відгуки', 'відгуків')}`}>
                {p.rating ? <span className="text-amber-500">★ {p.rating.toFixed(1)}</span> : '💬'} ({p.reviews})
              </span>
            )}
            {p.shopsCount > 1 && (
              <span className="text-xs font-medium text-zinc-500">
                {p.shopsCount} {plural(p.shopsCount, 'магазин', 'магазини', 'магазинів')}
              </span>
            )}
            {!p.inStock && <span className="text-xs font-medium text-zinc-500">Немає в наявності</span>}
          </div>
        </div>
      </div>
    </a>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-2.5 text-xs font-semibold tracking-wider text-zinc-500 uppercase">{title}</h4>
      {children}
    </div>
  );
}

const Count = ({ n }: { n: number }) => <span className="text-xs opacity-50">{n}</span>;

function CheckList({ items, selected, onToggle, label = (v) => v }: { items: [string, number][]; selected: string[]; onToggle: (v: string) => void; label?: (v: string) => string }) {
  const [open, setOpen] = useState(false);
  const shown = open ? items : items.slice(0, 7);
  return (
    <div className="space-y-0.5">
      {shown.map(([v, n]) => (
        <label key={v} className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-900 ${n === 0 && !selected.includes(v) ? 'opacity-40' : ''}`}>
          <input type="checkbox" className="size-4 rounded accent-accent-500" checked={selected.includes(v)} onChange={() => onToggle(v)} />
          <span className="flex-1 truncate">{label(v)}</span>
          <Count n={n} />
        </label>
      ))}
      {items.length > 7 && (
        <button className="px-2 pt-1 text-sm font-medium text-accent-600 hover:underline" onClick={() => setOpen(!open)}>
          {open ? 'Згорнути' : `Ще ${items.length - 7}`}
        </button>
      )}
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm font-medium">
      {label}
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-accent-500' : 'bg-zinc-300 dark:bg-zinc-700'}`}
      >
        <span className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition ${checked ? 'translate-x-5' : ''}`} />
      </button>
    </label>
  );
}

const SkeletonGrid = () => (
  <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
    {Array.from({ length: 9 }, (_, i) => (
      <li key={i} className="card flex gap-4 p-4">
        <div className="skeleton size-20 rounded-full" />
        <div className="flex-1 space-y-2.5 py-1">
          <div className="skeleton h-3 w-16 rounded" />
          <div className="skeleton h-4 w-full rounded" />
          <div className="skeleton h-6 w-24 rounded" />
        </div>
      </li>
    ))}
  </ul>
);

const SkeletonFilters = () => (
  <div className="space-y-6">
    {Array.from({ length: 4 }, (_, i) => (
      <div key={i} className="space-y-2">
        <div className="skeleton h-3 w-20 rounded" />
        <div className="skeleton h-20 w-full rounded-xl" />
      </div>
    ))}
  </div>
);
