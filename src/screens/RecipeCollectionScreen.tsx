// レシピ集: 加工・料理の作業をジャンルごとに並べる（読むだけ）。
// ジャンルはレシピの「ジャンル：○○」があればそれ、無ければ作業名から自動（recipeGenre.ts）。
// 保存先は増やさず、/work/search（最大 50 件ずつ）を組み合わせて作る。icarus_work_log_recipe_field_design.md v4
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { searchWorkLogs } from '../api/workApi';
import { TokenExpiredError } from '../api/icarusApi';
import { RECIPE_HEADING } from '../utils/recipeContent';
import { GENRE_LINE_PREFIX, GENRE_NAMES, autoGenre } from '../utils/recipeGenre';
import { recipeSession } from '../utils/recipeSession';
import { groupByProduct } from '../utils/recipeGroup';
import { compareKana } from '../utils/kanaSort';
import type { RecipeSort } from '../utils/recipeSession';
import type { WorkSearchItem, WorkSearchParams } from '../types/workLog';
import type { Screen } from '../App';
import styles from './RecipeCollectionScreen.module.css';

const RECIPE_TYPES = ['加工研究', '料理研究'];

export interface CollectionItem {
  workId: string;
  title: string;
  updated: string;
  genre: string;
  genreIsAuto: boolean;
  hasRecipe: boolean;
  photoUrl: string; // 加工一覧と同じ代表写真（最新の写真）
}

async function searchAll(idToken: string, params: Omit<WorkSearchParams, 'limit' | 'offset'>): Promise<WorkSearchItem[]> {
  const out: WorkSearchItem[] = [];
  for (let offset = 0; offset < 2000; offset += 50) {
    const r = await searchWorkLogs({ ...params, limit: 50, offset }, idToken);
    out.push(...r.items);
    if (!r.hasMore || r.items.length === 0) break;
  }
  return out;
}

export function buildCollection(works: WorkSearchItem[], withRecipe: Set<string>, explicit: Map<string, string>): CollectionItem[] {
  return works
    .filter((w) => RECIPE_TYPES.includes(w.type))
    .map((w) => {
      const chosen = explicit.get(w.workId);
      return {
        workId: w.workId,
        title: w.title,
        updated: w.lastUpdatedAt,
        genre: chosen ?? autoGenre(w.title),
        genreIsAuto: !chosen,
        hasRecipe: withRecipe.has(w.workId),
        photoUrl: w.representativePhotoUrl ?? '',
      };
    })
    .sort((a, b) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : 0));
}

export default function RecipeCollectionScreen({ go }: { go: (s: Screen) => void }) {
  const { idToken, handleTokenExpired } = useAuth();
  const [loaded, setLoaded] = useState<CollectionItem[] | null>(() => recipeSession.items());
  const [error, setError] = useState('');
  const [genre, setGenre] = useState<string>(() => recipeSession.view().genre);
  const [missingOnly, setMissingOnly] = useState(() => recipeSession.view().missingOnly);
  const [filter, setFilter] = useState(() => recipeSession.view().filter);
  const [sort, setSort] = useState<RecipeSort>(() => recipeSession.view().sort ?? 'recent');
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const toggleGroup = (key: string) => setOpenGroups((cur) => {
    const next = new Set(cur);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  // 送ったばかりの作業は、検索に出る前でも「レシピあり」にする
  const items = useMemo(() => loaded?.map((x) => (recipeSession.isWritten(x.workId) ? { ...x, hasRecipe: true } : x)) ?? null, [loaded]);

  useEffect(() => {
    if (!idToken) return;
    let alive = true;
    (async () => {
      try {
        const [works, recipes, ...byGenre] = await Promise.all([
          searchAll(idToken, {}),
          searchAll(idToken, { query: RECIPE_HEADING }),
          ...GENRE_NAMES.map((g) => searchAll(idToken, { query: `${GENRE_LINE_PREFIX}${g}` })),
        ]);
        const explicit = new Map<string, string>();
        GENRE_NAMES.forEach((g, i) => byGenre[i].forEach((w) => { if (!explicit.has(w.workId)) explicit.set(w.workId, g); }));
        const built = buildCollection(works, new Set(recipes.map((w) => w.workId)), explicit);
        recipeSession.setItems(built);
        if (alive) setLoaded(built);
      } catch (e) {
        if (e instanceof TokenExpiredError) { handleTokenExpired(); return; }
        if (alive && !recipeSession.items()) setError(e instanceof Error ? e.message : '読み込めませんでした');
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idToken]);

  const counts = useMemo(() => {
    const m = new Map<string, { all: number; missing: number }>();
    for (const x of items ?? []) {
      const c = m.get(x.genre) ?? { all: 0, missing: 0 };
      c.all += 1;
      if (!x.hasRecipe) c.missing += 1;
      m.set(x.genre, c);
    }
    return m;
  }, [items]);

  const shown = useMemo(() => {
    const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = (items ?? []).filter((x) =>
      (!genre || x.genre === genre) && (!missingOnly || !x.hasRecipe) && words.every((w) => x.title.toLowerCase().includes(w)));
    // 50音順: 名前の読みの順、同じ名前の中は新しい順（items は新しい順に並んでいる）
    return sort === 'kana' ? [...list].sort((a, b) => compareKana(a.title, b.title)) : list;
  }, [items, genre, missingOnly, filter, sort]);

  useEffect(() => { recipeSession.setView({ genre, missingOnly, filter, sort }); }, [genre, missingOnly, filter, sort]);
  useEffect(() => { recipeSession.setOrder(shown.map((x) => ({ workId: x.workId, title: x.title }))); }, [shown]);

  // 同じ加工品（数字・％を除いた名前が同じ）を 1 つにまとめる。表示だけ
  const groups = useMemo(() => groupByProduct(shown), [shown]);

  const write = (x: CollectionItem) =>
    go({ name: 'workForm', mode: 'append', workId: x.workId, workTitle: x.title, fromRecipes: true });

  const total = items?.length ?? 0;
  const missingTotal = (items ?? []).filter((x) => !x.hasRecipe).length;

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        {recipeSession.backTo() === 'zukan'
          ? <button className={styles.back} onClick={() => go({ name: 'zukan' })}>← 図鑑</button>
          : <button className={styles.back} onClick={() => go({ name: 'processing' })}>← 加工</button>}
        <span className={styles.title}>📖 レシピ集</span>
      </header>

      <main className={styles.main}>
        {error && <p className={styles.error}>{error}</p>}
        {!items && !error && <p className={styles.muted}>読み込み中…</p>}
        {items && (
          <>
            <div className={styles.tabs}>
              <button className={`${styles.tab} ${genre === '' ? styles.tabOn : ''}`} onClick={() => setGenre('')}>
                すべて <span className={styles.count}>{total}</span>
              </button>
              {GENRE_NAMES.filter((g) => counts.has(g)).map((g) => (
                <button key={g} className={`${styles.tab} ${genre === g ? styles.tabOn : ''}`} onClick={() => setGenre(g)}>
                  {g} <span className={styles.count}>{counts.get(g)!.all}</span>
                </button>
              ))}
            </div>

            <div className={styles.tools}>
              <input className={styles.filter} placeholder="作業名で絞る" value={filter} onChange={(e) => setFilter(e.target.value)} />
              <div className={styles.sortRow} role="group" aria-label="並べ方">
                <span>並べ方</span>
                <button className={`${styles.tab} ${sort === 'recent' ? styles.tabOn : ''}`} aria-pressed={sort === 'recent'} onClick={() => setSort('recent')}>新しい順</button>
                <button className={`${styles.tab} ${sort === 'kana' ? styles.tabOn : ''}`} aria-pressed={sort === 'kana'} onClick={() => setSort('kana')}>50音順</button>
              </div>
              <label className={styles.toggle}>
                <input type="checkbox" checked={missingOnly} onChange={(e) => setMissingOnly(e.target.checked)} />
                レシピ未記入だけ（{genre ? counts.get(genre)?.missing ?? 0 : missingTotal}）
              </label>
            </div>

            {shown.length === 0 && <p className={styles.muted}>該当する作業はありません</p>}
            <ul className={styles.list}>
              {groups.map((g) => {
                if (g.items.length === 1) return <Row key={g.items[0].workId} x={g.items[0]} showGenre={!genre} go={go} write={write} />;
                const head = g.items[0]; // 新しい順なので先頭が最新
                const open = openGroups.has(g.key);
                const recipeCount = g.items.filter((x) => x.hasRecipe).length;
                return (
                  <li key={`group:${g.key}`} className={styles.group}>
                    <button className={styles.item} onClick={() => toggleGroup(g.key)} aria-expanded={open}>
                      <Thumb url={head.photoUrl} />
                      <span className={styles.itemBody}>
                        <span className={styles.itemTitle}>{head.title}</span>
                        <span className={styles.itemMeta}>
                          {!genre && <span className={styles.genre}>{head.genre}</span>}
                          <span className={styles.badgeCount}>{g.items.length} 回</span>
                          <span className={recipeCount > 0 ? styles.badgeOk : styles.badgeMissing}>
                            {recipeCount > 0 ? `レシピ ${recipeCount}/${g.items.length}` : '未記入'}
                          </span>
                          <span>最新 {head.updated.slice(0, 10).replace(/-/g, '/')}</span>
                        </span>
                      </span>
                      <span className={styles.chevron}>{open ? '▲' : '▼'}</span>
                    </button>
                    {open && (
                      <ul className={styles.subList}>
                        {g.items.map((x) => <Row key={x.workId} x={x} showGenre={false} go={go} write={write} />)}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className={styles.note}>ジャンルは作業名から自動で分けています。違う時は、レシピを入れる時にジャンルを選び直すと、ここに反映されます（✓ は選んだジャンル）。✏️ から書くと、送った後そのまま次の作業へ進めます。同じ加工品（名前の数字・％を除くと同じ）は 1 つにまとめ、押すと各回が開きます。</p>
          </>
        )}
      </main>
    </div>
  );
}

function Thumb({ url }: { url: string }) {
  return url
    ? <img src={url} alt="" className={styles.photo} loading="lazy" />
    : <span className={styles.photoPlaceholder}>🧂</span>;
}

function Row({ x, showGenre, go, write }: {
  x: CollectionItem; showGenre: boolean; go: (s: Screen) => void; write: (x: CollectionItem) => void;
}) {
  return (
    <li className={styles.row}>
      <button className={styles.item} onClick={() => go({ name: 'workDetail', workId: x.workId })}>
        <Thumb url={x.photoUrl} />
        <span className={styles.itemBody}>
          <span className={styles.itemTitle}>{x.title}</span>
          <span className={styles.itemMeta}>
            {showGenre && <span className={styles.genre}>{x.genre}{x.genreIsAuto ? '' : ' ✓'}</span>}
            <span className={x.hasRecipe ? styles.badgeOk : styles.badgeMissing}>{x.hasRecipe ? 'レシピあり' : '未記入'}</span>
            <span>{x.updated.slice(0, 10).replace(/-/g, '/')}</span>
          </span>
        </span>
      </button>
      <button className={styles.writeBtn} onClick={() => write(x)} aria-label={`${x.title} のレシピを書く`}>
        ✏️<span>{x.hasRecipe ? '直す' : '書く'}</span>
      </button>
    </li>
  );
}
