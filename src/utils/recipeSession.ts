// レシピ集から続けて書くための、画面をまたぐ小さな記憶（端末のメモリだけ。保存はしない）。
// - レシピ集の一覧・絞り込みを覚えて、戻った時に読み直しで待たせない
// - 今見えている並び順を覚えて、送った後に「次の作業」へそのまま進む
// - 送ったばかりの作業は、検索に出る前でも「レシピあり」として扱う
import type { CollectionItem } from '../screens/RecipeCollectionScreen';

export type RecipeSort = 'recent' | 'kana';
export interface RecipeView { genre: string; missingOnly: boolean; filter: string; sort?: RecipeSort }

let cachedItems: CollectionItem[] | null = null;
let view: RecipeView = { genre: '', missingOnly: false, filter: '' };
let order: { workId: string; title: string }[] = [];
const written = new Set<string>();
let backTo: 'processing' | 'zukan' = 'processing'; // レシピ集の「←」の戻り先（加工から／図鑑から）
let flash = ''; // 次のフォームの上に一度だけ出す一言（「保存しました」など）

export const recipeSession = {
  items: () => cachedItems,
  setItems: (items: CollectionItem[]) => { cachedItems = items; },
  view: () => view,
  setView: (v: RecipeView) => { view = v; },
  setOrder: (o: { workId: string; title: string }[]) => { order = o; },
  markWritten: (workId: string) => { written.add(workId); },
  rename: (workId: string, title: string) => {
    cachedItems = cachedItems?.map((x) => (x.workId === workId ? { ...x, title } : x)) ?? null;
    order = order.map((x) => (x.workId === workId ? { ...x, title } : x));
  },
  isWritten: (workId: string) => written.has(workId),
  setBackTo: (to: 'processing' | 'zukan') => { backTo = to; },
  backTo: () => backTo,
  setFlash: (text: string) => { flash = text; },
  takeFlash: () => { const t = flash; flash = ''; return t; },
  // 今の並びで workId の次。「未記入だけ」の時は、書き終えたものを飛ばす
  next: (workId: string): { workId: string; title: string } | null => {
    const i = order.findIndex((x) => x.workId === workId);
    for (let j = i + 1; j < order.length; j += 1) {
      if (!(view.missingOnly && written.has(order[j].workId))) return order[j];
    }
    return null;
  },
};
