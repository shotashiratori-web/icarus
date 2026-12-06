// 作業ログの「レシピ」。画面では材料・手順・メモの 3 つの欄に 1 行ずつ打ち、
// 送る時は文章にして「内容」の後ろへ【レシピ】見出しでつなげる（Sheets の列・GAS・D1 は変えない）。
// 前のレシピを呼ぶ時は、その文章を読み戻す（parseRecipe）。icarus_work_log_recipe_field_design.md

import { GENRE_LINE_PREFIX } from './recipeGenre';

export const RECIPE_HEADING = '【レシピ】';
// v3（2026-12-06）: 材料・手順は 1 行に 1 つの文章で打つ（欄を分けない・単位も選ばない）
export interface RecipeData {
  genre?: string;      // ジャンル（recipeGenre.ts の一覧）。空なら作業名から自動
  ingredients: string; // 例: "米麹 500g\n塩 150g\n水 適量"
  steps: string;       // 例: "塩と米麹を混ぜる\n常温で 1 週間"
  memo: string;
}

export const emptyRecipe = (): RecipeData => ({ genre: '', ingredients: '', steps: '', memo: '' });

const lines = (t: string) => (t ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
const stripBullet = (l: string) => l.replace(/^[・\-–—*●]\s*/, '');
const stripNumber = (l: string) => l.replace(/^\d+\s*[.．、)）]\s*/, '');

// 前の版（材料を行の配列で持っていた下書き）も読めるようにする
export function normalizeRecipeData(v: unknown): RecipeData {
  const o = (v ?? {}) as Record<string, unknown>;
  const ing = Array.isArray(o.ingredients)
    ? (o.ingredients as { name?: string; amount?: string; unit?: string }[])
      .filter((x) => (x.name ?? '').trim())
      .map((x) => `${(x.name ?? '').trim()}${x.amount || x.unit ? ` ${x.amount ?? ''}${x.unit ?? ''}` : ''}`)
      .join('\n')
    : String(o.ingredients ?? '');
  const steps = Array.isArray(o.steps) ? (o.steps as string[]).filter((x) => x.trim()).join('\n') : String(o.steps ?? '');
  return { genre: String(o.genre ?? ''), ingredients: ing, steps, memo: String(o.memo ?? '') };
}

export function recipeIsEmpty(d: RecipeData): boolean {
  return lines(d.ingredients).length === 0 && lines(d.steps).length === 0 && d.memo.trim() === '';
}

// 例:
// 材料
// ・米麹 500g
// 手順
// 1. 混ぜる
// メモ
// 甘め
export function formatRecipe(d: RecipeData): string {
  const ing = lines(d.ingredients).map(stripBullet).filter(Boolean);
  const steps = lines(d.steps).map(stripNumber).filter(Boolean);
  const memo = d.memo.trim();
  const parts: string[] = [];
  if (!ing.length && !steps.length && !memo) return '';
  if ((d.genre ?? '').trim()) parts.push(`${GENRE_LINE_PREFIX}${d.genre!.trim()}`);
  if (ing.length) parts.push(['材料', ...ing.map((x) => `・${x}`)].join('\n'));
  if (steps.length) parts.push(['手順', ...steps.map((x, i) => `${i + 1}. ${x}`)].join('\n'));
  if (memo) parts.push(['メモ', memo].join('\n'));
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

// formatRecipe の文章を読み戻す。見出しの無い昔の自由文はメモへ入れる
export function parseRecipe(text: string): RecipeData {
  const ing: string[] = [];
  const steps: string[] = [];
  const memo: string[] = [];
  let genre = '';
  let section: 'none' | 'ing' | 'steps' | 'memo' = 'none';
  for (const raw of (text ?? '').split('\n')) {
    const line = raw.trim();
    if (section === 'none' && !genre && line.startsWith(GENRE_LINE_PREFIX)) { genre = line.slice(GENRE_LINE_PREFIX.length).trim(); continue; }
    if (line === '材料') { section = 'ing'; continue; }
    if (line === '手順') { section = 'steps'; continue; }
    if (line === 'メモ') { section = 'memo'; continue; }
    if (section === 'ing' && line) { ing.push(stripBullet(line)); continue; }
    if (section === 'steps' && line) { steps.push(stripNumber(line)); continue; }
    if (line || memo.length) memo.push(raw);
  }
  return { genre, ingredients: ing.join('\n'), steps: steps.join('\n'), memo: memo.join('\n').trim() };
}

// 分量の数字を見やすく丸める（100 以上は整数、10 以上は小数 1 桁、それ未満は小数 2 桁まで）
export function formatAmount(n: number): string {
  if (!Number.isFinite(n)) return '';
  const digits = Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2;
  return String(Number(n.toFixed(digits)));
}

const toHalf = (t: string) => t.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
// 倍にしない数字: 割合・温度・時間・糖度など（後ろに付く文字で判断）
const NUMBER_RE = /(\d+(?:\.\d+)?)(?!\d|\.\d)(\s*(?:%|％|℃|度|°|分|時間|秒|日|週|か月|ヶ月|brix|Brix|BRIX)?)/g;

export function scaleLine(line: string, factor: number): string {
  return toHalf(line).replace(NUMBER_RE, (all, num: string, suffix: string) =>
    suffix.trim() ? all : `${formatAmount(Number(num) * factor)}${suffix}`);
}

// 倍率に使える最初の数字（割合・温度・時間は除く）。無ければ null
export function firstAmount(line: string): number | null {
  for (const m of toHalf(line).matchAll(NUMBER_RE)) if (!m[2].trim()) return Number(m[1]);
  return null;
}

export function scaleRecipe(d: RecipeData, factor: number): RecipeData {
  if (!Number.isFinite(factor) || factor <= 0) return d;
  return { ...d, ingredients: (d.ingredients ?? '').split('\n').map((l) => (l.trim() ? scaleLine(l, factor) : l)).join('\n') };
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

// 「米麹 500g」→「米麹」（最初の空白か数字の前まで）
export const ingredientName = (line: string) => stripBullet(line.trim()).split(/[\s\d０-９]/)[0];

export function rememberIngredientNames(d: RecipeData): void {
  const names = lines(d.ingredients).map(ingredientName).filter(Boolean);
  if (names.length === 0) return;
  const merged = [...new Set([...names, ...loadIngredientNames()])].slice(0, 200);
  try { localStorage.setItem(NAMES_KEY, JSON.stringify(merged)); } catch { /* 容量不足などは無視 */ }
}
