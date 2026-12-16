export interface Shop {
  id: string;
  name: string;
  url: string;
  city: string | null;
  platform: string;
  status: 'ok' | 'error' | 'blocked' | 'disabled' | 'pending';
  note: string | null;
  lastOkAt: string | null;
  offersCount: number;
}

export interface OfferLite {
  shop: string;
  url: string;
  title: string;
  price: number;
  oldPrice: number | null;
  inStock: boolean;
}

export interface Product {
  key: string;
  hs: number;
  name: string;
  brand: string | null;
  material: string;
  tags: string[];
  colorName: string | null;
  colorKey: string | null;
  colorHex: string | null;
  weightG: number;
  diameter: number;
  refill: boolean;
  nozzleTemp: string | null;
  bedTemp: string | null;
  image: string | null;
  minPrice: number;
  minPricePerKg: number;
  inStock: boolean;
  shopsCount: number;
  priceDrop: number;
  /** Середня оцінка з відгуків про цей товар (якщо є) */
  rating: number | null;
  /** Кількість відгуків про цей товар */
  reviews: number;
  firstSeen: string;
  offers: OfferLite[];
}

export interface Review {
  id: string;
  shop: string;
  /** Сторінка товару в магазині, де залишено відгук */
  url: string;
  author: string | null;
  rating: number | null;
  date: string | null;
  text: string;
  verified: boolean;
  /** «+print», «-adhesion» … */
  themes: string[];
}

export interface ReviewStats {
  count: number;
  rated: number;
  avg: number | null;
  /** тема → [похвал, скарг] */
  themes: Record<string, [number, number]>;
}

export interface ReviewsData {
  themes: Record<string, { pos: string; neg: string }>;
  byProduct: Record<string, Review[]>;
  groups: Record<string, ReviewStats & { top: (Review & { keys: string[] })[] }>;
  brands: Record<string, ReviewStats>;
}

export interface Catalog {
  generatedAt: string;
  shops: Shop[];
  products: Product[];
}
