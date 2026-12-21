import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import WorkFormScreen from '../src/screens/WorkFormScreen';
import { recipeSession } from '../src/utils/recipeSession';
import { mockUseAuth } from './testAuth';

// レシピ集から: 「保存して次へ」1 回で次の作業のフォームへ（確認・完了画面を通さない）
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => mockUseAuth() }));
const { saveWorkLogDraft, loadWorkLogDraft, clearWorkLogDraft } = vi.hoisted(() => ({
  saveWorkLogDraft: vi.fn(), loadWorkLogDraft: vi.fn(), clearWorkLogDraft: vi.fn(),
}));
vi.mock('../src/db/localDB', () => ({ saveWorkLogDraft, loadWorkLogDraft, clearWorkLogDraft }));
const { submitWithFallback } = vi.hoisted(() => ({ submitWithFallback: vi.fn() }));
vi.mock('../src/submission/orchestrator', () => ({ submitWithFallback }));
const { fetchWorkDetail, renameWork } = vi.hoisted(() => ({ fetchWorkDetail: vi.fn(), renameWork: vi.fn() }));
vi.mock('../src/api/workApi', async (orig) => ({ ...(await orig<object>()), fetchWorkDetail, renameWork }));

describe('WorkFormScreen: レシピ集から続けて書く', () => {
  beforeEach(() => {
    saveWorkLogDraft.mockReset().mockResolvedValue(undefined);
    loadWorkLogDraft.mockReset().mockResolvedValue(undefined);
    submitWithFallback.mockReset().mockResolvedValue({ ok: true, result: { status: 'success', workId: 'a', row: 2, photoUrl: '' } });
    fetchWorkDetail.mockReset().mockResolvedValue({ workId: 'a', title: '塩麹', entries: [], photos: [] });
    recipeSession.setView({ genre: '', missingOnly: false, filter: '' });
    recipeSession.setOrder([{ workId: 'a', title: '塩麹' }, { workId: 'b', title: 'カシスジャム' }]);
  });

  it('保存して次へ: 送ってすぐ次の作業のフォームへ', async () => {
    const go = vi.fn();
    render(<WorkFormScreen go={go} mode="append" workId="a" workTitle="塩麹" fromRecipes />);
    fireEvent.change(screen.getByLabelText('材料'), { target: { value: '米麹 500g' } });
    fireEvent.click(screen.getByRole('button', { name: /保存して次へ →（カシスジャム）/ }));
    await waitFor(() => expect(go).toHaveBeenCalledWith({ name: 'workForm', mode: 'append', workId: 'b', workTitle: 'カシスジャム', fromRecipes: true }));
    expect(submitWithFallback).toHaveBeenCalledTimes(1);
    expect(recipeSession.takeFlash()).toContain('塩麹');
  });

  it('とばして次へ: 送らずに次へ', async () => {
    const go = vi.fn();
    render(<WorkFormScreen go={go} mode="append" workId="a" workTitle="塩麹" fromRecipes />);
    fireEvent.click(screen.getByRole('button', { name: 'とばして次へ' }));
    expect(go).toHaveBeenCalledWith(expect.objectContaining({ workId: 'b' }));
    expect(submitWithFallback).not.toHaveBeenCalled();
  });

  it('最後の作業ではレシピ集へ戻る', async () => {
    const go = vi.fn();
    render(<WorkFormScreen go={go} mode="append" workId="b" workTitle="カシスジャム" fromRecipes />);
    fireEvent.change(screen.getByLabelText('材料'), { target: { value: '果実 1kg' } });
    fireEvent.click(screen.getByRole('button', { name: '保存してレシピ集へ' }));
    await waitFor(() => expect(go).toHaveBeenCalledWith({ name: 'recipeCollection' }));
  });

  it('レシピが無い昔の作業は、昔の記録から起こした下書きが入り、そのまま保存しても送る', async () => {
    fetchWorkDetail.mockResolvedValue({ workId: '20260722-002', title: 'トマトケチャップ', photos: [], entries: [
      { datetime: '2026-07-22T10:00', content: 'トマト\n塩麹\nバター\n\nシノワで濾す', photoUrl: '', caption: '', sheetRow: 5 },
    ] });
    recipeSession.setOrder([{ workId: '20260722-002', title: 'トマトケチャップ' }, { workId: 'b', title: 'カシスジャム' }]);
    const go = vi.fn();
    render(<WorkFormScreen go={go} mode="append" workId="20260722-002" workTitle="トマトケチャップ" fromRecipes />);
    expect(await screen.findByText(/昔の記録から作った下書き/)).toBeInTheDocument();
    expect((screen.getByLabelText('材料') as HTMLTextAreaElement).value).toContain('塩麹');
    fireEvent.click(screen.getByRole('button', { name: /保存して次へ/ }));
    await waitFor(() => expect(go).toHaveBeenCalledWith(expect.objectContaining({ workId: 'b' })));
    expect(submitWithFallback).toHaveBeenCalledTimes(1);
  });

  it('下書きの無い作業には何も入れない', async () => {
    render(<WorkFormScreen go={vi.fn()} mode="append" workId="a" workTitle="塩麹" fromRecipes />);
    await waitFor(() => expect(fetchWorkDetail).toHaveBeenCalled());
    expect(screen.queryByText(/昔の記録から作った下書き/)).not.toBeInTheDocument();
    expect((screen.getByLabelText('材料') as HTMLTextAreaElement).value).toBe('');
  });

  it('書く画面で題名を変えると、見出しと保存の一言も新しい題名になる', async () => {
    renameWork.mockReset().mockResolvedValue('塩こうじ');
    const go = vi.fn();
    render(<WorkFormScreen go={go} mode="append" workId="a" workTitle="塩麹" fromRecipes />);
    fireEvent.click(screen.getByRole('button', { name: /題名を変える/ }));
    fireEvent.change(screen.getByLabelText('新しい題名'), { target: { value: '塩こうじ' } });
    fireEvent.click(screen.getByRole('button', { name: '題名を保存' }));
    await waitFor(() => expect(renameWork).toHaveBeenCalledWith('a', '塩こうじ', '塩麹', 'test-token'));
    expect(await screen.findByText('記録を追加: 塩こうじ')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'とばして次へ' }));
    expect(recipeSession.takeFlash()).toContain('塩こうじ');
  });
});
