// 作業ログの「レシピ」欄。送る時に「内容」の後ろへ【レシピ】見出しでつなげる
// （Sheets の列・GAS・D1 は変えない。icarus_work_log_recipe_field_design.md）
export const RECIPE_HEADING = '【レシピ】';

export function composeWorkContent(content: string, recipe?: string): string {
  const c = (content ?? '').trim();
  const r = (recipe ?? '').trim();
  if (!r) return c;
  return c ? `${c}\n\n${RECIPE_HEADING}\n${r}` : `${RECIPE_HEADING}\n${r}`;
}
