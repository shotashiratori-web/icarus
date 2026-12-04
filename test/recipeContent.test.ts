import { describe, expect, it } from 'vitest';
import {
  composeWorkContent, extractRecipeText, formatRecipe, parseRecipe, scaleRecipe, formatAmount, recipeIsEmpty, emptyRecipe,
} from '../src/utils/recipeContent';
import { recipesOf } from '../src/components/RecipePicker';

const R = {
  ingredients: [
    { name: '米麹', amount: '500', unit: 'g' },
    { name: '白 ワイン', amount: '1.5', unit: '大さじ' },
    { name: '塩', amount: '', unit: '少々' },
    { name: '昆布', amount: '', unit: '' },
    { name: '', amount: '10', unit: 'g' }, // 名前なしは出さない
  ],
  steps: ['混ぜる', '', '常温で\n1週間'],
  memo: '甘め',
};

describe('レシピの文章', () => {
  it('composeWorkContent: 内容とつなげる', () => {
    expect(composeWorkContent('5日目', '  ')).toBe('5日目');
    expect(composeWorkContent('仕込み', 'x')).toBe('仕込み\n\n【レシピ】\nx');
    expect(composeWorkContent('', 'x\n')).toBe('【レシピ】\nx');
  });
  it('formatRecipe: 材料・手順・メモ', () => {
    expect(formatRecipe(R)).toBe('材料\n・米麹 500g\n・白 ワイン 1.5大さじ\n・塩 少々\n・昆布\n手順\n1. 混ぜる\n2. 常温で 1週間\nメモ\n甘め');
    expect(formatRecipe(emptyRecipe())).toBe('');
    expect(recipeIsEmpty(emptyRecipe())).toBe(true);
  });
  it('parseRecipe: formatRecipe の文章を読み戻す', () => {
    const back = parseRecipe(formatRecipe(R));
    expect(back.ingredients).toEqual([
      { name: '米麹', amount: '500', unit: 'g' },
      { name: '白 ワイン', amount: '1.5', unit: '大さじ' },
      { name: '塩', amount: '', unit: '少々' },
      { name: '昆布', amount: '', unit: '' },
    ]);
    expect(back.steps).toEqual(['混ぜる', '常温で 1週間']);
    expect(back.memo).toBe('甘め');
  });
  it('parseRecipe: 形に合わない昔のレシピはメモへ', () => {
    const back = parseRecipe('米麹 500g、塩 150g\n弱火 20 分');
    expect(back.memo).toBe('米麹 500g、塩 150g\n弱火 20 分');
    expect(back.ingredients).toEqual([{ name: '', amount: '', unit: 'g' }]);
  });
  it('extractRecipeText', () => {
    expect(extractRecipeText('仕込み\n\n【レシピ】\n材料\n・塩 1g')).toBe('材料\n・塩 1g');
    expect(extractRecipeText('仕込み')).toBeNull();
  });
  it('scaleRecipe: 分量のある材料だけ倍にする', () => {
    const s = scaleRecipe(R, 1 / 3);
    expect(s.ingredients.map((x) => x.amount)).toEqual(['167', '0.5', '', '', '3.33']);
    expect(formatAmount(12.345)).toBe('12.3');
  });
  it('recipesOf: 新しい記録から、【レシピ】のある物だけ', () => {
    const d = { workId: 'w', title: '', type: '', startDate: '', lastUpdated: '', photoUrl: '', photos: [], entries: [
      { datetime: '2026-12-01T10:00:00+09:00', content: '仕込み\n\n【レシピ】\n材料\n・塩 1g', photoUrl: '', caption: '', sheetRow: 1 },
      { datetime: '2026-12-03T10:00:00+09:00', content: '味見', photoUrl: '', caption: '', sheetRow: 2 },
      { datetime: '2026-12-05T10:00:00+09:00', content: '【レシピ】\n材料\n・塩 2g', photoUrl: '', caption: '', sheetRow: 3 },
    ] };
    expect(recipesOf(d).map((x) => x.label)).toEqual(['2026/12/05', '2026/12/01']);
  });
});
