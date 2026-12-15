import type { ShopConfig } from './types.js';

/**
 * Магазини та способи отримання даних.
 *
 * platform:
 *  - woocommerce — публічний WooCommerce Store API (JSON)
 *  - jsonld      — sitemap + schema.org Product (JSON-LD/microdata) на сторінках товарів
 *  - html        — sitemap + CSS-селектори
 *  - feed        — YML/XML-фід, який надав магазин
 *
 * disabled — магазин поки не парситься (причина). Сайти із захистом від
 * ботів не обходимо: для них просимо у магазину посилання на фід.
 */
export const SHOPS: ShopConfig[] = [
  // ── Українські виробники ──────────────────────────────────────────────
  { id: 'skywire', name: 'SkyWire', url: 'https://skywire.com.ua', city: 'Львів', platform: 'woocommerce', localOnly: 'сайт не приймає зʼєднання з-за кордону', defaultBrand: 'SkyWire' },
  { id: 'tiraplast', name: 'Tiraplast', url: 'https://tiraplast.com.ua', city: 'Київ', platform: 'woocommerce', defaultBrand: 'Tiraplast' },
  { id: 'mechlab3d', name: 'MechLab 3D', url: 'https://www.mechlab3d.com.ua', city: 'Житомир', platform: 'woocommerce', defaultBrand: 'MechLab', disabled: 'на сайті немає каталогу з цінами (Store API порожній)' },
  {
    id: 'u3df', name: 'U3DF', url: 'https://u3df.com.ua', city: 'Кропивницький', platform: 'jsonld', defaultBrand: 'U3DF',
    sitemap: 'https://u3df.com.ua/sitemap.xml', productUrl: /\/p\d+-/, delayMs: 4000, rateGroup: 'prom',
  },
  {
    id: 'dasplast', name: 'DASplast', url: 'https://dasplast.com', city: 'Харків', platform: 'jsonld', defaultBrand: 'DASplast',
    sitemap: 'https://dasplast.com/sitemap.xml', productUrl: /\/p\d+-/, delayMs: 4000, rateGroup: 'prom',
  },
  {
    id: 'fainyi', name: 'ФАЙНИЙ', url: 'https://fainyi3d.com', city: 'Київ', platform: 'jsonld', defaultBrand: 'FAINYI',
    sitemap: 'https://fainyi3d.com/sitemap.xml', productUrl: /\/p\d+-/, delayMs: 4000, rateGroup: 'prom',
  },
  {
    id: 'monofilament', name: 'Monofilament', url: 'https://monofilament.com.ua', city: 'Київ', platform: 'html', defaultBrand: 'Monofilament',
    crawl: {
      start: ['https://monofilament.com.ua/ua/products/standartnye-materialy', 'https://monofilament.com.ua/ua/products/inzhinernye-plastiki'],
      productUrl: /^https:\/\/monofilament\.com\.ua\/ua\/products\/.+-o\d+mm-vaga[\w-]*$/,
      categoryUrl: /^https:\/\/monofilament\.com\.ua\/ua\/products\/(standartnye-materialy|inzhinernye-plastiki)(\/[\w-]+){0,2}\/?(\?page=\d+)?$/,
    },
    selectors: {
      title: 'h1.mfil-pdp-titlerow__title',
      price: '.mfil-catalog-variant-price',
      outOfStock: '.mfil-pdp-card__stock.is-out',
      text: '[itemprop="description"], .mfil-pdp-description',
    },
  },
  {
    id: '3dplast', name: '3Dplast', url: 'https://3dplast.ua', city: 'Вишгород', platform: 'html', defaultBrand: '3Dplast',
    crawl: {
      start: ['https://3dplast.ua/filament-pla-121/', 'https://3dplast.ua/filament-petg-124/', 'https://3dplast.ua/filament-abs-126/', 'https://3dplast.ua/filament-vlasnyi-import/'],
      productUrl: /^https:\/\/3dplast\.ua\/filament-[\w-]+\/filament-[\w-]+\/?$/,
      categoryUrl: /^https:\/\/3dplast\.ua\/filament-[\w-]+-\d+\/([\w-]+-\d+\/)?(\?page=\d+)?$/,
    },
  },
  {
    id: 'boze', name: 'BOZE', url: 'https://boze.com.ua', city: 'Мостиська', platform: 'html', defaultBrand: 'BOZE',
    crawl: {
      start: ['https://boze.com.ua/PLA-ua', 'https://boze.com.ua/CoPET-PETg-ua', 'https://boze.com.ua/pla-silk-ua'],
      productUrl: /^https:\/\/boze\.com\.ua\/[\w-]+-ua\/[\w-]+-ua$/i,
      categoryUrl: /^https:\/\/boze\.com\.ua\/(PLA|CoPET-PETg|pla-silk)-ua\?page=\d+$/i,
    },
  },
  { id: 'plexiwire', name: 'Plexiwire', url: 'https://shop.plexiwire.com.ua', city: 'Харків', platform: 'feed', defaultBrand: 'Plexiwire', disabled: 'Horoshop: захист від ботів — потрібен фід від магазину' },
  { id: 'lbl', name: 'LBL', url: 'https://lbl-corp.com', city: 'Київ', platform: 'feed', defaultBrand: 'LBL', disabled: 'Horoshop: захист від ботів — потрібен фід від магазину' },
  { id: 'techfil', name: 'TECHFIL', url: 'https://techfil.com.ua', platform: 'feed', defaultBrand: 'TECHFIL', disabled: 'Horoshop: захист від ботів — потрібен фід від магазину' },
  { id: '3dbro', name: '3DBRO', url: 'https://petg.com.ua', city: 'Бровари', platform: 'feed', defaultBrand: '3DBRO', disabled: 'сайт повертає 403 — потрібен фід від магазину' },
  {
    id: 'polydream', name: 'Polydream', url: 'https://polydreamshop.co.ua', city: 'Івано-Франківськ', platform: 'html', defaultBrand: 'Polydream',
    crawl: {
      start: ['petg', 'pla', 'tpu', 'abs', 'mabs', 'asa', 'nylon', 'pla-silk'].map((c) => `https://polydreamshop.co.ua/shop/${c}/`),
      productUrl: /^https:\/\/polydreamshop\.co\.ua\/shop\/[\w-]*plastik[\w-]*\/$/,
      categoryUrl: /^https:\/\/polydreamshop\.co\.ua\/shop\/[\w-]+\/(page-\d+\/|\?page=\d+)$/,
    },
  },

  // ── Офіційні представники брендів ─────────────────────────────────────
  {
    id: 'sunlu3d', name: 'SUNLU Україна', url: 'https://sunlu3d.com.ua', city: 'Дніпро', platform: 'jsonld', defaultBrand: 'SUNLU',
    sitemap: 'https://sunlu3d.com.ua/sitemap.xml', productUrl: /^https:\/\/sunlu3d\.com\.ua\/filament\/[^/]+\/$/,
  },
  {
    id: 'esunua', name: 'eSUN Україна', url: 'https://esunua.com', platform: 'jsonld', localOnly: 'Cloudflare блокує IP дата-центрів', defaultBrand: 'eSUN',
    sitemap: 'https://esunua.com/sitemap.xml', productUrl: /^https:\/\/esunua\.com\/(?!ru\/)(?:uk\/)?products\//,
  },

  // ── Мультибрендові 3D-магазини ────────────────────────────────────────
  { id: 'ua3d', name: 'UA3D', url: 'https://ua3d.com.ua', city: 'Київ', platform: 'woocommerce', wcCategory: 'filamenty-dlya-3d-druku' },
  {
    id: '3d4u', name: '3D4U', url: 'https://3d4u.com.ua', city: 'Київ', platform: 'jsonld', localOnly: 'Cloudflare блокує IP дата-центрів',
    sitemap: 'https://3d4u.com.ua/sitemap.xml', productUrl: /\/uk\/.*filament.*\/p\d+$|\/uk\/(pla|petg|abs|asa|tpu|pa|pc)[^/]*\/p\d+$/i,
  },
  { id: '3dreams', name: '3DREAMS', url: 'https://3dreams.com.ua', city: 'Київ', platform: 'woocommerce', disabled: 'Store API віддає HTML — перевірити' },
  {
    id: 'royal3d', name: 'Royal 3D', url: 'https://3d.royal.co.ua', platform: 'html',
    sitemap: 'https://3d.royal.co.ua/sitemap.xml',
    productUrl: /^https:\/\/3d\.royal\.co\.ua\/(?:[\w-]+\/)+[\w-]*(?:kg|1-75mm|2-85mm)[\w-]*$/,
  },
  {
    id: 'filamentshop', name: 'Filament-Shop', url: 'https://filament-shop.in.ua', platform: 'html',
    sitemap: 'https://filament-shop.in.ua/sitemap.xml', productUrl: /^https:\/\/filament-shop\.in\.ua\/[\w-]*(pla|petg|abs|asa|tpu|pa|pc|nylon|plastyk|filament)[\w-]*$/i,
  },
  { id: 'nytka', name: 'NYTKA', url: 'https://www.nytka.store', platform: 'html', disabled: 'потрібні CSS-селектори' },
  { id: '3dway', name: '3DWAY', url: 'https://3dwayshop.com.ua', platform: 'feed', disabled: 'Horoshop: захист від ботів — потрібен фід від магазину' },
  { id: 'ukr3d', name: 'UKR3D', url: 'https://ukr3d.com.ua', platform: 'feed', disabled: 'Horoshop: захист від ботів — потрібен фід від магазину' },
  { id: '3dprostir', name: '3D Простір', url: 'https://shop3dprostir.com', platform: 'feed', disabled: 'Horoshop: захист від ботів — потрібен фід від магазину' },
  { id: '3ddevice', name: '3DDevice', url: 'https://3ddevice.com.ua', platform: 'feed', disabled: 'Cloudflare challenge — потрібен фід від магазину' },
  { id: '3dtrade', name: '3DTrade', url: 'https://3dtrade.net', platform: 'feed', disabled: 'Cloudflare challenge — потрібен фід від магазину' },

  // ── Маркетплейси / великі рітейлери ───────────────────────────────────
  { id: 'rozetka', name: 'Rozetka', url: 'https://rozetka.com.ua', platform: 'feed', disabled: 'Cloudflare challenge — потрібен партнерський фід' },
  { id: 'brain', name: 'Brain', url: 'https://brain.com.ua', platform: 'feed', disabled: 'Cloudflare challenge — потрібен партнерський фід' },
  { id: 'artline', name: 'Artline', url: 'https://artline.ua', platform: 'jsonld', disabled: 'великий каталог — підключити обхід категорії філаментів' },
];
