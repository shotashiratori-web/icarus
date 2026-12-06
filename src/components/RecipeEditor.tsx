// レシピの入力（v3: 材料・手順・メモの 3 つの欄に 1 行ずつ文章で打つ）。倍率と、前のレシピを呼ぶ。
// 文章にするのは送る時（formatRecipe）。icarus_work_log_recipe_field_design.md
import { useMemo, useRef, useState } from 'react';
import {
  loadIngredientNames, recipeIsEmpty, scaleRecipe, firstAmount, type RecipeData,
} from '../utils/recipeContent';
import RecipePicker from './RecipePicker';
import { GENRE_NAMES } from '../utils/recipeGenre';
import styles from './RecipeEditor.module.css';

type Props = {
  value: RecipeData;
  onChange: (next: RecipeData) => void;
  workId?: string; // 記録を追加の時: この作業の前のレシピを先に出す
  suggestedGenre?: string; // 作業名から自動で決めたジャンル（value.genre が空の時に使う）
};

const NAME_CHIPS = 12;

export default function RecipeEditor({ value, onChange, workId, suggestedGenre }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [baseLine, setBaseLine] = useState(-1);
  const [baseAmount, setBaseAmount] = useState('');
  const ingRef = useRef<HTMLTextAreaElement>(null);
  const names = useMemo(() => loadIngredientNames().slice(0, NAME_CHIPS), []);

  const ingLines = value.ingredients.split('\n');
  const withAmount = ingLines
    .map((line, i) => ({ line: line.trim(), i, amount: firstAmount(line) }))
    .filter((x) => x.line && x.amount !== null && x.amount > 0);

  const scaleBy = (factor: number) => onChange(scaleRecipe(value, factor));
  const alignToBase = () => {
    const from = firstAmount(ingLines[baseLine] ?? '');
    const to = Number(baseAmount.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)));
    if (!from || !(to > 0)) return;
    onChange(scaleRecipe(value, to / from));
    setBaseAmount('');
  };

  // 材料名の候補を押すと、新しい行に「名前 」を足して分量を打てるようにする
  const addName = (name: string) => {
    const cur = value.ingredients.replace(/\s+$/, '');
    const next = `${cur ? `${cur}\n` : ''}${name} `;
    onChange({ ...value, ingredients: next });
    requestAnimationFrame(() => {
      const el = ingRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
    });
  };

  const pick = (r: RecipeData) => {
    if (!recipeIsEmpty(value) && !window.confirm('今入っているレシピを、選んだレシピに置き換えますか？')) return;
    onChange(r);
    setPickerOpen(false);
  };

  return (
    <div className={styles.root}>
      <div className={styles.headRow}>
        <span className={styles.title}>レシピ</span>
        <button type="button" className={styles.linkBtn} onClick={() => setPickerOpen(true)}>📋 前のレシピを呼ぶ</button>
      </div>

      <div className={styles.sectionLabel}>ジャンル{!value.genre && suggestedGenre ? '（作業名から自動・違えば選ぶ）' : ''}</div>
      <div className={styles.chipRow}>
        {GENRE_NAMES.map((g) => (
          <button
            key={g}
            type="button"
            className={`${styles.chip} ${(value.genre || suggestedGenre) === g ? styles.chipOn : ''}`}
            aria-pressed={(value.genre || suggestedGenre) === g}
            onClick={() => onChange({ ...value, genre: g })}
          >{g}</button>
        ))}
      </div>

      <div className={styles.sectionLabel}>材料（1 行に 1 つ）</div>
      <textarea
        ref={ingRef}
        className={styles.memo}
        rows={5}
        placeholder={'米麹 500g\n塩 150g\n水 適量'}
        value={value.ingredients}
        onChange={(e) => onChange({ ...value, ingredients: e.target.value })}
        aria-label="材料"
      />
      {names.length > 0 && (
        <div className={styles.chipRow}>
          {names.map((n) => (
            <button key={n} type="button" className={styles.chip} onClick={() => addName(n)}>＋{n}</button>
          ))}
        </div>
      )}

      {withAmount.length > 0 && (
        <div className={styles.scaleBox}>
          <div className={styles.scaleRow}>
            <span className={styles.scaleLabel}>倍率</span>
            {[0.5, 2, 3].map((f) => (
              <button key={f} type="button" className={styles.chip} onClick={() => scaleBy(f)}>×{f === 0.5 ? '½' : f}</button>
            ))}
          </div>
          <div className={styles.scaleRow}>
            <select className={styles.baseSelect} value={baseLine} onChange={(e) => setBaseLine(Number(e.target.value))} aria-label="基準の材料">
              <option value={-1}>基準の材料</option>
              {withAmount.map((x) => <option key={x.i} value={x.i}>{x.line}</option>)}
            </select>
            <span>を</span>
            <input className={styles.baseAmount} inputMode="decimal" placeholder="量" value={baseAmount} onChange={(e) => setBaseAmount(e.target.value)} aria-label="基準の材料の新しい量" />
            <button type="button" className={styles.chip} disabled={baseLine < 0 || !baseAmount.trim()} onClick={alignToBase}>にそろえる</button>
          </div>
          <p className={styles.scaleNote}>%・℃・分・時間・日の数字は変えません</p>
        </div>
      )}

      <div className={styles.sectionLabel}>手順（1 行に 1 つ。番号は自動）</div>
      <textarea
        className={styles.memo}
        rows={4}
        placeholder={'塩と米麹をよく混ぜる\n水を加える\n常温で 1 週間、毎日混ぜる'}
        value={value.steps}
        onChange={(e) => onChange({ ...value, steps: e.target.value })}
        aria-label="手順"
      />

      <div className={styles.sectionLabel}>メモ</div>
      <textarea
        className={styles.memo}
        rows={2}
        placeholder="仕上がり・次に変えたい所など"
        value={value.memo}
        onChange={(e) => onChange({ ...value, memo: e.target.value })}
        aria-label="レシピのメモ"
      />

      {pickerOpen && <RecipePicker workId={workId} onPick={pick} onClose={() => setPickerOpen(false)} />}
    </div>
  );
}
