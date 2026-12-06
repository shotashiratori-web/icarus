import { describe, expect, it } from 'vitest';
import {
  composeWorkContent, extractRecipeText, formatRecipe, parseRecipe, scaleRecipe, scaleLine, firstAmount, formatAmount,
  recipeIsEmpty, emptyRecipe, normalizeRecipeData, ingredientName,
} from '../src/utils/recipeContent';
import { recipesOf } from '../src/components/RecipePicker';

const R = { ingredients: '米麹 500g\n\n・塩 150g\n水 適量', steps: '1. 混ぜる\n常温で 1 週間', memo: '甘め' };

describe('レシピの文章', () => {
  it('composeWorkContent: 内容とつなげる', () => {
    expect(composeWorkContent('5日目', '  ')).toBe('5日目');
    expect(composeWorkContent('仕込み', 'x')).toBe('仕込み\n\n【レシピ】\nx');
    expect(composeWorkContent('', 'x\n')).toBe('【レシピ】\nx');
  });
  it('formatRecipe: 空行を飛ばし、・と番号を付け直す', () => {
    expect(formatRecipe(R)).toBe('材料\n・米麹 500g\n・塩 150g\n・水 適量\n手順\n1. 混ぜる\n2. 常温で 1 週間\nメモ\n甘め');
    expect(formatRecipe(emptyRecipe())).toBe('');
    expect(recipeIsEmpty({ ingredients: ' \n', steps: '', memo: '' })).toBe(true);
  });
  it('parseRecipe: 読み戻す', () => {
    expect(parseRecipe(formatRecipe(R))).toEqual({ genre: '', ingredients: '米麹 500g\n塩 150g\n水 適量', steps: '混ぜる\n常温で 1 週間', memo: '甘め' });
  });
  it('parseRecipe: 見出しの無い昔のレシピはメモへ', () => {
    expect(parseRecipe('米麹 500g、塩 150g\n弱火 20 分')).toEqual({ genre: '', ingredients: '', steps: '', memo: '米麹 500g、塩 150g\n弱火 20 分' });
  });
  it('normalizeRecipeData: 前の版（行の配列）の下書きも読む', () => {
    expect(normalizeRecipeData({
      ingredients: [{ name: '米麹', amount: '500', unit: 'g' }, { name: '塩', amount: '', unit: '少々' }, { name: '', amount: '1', unit: 'g' }],
      steps: ['混ぜる', ''], memo: 'x',
    })).toEqual({ genre: '', ingredients: '米麹 500g\n塩 少々', steps: '混ぜる', memo: 'x' });
  });
  it('extractRecipeText', () => {
    expect(extractRecipeText('仕込み\n\n【レシピ】\n材料\n・塩 1g')).toBe('材料\n・塩 1g');
    expect(extractRecipeText('仕込み')).toBeNull();
  });
  it('倍率: 分量だけ変え、%・℃・時間は変えない', () => {
    expect(scaleLine('米麹 500g', 2)).toBe('米麹 1000g');
    expect(scaleLine('大さじ1.5 醤油', 2)).toBe('大さじ3 醤油');
    expect(scaleLine('卵 ２個', 3)).toBe('卵 6個');
    expect(scaleLine('砂糖 30% 400g', 0.5)).toBe('砂糖 30% 200g');
    expect(scaleLine('80℃で 20分', 2)).toBe('80℃で 20分');
    expect(firstAmount('ブリックス30% 1kg')).toBe(1);
    expect(firstAmount('塩 少々')).toBeNull();
    expect(scaleRecipe(R, 1 / 3).ingredients).toBe('米麹 167g\n\n・塩 50g\n水 適量');
    expect(formatAmount(12.345)).toBe('12.3');
  });
  it('ingredientName', () => {
    expect(ingredientName('・米麹 500g')).toBe('米麹');
    expect(ingredientName('カシス1kg')).toBe('カシス');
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
