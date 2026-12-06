import { describe, expect, it } from 'vitest';
import { autoGenre, GENRE_NAMES, GENRE_LINE_PREFIX } from '../src/utils/recipeGenre';
import { formatRecipe, parseRecipe } from '../src/utils/recipeContent';
import { buildCollection } from '../src/screens/RecipeCollectionScreen';

describe('ジャンル', () => {
  it.each([
    ['燻製ビーツピクルス', 'ピクルス・酢漬け'],
    ['塩麹', '麹・味噌・醤油'],
    ['赤かぶ塩麹漬', '麹・味噌・醤油'],
    ['発酵ラズベリーシロップ', 'ジャム・シロップ・甘味'],
    ['グーズベリー塩２％', '塩漬け・発酵'],
    ['人参2％', '塩漬け・発酵'],
    ['ワタリガニの活用', '肉・魚介'],
    ['がり薬草酒', '酒・飲み物'],
    ['梅ビネガー', '酢・ビネガー'],
    ['XO醬', 'オイル・ソース'],
    ['アスパラ出汁研究', '料理・その他'],
  ])('%s → %s', (title, genre) => expect(autoGenre(title)).toBe(genre));
  it('ジャンル名はほかの名前の頭と重ならない（検索で取り違えない）', () => {
    for (const a of GENRE_NAMES) for (const b of GENRE_NAMES) if (a !== b) expect(b.startsWith(a)).toBe(false);
  });
  it('レシピの文章に「ジャンル：」を入れ、読み戻せる', () => {
    const text = formatRecipe({ genre: '麹・味噌・醤油', ingredients: '米麹 500g', steps: '', memo: '' });
    expect(text).toBe(`${GENRE_LINE_PREFIX}麹・味噌・醤油\n材料\n・米麹 500g`);
    expect(parseRecipe(text).genre).toBe('麹・味噌・醤油');
    expect(formatRecipe({ genre: '麹・味噌・醤油', ingredients: '', steps: '', memo: '' })).toBe('');
  });
  it('buildCollection: 加工・料理だけ、選んだジャンルが優先、新しい順', () => {
    const w = (workId: string, title: string, type: string, lastUpdatedAt: string) =>
      ({ workId, title, type, lastUpdatedAt, startDate: '', representativePhotoUrl: workId === '1' ? 'https://x/p.jpg' : '', photoCount: 0, summary: '' });
    const items = buildCollection(
      [w('1', '塩麹', '加工研究', '2026-12-01'), w('2', '謎の瓶', '加工研究', '2026-12-05'), w('3', 'テスト', 'その他', '2026-12-06')],
      new Set(['1']),
      new Map([['2', 'ジャム・シロップ・甘味']]),
    );
    expect(items).toEqual([
      { workId: '2', title: '謎の瓶', updated: '2026-12-05', genre: 'ジャム・シロップ・甘味', genreIsAuto: false, hasRecipe: false, photoUrl: '' },
      { workId: '1', title: '塩麹', updated: '2026-12-01', genre: '麹・味噌・醤油', genreIsAuto: true, hasRecipe: true, photoUrl: 'https://x/p.jpg' },
    ]);
  });
});
