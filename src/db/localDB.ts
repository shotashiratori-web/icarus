import type { RecipeData } from '../utils/recipeContent';
import { openDB, type IDBPDatabase } from 'idb';
import type { WineNote } from '../types/wine';
import type { PhotoEntry, CommonFields, SubmitMode } from '../types/foodLog';

const DB_NAME = 'icarus';
const DB_VERSION = 6;
const STORE = 'notes';
const DRAFT_STORE = 'food_log_draft';
// 下書きの写真の重いデータ（縮小 JPEG・元の写真）。写真ごとに 1 回だけ書く（2026-10-18: 入力のたびに 10 枚分を書き直して固まっていた）
const DRAFT_PHOTO_STORE = 'food_log_draft_photos';
export const QUEUE_STORE = 'submission_queue';
// PC一括写真送信のバッチ永続化。送信開始前にqueued状態で全件保存し、タブを閉じても再開できるようにする
export const PHOTO_BATCH_STORE = 'photo_batch_items';
// Work Log専用のdraft保護（UX-009）。food_log_draftとは別ストア。
// keyはrequestIdから導出する`work:${requestId}` 1本（Work Log Draft Identity Fix）。
// modeやworkIdはキーの一部ではなく、レコード内のmetadataとして持つ——これによりcreate A/B、
// 同一workへのappend A/Bのように「同時に複数のpending attemptが存在する」場合でも
// 互いのdraftを上書きしない（旧key方式'create'/`append:${workId}`は単一スロットのため、
// pending中に別のattemptを開始すると内容が混線する問題があった）
const WORK_LOG_DRAFT_STORE = 'work_log_draft';

export interface FoodLogDraft {
  id: 'current';
  photos: Array<Omit<PhotoEntry, 'previewUrl'>>;
  commonFields: CommonFields;
  submitMode?: SubmitMode;
  currentPhotoIndex: number;
  savedAt: string;
}

export interface WorkLogDraft {
  key: string; // `work:${requestId}`（IDBのkeyPath用。中身はrequestIdの導出値でしかない）
  requestId: string;
  mode: 'create' | 'append';
  workId?: string;
  title?: string;
  type?: string;
  content: string;
  recipe?: string; // 旧: 自由文のレシピ欄（2026-12-05 版の下書き）。読む時は parseRecipe で recipeData にする
  recipeData?: RecipeData; // レシピ（材料・手順・メモ）。送る時に formatRecipe して content の後ろへつなげる
  datetime: string;
  photoBase64?: string; // 縮小 JPEG（プレビュー用。原本を使わない時はこれを送る）
  photoMimeType?: 'image/jpeg';
  caption?: string;
  // 作業ログの写真を R2 へ（原本）。photoAssetId が付くまで原本を持ち、付いたら原本は消す（再送で上げ直さない）
  photoOriginal?: WorkLogPhotoOriginal;
  photoAssetId?: string;
  savedAt: string;
}

export interface WorkLogPhotoOriginal {
  // POST /assets の requestId（写真ごと）。作業の requestId とは別にする（下書きで写真を差し替えたら別の写真として上げる）
  assetRequestId: string;
  base64: string;
  mimeType: string;
  fileHash: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  takenAt?: string;
  fileName: string;
}

let _db: IDBPDatabase | null = null;

// バージョンアップグレード中に他タブが古い接続を握ったまま(blocked)だと、openDB()は永久に解決しない。
// 8秒待っても開けなければ諦めて分かるエラーを返す — UIが「送信中…」のまま無限フリーズするのを防ぐ。
const OPEN_TIMEOUT_MS = 8000;
const BLOCKED_MESSAGE = 'データベースを開けませんでした。このアプリを開いている他のタブを閉じてから、もう一度お試しください。';

export async function getDB() {
  if (!_db) {
    _db = await new Promise<IDBPDatabase>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(BLOCKED_MESSAGE));
      }, OPEN_TIMEOUT_MS);

      openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(STORE)) {
            const store = db.createObjectStore(STORE, { keyPath: 'id' });
            store.createIndex('updated_at', 'updated_at');
            store.createIndex('sync_status', 'sync_status');
          }
          if (!db.objectStoreNames.contains(DRAFT_STORE)) {
            db.createObjectStore(DRAFT_STORE, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(DRAFT_PHOTO_STORE)) {
            db.createObjectStore(DRAFT_PHOTO_STORE, { keyPath: 'localId' });
          }
          if (!db.objectStoreNames.contains(QUEUE_STORE)) {
            const store = db.createObjectStore(QUEUE_STORE, { keyPath: 'id' });
            store.createIndex('by_entity', 'entity');
            store.createIndex('by_updatedAt', 'updatedAt');
          }
          if (!db.objectStoreNames.contains(PHOTO_BATCH_STORE)) {
            const store = db.createObjectStore(PHOTO_BATCH_STORE, { keyPath: 'requestId' });
            store.createIndex('by_batchId', 'batchId');
            store.createIndex('by_status', 'status');
          }
          if (!db.objectStoreNames.contains(WORK_LOG_DRAFT_STORE)) {
            db.createObjectStore(WORK_LOG_DRAFT_STORE, { keyPath: 'key' });
          }
        },
        blocked() {
          // 他タブが古いバージョンで開いたままアップグレードを妨げている（このイベント自体は解決を保証しない、タイムアウトに任せる）
          console.warn('[icarus] IndexedDB upgrade blocked by another open tab');
        },
        blocking() {
          // 自分自身が古い接続を握っていて、別タブ/リロードでの新しいアップグレードを妨げている場合は道を譲る
          _db?.close();
          _db = null;
        },
      }).then((db) => {
        if (settled) { db.close(); return; }
        settled = true;
        clearTimeout(timer);
        resolve(db);
      }).catch((err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
    await migrateLegacyWorkLogDrafts_(_db);
  }
  return _db;
}

export async function saveNote(note: WineNote): Promise<void> {
  const db = await getDB();
  await db.put(STORE, { ...note, updated_at: new Date().toISOString() });
}

// Stage 1C-A/1D-B以前に作成されたNoteは該当フィールド自体を持たない（IndexedDBはschemaless）。
// 欠損時は安全なdefaultへ補完する（write-timeにmigrationしない、read-timeに都度補完する方式）。
// テストから直接呼べるようexportする
export function normalizeNote(note: WineNote): WineNote {
  return {
    ...note,
    wine_id: note.wine_id ?? null,
    photo_sync_status: note.photo_sync_status ?? 'none',
    photo_sync_error_code: note.photo_sync_error_code ?? null,
    photo_operation: note.photo_operation ?? 'none',
    photo_asset_id: note.photo_asset_id ?? null,
    // Stage 1D-C（Pre-PR監査で追加）。フィールド自体を持たない旧レコードのdefaultはfalseだが、
    // 既にphoto_sync_status='synced'かつphoto_asset_id有りのレコード（本フィールド追加前にsync済み）
    // だけは、server linkが実在する可能性が高いためtrueへ補完する（安全側に倒す）
    photo_server_linked: note.photo_server_linked ?? (note.photo_sync_status === 'synced' && !!note.photo_asset_id),
    photo_original_base64: note.photo_original_base64 ?? null,
    photo_original_filename: note.photo_original_filename ?? '',
    photo_original_mime_type: note.photo_original_mime_type ?? '',
    photo_file_hash: note.photo_file_hash ?? null,
    photo_request_id: note.photo_request_id ?? null,
  };
}

export async function getNote(id: string): Promise<WineNote | undefined> {
  const db = await getDB();
  const note = await db.get(STORE, id);
  return note ? normalizeNote(note) : undefined;
}

export async function getAllNotes(): Promise<WineNote[]> {
  const db = await getDB();
  const all = await db.getAllFromIndex(STORE, 'updated_at');
  return all.reverse().map(normalizeNote);
}

export async function getDrafts(): Promise<WineNote[]> {
  const all = await getAllNotes();
  return all.filter(n => n.sync_status === 'local').slice(0, 1);
}

export async function deleteNote(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORE, id);
}

// 下書き = 軽い入力内容（食材名・メモ・日付など）＋写真ごとの重いデータ（別の store）。
// 入力のたびに書くのは軽い方だけ。重い方は、まだ書いていない写真の分だけ書き、外した写真の分は消す
type DraftPhotoHeavy = { localId: string; base64: string; assetOriginalBase64?: string };
const HEAVY_KEYS = ['base64', 'assetOriginalBase64'] as const;
let _storedPhotoIds: Set<string> | null = null; // この画面で書いた（読んだ）写真。端末の store と同じ中身

async function storedPhotoIds(db: IDBPDatabase): Promise<Set<string>> {
  if (!_storedPhotoIds) _storedPhotoIds = new Set((await db.getAllKeys(DRAFT_PHOTO_STORE)).map(String));
  return _storedPhotoIds;
}

export async function saveFoodLogDraft(draft: Omit<FoodLogDraft, 'id' | 'savedAt'>): Promise<void> {
  const db = await getDB();
  const stored = await storedPhotoIds(db);
  const ids = new Set(draft.photos.map((p) => p.localId));
  for (const p of draft.photos) {
    if (stored.has(p.localId)) continue;
    await db.put(DRAFT_PHOTO_STORE, { localId: p.localId, base64: p.base64, assetOriginalBase64: p.assetOriginalBase64 } satisfies DraftPhotoHeavy);
    stored.add(p.localId);
  }
  for (const id of [...stored]) {
    if (ids.has(id)) continue;
    await db.delete(DRAFT_PHOTO_STORE, id);
    stored.delete(id);
  }
  const photos = draft.photos.map((p) => {
    const light = { ...p };
    for (const k of HEAVY_KEYS) delete light[k];
    return { ...light, base64: '' };
  });
  await db.put(DRAFT_STORE, { ...draft, photos, id: 'current', savedAt: new Date().toISOString() });
}

export async function loadFoodLogDraft(): Promise<FoodLogDraft | undefined> {
  const db = await getDB();
  const draft: FoodLogDraft | undefined = await db.get(DRAFT_STORE, 'current');
  if (!draft) return draft;
  const stored = await storedPhotoIds(db);
  const photos = await Promise.all(draft.photos.map(async (p) => {
    if (p.base64) return p; // 前の版の下書き（写真のデータが中に入っている）はそのまま
    const heavy: DraftPhotoHeavy | undefined = await db.get(DRAFT_PHOTO_STORE, p.localId);
    if (!heavy) return p;
    stored.add(p.localId);
    return { ...p, base64: heavy.base64, ...(heavy.assetOriginalBase64 ? { assetOriginalBase64: heavy.assetOriginalBase64 } : {}) };
  }));
  return { ...draft, photos };
}

export async function clearFoodLogDraft(): Promise<void> {
  const db = await getDB();
  await db.delete(DRAFT_STORE, 'current');
  await db.clear(DRAFT_PHOTO_STORE);
  _storedPhotoIds = new Set();
}

export function workLogDraftKey(requestId: string): string {
  return `work:${requestId}`;
}

export async function saveWorkLogDraft(draft: Omit<WorkLogDraft, 'key' | 'savedAt'>): Promise<void> {
  const db = await getDB();
  await db.put(WORK_LOG_DRAFT_STORE, {
    ...draft,
    key: workLogDraftKey(draft.requestId),
    savedAt: new Date().toISOString(),
  });
}

export async function loadWorkLogDraft(requestId: string): Promise<WorkLogDraft | undefined> {
  const db = await getDB();
  return db.get(WORK_LOG_DRAFT_STORE, workLogDraftKey(requestId));
}

// 「未送信の下書き」一覧表示用（ProcessingScreen）。まだSubmission Queueを持たないため、
// ここでは送信そのものを一度も試みていない/失敗した下書きを区別せず、work_log_draftに
// 残っている全件を新しい順に返すだけに留める
export async function listWorkLogDrafts(): Promise<WorkLogDraft[]> {
  const db = await getDB();
  const all: WorkLogDraft[] = await db.getAll(WORK_LOG_DRAFT_STORE);
  return all.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function clearWorkLogDraft(requestId: string): Promise<void> {
  const db = await getDB();
  await db.delete(WORK_LOG_DRAFT_STORE, workLogDraftKey(requestId));
}

// Work Log Draft Identity Fix: 旧key方式（'create' 固定 / `append:${workId}`）で保存された既存端末の
// draftを、新key方式（`work:${requestId}`）へ一度だけ移行する。レコード自体は保持し、keyだけ付け替える
// ——移行しないとアップデート後に既存下書きが「消えたように」見える（読み出しキーが変わるため）。
// 既に新形式のレコードやrequestIdを持たない壊れたレコードはスキップする（read-time migrationではなく
// 起動時に一度だけ整理する方式。getDB()はDB接続を使い回すため、実質アプリ起動ごとに1回だけ走る）
async function migrateLegacyWorkLogDrafts_(db: IDBPDatabase): Promise<void> {
  const tx = db.transaction(WORK_LOG_DRAFT_STORE, 'readwrite');
  const store = tx.objectStore(WORK_LOG_DRAFT_STORE);
  const all: WorkLogDraft[] = await store.getAll();
  for (const record of all) {
    if (!record.requestId) continue;
    const newKey = workLogDraftKey(record.requestId);
    if (record.key === newKey) continue;
    await store.delete(record.key);
    await store.put({ ...record, key: newKey });
  }
  await tx.done;
}
