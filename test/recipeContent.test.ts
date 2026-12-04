import { describe, expect, it } from 'vitest';
import { composeWorkContent } from '../src/utils/recipeContent';

describe('composeWorkContent', () => {
  it('レシピが空なら内容のまま', () => {
    expect(composeWorkContent('5日目。甘みが出た', '  ')).toBe('5日目。甘みが出た');
  });
  it('内容とレシピをつなげる', () => {
    expect(composeWorkContent('仕込み', '米麹 500g')).toBe('仕込み\n\n【レシピ】\n米麹 500g');
  });
  it('内容が空ならレシピだけ', () => {
    expect(composeWorkContent('', '米麹 500g\n')).toBe('【レシピ】\n米麹 500g');
  });
});
