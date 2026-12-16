export const uah = (n: number) => new Intl.NumberFormat('uk-UA').format(Math.round(n)) + ' ₴';

export const weight = (g: number) => (g >= 1000 ? `${+(g / 1000).toFixed(2)} кг` : `${g} г`);

export const dateTime = (iso: string) =>
  new Intl.DateTimeFormat('uk-UA', { timeZone: 'Europe/Kyiv', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

export const shortDate = (ymd: string) =>
  new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ymd + 'T12:00:00'));

export const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

/** Людські назви тегів */
export const TAG_LABELS: Record<string, string> = {
  CF: 'Карбон (CF)',
  GF: 'Скловолокно (GF)',
  Silk: 'Шовк',
  Matte: 'Матовий',
  Glow: 'Світиться',
  Marble: 'Мармур',
  Wood: 'Дерево',
  Metal: 'Металік',
  Sparkle: 'Блискітки',
  Rainbow: 'Багатоколірний',
  Translucent: 'Прозорий',
  HS: 'Високошвидкісний',
  Tough: 'Ударостійкий',
};
