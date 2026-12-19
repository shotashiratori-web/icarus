// 食材図鑑 → この食材が出てくるレシピ（作業ログ）へ飛ぶ。食材名・別名（ひらがな/カタカナも）で作業ログを探し、
// 【レシピ】のある加工・料理の作業を先に、レシピ未記入の加工を後に並べる。読むだけ
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { TokenExpiredError } from '../api/icarusApi';
import { RECIPE_HEADING } from '../utils/recipeContent';
import { searchAllWorkLogs } from '../utils/workSearchAll';
import type { WorkSearchItem } from '../types/workLog';
import type { Screen } from '../App';
import styles from './FoodRecipes.module.css';

const RECIPE_TYPES = ['加工研究', '料理研究'];
const toHira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const toKata = (s: string) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

// 「洋梨（コンフェレンス）」→ 洋梨（コンフェレンス）・洋梨。ひらがな・カタカナの言い換えも足す
export function foodSearchNames(foodName: string, aliases: string[] = []): string[] {
  const base = [foodName, ...aliases].map((n) => n.normalize('NFKC').trim()).filter(Boolean);
  const out = new Set<string>();
  for (const n of base) {
    const short = n.replace(/[(（].*?[)）]/g, '').trim();
    for (const v of [n, short]) if (v) { out.add(v); out.add(toHira(v)); out.add(toKata(v)); }
  }
  return [...out].filter((n) => n.length > 0);
}

let recipeIdsCache: Promise<Set<string>> | null = null; // 画面を行き来しても【レシピ】一覧は一度だけ読む

type Props = { foodName: string; aliases?: string[]; go: (s: Screen) => void };

export default function FoodRecipes({ foodName, aliases = [], go }: Props) {
  const { idToken, handleTokenExpired } = useAuth();
  const [items, setItems] = useState<{ w: WorkSearchItem; hasRecipe: boolean }[] | null>(null);
  const [error, setError] = useState('');
  const aliasKey = aliases.join('|');

  useEffect(() => {
    if (!idToken) return;
    let alive = true;
    (async () => {
      try {
        if (!recipeIdsCache) {
          recipeIdsCache = searchAllWorkLogs(idToken, { query: RECIPE_HEADING }).then((ws) => new Set(ws.map((w) => w.workId)));
          recipeIdsCache.catch(() => { recipeIdsCache = null; });
        }
        const names = foodSearchNames(foodName, aliases);
        const [recipeIds, ...found] = await Promise.all([recipeIdsCache, ...names.map((n) => searchAllWorkLogs(idToken, { query: n }))]);
        const byId = new Map<string, WorkSearchItem>();
        for (const w of found.flat()) if (RECIPE_TYPES.includes(w.type)) byId.set(w.workId, w);
        const list = [...byId.values()]
          .map((w) => ({ w, hasRecipe: recipeIds.has(w.workId) }))
          .sort((a, b) => Number(b.hasRecipe) - Number(a.hasRecipe) || (a.w.lastUpdatedAt < b.w.lastUpdatedAt ? 1 : -1));
        if (alive) setItems(list);
      } catch (e) {
        if (e instanceof TokenExpiredError) { handleTokenExpired(); return; }
        if (alive) setError(e instanceof Error ? e.message : '読み込めませんでした');
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idToken, foodName, aliasKey]);

  const recipeCount = items?.filter((x) => x.hasRecipe).length ?? 0;
  return (
    <section className={styles.root}>
      <h2 className={styles.title}>この食材のレシピ{items ? `（${recipeCount}）` : ''}</h2>
      {error && <p className={styles.muted}>{error}</p>}
      {!items && !error && <p className={styles.muted}>探しています…</p>}
      {items && items.length === 0 && <p className={styles.muted}>この食材が出てくる加工・料理の記録はまだありません</p>}
      {items && items.length > 0 && (
        <ul className={styles.list}>
          {items.map(({ w, hasRecipe }) => (
            <li key={w.workId}>
              <button
                className={styles.item}
                onClick={() => go({ name: 'workDetail', workId: w.workId, from: { name: 'foodEncyclopediaDetail', foodName } })}
              >
                {w.representativePhotoUrl
                  ? <img src={w.representativePhotoUrl} alt="" className={styles.photo} loading="lazy" />
                  : <span className={styles.photoPlaceholder}>🧂</span>}
                <span className={styles.body}>
                  <span className={styles.name}>{w.title || w.workId}</span>
                  <span className={styles.meta}>
                    <span className={hasRecipe ? styles.badgeOk : styles.badgeMissing}>{hasRecipe ? 'レシピあり' : '未記入'}</span>
                    <span>{w.lastUpdatedAt.slice(0, 10).replace(/-/g, '/')}</span>
                  </span>
                </span>
                <span className={styles.arrow}>›</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {items && items.length > 0 && <p className={styles.note}>作業名・記録・レシピの中に「{foodName}」が出てくる加工・料理です</p>}
    </section>
  );
}
