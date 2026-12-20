// レシピ集: 加工・料理の作業をジャンルごとに並べる（読むだけ）。
// ジャンルはレシピの「ジャンル：○○」があればそれ、無ければ作業名から自動（recipeGenre.ts）。
// 保存先は増やさず、/work/search（最大 50 件ずつ）を組み合わせて作る。icarus_work_log_recipe_field_design.md v4
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { searchAllWorkLogs } from '../utils/workSearchAll';
import { TokenExpiredError } from '../api/icarusApi';
import { RECIPE_HEADING } from '../utils/recipeContent';
import { GENRE_LINE_PREFIX, GENRE_NAMES, autoGenre } from '../utils/recipeGenre';
import { recipeSession } from '../utils/recipeSession';
import { groupByProduct, productKey } from '../utils/recipeGroup';
import { compareKana } from '../utils/kanaSort';
import { LINK_HEADING, loadParents, setParent } from '../utils/recipeLinks';
import type { RecipeSort } from '../utils/recipeSession';
import type { WorkSearchItem } from '../types/workLog';
import type { Screen } from '../App';
import styles from './RecipeCollectionScreen.module.css';

const RECIPE_TYPES = ['加工研究', '料理研究'];
let parentsCache: Map<string, string> | null = null; // 子 → まとめ先（画面を行き来しても読み直しで待たせない）

export interface CollectionItem {
  workId: string;
  title: string;
  updated: string;
  genre: string;
  genreIsAuto: boolean;
  hasRecipe: boolean;
  linked?: boolean; // 「整理する」でまとめ先の下に入れた（レシピが無くても記入済みとして数える）
  photoUrl: string; // 加工一覧と同じ代表写真（最新の写真）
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
  // 整理する（副産物などを、自分でまとめ先の加工品の下に入れる）
  const [parents, setParents] = useState<Map<string, string>>(() => parentsCache ?? new Map());
  const [organizing, setOrganizing] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [choosingMain, setChoosingMain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const toggleSelect = (id: string) => setSelected((cur) => {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleGroup = (key: string) => setOpenGroups((cur) => {
    const next = new Set(cur);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  // 送ったばかりの作業は、検索に出る前でも「レシピあり」にする。まとめた子は「まとめ済み」（記入済み扱い）
  const items = useMemo(() => loaded?.map((x) => ({
    ...x,
    hasRecipe: x.hasRecipe || recipeSession.isWritten(x.workId),
    linked: parents.has(x.workId),
  })) ?? null, [loaded, parents]);

  useEffect(() => {
    if (!idToken) return;
    let alive = true;
    (async () => {
      try {
        const [works, recipes, ...byGenre] = await Promise.all([
          searchAllWorkLogs(idToken, {}),
          searchAllWorkLogs(idToken, { query: RECIPE_HEADING }),
          ...GENRE_NAMES.map((g) => searchAllWorkLogs(idToken, { query: `${GENRE_LINE_PREFIX}${g}` })),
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

  // まとめ（【まとめ】の記録）を読む。一覧とは別に読むので、一覧は先に出る
  useEffect(() => {
    if (!idToken) return;
    let alive = true;
    (async () => {
      try {
        const linked = await searchAllWorkLogs(idToken, { query: LINK_HEADING });
        const map = await loadParents(idToken, linked.map((w) => w.workId));
        parentsCache = map;
        if (alive) setParents(map);
      } catch (e) {
        if (e instanceof TokenExpiredError) handleTokenExpired();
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
      if (!isDone(x)) c.missing += 1;
      m.set(x.genre, c);
    }
    return m;
  }, [items]);

  const shown = useMemo(() => {
    const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = (items ?? []).filter((x) =>
      (!genre || x.genre === genre) && (!missingOnly || !isDone(x)) && words.every((w) => x.title.toLowerCase().includes(w)));
    // 50音順: 名前の読みの順、同じ名前の中は新しい順（items は新しい順に並んでいる）
    return sort === 'kana' ? [...list].sort((a, b) => compareKana(a.title, b.title)) : list;
  }, [items, genre, missingOnly, filter, sort]);

  useEffect(() => { recipeSession.setView({ genre, missingOnly, filter, sort }); }, [genre, missingOnly, filter, sort]);
  useEffect(() => { recipeSession.setOrder(shown.map((x) => ({ workId: x.workId, title: x.title }))); }, [shown]);

  // 加工品ごと: 同じ加工品（名前の数字・％を除くと同じ。仕込みの回違い）だけを 1 つにまとめる。表示だけ。
  // 副産物など関連する加工品のまとめは、ユーザーが自分で決める（素材での自動まとめは 2026-12-20 にやめた）
  // まとめた子は、まとめ先（たどった一番上）の下に入れる。まとめ先が今の絞り込みで見えない時は、子もそのまま並べる
  const { groups, childrenOf } = useMemo(() => {
    const visible = new Set(shown.map((x) => x.workId));
    const rootOf = (id: string) => {
      let cur = id;
      const seen = new Set<string>([cur]);
      for (let p = parents.get(cur); p && visible.has(p) && !seen.has(p); p = parents.get(cur)) { seen.add(p); cur = p; }
      return cur;
    };
    const kids = new Map<string, CollectionItem[]>();
    const top: CollectionItem[] = [];
    for (const x of shown) {
      const root = rootOf(x.workId);
      if (root === x.workId) top.push(x);
      else kids.set(root, [...(kids.get(root) ?? []), x]);
    }
    return { groups: groupByProduct(top, productKey), childrenOf: (id: string) => kids.get(id) ?? [] };
  }, [shown, parents]);

  const selectedItems = shown.filter((x) => selected.has(x.workId));
  const finishOrganizing = () => { setOrganizing(false); setSelected(new Set()); setChoosingMain(false); };

  const linkTo = async (main: CollectionItem) => {
    if (!idToken) return;
    const children = selectedItems.filter((x) => x.workId !== main.workId);
    setBusy(true);
    setMessage('');
    const next = new Map(parents);
    let done = 0;
    try {
      for (const c of children) {
        await setParent(idToken, c.workId, main.workId, main.title);
        next.set(c.workId, main.workId);
        done += 1;
      }
      setMessage(`「${main.title}」の下に ${done} 件まとめました`);
      setOpenGroups((cur) => new Set(cur).add(`id:${main.workId}`));
      finishOrganizing();
    } catch (e) {
      if (e instanceof TokenExpiredError) { handleTokenExpired(); return; }
      setMessage(`${done} 件まとめたところで止まりました: ${e instanceof Error ? e.message : '送れませんでした'}`);
    } finally {
      parentsCache = next;
      setParents(next);
      setBusy(false);
    }
  };

  const unlink = async (child: CollectionItem) => {
    if (!idToken || !window.confirm(`「${child.title}」をまとめから外しますか？`)) return;
    setBusy(true);
    try {
      await setParent(idToken, child.workId, null);
      const next = new Map(parents);
      next.delete(child.workId);
      parentsCache = next;
      setParents(next);
      setMessage(`「${child.title}」をまとめから外しました`);
    } catch (e) {
      if (e instanceof TokenExpiredError) { handleTokenExpired(); return; }
      setMessage(e instanceof Error ? e.message : '外せませんでした');
    } finally {
      setBusy(false);
    }
  };

  const write = (x: CollectionItem) =>
    go({ name: 'workForm', mode: 'append', workId: x.workId, workTitle: x.title, fromRecipes: true });

  const total = items?.length ?? 0;
  const missingTotal = (items ?? []).filter((x) => !isDone(x)).length;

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

            <div className={styles.organizeRow}>
              {!organizing
                ? <button className={styles.organizeBtn} onClick={() => { setOrganizing(true); setMessage(''); }}>🗂 整理する（副産物などをまとめる）</button>
                : <span className={styles.organizeHint}>まとめたい加工品を選んで「まとめる」。まとめ先は次に選びます</span>}
            </div>
            {message && <p className={styles.message}>{message}</p>}

            {shown.length === 0 && <p className={styles.muted}>該当する作業はありません</p>}
            <ul className={styles.list}>
              {groups.map((g) => {
                const kids = g.items.flatMap((x) => childrenOf(x.workId));
                const rowProps = { showGenre: !genre, go, write, organizing, selected, toggleSelect };
                if (g.items.length === 1 && kids.length === 0) return <Row key={g.items[0].workId} x={g.items[0]} {...rowProps} />;
                const head = g.items[0]; // 新しい順なので先頭が最新
                const key = g.items.length === 1 ? `id:${head.workId}` : g.key;
                const open = openGroups.has(key);
                const recipeCount = g.items.filter((x) => x.hasRecipe).length;
                return (
                  <li key={`group:${key}`} className={styles.group}>
                    <button className={styles.item} onClick={() => toggleGroup(key)} aria-expanded={open}>
                      <Thumb url={head.photoUrl} />
                      <span className={styles.itemBody}>
                        <span className={styles.itemTitle}>{head.title}</span>
                        <span className={styles.itemMeta}>
                          {!genre && <span className={styles.genre}>{head.genre}</span>}
                          {g.items.length > 1 && <span className={styles.badgeCount}>{g.items.length} 回</span>}
                          {kids.length > 0 && <span className={styles.badgeCount}>まとめ {kids.length}</span>}
                          <span className={recipeCount > 0 ? styles.badgeOk : styles.badgeMissing}>
                            {g.items.length > 1 ? (recipeCount > 0 ? `レシピ ${recipeCount}/${g.items.length}` : '未記入') : (recipeCount > 0 ? 'レシピあり' : '未記入')}
                          </span>
                          <span>{g.items.length > 1 ? '最新 ' : ''}{head.updated.slice(0, 10).replace(/-/g, '/')}</span>
                        </span>
                      </span>
                      <span className={styles.chevron}>{open ? '▲' : '▼'}</span>
                    </button>
                    {open && (
                      <ul className={styles.subList}>
                        {g.items.map((x) => <Row key={x.workId} x={x} {...rowProps} showGenre={false} />)}
                        {kids.map((x) => (
                          <Row key={x.workId} x={x} {...rowProps} showGenre={false} isChild onUnlink={organizing ? () => unlink(x) : undefined} />
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>

            {organizing && (
              <div className={styles.organizeBar}>
                {!choosingMain ? (
                  <>
                    <span>{selected.size} 件選択中</span>
                    <button className={styles.organizeMain} disabled={selected.size < 2 || busy} onClick={() => setChoosingMain(true)}>まとめる</button>
                    <button className={styles.organizeCancel} disabled={busy} onClick={finishOrganizing}>終わる</button>
                  </>
                ) : (
                  <div className={styles.chooser}>
                    <span>どれをまとめ先（親）にしますか？ ほかはこの下に入ります</span>
                    {selectedItems.map((x) => (
                      <button key={x.workId} className={styles.chooseBtn} disabled={busy} onClick={() => linkTo(x)}>{busy ? '送っています…' : x.title}</button>
                    ))}
                    <button className={styles.organizeCancel} disabled={busy} onClick={() => setChoosingMain(false)}>選び直す</button>
                  </div>
                )}
              </div>
            )}
            <p className={styles.note}>ジャンルは作業名から自動で分けています。違う時は、レシピを入れる時にジャンルを選び直すと、ここに反映されます（✓ は選んだジャンル）。✏️ から書くと、送った後そのまま次の作業へ進めます。同じ加工品（名前の数字・％を除くと同じ）は 1 つにまとめ、押すと各回が開きます。「整理する」でまとめた加工品は、まとめ先の下に入ります（その作業の記録に【まとめ】が 1 件残ります）。</p>
          </>
        )}
      </main>
    </div>
  );
}

// 記入済み: レシピがある、または「整理する」でまとめた
function isDone(x: CollectionItem): boolean { return x.hasRecipe || !!x.linked; }

function Thumb({ url }: { url: string }) {
  return url
    ? <img src={url} alt="" className={styles.photo} loading="lazy" />
    : <span className={styles.photoPlaceholder}>🧂</span>;
}

function Row({ x, showGenre, go, write, organizing, selected, toggleSelect, isChild, onUnlink }: {
  x: CollectionItem; showGenre: boolean; go: (s: Screen) => void; write: (x: CollectionItem) => void;
  organizing: boolean; selected: Set<string>; toggleSelect: (id: string) => void;
  isChild?: boolean; onUnlink?: () => void;
}) {
  const isSel = selected.has(x.workId);
  return (
    <li className={`${styles.row} ${isChild ? styles.childRow : ''}`}>
      <button
        className={`${styles.item} ${organizing && isSel ? styles.itemSelected : ''}`}
        aria-pressed={organizing ? isSel : undefined}
        onClick={() => (organizing ? toggleSelect(x.workId) : go({ name: 'workDetail', workId: x.workId, from: { name: 'recipeCollection' } }))}
      >
        {organizing && <span className={styles.check}>{isSel ? '☑' : '☐'}</span>}
        <Thumb url={x.photoUrl} />
        <span className={styles.itemBody}>
          <span className={styles.itemTitle}>{isChild ? '↳ ' : ''}{x.title}</span>
          <span className={styles.itemMeta}>
            {showGenre && <span className={styles.genre}>{x.genre}{x.genreIsAuto ? '' : ' ✓'}</span>}
            <span className={isDone(x) ? styles.badgeOk : styles.badgeMissing}>{x.hasRecipe ? 'レシピあり' : x.linked ? 'まとめ済み' : '未記入'}</span>
            <span>{x.updated.slice(0, 10).replace(/-/g, '/')}</span>
          </span>
        </span>
      </button>
      {onUnlink ? (
        <button className={styles.writeBtn} onClick={onUnlink} aria-label={`${x.title} をまとめから外す`}>✂️<span>外す</span></button>
      ) : !organizing && (
        <button className={styles.writeBtn} onClick={() => write(x)} aria-label={`${x.title} のレシピを書く`}>
          ✏️<span>{x.hasRecipe ? '直す' : '書く'}</span>
        </button>
      )}
    </li>
  );
}
