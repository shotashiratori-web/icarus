// 関連する加工品をまとめる（表示だけ。データは変えない）。作業名から数字・％・かっこ書き・作り手を除き、
// 加工の言葉（ピクルス・汁・塩漬け…）と部位の言葉（花・実・シード…）を外して、残った素材の名前で組にする。
// 例: 「コリアンダーシードピクルス」「コリアンダー実ピクルス」→「コリアンダー」、「きのこピクルス汁」→「きのこ」。
// icarus_work_log_recipe_field_design.md v5/v6
const norm = (s: string) => s.normalize('NFKC');

// 同じ加工品（v5）: 数字・％・分量・回数・かっこ書きを除いた名前
export function productKey(title: string): string {
  const t = norm(title ?? '');
  const key = t
    .replace(/[(\[［【「].*?[)\]］】」]/g, '')
    .replace(/\s*(by|作).*$/i, '')
    .replace(/(no\.?|#|第)?\s*\d+(\.\d+)?\s*(%|g|kg|ml|l|cc|回目|回|号|本|個|日目|日|か月|ヶ月|月|年|度)?/gi, '')
    .replace(/[\s・_\-–—~〜/,、。?？!！]+/g, ' ')
    .trim()
    .toLowerCase();
  return key || t.trim().toLowerCase();
}

// 後ろから外す加工の言葉（長いものから）
const PROCESS_SUFFIXES = [
  'ピクルスサルサ', 'ピクルス液', 'ピクルス汁', 'ピクルス', '甘酢漬け', '甘酢漬', '酢漬け', '酢漬', '塩麹漬け', '塩麹漬', '麹漬け',
  '醤油漬け', 'しょうゆ漬け', '味噌漬け', '塩漬け', 'ハチミツ漬け', 'ワインビネガー漬', 'シロップ漬け', 'オイル漬け', 'しば漬け', '漬け汁', '漬け', '漬',
  '発酵シロップ', 'シロップ', 'オイル', 'oil', 'ジャム', 'ペースト', 'ピューレ', 'パウダー', 'キャラメル', 'タバスコ', 'サルサソース', 'ソース',
  '佃煮', 'コンポート', '塩麹', '梅酢', 'コンブチャ', 'のみつ', '焼酎', '薬草酒', 'ブランデー', '塩水', 'ビネガー', '黒酢', '醤油', 'しょうゆ', '味噌', 'みそ', '塩', '酢', '汁', '液',
  '煮込み', '渋皮煮', 'の活用', '活用', '関連', '研究', '制作', 'の何か', '何か', '古',
].sort((a, b) => b.length - a.length);
const PROCESS_PREFIXES = ['塩', '干し', '燻製', '発酵', '乾燥', '細かい', '即席', '昔の', 'old'];
// 後ろから外す部位の言葉
const PART_SUFFIXES = ['の花蕾', '花蕾', 'の花', 'の実', 'シード', 'の種', 'の葉', 'の新芽', '新芽', 'の芽', 'おろし', 'のつぼみ', '花', '実', '葉', '種'];

function stripEnd(s: string, words: string[]): string {
  let cur = s;
  for (let changed = true; changed;) {
    changed = false;
    for (const w of words) {
      if (cur.length > w.length && cur.endsWith(w)) { cur = cur.slice(0, -w.length).replace(/の$/, ''); changed = true; break; }
    }
  }
  return cur;
}

// 素材の名前（見出しに使う。書き方はそのまま）
export function relatedLabel(title: string): string {
  const base = productKey(title).replace(/\s+/g, '');
  let k = stripEnd(base, PROCESS_SUFFIXES);
  for (const p of PROCESS_PREFIXES) if (k.length > p.length && k.startsWith(p)) { k = k.slice(p.length); break; }
  k = stripEnd(k, PART_SUFFIXES);
  k = k.replace(/(?<=[゠-ヿ])根$/, ''); // 「フェンネル根」→ フェンネル（「大根」は外さない）
  return k.length >= 1 ? k : base;
}

// 組の鍵: ひらがな・カタカナ、紫蘇・しそを同じに
export function relatedKey(title: string): string {
  return relatedLabel(title)
    .replace(/紫蘇/g, 'しそ')
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}

export interface ProductGroup<T> { key: string; items: T[] }

// 並び順は元の順（最初に出てきた位置）を保つ
export function groupByProduct<T extends { title: string }>(items: T[], keyOf: (title: string) => string = relatedKey): ProductGroup<T>[] {
  const map = new Map<string, ProductGroup<T>>();
  const out: ProductGroup<T>[] = [];
  for (const x of items) {
    const key = keyOf(x.title);
    let g = map.get(key);
    if (!g) { g = { key, items: [] }; map.set(key, g); out.push(g); }
    g.items.push(x);
  }
  return out;
}
