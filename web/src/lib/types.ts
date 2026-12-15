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
  firstSeen: string;
  offers: OfferLite[];
}

export interface Catalog {
  generatedAt: string;
  shops: Shop[];
  products: Product[];
}
