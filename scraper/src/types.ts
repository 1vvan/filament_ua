/** Сирий товар, як його віддав адаптер магазину (до нормалізації). */
export interface RawOffer {
  url: string;
  title: string;
  /** Ціна в гривнях */
  price: number;
  oldPrice?: number;
  inStock: boolean;
  image?: string;
  sku?: string;
  brand?: string;
  /** Додаткові характеристики: «Вага» → «1 кг», «Діаметр» → «1.75 мм» тощо */
  attrs?: Record<string, string>;
  /** Текст опису / категорій — для витягу температур і т. ін. */
  text?: string;
  /** Відгуки покупців зі сторінки товару */
  reviews?: RawReview[];
}

/** Відгук покупця, як його віддав сайт магазину */
export interface RawReview {
  author?: string;
  /** 1–5 */
  rating?: number;
  /** YYYY-MM-DD */
  date?: string;
  text: string;
  /** Магазин позначив автора як покупця цього товару */
  verified?: boolean;
}

export type Platform = 'woocommerce' | 'jsonld' | 'html' | 'feed';

export interface ShopConfig {
  id: string;
  name: string;
  url: string;
  city?: string;
  platform: Platform;
  /** Магазин — сам виробник: бренд за замовчуванням */
  defaultBrand?: string;
  /** Для jsonld/html: sitemap і фільтр URL товарів */
  sitemap?: string;
  productUrl?: RegExp;
  /** Для html: CSS-селектори сторінки товару */
  selectors?: {
    title: string;
    price: string;
    oldPrice?: string;
    inStock?: string;
    outOfStock?: string;
    image?: string;
    attrs?: string;
    text?: string;
  };
  /**
   * Обхід каталогу (коли немає придатного sitemap): стартові сторінки
   * категорій, які посилання вважати товарами, а які — категоріями/пагінацією.
   */
  crawl?: {
    start: string[];
    productUrl: RegExp;
    categoryUrl?: RegExp;
    maxCategoryPages?: number;
  };
  /** Спільна черга запитів (магазини на одній платформі, напр. Prom, ліміт на IP) */
  rateGroup?: string;
  /** Для feed: URL YML/XML-фіду, наданого магазином */
  feedUrl?: string;
  /** Для woocommerce: слаги категорій з філаментом (необов'язково) */
  wcCategory?: string;
  /** Пауза між запитами, мс (мінімум; robots.txt Crawl-delay має пріоритет) */
  delayMs?: number;
  /**
   * Парсити лише з українського IP (локальний комп'ютер / self-hosted runner):
   * сайт блокує дата-центри GitHub. У CI такий магазин пропускається.
   */
  localOnly?: string;
  /** Магазин вимкнено (причина) */
  disabled?: string;
}

/** Нормалізована пропозиція магазину */
export interface Offer {
  id: string;
  shopId: string;
  url: string;
  title: string;
  price: number;
  oldPrice: number | null;
  inStock: boolean;
  image: string | null;
  brand: string | null;
  material: string;
  /** Модифікатори: CF, GF, Silk, Matte, Glow … */
  tags: string[];
  diameter: number;
  weightG: number;
  pricePerKg: number;
  colorName: string | null;
  colorKey: string | null;
  colorHex: string | null;
  refill: boolean;
  nozzleTemp: string | null;
  bedTemp: string | null;
  productKey: string;
}
