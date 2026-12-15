import { describe, it, expect } from 'vitest';
import { productKey, groupByProduct } from './recipeGroup';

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

describe('groupByProduct', () => {
  it('groups in first-seen order', () => {
    const g = groupByProduct([{ title: '塩麹' }, { title: 'カシスジャム' }, { title: '塩麹 2' }]);
    expect(g.map((x) => [x.key, x.items.length])).toEqual([['塩麹', 2], ['カシスジャム', 1]]);
  });
});
