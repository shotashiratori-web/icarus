import { describe, expect, it } from 'vitest';
import { draftFromEntries } from './recipeDrafts';

const e = (content: string, caption = '', datetime = '2026-07-01T10:00', sheetRow = 2) => ({ content, caption, datetime, sheetRow, photoUrl: '' });

describe('draftFromEntries', () => {
  it('短い名詞の行は材料、文はメモ、写真の説明もメモ', () => {
    const d = draftFromEntries([
      e('貝は加熱しすぎると固くなる。', '', '2026-06-06T10:00', 2),
      e('醤油\r\n白ワインもしくは酒\r\n黒酢\r\nシノワで濾す', '仕込み', '2026-06-06T11:00', 3),
    ])!;
    expect(d.ingredients.split('\n')).toEqual(['醤油', '白ワインもしくは酒', '黒酢']);
    expect(d.memo).toContain('貝は加熱しすぎると固くなる。');
    expect(d.memo).toContain('シノワで濾す');
    expect(d.memo).toContain('（写真）仕込み');
    expect(d.steps).toBe('');
  });

  it('在庫登録だけの作業は下書きにしない', () => {
    expect(draftFromEntries([e('保存：冷蔵\n場所：左冷蔵庫\n製造日：2026\n開封：開封済み')])).toBeNull();
  });

  it('在庫登録の記録はメモ行があっても使わない', () => {
    expect(draftFromEntries([e('製造日：2026/8\nメモ：試作品')])).toBeNull();
  });

  it('写真だけの作業は下書きにしない', () => {
    expect(draftFromEntries([e('', '仕込み')])).toBeNull();
  });
});
