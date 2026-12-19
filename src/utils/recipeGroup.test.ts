import { describe, it, expect } from 'vitest';
import { productKey, groupByProduct, relatedKey, relatedLabel } from './recipeGroup';

describe('productKey', () => {
  it('ignores numbers, %, amounts and brackets', () => {
    expect(productKey('グーズベリー塩2％')).toBe(productKey('グーズベリー塩3%'));
    expect(productKey('塩麹（2回目）')).toBe(productKey('塩麹'));
    expect(productKey('人参ピクルス 500g')).toBe(productKey('人参ピクルス'));
    expect(productKey('梅ビネガー')).toBe('梅ビネガー');
  });
  it('keeps different products apart', () => {
    expect(productKey('塩麹')).not.toBe(productKey('醤油麹'));
  });
  it('falls back to the title when only numbers remain', () => {
    expect(productKey('2026')).toBe('2026');
  });
});

describe('relatedKey', () => {
  it('groups related products by their ingredient', () => {
    const same = (a: string, b: string) => expect(relatedKey(a)).toBe(relatedKey(b));
    same('きのこピクルス', 'きのこピクルス汁');
    same('コリアンダーシードピクルス', 'コリアンダー実ピクルス');
    same('大根おろしピクルス', '大根ピクルス');
    same('きゅうりの花ピクルス', '発酵きゅうり');
    same('フェンネル根ピクルス', 'フェンネルの花ピクルス');
    same('赤しそ塩漬け', '赤紫蘇パウダー');
    same('ハマナス塩麹', 'ハマナス梅酢');
    expect(relatedLabel('きのこピクルス汁')).toBe('きのこ');
  });
  it('keeps different ingredients apart', () => {
    expect(relatedKey('大根ピクルス')).not.toBe(relatedKey('黒大根佃煮'));
    expect(relatedKey('塩麹')).not.toBe(relatedKey('塩みかん'));
  });
});

describe('groupByProduct', () => {
  it('groups in first-seen order', () => {
    const g = groupByProduct([{ title: 'きのこピクルス' }, { title: 'カシスジャム' }, { title: 'きのこピクルス汁' }]);
    expect(g.map((x) => x.items.length)).toEqual([2, 1]);
  });
});
