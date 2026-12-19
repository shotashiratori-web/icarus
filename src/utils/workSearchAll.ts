// /work/search を 50 件ずつ最後まで読む（レシピ集・食材のレシピで使う）
import { searchWorkLogs } from '../api/workApi';
import type { WorkSearchItem, WorkSearchParams } from '../types/workLog';

export async function searchAllWorkLogs(idToken: string, params: Omit<WorkSearchParams, 'limit' | 'offset'>): Promise<WorkSearchItem[]> {
  const out: WorkSearchItem[] = [];
  for (let offset = 0; offset < 2000; offset += 50) {
    const r = await searchWorkLogs({ ...params, limit: 50, offset }, idToken);
    out.push(...r.items);
    if (!r.hasMore || r.items.length === 0) break;
  }
  return out;
}
