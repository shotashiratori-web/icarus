import { describe, it, expect } from 'vitest';
import { formatLink, parentFromEntries } from './recipeLinks';

const e = (datetime: string, content: string, sheetRow = 1) => ({ datetime, content, photoUrl: '', caption: '', sheetRow });

describe('recipeLinks', () => {
  it('formats link entries', () => {
    expect(formatLink('20261215-012', 'きのこピクルス')).toBe('【まとめ】まとめ先：20261215-012（きのこピクルス）');
    expect(formatLink(null)).toBe('【まとめ】まとめ先：なし');
  });
  it('uses the newest link entry', () => {
    expect(parentFromEntries([e('2026-12-01T10:00', '内容')])).toBeUndefined();
    expect(parentFromEntries([
      e('2026-12-01T10:00', formatLink('20261215-012', 'A')),
      e('2026-12-02T10:00', formatLink('20261215-013', 'B')),
    ])).toBe('20261215-013');
    expect(parentFromEntries([
      e('2026-12-01T10:00', formatLink('20261215-012', 'A')),
      e('2026-12-03T10:00', formatLink(null)),
    ])).toBeNull();
  });
});
