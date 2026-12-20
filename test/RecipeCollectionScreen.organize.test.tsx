import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import RecipeCollectionScreen from '../src/screens/RecipeCollectionScreen';
import { mockUseAuth } from './testAuth';

// 整理する: 選んで「まとめる」→ まとめ先を選ぶ → 子に【まとめ】の記録を送り、まとめ先の下に入る
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => mockUseAuth() }));
const work = (workId: string, title: string, d: string) => ({
  workId, title, type: '加工研究', lastUpdatedAt: d, representativePhotoUrl: '', photoCount: 0, summary: '', startDate: d,
});
const WORKS = [work('20261215-001', 'きのこピクルス', '2026-12-15T10:00'), work('20261219-002', 'きのこピクルス汁', '2026-12-19T10:00'), work('20261216-003', 'カシスジャム', '2026-12-16T10:00')];
const { searchAllWorkLogs } = vi.hoisted(() => ({ searchAllWorkLogs: vi.fn() }));
vi.mock('../src/utils/workSearchAll', () => ({ searchAllWorkLogs }));
const { setParent, loadParents } = vi.hoisted(() => ({ setParent: vi.fn(), loadParents: vi.fn() }));
vi.mock('../src/utils/recipeLinks', () => ({ LINK_HEADING: '【まとめ】', setParent, loadParents }));

describe('RecipeCollectionScreen: 整理する', () => {
  it('選んだ加工品をまとめ先の下に入れる', async () => {
    searchAllWorkLogs.mockImplementation(async (_t: string, p: { query?: string }) => (p.query ? [] : WORKS));
    loadParents.mockResolvedValue(new Map());
    setParent.mockResolvedValue(undefined);
    render(<RecipeCollectionScreen go={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: /整理する/ }));
    fireEvent.click(screen.getByRole('button', { name: /きのこピクルス汁/ }));
    fireEvent.click(screen.getByRole('button', { name: /☐🧂きのこピクルスピクルス/ }));
    fireEvent.click(screen.getByRole('button', { name: 'まとめる' }));
    const chooser = screen.getByText(/どれをまとめ先/).parentElement!;
    fireEvent.click(within(chooser).getByRole('button', { name: 'きのこピクルス' }));

    await waitFor(() => expect(setParent).toHaveBeenCalledWith(expect.any(String), '20261219-002', '20261215-001', 'きのこピクルス'));
    expect(await screen.findByText('「きのこピクルス」の下に 1 件まとめました')).toBeInTheDocument();
    expect(screen.getByText('まとめ 1')).toBeInTheDocument();
    expect(screen.getByText(/↳ きのこピクルス汁/)).toBeInTheDocument();
    // まとめた子は記入済み扱い
    expect(screen.getByText('まとめ済み')).toBeInTheDocument();
    expect(screen.getByText(/レシピ未記入だけ（2）/)).toBeInTheDocument();
  });

  it('まとめた子は「未記入だけ」に出ない', async () => {
    searchAllWorkLogs.mockImplementation(async (_t: string, p: { query?: string }) => (p.query ? [] : WORKS));
    loadParents.mockResolvedValue(new Map([['20261219-002', '20261215-001']]));
    render(<RecipeCollectionScreen go={vi.fn()} />);

    const box = await screen.findByLabelText(/レシピ未記入だけ（2）/);
    fireEvent.click(box);
    expect(screen.queryByText(/きのこピクルス汁/)).not.toBeInTheDocument();
    expect(screen.getByText('カシスジャム')).toBeInTheDocument();
  });
});
