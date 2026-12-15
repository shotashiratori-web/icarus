// 同じ加工品をまとめる（表示だけ。データは変えない）。作業名から数字・％・分量・回数・かっこ書きを除いた名前で組にする。
// 例: 「グーズベリー塩2％」「グーズベリー塩3％」→「グーズベリー塩」。icarus_work_log_recipe_field_design.md v5
export function productKey(title: string): string {
  const t = (title ?? '').normalize('NFKC');
  const key = t
    .replace(/[(\[［【「].*?[)\]］】」]/g, '')
    .replace(/(no\.?|#|第)?\s*\d+(\.\d+)?\s*(%|g|kg|ml|l|cc|回目|回|号|本|個|日目|日|か月|ヶ月|月|年|度)?/gi, '')
    .replace(/[\s・_\-–—~〜/,、。]+/g, ' ')
    .trim()
    .toLowerCase();
  return key || t.trim().toLowerCase();
}

export interface ProductGroup<T> { key: string; items: T[] }

// 並び順は元の順（最初に出てきた位置）を保つ
export function groupByProduct<T extends { title: string }>(items: T[]): ProductGroup<T>[] {
  const map = new Map<string, ProductGroup<T>>();
  const out: ProductGroup<T>[] = [];
  for (const x of items) {
    const key = productKey(x.title);
    let g = map.get(key);
    if (!g) { g = { key, items: [] }; map.set(key, g); out.push(g); }
    g.items.push(x);
  }
  return out;
}
