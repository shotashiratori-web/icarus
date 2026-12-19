// 加工品のまとめ（副産物などを、ユーザーが自分でまとめ先の加工品の下に入れる）。
// 保存先は増やさない: まとめられる側の作業ログに「【まとめ】まとめ先：<作業ID>（<名前>）」の記録を 1 件足す。
// 外す時は「【まとめ】まとめ先：なし」。いちばん新しい記録が効く。icarus_work_log_recipe_field_design.md v7
import { fetchWorkDetail, submitWork } from '../api/workApi';
import { nowLocalDatetimeString } from '../types/workLog';
import type { WorkEntry } from '../types/workLog';

export const LINK_HEADING = '【まとめ】';
const LINK_RE = /【まとめ】まとめ先：(\d{8}-\d{3}|なし)/;
const LOCAL_KEY = 'icarus.recipe.linkOverrides';
const LOCAL_TTL_MS = 6 * 60 * 60 * 1000; // 送ってから同期（シート→D1）で検索に出るまでの間だけ端末側を使う

export function formatLink(parentId: string | null, parentTitle = ''): string {
  return parentId ? `${LINK_HEADING}まとめ先：${parentId}（${parentTitle}）` : `${LINK_HEADING}まとめ先：なし`;
}

// 記録の中で、いちばん新しい【まとめ】のまとめ先（なし → null、記録が無い → undefined）
export function parentFromEntries(entries: WorkEntry[]): string | null | undefined {
  const sorted = [...entries].sort((a, b) => (a.datetime < b.datetime ? 1 : a.datetime > b.datetime ? -1 : b.sheetRow - a.sheetRow));
  for (const e of sorted) {
    const m = LINK_RE.exec(e.content);
    if (m) return m[1] === 'なし' ? null : m[1];
  }
  return undefined;
}

type Overrides = Record<string, { parent: string | null; at: number }>;
function loadOverrides(): Overrides {
  try {
    const all = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '{}') as Overrides;
    const now = Date.now();
    return Object.fromEntries(Object.entries(all).filter(([, v]) => now - v.at < LOCAL_TTL_MS));
  } catch {
    return {};
  }
}
function saveOverride(workId: string, parent: string | null) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...loadOverrides(), [workId]: { parent, at: Date.now() } }));
  } catch { /* 保存できなくても送った記録は残る */ }
}

// 【まとめ】のある作業の詳細を読んで、子 → まとめ先 の表を作る（端末で送ったばかりのものを上書き）
export async function loadParents(idToken: string, linkedWorkIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const queue = [...linkedWorkIds];
  const worker = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      const d = await fetchWorkDetail(id, idToken);
      const p = parentFromEntries(d.entries);
      if (p) out.set(id, p);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, queue.length) }, worker));
  for (const [id, v] of Object.entries(loadOverrides())) {
    if (v.parent) out.set(id, v.parent); else out.delete(id);
  }
  return out;
}

// まとめる／外す。まとめられる側の作業に記録を 1 件足す
export async function setParent(idToken: string, childId: string, parentId: string | null, parentTitle = ''): Promise<void> {
  await submitWork({
    requestId: crypto.randomUUID(),
    action: 'append',
    workId: childId,
    content: formatLink(parentId, parentTitle),
    datetime: nowLocalDatetimeString(),
  }, idToken);
  saveOverride(childId, parentId);
}
