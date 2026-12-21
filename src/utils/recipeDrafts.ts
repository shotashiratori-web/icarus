// 昔の作業ログ（【レシピ】が無い頃の記録）から、レシピの下書きをその場で組み立てる（2026-12-21）。
// 中身はコードに持たない（公開される JS に記録の文章や人名を載せない）。ログインして読んだ記録から作るだけ。
// 短い名詞の行（「醤油」「グラニュー糖少し」）→ 材料、それ以外の文 → メモ、写真の説明 → メモ。
// 手順は分けられないのでメモに入れ、ユーザーが直す。icarus_work_log_recipe_field_design.md v8
import type { WorkEntry } from '../types/workLog';
import type { RecipeData } from './recipeContent';

// 材料らしい行: かっこ書きを除いて 14 字以内、句点・読点・「が」「は」を含まず、4 字以上なら動詞・形容詞で終わらない
function looksLikeIngredient(line: string): boolean {
  const core = line.replace(/[（(].*?[）)]/g, '').replace(/もしくは|または/g, 'か');
  if (core.length > 14 || /[。．!！?？、,がは]/.test(core)) return false;
  return core.length < 4 || !/[るすたいうくむぐぶつだ]$/.test(core);
}

export function draftFromEntries(entries: WorkEntry[]): RecipeData | null {
  const sorted = [...entries].sort((a, b) => (a.datetime < b.datetime ? -1 : a.datetime > b.datetime ? 1 : a.sheetRow - b.sheetRow));
  const ing: string[] = [];
  const memo: string[] = [];
  for (const e of sorted) {
    if (/^(製造日|開封|保存|場所)：/m.test(e.content ?? '')) continue; // 在庫登録の記録は丸ごと使わない（メモ欄も作り手などで、レシピではない）
    const ls = (e.content ?? '').replace(/\r/g, '').split('\n').map((x) => x.trim()).filter(Boolean);
    for (const raw of ls) {
      const l = raw.replace(/^メモ：\s*/, '');
      if (!l || l.startsWith('【')) continue;
      if (looksLikeIngredient(l)) ing.push(l); else memo.push(l);
    }
    const cap = (e.caption ?? '').trim();
    if (cap) memo.push(`（写真）${cap}`);
  }
  // 材料が 2 つ以上か、文が書いてある時だけ下書きにする（在庫登録だけの作業や写真だけの作業は入れない）
  const hasText = ing.length >= 2 || memo.some((m) => !m.startsWith('（写真）'));
  if (!hasText) return null;
  return { genre: '', ingredients: ing.join('\n'), steps: '', memo: memo.join('\n') };
}
