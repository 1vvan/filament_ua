# Філамент.ua — агрегатор цін на філамент в Україні

Парсер двічі на день збирає ціни на пластик для 3D-друку з українських магазинів.
Сайт показує каталог із фільтрами, порівняння цін і історію.

```
GitHub Actions (cron 06:00 і 18:00 Київ)
  ├─ scraper: збирає ціни → Turso (SQLite у хмарі): пропозиції + історія
  ├─ export:  Turso → web/public/data/*.json
  └─ web:     Astro збирає статичний сайт → Cloudflare Pages
```

Усе безкоштовно: GitHub Actions + Turso Free + Cloudflare Pages Free.

## Структура

| Шлях | Що там |
|---|---|
| `scraper/src/shops.ts` | список магазинів і спосіб отримання даних |
| `scraper/src/adapters/` | `woocommerce` (Store API), `pages` (sitemap + JSON-LD/microdata/CSS), `feed` (YML/XML) |
| `scraper/src/normalize/` | розбір назви: матеріал, бренд, колір, вага, діаметр, температури |
| `scraper/src/run.ts` | запуск парсингу, запис у БД |
| `scraper/src/export.ts` | вивантаження JSON для сайту |
| `web/` | сайт на Astro + React + Tailwind |
| `.github/workflows/update.yml` | розклад, збірка, деплой |

## Локальний запуск

```powershell
npm install
npm run scrape          # без TURSO_* пише в data/local.db
npm run export
npm run dev             # http://localhost:4321
```

Окремі магазини: `$env:SHOPS="skywire,sunlu3d"; npm run scrape`.
Пробний прогін без запису: `npx tsx scraper/src/run.ts --dry`.
Тести нормалізації: `npm test`.

## Розгортання (один раз)

1. **GitHub** — створіть репозиторій і запуште код.
2. **Turso** — зареєструйтесь на turso.tech, створіть базу, отримайте URL і токен:
   `turso db create filament-ua`, `turso db show filament-ua --url`, `turso db tokens create filament-ua`.
3. **Cloudflare** — створіть API-токен (My Profile → API Tokens → Create Token → Custom)
   з правом *Account → Cloudflare Pages → Edit* і скопіюйте Account ID (Workers & Pages → праворуч).
   Pages-проєкт `filament-ua` workflow створить сам при першому запуску.
4. **Секрети репозиторію** (Settings → Secrets and variables → Actions):
   - Secrets: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
   - Variables: `SITE_URL` (напр. `https://filament-ua.pages.dev`), за потреби `CF_PAGES_PROJECT`
5. Запустіть workflow вручну (Actions → «Оновлення цін і деплой» → Run workflow).

## Як додати магазин

1. Додайте запис у `scraper/src/shops.ts`.
2. Оберіть `platform`:
   - `woocommerce` — якщо відкривається `/wp-json/wc/store/v1/products`;
   - `jsonld` — якщо на сторінках товарів є schema.org Product (більшість Prom-сайтів, PrestaShop, багато кастомних);
   - `html` + `selectors` — для сайтів без розмітки;
   - `feed` + `feedUrl` — YML/XML-фід, який дав магазин (найнадійніше).
3. Перевірте: `$env:SHOPS="id"; npx tsx scraper/src/run.ts --dry`.

## Відгуки

Парсер збирає відгуки покупців зі сторінок товарів (schema.org `Review` у JSON-LD чи microdata) і з WooCommerce Store API (`/products/reviews`).
- Відкидаються «відгуки» від імені магазину (admin, менеджер, назва магазину), SEO-тексти («Купити якісний пластик…») і шаблони, які повторюються на багатьох сторінках.
- Теми (друк, прилипання, шари, діаметр, намотка, вологість, павутиння, міцність, колір, запах, ціна/якість) визначаються за ключовими словами українською й російською: `scraper/src/reviews.ts`.
- На сторінці товару показуються відгуки про сам товар і зведення про якість лінійки «бренд + матеріал». Якщо відгуків про лінійку мало, показується зведення про бренд загалом.
- Prom-магазини підвантажують відгуки скриптом, тож їх відгуків немає.

## Етика парсингу

- Чесний User-Agent, дотримання `robots.txt` і `Crawl-delay`, паузи між запитами, повтори при 429.
- **Захист від ботів (Cloudflare challenge, JS-перевірки Horoshop) не обходимо.** Такі магазини
  позначені як «потрібен фід»: попросіть у магазину посилання на XML-фід для агрегаторів.

## Магазини, які не пускають сервери GitHub

Деякі сайти (Cloudflare або гео-фільтр) блокують IP дата-центрів, з яких працює GitHub Actions.
Такі магазини позначені в `shops.ts` полем `localOnly` — CI їх пропускає, а парсить їх
комп'ютер з українським IP і пише в ту саму базу Turso:

1. Створіть `.env` у корені (не комітиться) з `TURSO_DATABASE_URL` і `TURSO_AUTH_TOKEN`.
2. Запуск вручну: `powershell -File scripts/scrape-local.ps1` (лог — `data/scrape-local.log`).
3. Або за розкладом (за ~30 хв до CI) через Планувальник завдань Windows.

Пропозиції, які не оновлювались понад 3 доби, на сайті не показуються.
