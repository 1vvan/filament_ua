/**
 * Відгуки покупців: витяг зі сторінок магазинів, відсів фейкових/SEO-відгуків
 * і простий аналіз тем (без LLM — ключові слова українською та російською,
 * бо значна частина відгуків написана російською).
 */
import * as cheerio from 'cheerio';
import { createHash } from 'node:crypto';
import type { RawReview } from './types.js';

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const clean = (s?: string | null) =>
  (s ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;| /g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();

/** «23.01.2020», «2020-01-23T…» → «2020-01-23» */
export function normalizeDate(s?: string | null): string | undefined {
  if (!s) return undefined;
  const iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return undefined;
}

const toRating = (v: unknown, best: unknown = 5): number | undefined => {
  const n = Number(String(v ?? '').replace(',', '.'));
  const b = Number(best) || 5;
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.max(1, Math.min(5, Math.round((n / b) * 5)));
};

function flatten(node: Json, out: Json[] = []): Json[] {
  if (Array.isArray(node)) node.forEach((n) => flatten(n, out));
  else if (node && typeof node === 'object') {
    out.push(node);
    for (const v of Object.values(node)) if (v && typeof v === 'object') flatten(v, out);
  }
  return out;
}

const isReview = (n: Json) => n?.['@type'] === 'Review' || (Array.isArray(n?.['@type']) && n['@type'].includes('Review'));

/** Відгуки зі schema.org Review: JSON-LD і microdata */
export function extractReviews(html: string): RawReview[] {
  const $ = cheerio.load(html);
  const out: RawReview[] = [];

  $('script[type="application/ld+json"]').each((_, el) => {
    let data: Json;
    try {
      data = JSON.parse($(el).text());
    } catch {
      return;
    }
    for (const n of flatten(data).filter(isReview)) {
      const author = typeof n.author === 'string' ? n.author : n.author?.name;
      out.push({
        author: clean(author) || undefined,
        rating: toRating(n.reviewRating?.ratingValue, n.reviewRating?.bestRating),
        date: normalizeDate(n.datePublished ?? n.dateCreated),
        text: clean(n.reviewBody ?? n.description),
      });
    }
  });

  $('[itemprop="review"]').each((_, el) => {
    const r = $(el);
    // вкладені відгуки (відповіді) обробляться окремо — беремо лише власні поля
    const own = (sel: string) => r.find(sel).filter((_, e) => $(e).closest('[itemprop="review"]')[0] === el);
    const authorEl = own('[itemprop="author"]').first();
    const author = authorEl.find('[itemprop="name"]').attr('content') ?? authorEl.find('[itemprop="name"]').text() ?? authorEl.text();
    const ratingEl = own('[itemprop="ratingValue"]').first();
    const bestEl = own('[itemprop="bestRating"]').first();
    const dateEl = own('[itemprop="datePublished"]').first();
    const bodyEl = own('[itemprop="reviewBody"], [itemprop="description"]').first();
    out.push({
      author: clean(author || authorEl.text()) || undefined,
      rating: toRating(ratingEl.attr('content') ?? ratingEl.text(), bestEl.attr('content') ?? bestEl.text()),
      date: normalizeDate(dateEl.attr('content') ?? dateEl.attr('datetime') ?? dateEl.text()),
      text: clean(bodyEl.html() ?? ''),
      verified: /купив цей товар|купил этот товар|перевірений покупець|проверенный покупатель|verified/i.test(r.text()) || undefined,
    });
  });

  return dedupeReviews(out.filter((r) => r.text || r.rating));
}

const normText = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function dedupeReviews(list: RawReview[]): RawReview[] {
  const seen = new Map<string, RawReview>();
  for (const r of list) {
    const k = normText(r.text).slice(0, 200) + '|' + (r.author ?? '').toLowerCase();
    const prev = seen.get(k);
    // JSON-LD і microdata часто дублюють один одного — лишаємо повніший
    if (!prev) seen.set(k, r);
    else seen.set(k, { ...prev, ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)) });
  }
  return [...seen.values()];
}

const STAFF = /^(admin|administrator|адмін|админ|адміністратор|администратор|менеджер|manager|модератор|support|підтримка|магазин)(?![\p{L}\p{N}])/iu;

/**
 * SEO-«відгуки» від імені магазину та шаблонні тексти — не відгуки покупців.
 * description — опис товару: відгук, що його повторює, теж відкидаємо.
 */
export function isFakeReview(r: RawReview, ctx: { shopName: string; description?: string }): boolean {
  const author = (r.author ?? '').trim();
  if (author && (STAFF.test(author) || author.toLowerCase() === ctx.shopName.toLowerCase())) return true;
  const t = normText(r.text);
  if (!t && !r.rating) return true;
  if (t && ctx.description && t.length > 40 && normText(ctx.description).includes(t.slice(0, 80))) return true;
  if (/^(купити|купить)\b/.test(t)) return true; // «Купити якісний пластик … від …» — SEO
  return false;
}

export const reviewId = (shopId: string, r: RawReview) =>
  createHash('sha1')
    .update([shopId, (r.author ?? '').toLowerCase(), r.date ?? '', normText(r.text).slice(0, 300)].join('|'))
    .digest('hex')
    .slice(0, 16);

/* ---------------- Теми відгуків ---------------- */

export interface Theme {
  id: string;
  /** Підпис для похвали / для скарги */
  pos: string;
  neg: string;
  /** Згадка теми */
  any: RegExp;
  /** Ознаки скарги в реченні зі згадкою */
  bad: RegExp;
  /** Ознаки похвали в реченні зі згадкою */
  good: RegExp;
  /** Заперечена скарга («без павутиння», «вологи немає») — похвала, перевіряється першою */
  ok?: RegExp;
}

const NEG = /(?<!без\s)(?<!не буде\s)(?<!не будет\s)проблем|фігн|фигн|пропуск|пустот|недоэкструз|недоекструз|поган|плох|жах|ужас|гірш|хуж|не\s?дуже|не\s?очень|складн|сложн|важко|тяжело|відклею|отклеива|відліпл|отлипа|не\s?липн|не\s?липнет|гуля|плава|нестабіл|нестабил|ламк|ломк|крихк|хрупк|ламаєт|ломает|треск|тріщ|розшаров|расслаив|пузыр|бульбашк|сопли(?![\p{L}])|соплі|соплит|соплят|сопливи|соплів|соплей|паутин|павутин|струн|перехл|заплут|запута|узл|вузл|петл|забив|засор|воня|смерд|різк\w* запах|резк\w* запах|не\s?відповід|не\s?соответ|брак|дефект/iu;
const POS = /добр|хорош|відмін|отлич|чудов|прекрас|супер|класн|ідеальн|идеальн|легко|без\s?проблем|рівн|ровн|стабільн|стабильн|якісн|качествен|рекоменд|задоволен|доволен|подобається|нравится|норм(?![\p{L}])|нормальн|без\s?запах|не\s?пахн|не\s?воня|яскрав|ярк|насичен|насыщен|соответств|відповіда|міцн|прочн|гарн|красив|👍/iu;

export const THEMES: Theme[] = [
  {
    id: 'print',
    pos: 'Легко друкується',
    neg: 'Складно друкувати',
    any: /друк|печат|принт|print/i,
    bad: /складн|сложн|важко|тяжело|(?<!без\s)проблем|погано друк|плохо печат|капризн|примхлив/iu,
    good: /легко|без\s?проблем|відмін|отлич|чудов|прекрас|добре друк|хорошо печат|ідеальн|идеальн|супер|класн|норм/i,
  },
  {
    id: 'adhesion',
    pos: 'Добре липне до столу',
    neg: 'Погано липне до столу',
    any: /прилип|липн|липне|адгез|відклею|отклеива|відліпл|отлипа|до\s?стол|к\s?стол|first layer|перш\w* шар|перв\w* сло/i,
    bad: /(?<!без\s)проблем|погано|плохо|не\s?липн|не\s?прилип|відклею|отклеива|відліпл|отлипа|скатыва|скочу|задира/iu,
    good: /добре|хорошо|відмін|отлич|чудов|без\s?проблем|ідеальн|идеальн|міцно|крепко/i,
  },
  {
    id: 'layers',
    pos: 'Міцне спікання шарів',
    neg: 'Розшаровується',
    any: /спіка|спека|спекаем|шар|сло[йяеи]|розшаров|расслаив|layer/i,
    bad: /розшаров|расслаив|погано спік|плохо спек|слаб|тріс|трес/i,
    good: /добре спік|хорошо спек|відмін|отлич|міцн|прочн|монолит|моноліт/i,
  },
  {
    id: 'diameter',
    pos: 'Стабільний діаметр',
    neg: 'Плаває діаметр',
    any: /діаметр|диаметр|калібр|калибр|товщин|толщин/i,
    bad: /гуля|плава|нестабіл|нестабил|відхил|отклон|не\s?відповід|не\s?соответ|різн|разн|потовщ|утолщ/i,
    good: /стабільн|стабильн|рівн|ровн|точн|ідеальн|идеальн|тримає|держит|відповіда|соответств/i,
  },
  {
    id: 'winding',
    pos: 'Рівна намотка',
    neg: 'Проблеми з намоткою',
    any: /намот|намот|перехл|заплут|запута|узл|вузл|петл|котушк|катушк|бобін|бобин/i,
    bad: /перехл|заплут|запута|узл|вузл|петл|криво|погано|плохо|злам\w* котушк|слома\w* катушк/i,
    good: /рівн|ровн|акуратн|аккуратн|відмін|отлич|ідеальн|идеальн|добре|хорошо/i,
  },
  {
    id: 'moisture',
    pos: 'Сухий з коробки',
    neg: 'Вологий, треба сушити',
    any: /волог|влаж|сушит|сушил|сушк|сухи|сухий|сухой|тріщ|треск|пузыр|бульбашк|вакуум/i,
    bad: /волог|влаж|сушит|сушил|треба суш|надо суш|тріщ|треск|пузыр|бульбашк/i,
    good: /сухий|сухой|сухи\w* з короб|без\s?сушк|вакуум/i,
    ok: /(?:не\s?має|немає|нет|без|не\s?було|не\s?было)\s+(?:\p{L}+\s+)?(?:волог|влаг|влаж)|(?:волог|влаг|влаж)\p{L}*\s+(?:\p{L}+\s+)?(?:не\s?має|немає|нет|не\s?було|не\s?было)|без\s?сушк|не\s?треба\s?суш|не\s?надо\s?суш|прийшов\s?сух|пришел\s?сух|приехал\s?сух/iu,
  },
  {
    id: 'stringing',
    pos: 'Мало павутиння',
    neg: 'Павутиння / сопливість',
    any: /павутин|паутин|сопли(?![\p{L}])|соплі|соплит|соплят|сопливи|соплів|соплей|струн|волосин|волоск|stringing|тягуч/iu,
    bad: /павутин|паутин|сопли(?![\p{L}])|соплі|соплит|соплят|сопливи|соплів|соплей|струн|волосин|волоск|stringing|тягуч/iu,
    good: /без\s?павутин|без\s?паутин|мало\s?павутин|мало\s?паутин|не\s?сопли|без\s?сопл|без\s?соплів|без\s?волос|без\s?струн/i,
    ok: /без\s?павутин|без\s?паутин|мало\s?павутин|мало\s?паутин|не\s?сопли|не\s?сопливи|без\s?сопл|без\s?соплів|без\s?волос|без\s?струн|не\s?павутин|не\s?тягн/i,
  },
  {
    id: 'strength',
    pos: 'Міцний, не ламкий',
    neg: 'Ламкий / крихкий',
    any: /ламк|ломк|крихк|хрупк|ламаєт|ломает|ламаєть|ломаетс|міцн|прочн|гнучк|гибк/i,
    bad: /ламк|ломк|крихк|хрупк|ламаєт|ломает|тріска|трескает/i,
    good: /міцн|прочн|не\s?ламк|не\s?ломк|гнучк|гибк/i,
    ok: /не\s?ламк|не\s?ломк|не\s?крихк|не\s?хрупк|не\s?ламає|не\s?ломает/i,
  },
  {
    id: 'color',
    pos: 'Колір як на фото',
    neg: 'Колір не відповідає',
    any: /колір|кольор|цвет|відтін|оттен|color|блиск|блеск|глянц|матов/i,
    bad: /не\s?відповід|не\s?соответ|відрізня|отличает|інш\w* колір|друг\w* цвет|блякл|тьмян|тускл|прозор\w* не/i,
    good: /відповіда|соответств|як на фото|как на фото|яскрав|ярк|насичен|насыщен|гарн|красив|шикарн|блиск|блеск/i,
  },
  {
    id: 'smell',
    pos: 'Без різкого запаху',
    neg: 'Різкий запах',
    any: /запах|пахн|воня|смерд/i,
    bad: /воня|смерд|різк\w* запах|резк\w* запах|сильн\w* запах|неприємн\w* запах|неприятн\w* запах/i,
    good: /без\s?запах|не\s?пахн|не\s?воня|майже не пах|почти не пах|ледь|слаб\w* запах/i,
    ok: /без\s?запах|не\s?пахн|не\s?воня|майже не пах|почти не пах|без\s?(?:різк|резк|сильн)\p{L}*\s?запах/iu,
  },
  {
    id: 'value',
    pos: 'Добре співвідношення ціна/якість',
    neg: 'Не вартий своїх грошей',
    any: /ціна|цена|ціну|цену|грош|денег|дешев|дорог|варт|стоит/i,
    bad: /не\s?варт|не\s?стоит|переплат|задорог|дорого для|грош\w* на вітер|деньги на ветер/i,
    good: /ціна.{0,20}якіст|цена.{0,20}качеств|варт|стоит своих|за свої гроші|за свои деньги|дешев\w* і|дешев\w* и|вигідн|выгодн/i,
  },
];

export type ThemeHit = { theme: string; sentiment: 'pos' | 'neg' };

const SENTENCES = /[^.!?\n]+[.!?\n]*/g;

/** Теми, які згадано у відгуку, і тон кожної (за реченням зі згадкою) */
export function analyzeReview(text: string): ThemeHit[] {
  const hits = new Map<string, 'pos' | 'neg'>();
  // речення, а всередині — частини до/після «але», «но», «хоча»…: у них часто протилежний тон
  const sentences = (text.match(SENTENCES) ?? [text]).flatMap((s) => {
    const q = /\?\s*$/.test(s.trim()) ? '?' : '';
    return s.split(/[,;]?\s+(?:але|проте|однак|однако|зато|хоча|хотя|но)\s+/iu).map((part) => part + q);
  });
  for (const s of sentences) {
    // Питання («чи можна друкувати…?», «що я роблю не так?») — не оцінка матеріалу
    if (/\?\s*$/.test(s.trim())) continue;
    for (const t of THEMES) {
      if (!t.any.test(s)) continue;
      let sent: 'pos' | 'neg' | null = null;
      if (t.ok?.test(s)) sent = 'pos';
      else if (t.bad.test(s)) sent = 'neg';
      else if (t.good.test(s)) sent = 'pos';
      else if (NEG.test(s) && !POS.test(s)) sent = 'neg';
      else if (POS.test(s) && !NEG.test(s)) sent = 'pos';
      if (!sent) continue;
      // скарга важливіша за похвалу в тому самому відгуку
      if (hits.get(t.id) !== 'neg') hits.set(t.id, sent);
    }
  }
  return [...hits].map(([theme, sentiment]) => ({ theme, sentiment }));
}
