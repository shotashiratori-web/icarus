import { describe, it, expect } from 'vitest';
import { recipeSession } from './recipeSession';

describe('recipeSession.next', () => {
  it('returns the next work in the shown order, skipping written ones when missingOnly', () => {
    recipeSession.setOrder([{ workId: 'a', title: 'A' }, { workId: 'b', title: 'B' }, { workId: 'c', title: 'C' }]);
    recipeSession.setView({ genre: '', missingOnly: false, filter: '' });
    expect(recipeSession.next('a')?.workId).toBe('b');
    expect(recipeSession.next('c')).toBeNull();
    recipeSession.markWritten('b');
    recipeSession.setView({ genre: '', missingOnly: true, filter: '' });
    expect(recipeSession.next('a')?.workId).toBe('c');
  });
});
