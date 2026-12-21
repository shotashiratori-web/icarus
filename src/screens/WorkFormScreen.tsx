import { useEffect, useRef, useState } from 'react';
import { prepareWorkLogPhoto } from '../utils/workLogPhoto';
import { useAuth } from '../context/AuthContext';
import { WORK_TYPE_OPTIONS, nowLocalDatetimeString, type WorkFormMode, type WorkSubmitSuccess } from '../types/workLog';
import { saveWorkLogDraft, loadWorkLogDraft, type WorkLogPhotoOriginal } from '../db/localDB';
import { submitWithFallback } from '../submission/orchestrator';
import type { WorkLogSubmissionPayload } from '../submission/adapters/workLogAdapter';
import type { Screen } from '../App';
import HomeButton from '../components/HomeButton';
import { composeWorkContent, emptyRecipe, formatRecipe, normalizeRecipeData, parseRecipe, recipeIsEmpty, rememberIngredientNames, type RecipeData } from '../utils/recipeContent';
import RecipeEditor from '../components/RecipeEditor';
import { autoGenre } from '../utils/recipeGenre';
import { recipeSession } from '../utils/recipeSession';
import { draftFromEntries } from '../utils/recipeDrafts';
import WorkTitleEditor from '../components/WorkTitleEditor';
import { recipesOf } from '../components/RecipePicker';
import { fetchWorkDetail } from '../api/workApi';
import Lightbox from '../components/Lightbox';
import type { WorkPhoto } from '../types/workLog';
import styles from './WorkFormScreen.module.css';

type Phase = 'form' | 'confirm' | 'sending' | 'complete';

type SendOutcome =
  | { kind: 'success'; result: WorkSubmitSuccess | undefined }
  // retryable失敗。draft/queueは端末に残り、App起動時・online復帰時に自動再送される
  | { kind: 'queued' }
  // non-retryable失敗（validation・append先workId不存在等）。queueには載る（Pending Listからの
  // 個別再送は可能）が、自動では再送されない——内容を直さない限り結果は変わらないため、
  // 「保存して先へ進める」ではなくその場で対処を促す（既存のerror画面と同じ体験）
  | { kind: 'blocked'; message: string };

type Props = {
  go: (s: Screen) => void;
  mode: WorkFormMode;
  workId?: string;
  workTitle?: string;
  // 指定時は新規requestIdを発行せず、このrequestIdの下書きを明示的に再開する
  // （「未送信の下書き」一覧からの「続きを編集」導線専用。指定が無ければ常に完全な新規draft）
  draftRequestId?: string;
  // レシピ集の ✏️ から来た時: 前のレシピを入れて開き、送った後は次の作業へ進める
  fromRecipes?: boolean;
};

export default function WorkFormScreen({ go, mode, workId, workTitle: initialWorkTitle, draftRequestId, fromRecipes }: Props) {
  const [workTitle, setWorkTitle] = useState(initialWorkTitle); // この画面で題名を変えたら、見出し・保存の一言にもすぐ出す
  const { idToken, userEmail, authState, signInContainerRef, handleTokenExpired } = useAuth();
  const [phase, setPhase] = useState<Phase>('form');

  const [requestId, setRequestId] = useState<string>(() => draftRequestId ?? crypto.randomUUID());
  const [title, setTitle] = useState('');
  const [type, setType] = useState('');
  const [content, setContent] = useState('');
  const [recipe, setRecipe] = useState<RecipeData>(() => emptyRecipe());
  const [datetime, setDatetime] = useState(() => nowLocalDatetimeString());
  const [photoBase64, setPhotoBase64] = useState<string | undefined>(undefined);
  const [photoOriginal, setPhotoOriginal] = useState<WorkLogPhotoOriginal | undefined>(undefined);
  const [previewUrl, setPreviewUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [photoProcessing, setPhotoProcessing] = useState(false);

  const [outcome, setOutcome] = useState<SendOutcome | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftLoadedRef = useRef(false);

  const backTarget: Screen = fromRecipes
    ? { name: 'recipeCollection' }
    : mode === 'append' && workId
    ? { name: 'workDetail', workId }
    : { name: 'processing' };

  // ── 下書きの明示的再開（draftRequestId指定時のみ・mount時に1回）──────────
  // 「未送信の下書き」一覧からの「続きを編集」経由でしか発火しない。mode/workId等からの
  // 自動判定は行わない——同一mode/workIdで複数のdraftが同時に存在しうる（Draft Identity Fix）ため、
  // どれを再開したいかはrequestIdでしか一意に決まらない
  useEffect(() => {
    if (!draftRequestId || draftLoadedRef.current) return;
    draftLoadedRef.current = true;
    void loadWorkLogDraft(draftRequestId).then((draft) => {
      if (!draft) return;
      setTitle(draft.title ?? '');
      setType(draft.type ?? '');
      setContent(draft.content);
      setRecipe(draft.recipeData ? normalizeRecipeData(draft.recipeData) : draft.recipe ? parseRecipe(draft.recipe) : emptyRecipe());
      setDatetime(draft.datetime);
      setCaption(draft.caption ?? '');
      if (draft.photoBase64) {
        setPhotoBase64(draft.photoBase64);
        setPhotoOriginal(draft.photoOriginal);
        setPreviewUrl(`data:${draft.photoMimeType ?? 'image/jpeg'};base64,${draft.photoBase64}`);
      }
    });
  }, [draftRequestId]);

  // 記録を追加の時は作業の写真を上に並べて見ながら書ける。
  // レシピ集から来た時は、この作業のいちばん新しいレシピも最初から入れておく（直して送れば新しい版になる）
  const [workPhotos, setWorkPhotos] = useState<WorkPhoto[]>([]);
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  const prefillTriedRef = useRef(false);
  const [fromOldLog, setFromOldLog] = useState(false);
  const recipeRef = useRef(recipe); // 読み込みの間に打ち始めていたら下書きで上書きしない
  recipeRef.current = recipe;
  const prefilledRef = useRef<RecipeData | null>(null); // 入れたまま何も変えていなければ下書きにしない
  useEffect(() => {
    if (mode !== 'append' || !workId || !idToken || prefillTriedRef.current) return;
    prefillTriedRef.current = true;
    fetchWorkDetail(workId, idToken)
      .then((detail) => {
        setWorkPhotos(detail.photos ?? []);
        if (!fromRecipes || draftRequestId) return;
        const latest = recipesOf(detail)[0];
        if (!latest) {
          // まだレシピが無い作業: 昔の記録から起こした下書きがあれば入れる（そのまま保存しても送る）
          const draft = draftFromEntries(detail.entries ?? []);
          if (!draft || !recipeIsEmpty(recipeRef.current)) return;
          setRecipe(draft);
          setFromOldLog(true);
          return;
        }
        const r = parseRecipe(latest.text);
        setRecipe((cur) => {
          if (!recipeIsEmpty(cur)) return cur;
          prefilledRef.current = r;
          return r;
        });
      })
      .catch(() => { /* 読めなくても空から書ける */ });
  }, [mode, fromRecipes, draftRequestId, workId, idToken]);

  // ジャンルは選ばれていなければ作業名から自動（送る文章・下書きにはこの値を入れる）
  const suggestedGenre = autoGenre(mode === 'create' ? title : workTitle ?? '');
  const recipeToSave: RecipeData = { ...recipe, genre: recipe.genre || suggestedGenre };

  // ── 下書き保存（UX-009: 未保存入力の消失を防ぐ。Field Logの下書き機構と同じ思想）────
  // Work Log Draft Identity Fix: keyはrequestId由来（`work:${requestId}`）。draftRequestId未指定なら
  // mount時に新規requestIdを発行するため、新規作成/追記を開くたびに常にまっさらな状態から始まる。
  // sending/complete中は保存しない（送信結果の確定待ち・完了画面のUI状態を上書きしないため）
  useEffect(() => {
    if (phase === 'sending' || phase === 'complete') return;
    if (!title && !content && recipeIsEmpty(recipe) && !photoBase64 && !caption && type === '') return; // 空のまま保存しない
    if (recipe === prefilledRef.current && !content && !photoBase64 && !caption) return; // 前のレシピを入れただけ
    void saveWorkLogDraft({
      requestId, mode, workId, title, type, content, recipeData: recipeToSave, datetime,
      photoBase64, photoMimeType: photoBase64 ? 'image/jpeg' : undefined, caption, photoOriginal,
    }).catch(() => {
      // quota超過等でも無視（送信前に再入力できる）
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, workId, requestId, title, type, content, recipe, workTitle, datetime, photoBase64, photoOriginal, caption, phase]);

  // ── 写真選択 ─────────────────────────────────────────────
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoProcessing(true);
    try {
      const { previewBase64: base64, original } = await prepareWorkLogPhoto(file);
      setPhotoBase64(base64);
      setPhotoOriginal(original);
      setPreviewUrl(`data:image/jpeg;base64,${base64}`);
    } catch (err) {
      alert(err instanceof Error ? err.message : '写真の処理に失敗しました');
    } finally {
      setPhotoProcessing(false);
      e.target.value = '';
    }
  };

  const removePhoto = () => {
    setPhotoBase64(undefined);
    setPhotoOriginal(undefined);
    setPreviewUrl('');
  };

  // ── バリデーション ────────────────────────────────────────
  const errors: string[] = [];
  if (mode === 'create' && !title.trim()) errors.push('タイトル');
  if (mode === 'create' && !type) errors.push('種別');
  if (!content.trim() && recipeIsEmpty(recipe)) errors.push('内容かレシピ');
  if (!datetime.trim()) errors.push('日時');
  const canProceed = errors.length === 0;

  // ── 送信 ─────────────────────────────────────────────────
  // 送る本体。結果を SendOutcome で返す（画面の切り替えは呼ぶ側）
  const submit = async (token: string): Promise<SendOutcome> => {
    rememberIngredientNames(recipe);

    // adapterが読むdraftを、送信直前の最新値で確実に確定させる（autosave effectとの競合を避ける保険）
    await saveWorkLogDraft({
      requestId, mode, workId, title, type, content, recipeData: recipeToSave, datetime,
      photoBase64, photoMimeType: photoBase64 ? 'image/jpeg' : undefined, caption, photoOriginal,
    }).catch(() => {});

    const outcome = await submitWithFallback<WorkLogSubmissionPayload, WorkSubmitSuccess | undefined>({
      entity: 'workLog',
      itemId: requestId,
      payload: { requestId },
      title: mode === 'create' ? (title || '新しい作業') : `記録を追加: ${workId ?? ''}`,
      displayDate: datetime,
      idToken: token,
    });

    if (fromRecipes && workId && !recipeIsEmpty(recipe)) recipeSession.markWritten(workId);
    if (outcome.ok) return { kind: 'success', result: outcome.result };
    if (outcome.item.lastError?.retryable === false) {
      return { kind: 'blocked', message: outcome.item.lastError.technicalDetail || outcome.item.lastError.description };
    }
    return { kind: 'queued' };
  };

  const send = async () => {
    if (!idToken) {
      handleTokenExpired();
      return;
    }
    setPhase('sending');
    setOutcome(await submit(idToken));
    setPhase('complete');
  };

  // レシピ集から: 確認画面・完了画面を通さず、保存したらすぐ次の作業のフォームへ
  const nextWork = fromRecipes && workId ? recipeSession.next(workId) : null;
  const goNext = () => go(nextWork
    ? { name: 'workForm', mode: 'append', workId: nextWork.workId, workTitle: nextWork.title, fromRecipes: true }
    : { name: 'recipeCollection' });
  const [savingNext, setSavingNext] = useState(false);
  const unchangedPrefill = recipe === prefilledRef.current && !content.trim() && !photoBase64 && !caption.trim();
  const saveAndNext = async () => {
    if (!idToken) { handleTokenExpired(); return; }
    if (unchangedPrefill) { // 前のレシピを入れたまま何も変えていない → 同じものを二重に送らない
      recipeSession.setFlash(`「${workTitle ?? workId}」は変更がないので保存しませんでした`);
      goNext();
      return;
    }
    setSavingNext(true);
    const result = await submit(idToken);
    setSavingNext(false);
    if (result.kind === 'blocked') { setOutcome(result); setPhase('complete'); return; }
    recipeSession.setFlash(result.kind === 'success'
      ? `✓「${workTitle ?? workId}」のレシピを保存しました`
      : `「${workTitle ?? workId}」は端末に保存しました（通信が戻ると自動で送ります）`);
    goNext();
  };
  const skipToNext = () => {
    recipeSession.setFlash(`「${workTitle ?? workId}」はとばしました`);
    goNext();
  };
  const [flash] = useState(() => (fromRecipes ? recipeSession.takeFlash() : ''));

  const startAnother = () => {
    setRequestId(crypto.randomUUID());
    setTitle(''); setType(''); setContent(''); setRecipe(emptyRecipe());
    setDatetime(nowLocalDatetimeString());
    setPhotoBase64(undefined); setPhotoOriginal(undefined); setPreviewUrl(''); setCaption('');
    setOutcome(null);
    setPhase('form');
  };

  // ════════════════════════════════════════════════════════
  // RENDER
  // ════════════════════════════════════════════════════════

  if (authState !== 'ready') {
    return (
      <div className={styles.root}>
        <header className={styles.header}>
          <button className={styles.backBtn} onClick={() => go(backTarget)}>← 戻る</button>
          <span className={styles.headerTitle}>{mode === 'create' ? '新しい作業' : '記録を追加'}</span>
          <HomeButton go={go} />
        </header>
        <main className={styles.authMain}>
          <div className={styles.authCard}>
            {authState === 'signedOut' ? (
              <>
                <p className={styles.authLead}>Googleアカウントでログインしてください。</p>
                <div ref={signInContainerRef} className={styles.googleBtnWrap} />
              </>
            ) : (
              <p className={styles.authLead}>ログイン確認中…</p>
            )}
          </div>
        </main>
      </div>
    );
  }

  if (phase === 'form') {
    return (
      <div className={styles.root}>
        <header className={styles.header}>
          <button className={styles.backBtn} onClick={() => go(backTarget)}>← 戻る</button>
          <span className={styles.headerTitle}>{mode === 'create' ? '新しい作業' : `記録を追加${workTitle ? `: ${workTitle}` : ''}`}</span>
          <span className={styles.headerSub}>{userEmail.split('@')[0]}</span>
          <HomeButton go={go} />
        </header>

        <main className={styles.formMain}>
          {flash && <p className={styles.flash}>{flash}</p>}
          {mode === 'append' && workId && <WorkTitleEditor workId={workId} title={workTitle ?? ''} onRenamed={setWorkTitle} />}
          {fromOldLog && <p className={styles.flash}>📜 昔の記録から作った下書きを入れました。確かめて、直してから保存してください</p>}
          {workPhotos.length > 0 && (
            <div className={styles.fieldLabel}>
              この作業の写真（{workPhotos.length}）
              <div className={styles.workPhotoStrip}>
                {workPhotos.map((p, i) => (
                  <button key={`${p.photoUrl}:${i}`} type="button" className={styles.workPhotoBtn} onClick={() => setPhotoIndex(i)} aria-label={`写真 ${i + 1} を大きく見る`}>
                    <img src={p.photoUrl} alt="" className={styles.workPhotoThumb} loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
          )}
          <Lightbox photos={workPhotos.map((p) => ({ url: p.photoUrl, caption: p.caption || undefined }))} index={photoIndex} setIndex={setPhotoIndex} />

          {mode === 'create' && (
            <label className={styles.fieldLabel}>
              タイトル <span className={styles.required}>*</span>
              <input
                type="text"
                className={styles.textInput}
                placeholder="例: 山ぶどう酵母起こし"
                value={title}
                onChange={e => setTitle(e.target.value)}
              />
            </label>
          )}

          {mode === 'create' && (
            <label className={styles.fieldLabel}>
              種別 <span className={styles.required}>*</span>
              <select className={styles.selectInput} value={type} onChange={e => setType(e.target.value)}>
                <option value="">選択してください</option>
                {WORK_TYPE_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </label>
          )}

          <label className={styles.fieldLabel}>
            内容
            <textarea
              className={styles.textarea}
              placeholder="観察・作業内容など"
              value={content}
              onChange={e => setContent(e.target.value)}
              rows={4}
            />
          </label>

          <RecipeEditor value={recipe} onChange={setRecipe} workId={mode === 'append' ? workId : undefined} suggestedGenre={suggestedGenre} />
          <span className={styles.fieldHint}>内容かレシピのどちらかがあれば送れます</span>

          <label className={styles.fieldLabel}>
            日時 <span className={styles.required}>*</span>
            <input
              type="datetime-local"
              className={styles.textInput}
              value={datetime}
              onChange={e => setDatetime(e.target.value)}
            />
          </label>

          <label className={styles.fieldLabel}>
            写真
            {previewUrl ? (
              <div className={styles.photoPreviewWrap}>
                <img src={previewUrl} alt="" className={styles.photoPreview} />
                <button className={styles.photoRemoveBtn} onClick={removePhoto}>✕ 削除</button>
              </div>
            ) : (
              <button
                className={styles.photoAddBtn}
                onClick={() => fileInputRef.current?.click()}
                disabled={photoProcessing}
              >
                {photoProcessing ? '処理中…' : '📷 写真を選ぶ'}
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className={styles.hidden}
              onChange={handleFileChange}
            />
          </label>

          {previewUrl && (
            <label className={styles.fieldLabel}>
              キャプション
              <input
                type="text"
                className={styles.textInput}
                placeholder="写真の説明"
                value={caption}
                onChange={e => setCaption(e.target.value)}
              />
            </label>
          )}
        </main>

        <footer className={styles.footer}>
          {fromRecipes ? (
            <>
              <button className={styles.primaryBtn} disabled={!canProceed || savingNext} onClick={saveAndNext}>
                {savingNext ? '保存中…' : nextWork ? `保存して次へ →（${nextWork.title}）` : '保存してレシピ集へ'}
              </button>
              <div className={styles.footerRow}>
                <button className={styles.linkBtn} disabled={savingNext} onClick={skipToNext}>{nextWork ? 'とばして次へ' : 'とばしてレシピ集へ'}</button>
                <button className={styles.linkBtn} disabled={!canProceed || savingNext} onClick={() => setPhase('confirm')}>確認画面で見る</button>
              </div>
            </>
          ) : (
            <button className={styles.primaryBtn} disabled={!canProceed} onClick={() => setPhase('confirm')}>
              確認へ →
            </button>
          )}
          {errors.length > 0 && <p className={styles.footerHint}>未入力: {errors.join('・')}</p>}
        </footer>
      </div>
    );
  }

  if (phase === 'confirm') {
    return (
      <div className={styles.root}>
        <header className={styles.header}>
          <button className={styles.backBtn} onClick={() => setPhase('form')}>← 修正する</button>
          <span className={styles.headerTitle}>送信内容の確認</span>
          <HomeButton go={go} />
        </header>
        <main className={styles.confirmMain}>
          <dl className={styles.confirmList}>
            {mode === 'create' && (<><dt>タイトル</dt><dd>{title}</dd></>)}
            {mode === 'create' && (<><dt>種別</dt><dd>{type}</dd></>)}
            {mode === 'append' && (<><dt>作業</dt><dd>{workTitle || workId}</dd></>)}
            <dt>内容</dt> <dd>{composeWorkContent(content, formatRecipe(recipeToSave))}</dd>
            <dt>日時</dt> <dd>{datetime.replace('T', ' ')}</dd>
            {caption && (<><dt>キャプション</dt><dd>{caption}</dd></>)}
          </dl>
          {previewUrl && <img src={previewUrl} alt="" className={styles.confirmPhoto} />}
        </main>
        <footer className={styles.footer}>
          <button className={styles.primaryBtn} onClick={send}>送信する</button>
        </footer>
      </div>
    );
  }

  if (phase === 'sending') {
    return (
      <div className={styles.root}>
        <header className={styles.header}><span className={styles.headerTitle}>送信中…</span></header>
        <main className={styles.centeredMain}>
          <div className={styles.spinner} />
          <p className={styles.sendingText}>送信しています…</p>
        </main>
      </div>
    );
  }

  // ── 完了 ──────────────────────────────────────────────────
  if (phase === 'complete' && outcome) {
    if (outcome.kind === 'success') {
      const replayed = outcome.result?.code === 'ALREADY_PROCESSED';
      return (
        <div className={styles.root}>
          <header className={styles.header}>
            <span className={styles.headerTitle}>送信完了</span>
            <HomeButton go={go} />
          </header>
          <main className={styles.completeMain}>
            <div className={styles.successIcon}>✓</div>
            <p className={styles.successText}>
              {mode === 'create' ? '新しい作業を記録しました' : '記録を追加しました'}
              {replayed && '（再送・重複なし）'}
            </p>
            {fromRecipes && workId && (() => {
              const next = recipeSession.next(workId);
              return next ? (
                <button
                  className={styles.primaryBtn}
                  onClick={() => go({ name: 'workForm', mode: 'append', workId: next.workId, workTitle: next.title, fromRecipes: true })}
                >
                  次のレシピを書く: {next.title}
                </button>
              ) : <p className={styles.footerHint}>この並びの最後の作業でした</p>;
            })()}
            {fromRecipes && (
              <button className={styles.secondaryBtn} onClick={() => go({ name: 'recipeCollection' })}>レシピ集へ戻る</button>
            )}
            {!fromRecipes && <button className={styles.primaryBtn} onClick={startAnother}>続けて記録する</button>}
            {outcome.result && (
              <button
                className={styles.secondaryBtn}
                onClick={() => go({ name: 'workDetail', workId: outcome.result!.workId })}
              >
                作業詳細を見る
              </button>
            )}
            <button className={styles.secondaryBtn} onClick={() => go({ name: 'processing' })}>一覧へ戻る</button>
          </main>
        </div>
      );
    }

    if (outcome.kind === 'queued') {
      return (
        <div className={styles.root}>
          <header className={styles.header}><span className={styles.headerTitle}>保存しました</span><HomeButton go={go} /></header>
          <main className={styles.completeMain}>
            <div className={styles.warnIcon}>…</div>
            <p className={styles.successText}>
              この端末に保存しました<br />
              送信を待っています
            </p>
            <p className={styles.footerHint}>通信が戻ると自動で再送します。</p>
            <button className={styles.primaryBtn} onClick={startAnother}>新しい作業を記録する</button>
            <button className={styles.secondaryBtn} onClick={() => go({ name: 'pendingList' })}>保留中一覧へ</button>
            <button className={styles.secondaryBtn} onClick={() => go({ name: 'processing' })}>一覧へ戻る</button>
          </main>
        </div>
      );
    }

    return (
      <div className={styles.root}>
        <header className={styles.header}><span className={styles.headerTitle}>送信できませんでした</span><HomeButton go={go} /></header>
        <main className={styles.completeMain}>
          <div className={styles.warnIcon}>!</div>
          <p className={styles.successText}>{outcome.message}</p>
          <button className={styles.primaryBtn} onClick={send}>再送する</button>
          <button className={styles.secondaryBtn} onClick={() => setPhase('form')}>内容を修正する</button>
          <button className={styles.secondaryBtn} onClick={() => go(backTarget)}>一覧へ戻る</button>
        </main>
      </div>
    );
  }

  return null;
}
