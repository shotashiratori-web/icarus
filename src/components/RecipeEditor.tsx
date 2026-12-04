// レシピの入力（材料の行・倍率・手順・メモ・前のレシピを呼ぶ）。値は RecipeData で持ち、
// 文章にするのは送る時（formatRecipe）。icarus_work_log_recipe_field_design.md
import { useMemo, useRef, useState, useEffect } from 'react';
import {
  RECIPE_UNITS, emptyIngredient, loadIngredientNames, recipeIsEmpty, scaleRecipe, formatAmount,
  type RecipeData, type RecipeIngredient,
} from '../utils/recipeContent';
import RecipePicker from './RecipePicker';
import styles from './RecipeEditor.module.css';

type Props = {
  value: RecipeData;
  onChange: (next: RecipeData) => void;
  workId?: string; // 記録を追加の時: この作業の前のレシピを先に出す
};

export default function RecipeEditor({ value, onChange, workId }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [baseIndex, setBaseIndex] = useState(-1);
  const [baseAmount, setBaseAmount] = useState('');
  const focusIngredient = useRef<number | null>(null);
  const nameRefs = useRef<(HTMLInputElement | null)[]>([]);
  const names = useMemo(() => loadIngredientNames(), []);

  useEffect(() => {
    if (focusIngredient.current === null) return;
    nameRefs.current[focusIngredient.current]?.focus();
    focusIngredient.current = null;
  });

  const setIngredient = (i: number, patch: Partial<RecipeIngredient>) =>
    onChange({ ...value, ingredients: value.ingredients.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const addIngredient = () => {
    focusIngredient.current = value.ingredients.length;
    const last = value.ingredients[value.ingredients.length - 1];
    onChange({ ...value, ingredients: [...value.ingredients, { ...emptyIngredient(), unit: last?.unit || 'g' }] });
  };
  const removeIngredient = (i: number) => {
    const rest = value.ingredients.filter((_, j) => j !== i);
    onChange({ ...value, ingredients: rest.length ? rest : [emptyIngredient()] });
  };
  const setStep = (i: number, text: string) => onChange({ ...value, steps: value.steps.map((s, j) => (j === i ? text : s)) });
  const removeStep = (i: number) => {
    const rest = value.steps.filter((_, j) => j !== i);
    onChange({ ...value, steps: rest.length ? rest : [''] });
  };

  const withAmount = value.ingredients
    .map((x, i) => ({ x, i }))
    .filter(({ x }) => x.name.trim() && x.amount.trim() !== '' && Number(x.amount) > 0);

  const scaleBy = (factor: number) => onChange(scaleRecipe(value, factor));
  const alignToBase = () => {
    const from = Number(value.ingredients[baseIndex]?.amount);
    const to = Number(baseAmount);
    if (!(from > 0) || !(to > 0)) return;
    onChange(scaleRecipe(value, to / from));
    setBaseAmount('');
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

      <div className={styles.sectionLabel}>材料</div>
      <datalist id="recipe-ingredient-names">
        {names.map((n) => <option key={n} value={n} />)}
      </datalist>
      {value.ingredients.map((x, i) => (
        <div key={i} className={styles.ingRow}>
          <input
            ref={(el) => { nameRefs.current[i] = el; }}
            className={styles.ingName}
            placeholder="材料"
            list="recipe-ingredient-names"
            value={x.name}
            onChange={(e) => setIngredient(i, { name: e.target.value })}
            aria-label={`材料 ${i + 1}`}
          />
          <input
            className={styles.ingAmount}
            placeholder="分量"
            inputMode="decimal"
            value={x.amount}
            onChange={(e) => setIngredient(i, { amount: e.target.value.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)) })}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addIngredient(); } }}
            aria-label={`分量 ${i + 1}`}
          />
          <select
            className={styles.ingUnit}
            value={x.unit}
            onChange={(e) => setIngredient(i, { unit: e.target.value })}
            aria-label={`単位 ${i + 1}`}
          >
            <option value="">—</option>
            {RECIPE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            {x.unit && !(RECIPE_UNITS as readonly string[]).includes(x.unit) && <option value={x.unit}>{x.unit}</option>}
          </select>
          <button type="button" className={styles.removeBtn} onClick={() => removeIngredient(i)} aria-label={`材料 ${i + 1} を消す`}>✕</button>
        </div>
      ))}
      <button type="button" className={styles.addBtn} onClick={addIngredient}>＋ 材料</button>

      {withAmount.length > 0 && (
        <div className={styles.scaleBox}>
          <div className={styles.scaleRow}>
            <span className={styles.scaleLabel}>倍率</span>
            {[0.5, 2, 3].map((f) => (
              <button key={f} type="button" className={styles.chip} onClick={() => scaleBy(f)}>×{f === 0.5 ? '½' : f}</button>
            ))}
          </div>
          <div className={styles.scaleRow}>
            <select className={styles.baseSelect} value={baseIndex} onChange={(e) => setBaseIndex(Number(e.target.value))} aria-label="基準の材料">
              <option value={-1}>基準の材料</option>
              {withAmount.map(({ x, i }) => <option key={i} value={i}>{x.name}（{formatAmount(Number(x.amount))}{x.unit}）</option>)}
            </select>
            <span>を</span>
            <input className={styles.baseAmount} inputMode="decimal" placeholder="量" value={baseAmount} onChange={(e) => setBaseAmount(e.target.value)} aria-label="基準の材料の新しい量" />
            <button type="button" className={styles.chip} disabled={baseIndex < 0 || !(Number(baseAmount) > 0)} onClick={alignToBase}>にそろえる</button>
          </div>
        </div>
      )}

      <div className={styles.sectionLabel}>手順</div>
      {value.steps.map((s, i) => (
        <div key={i} className={styles.stepRow}>
          <span className={styles.stepNo}>{i + 1}.</span>
          <textarea
            className={styles.stepText}
            rows={2}
            placeholder={i === 0 ? '例: 塩と米麹をよく混ぜる' : ''}
            value={s}
            onChange={(e) => setStep(i, e.target.value)}
            aria-label={`手順 ${i + 1}`}
          />
          <button type="button" className={styles.removeBtn} onClick={() => removeStep(i)} aria-label={`手順 ${i + 1} を消す`}>✕</button>
        </div>
      ))}
      <button type="button" className={styles.addBtn} onClick={() => onChange({ ...value, steps: [...value.steps, ''] })}>＋ 手順</button>

      <div className={styles.sectionLabel}>メモ</div>
      <textarea
        className={styles.memo}
        rows={2}
        placeholder="温度・時間・仕上がり・次に変えたい所など"
        value={value.memo}
        onChange={(e) => onChange({ ...value, memo: e.target.value })}
        aria-label="レシピのメモ"
      />

      {pickerOpen && <RecipePicker workId={workId} onPick={pick} onClose={() => setPickerOpen(false)} />}
    </div>
  );
}
