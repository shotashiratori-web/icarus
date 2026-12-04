// 前のレシピを呼ぶ。この作業の記録（記録を追加の時）と、【レシピ】のある他の作業から選ぶ。読むだけ
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchWorkDetail, searchWorkLogs } from '../api/workApi';
import { TokenExpiredError } from '../api/icarusApi';
import { RECIPE_HEADING, extractRecipeText, parseRecipe, type RecipeData } from '../utils/recipeContent';
import type { WorkDetail, WorkSearchItem } from '../types/workLog';
import styles from './RecipeEditor.module.css';

type Props = {
  workId?: string;
  onPick: (r: RecipeData) => void;
  onClose: () => void;
};

type Found = { label: string; text: string };

// 新しい記録から順に、【レシピ】のある記録
export function recipesOf(detail: WorkDetail): Found[] {
  return [...detail.entries]
    .sort((a, b) => (a.datetime < b.datetime ? 1 : a.datetime > b.datetime ? -1 : 0))
    .flatMap((e) => {
      const text = extractRecipeText(e.content);
      return text ? [{ label: e.datetime.slice(0, 10).replace(/-/g, '/'), text }] : [];
    });
}

export default function RecipePicker({ workId, onPick, onClose }: Props) {
  const { idToken, handleTokenExpired } = useAuth();
  const [own, setOwn] = useState<Found[] | null>(workId ? null : []);
  const [works, setWorks] = useState<WorkSearchItem[] | null>(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [opening, setOpening] = useState('');

  const fail = (e: unknown) => {
    if (e instanceof TokenExpiredError) { handleTokenExpired(); return; }
    setError(e instanceof Error ? e.message : '読み込めませんでした');
  };

  useEffect(() => {
    if (!idToken) return;
    if (workId) fetchWorkDetail(workId, idToken).then((d) => setOwn(recipesOf(d))).catch((e) => { setOwn([]); fail(e); });
    searchWorkLogs({ query: RECIPE_HEADING, limit: 50 }, idToken)
      .then((r) => setWorks(r.items.filter((w) => w.workId !== workId)))
      .catch((e) => { setWorks([]); fail(e); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idToken, workId]);

  const shown = useMemo(() => {
    const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (works ?? []).filter((w) => words.every((x) => `${w.title} ${w.type}`.toLowerCase().includes(x)));
  }, [works, filter]);

  const openWork = async (w: WorkSearchItem) => {
    if (!idToken) return;
    setOpening(w.workId);
    try {
      const found = recipesOf(await fetchWorkDetail(w.workId, idToken));
      if (found.length === 0) setError(`「${w.title}」にはレシピの記録が見つかりませんでした`);
      else onPick(parseRecipe(found[0].text));
    } catch (e) {
      fail(e);
    } finally {
      setOpening('');
    }
  };

  return (
    <div className={styles.overlay} role="dialog" aria-label="前のレシピを呼ぶ">
      <div className={styles.sheet}>
        <div className={styles.sheetHead}>
          <span className={styles.title}>前のレシピを呼ぶ</span>
          <button type="button" className={styles.linkBtn} onClick={onClose}>閉じる</button>
        </div>
        {error && <p className={styles.error}>{error}</p>}

        {workId && (
          <>
            <div className={styles.sectionLabel}>この作業の記録</div>
            {own === null && <p className={styles.muted}>読み込み中…</p>}
            {own?.length === 0 && <p className={styles.muted}>まだレシピの記録はありません</p>}
            {own?.map((f, i) => (
              <button key={i} type="button" className={styles.pickItem} onClick={() => onPick(parseRecipe(f.text))}>
                <span className={styles.pickTitle}>{f.label} のレシピ{i === 0 ? '（最新）' : ''}</span>
                <span className={styles.pickSub}>{f.text.split('\n').slice(0, 3).join(' ')}</span>
              </button>
            ))}
          </>
        )}

        <div className={styles.sectionLabel}>ほかの作業のレシピ</div>
        <input className={styles.filter} placeholder="作業名で絞る（例: 塩麹）" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {works === null && <p className={styles.muted}>読み込み中…</p>}
        {works !== null && shown.length === 0 && <p className={styles.muted}>見つかりません</p>}
        {shown.map((w) => (
          <button key={w.workId} type="button" className={styles.pickItem} disabled={opening !== ''} onClick={() => void openWork(w)}>
            <span className={styles.pickTitle}>{w.title}{opening === w.workId ? '（読み込み中…）' : ''}</span>
            <span className={styles.pickSub}>{w.type}・{w.lastUpdatedAt.slice(0, 10).replace(/-/g, '/')}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
