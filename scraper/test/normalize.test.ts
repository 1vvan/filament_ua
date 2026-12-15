import { describe, expect, it } from 'vitest';
import { detectColor, detectMaterial, detectTags, normalize, parseDiameter, parseWeightG } from '../src/normalize/index.js';
import type { ShopConfig } from '../src/types.js';

const shop: ShopConfig = { id: 't', name: 'T', url: 'https://t', platform: 'jsonld' };

describe('матеріал', () => {
  it.each([
    ['PLA філамент Жовтий пластик 1.0 кг', 'PLA'],
    ['PLA+ METALLIC «Сталево-синій»', 'PLA+'],
    ['ФАЙНИЙ PETG (CoPET) пластик 3.0 кг', 'PETG'],
    ['Нитка ПЕТГ пластик', 'PETG'],
    ['Пластик ABS+ eSUN 1кг', 'ABS+'],
    ['Bambu Lab PA6-CF Black', 'PA'],
    ['Нейлон для 3D друку', 'PA'],
    ['TPU 95A гнучкий', 'TPU'],
    ['eSUN PLA-CF Black', 'PLA'],
    ['Полікарбонат PC прозорий', 'PC'],
  ])('%s → %s', (t, m) => expect(detectMaterial(t)).toBe(m));

  it('не плутає слова з літерами pa/pc', () => {
    expect(detectMaterial('Папір для принтера')).toBeNull();
    expect(detectMaterial('space grey')).toBeNull();
  });
});

describe('теги', () => {
  it('знаходить CF, Silk, Matte', () => {
    expect(detectTags('eSUN PLA-CF Black')).toContain('CF');
    expect(detectTags('PLA Silk шовковий золотий')).toContain('Silk');
    expect(detectTags('Bambu PLA Matte Sakura Pink')).toContain('Matte');
  });
});

describe('вага і діаметр', () => {
  it.each([
    ['1.0 кг / 335 м / 1.75 мм', 1000],
    ['0,85 кг', 850],
    ['3.0 кг / 860 м', 3000],
    ['750г', 750],
    ['котушка 1kg', 1000],
  ])('%s → %i г', (s, g) => expect(parseWeightG(s)).toBe(g));

  it('діаметр', () => {
    expect(parseDiameter('1.75 мм')).toBe(1.75);
    expect(parseDiameter('2,85mm')).toBe(2.85);
    expect(parseDiameter('3,0 кг')).toBeNull();
    expect(parseDiameter('3 мм')).toBe(2.85);
  });
});

describe('колір', () => {
  it.each([
    ['PLA філамент Жовтий', 'yellow'],
    ['PETG чорний', 'black'],
    ['SUNLU PLA Roasted Chestnut', 'brown'],
    ['Пластик PETG 3272C морская волна', 'turquoise'],
    ['PLA Matte Sakura Pink', 'pink'],
    ['ПЛА синій', 'blue'],
  ])('%s → %s', (t, c) => expect(detectColor(t)?.key).toBe(c));
});

describe('normalize', () => {
  it('котушка філаменту', () => {
    const o = normalize({ url: 'https://t/p1', title: 'PLA філамент Зелений 1.0 кг / 335 м / 1.75 мм', price: 520, inStock: true }, { ...shop, defaultBrand: 'LBL' });
    expect(o).toMatchObject({ material: 'PLA', weightG: 1000, diameter: 1.75, pricePerKg: 520, brand: 'LBL', colorKey: 'green' });
  });

  it('відкидає смолу, набори для ручок і принтери', () => {
    expect(normalize({ url: 'u', title: 'Фотополімерна смола Elegoo 1 кг', price: 900, inStock: true }, shop)).toBeNull();
    expect(normalize({ url: 'u', title: 'Набір пластику PLA для 3D ручок 60 метрів', price: 200, inStock: true }, shop)).toBeNull();
  });

  it('однаковий товар у різних магазинах має однаковий ключ', () => {
    const a = normalize({ url: 'a', title: 'Bambu Lab PLA Matte Charcoal Black 1 кг 1.75', price: 900, inStock: true }, shop);
    const b = normalize({ url: 'b', title: 'Філамент Bambu Lab PLA Matte чорний, 1кг', price: 950, inStock: true }, shop);
    expect(a?.productKey).toBe(b?.productKey);
  });
});

describe('кольори з реальних даних', () => {
  it.each([
    ['Fiberlogy Easy PETG 1.75 мм 1 кг Пастельний М’ятний', 'green'],
    ['Філамент PETG “сигнальний лайм” 017', 'green'],
    ['Філамент PLA 1,75 мм, 3,0 кг, койот', 'beige'],
    ['coPET Перехідний Колір', 'mix'],
    ['ABS+ Випадковий колір', 'mix'],
  ])('%s → %s', (t, c) => expect(detectColor(t)?.key).toBe(c));
});
