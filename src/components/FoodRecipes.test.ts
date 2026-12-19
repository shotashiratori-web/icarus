import { describe, it, expect } from 'vitest';
import { foodSearchNames } from './FoodRecipes';

describe('foodSearchNames', () => {
  it('adds the name without brackets and hiragana/katakana variants', () => {
    const n = foodSearchNames('洋梨（コンフェレンス）');
    expect(n).toContain('洋梨');
    expect(n).toContain('洋梨(コンフェレンス)');
    expect(foodSearchNames('くるみ')).toEqual(expect.arrayContaining(['くるみ', 'クルミ']));
    expect(foodSearchNames('人参', ['にんじん'])).toEqual(expect.arrayContaining(['人参', 'にんじん', 'ニンジン']));
  });
});
