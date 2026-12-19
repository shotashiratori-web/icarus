import { describe, it, expect } from 'vitest';
import { compareKana, kanaKey } from './kanaSort';

describe('kanaSort', () => {
  it('reads leading kanji words', () => {
    expect(kanaKey('人参ピクルス')).toBe('にんじんぴくるす');
    expect(kanaKey('梅干しシロップ')).toBe('うめぼししろっぷ');
    expect(kanaKey('塩麹ししとう')).toBe('しおこうじししとう');
  });
  it('sorts kana and kanji titles together in gojuon order', () => {
    const titles = ['人参ピクルス', 'カシスジャム', '梅酢', 'ザワークラウト', '赤しそ', 'みりん', '柚子胡椒', '塩みかん'];
    expect([...titles].sort(compareKana)).toEqual(['赤しそ', '梅酢', 'カシスジャム', 'ザワークラウト', '塩みかん', '人参ピクルス', 'みりん', '柚子胡椒']);
  });
});
