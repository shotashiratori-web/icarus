// 作業の題名を、その場で変える小さな欄（記録を追加する画面の上に出す）。
// 書き換え先は作業マスター B 列と D1（POST /work/:id/title）。icarus_work_title_rename_design.md
import { useState } from 'react';
import { renameWork, WorkTitleConflictError } from '../api/workApi';
import { TokenExpiredError } from '../api/icarusApi';
import { useAuth } from '../context/AuthContext';
import { recipeSession } from '../utils/recipeSession';
import styles from './WorkTitleEditor.module.css';

interface Props { workId: string; title: string; onRenamed: (title: string) => void }

export default function WorkTitleEditor({ workId, title, onRenamed }: Props) {
  const { idToken, staffMe, handleTokenExpired } = useAuth();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  if (staffMe?.staffStatus !== 'active') return null;

  const save = async () => {
    if (!idToken) return;
    setSaving(true);
    setError('');
    try {
      const t = await renameWork(workId, text.trim(), title, idToken);
      recipeSession.rename(workId, t);
      onRenamed(t);
      setEditing(false);
    } catch (e) {
      if (e instanceof TokenExpiredError) { handleTokenExpired(); return; }
      if (e instanceof WorkTitleConflictError) {
        onRenamed(e.currentTitle);
        setError(`ほかで題名が「${e.currentTitle}」に変わっていました。確かめてからもう一度保存してください。`);
      } else {
        setError(e instanceof Error ? e.message : '題名を変えられませんでした');
      }
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <div className={styles.row}>
        <span className={styles.label}>題名</span>
        <span className={styles.title}>{title || '—'}</span>
        <button type="button" className={styles.editBtn} onClick={() => { setText(title); setError(''); setEditing(true); }}>✏️ 題名を変える</button>
      </div>
    );
  }
  return (
    <div className={styles.edit}>
      <input
        className={styles.input}
        value={text}
        maxLength={100}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && text.trim() && text.trim() !== title) void save(); }}
        aria-label="新しい題名"
        autoFocus
      />
      <div className={styles.row}>
        <button type="button" className={styles.saveBtn} disabled={saving || !text.trim() || text.trim() === title} onClick={save}>
          {saving ? '保存中…' : '題名を保存'}
        </button>
        <button type="button" className={styles.editBtn} disabled={saving} onClick={() => setEditing(false)}>やめる</button>
      </div>
      {error && <span className={styles.error}>{error}</span>}
    </div>
  );
}
