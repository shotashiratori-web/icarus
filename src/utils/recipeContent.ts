// 作業ログの「レシピ」。画面では材料（名前・分量・単位）・手順・メモに分けて入れ、
// 送る時は文章にして「内容」の後ろへ【レシピ】見出しでつなげる（Sheets の列・GAS・D1 は変えない）。
// 前のレシピを呼ぶ時は、その文章を読み戻す（parseRecipe）。icarus_work_log_recipe_field_design.md

export const RECIPE_HEADING = '【レシピ】';
export const RECIPE_UNITS = ['g', 'kg', 'ml', 'L', '%', '個', '本', '枚', '大さじ', '小さじ', 'カップ', '少々', '適量'] as const;
const AMOUNTLESS_UNITS = ['少々', '適量', '適宜'];

export interface RecipeIngredient {
  name: string;
  amount: string; // 入力のまま（例: "500"、"1.5"）。空なら分量なし
  unit: string;
}

export interface RecipeData {
  ingredients: RecipeIngredient[];
  steps: string[];
  memo: string;
}

export const emptyIngredient = (): RecipeIngredient => ({ name: '', amount: '', unit: 'g' });
export const emptyRecipe = (): RecipeData => ({ ingredients: [emptyIngredient()], steps: [''], memo: '' });

const filled = (d: RecipeData) => ({
  ingredients: d.ingredients.filter((x) => x.name.trim() !== ''),
  steps: d.steps.map((s) => s.trim()).filter(Boolean),
  memo: d.memo.trim(),
});

export function recipeIsEmpty(d: RecipeData): boolean {
  const f = filled(d);
  return f.ingredients.length === 0 && f.steps.length === 0 && f.memo === '';
}

function ingredientLine(x: RecipeIngredient): string {
  const name = x.name.trim();
  const amount = x.amount.trim();
  const unit = x.unit.trim();
  if (amount) return `・${name} ${amount}${unit}`;
  if (AMOUNTLESS_UNITS.includes(unit)) return `・${name} ${unit}`;
  return `・${name}`;
}

// 例:
// 材料
// ・米麹 500g
// 手順
// 1. 混ぜる
// メモ
// 甘め
export function formatRecipe(d: RecipeData): string {
  const f = filled(d);
  const parts: string[] = [];
  if (f.ingredients.length) parts.push(['材料', ...f.ingredients.map(ingredientLine)].join('\n'));
  if (f.steps.length) parts.push(['手順', ...f.steps.map((s, i) => `${i + 1}. ${s.replace(/\n+/g, ' ')}`)].join('\n'));
  if (f.memo) parts.push(['メモ', f.memo].join('\n'));
  return parts.join('\n');
}

export function composeWorkContent(content: string, recipe?: string): string {
  const c = (content ?? '').trim();
  const r = (recipe ?? '').trim();
  if (!r) return c;
  return c ? `${c}\n\n${RECIPE_HEADING}\n${r}` : `${RECIPE_HEADING}\n${r}`;
}

// 記録の本文から【レシピ】以降を取り出す。無ければ null
export function extractRecipeText(content: string): string | null {
  const i = (content ?? '').indexOf(RECIPE_HEADING);
  if (i < 0) return null;
  return content.slice(i + RECIPE_HEADING.length).trim();
}

const ING_WITH_AMOUNT = /^・\s*(.+?)\s+(\d+(?:\.\d+)?)\s*(\S*)\s*$/;
const ING_AMOUNTLESS = new RegExp(`^・\\s*(.+?)\\s+(${AMOUNTLESS_UNITS.join('|')})\\s*$`);

// formatRecipe の文章を読み戻す。形に合わない行（手で書いた昔のレシピなど）はメモへ入れる
export function parseRecipe(text: string): RecipeData {
  const ingredients: RecipeIngredient[] = [];
  const steps: string[] = [];
  const memo: string[] = [];
  let section: 'none' | 'ing' | 'steps' | 'memo' = 'none';
  for (const raw of (text ?? '').split('\n')) {
    const line = raw.trim();
    if (line === '材料') { section = 'ing'; continue; }
    if (line === '手順') { section = 'steps'; continue; }
    if (line === 'メモ') { section = 'memo'; continue; }
    if (section === 'ing' && line.startsWith('・')) {
      const m = ING_WITH_AMOUNT.exec(line);
      if (m) { ingredients.push({ name: m[1], amount: m[2], unit: m[3] }); continue; }
      const n = ING_AMOUNTLESS.exec(line);
      if (n) { ingredients.push({ name: n[1], amount: '', unit: n[2] }); continue; }
      ingredients.push({ name: line.slice(1).trim(), amount: '', unit: '' });
      continue;
    }
    if (section === 'steps') {
      const m = /^\d+[.．、)]\s*(.*)$/.exec(line);
      if (m) { steps.push(m[1]); continue; }
    }
    if (line || memo.length) memo.push(raw);
  }
  return {
    ingredients: ingredients.length ? ingredients : [emptyIngredient()],
    steps: steps.length ? steps : [''],
    memo: memo.join('\n').trim(),
  };
}

// 分量の数字を見やすく丸める（100 以上は整数、10 以上は小数 1 桁、それ未満は小数 2 桁まで）
export function formatAmount(n: number): string {
  if (!Number.isFinite(n)) return '';
  const digits = Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2;
  return String(Number(n.toFixed(digits)));
}

export function scaleRecipe(d: RecipeData, factor: number): RecipeData {
  if (!Number.isFinite(factor) || factor <= 0) return d;
  return {
    ...d,
    ingredients: d.ingredients.map((x) => {
      const n = Number(x.amount);
      return x.amount.trim() !== '' && Number.isFinite(n) ? { ...x, amount: formatAmount(n * factor) } : x;
    }),
  };
}

// ── 材料名の候補（端末に残す。送ったレシピの材料名を新しい順に最大 200） ──
const NAMES_KEY = 'icarus.recipe.ingredientNames';

export function loadIngredientNames(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(NAMES_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberIngredientNames(d: RecipeData): void {
  const names = filled(d).ingredients.map((x) => x.name.trim());
  if (names.length === 0) return;
  const merged = [...new Set([...names, ...loadIngredientNames()])].slice(0, 200);
  try { localStorage.setItem(NAMES_KEY, JSON.stringify(merged)); } catch { /* 容量不足などは無視 */ }
}
