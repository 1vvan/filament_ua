import { describe, expect, it } from 'vitest';
import { analyzeReview, extractReviews, isFakeReview, normalizeDate } from '../src/reviews.js';

const themesOf = (t: string) => Object.fromEntries(analyzeReview(t).map((h) => [h.theme, h.sentiment]));

describe('extractReviews', () => {
  it('microdata (Monofilament)', () => {
    const html = `<div itemscope itemtype="https://schema.org/Product">
      <article itemprop="review" itemscope itemtype="https://schema.org/Review">
        <header><span class="pill">Купив цей товар</span>
          <span itemprop="author" itemscope itemtype="https://schema.org/Person"><meta itemprop="name" content="Сергей Деев">Сергей Деев</span>
          <time itemprop="datePublished" datetime="2020-01-23">23.01.2020</time></header>
        <div itemprop="reviewRating" itemscope><meta itemprop="ratingValue" content="5"><meta itemprop="bestRating" content="5"></div>
        <div itemprop="reviewBody">Есть проблемы с прилипанием&nbsp;пластика.</div>
        <button>Відповісти</button>
      </article></div>`;
    expect(extractReviews(html)).toEqual([
      { author: 'Сергей Деев', rating: 5, date: '2020-01-23', text: 'Есть проблемы с прилипанием пластика.', verified: true },
    ]);
  });

  it('JSON-LD, дубль microdata зливається', () => {
    const html = `<script type="application/ld+json">{"@type":"Product","review":[{"@type":"Review","author":{"@type":"Person","name":"Дмитро"},
      "datePublished":"2026-03-07T10:00:00+02:00","reviewRating":{"ratingValue":"8","bestRating":"10"},"reviewBody":"Нормальний пластик"}]}</script>`;
    expect(extractReviews(html)).toEqual([{ author: 'Дмитро', rating: 4, date: '2026-03-07', text: 'Нормальний пластик' }]);
  });
});

describe('isFakeReview', () => {
  const ctx = { shopName: 'Tiraplast', description: 'Купити якісний пластик філамент PETG 1.75 мм для 3D-принтера від Tiraplast. Висока якість.' };
  it('відгуки від імені адміністратора / магазину', () => {
    expect(isFakeReview({ author: 'admin', rating: 5, text: 'Чудово' }, ctx)).toBe(true);
    expect(isFakeReview({ author: 'Адмін', text: 'Дякуємо' }, ctx)).toBe(true);
    expect(isFakeReview({ author: 'Tiraplast', text: 'Дякуємо' }, ctx)).toBe(true);
  });
  it('SEO-текст і повтор опису', () => {
    expect(isFakeReview({ author: 'Олег', text: 'Купити якісний пластик філамент PETG 1.75 мм для 3D-принтера від Tiraplast.' }, ctx)).toBe(true);
  });
  it('звичайний відгук лишається', () => {
    expect(isFakeReview({ author: 'Адміралов', rating: 4, text: 'Друкується добре, але трохи павутинить' }, ctx)).toBe(false);
  });
});

describe('analyzeReview', () => {
  it('скарги', () => {
    expect(themesOf('Есть проблемы с прилипанием фиолетового пластика. Отклеивается от стола.')).toMatchObject({ adhesion: 'neg' });
    expect(themesOf('Пластик вологий з коробки, тріщить при друку — довелось сушити.')).toMatchObject({ moisture: 'neg' });
    expect(themesOf('Диаметр гуляет от 1.70 до 1.80')).toMatchObject({ diameter: 'neg' });
    expect(themesOf('Намотка жахлива, перехлести на кожній котушці')).toMatchObject({ winding: 'neg' });
    expect(themesOf('Сильно сопливит, паутина везде')).toMatchObject({ stringing: 'neg' });
    expect(themesOf('Але це не бежевий, колір не відповідає фото.')).toMatchObject({ color: 'neg' });
  });
  it('похвала', () => {
    expect(themesOf('Гарний філамент, а ще намотка топ і рівна.')).toMatchObject({ winding: 'pos' });
    expect(themesOf('Дуже гарний філамент, легкий друк і якісні вироби.')).toMatchObject({ print: 'pos' });
    expect(themesOf('Диаметр стабильный, печатается отлично.')).toMatchObject({ diameter: 'pos', print: 'pos' });
  });
  it('сопло — не «сопливість», питання — не скарга, заперечення', () => {
    expect(themesOf('Сопло 260, стол 110, без обдува.')).not.toHaveProperty('stringing');
    expect(themesOf('Можно ли из него печатать детали экструдера?')).toEqual({});
    expect(themesOf('Дуже цікавий колір. Зайвої вологості не має.')).toMatchObject({ moisture: 'pos' });
    expect(themesOf('Отличная нить! Без проблем в печати.')).toMatchObject({ print: 'pos' });
    expect(themesOf('Друкую майже без павутиння.')).toMatchObject({ stringing: 'pos' });
    expect(themesOf('На 225 вже починає сопливити.')).toMatchObject({ stringing: 'neg' });
  });
  it('частини речення з «але» оцінюються окремо', () => {
    expect(themesOf('Класний колір але з друком якась повна фігня, пропуски.')).toMatchObject({ color: 'pos', print: 'neg' });
    expect(themesOf('Відмінна якість, взагалі не видно шарів друку.')).not.toMatchObject({ print: 'neg' });
  });
  it('без тем — порожньо', () => {
    expect(analyzeReview('Дякую, все прийшло швидко')).toEqual([]);
  });
});

describe('normalizeDate', () => {
  it('формати', () => {
    expect(normalizeDate('23.01.2020')).toBe('2020-01-23');
    expect(normalizeDate('2026-06-29T10:29:13')).toBe('2026-06-29');
    expect(normalizeDate('вчора')).toBeUndefined();
  });
});
