// 棚卸しモード（icarus_work_log_inventory_mode_design.md）。1 品の作業ログの「内容」を作る。
// 空の項目の行は出さない。作業ログの検索（タイトル・内容）で「冷蔵庫A」「未開封」などで探せる
export type StorageClass = '冷蔵' | '冷凍' | '常温';
export type OpenState = '' | '未開封' | '開封済み';

export interface InventoryCommon {
  type: string;
  storageClass: StorageClass | '';
  location: string;
  datetime: string;
}

export interface InventoryItemFields {
  name: string;
  quantity: string;
  producedOn: string;
  openState: OpenState;
  memo: string;
}

// 作業ログの「内容」は必須。保存区分・場所・各項目がどれも空の時（品名だけで登録した時）はこの文を入れる
export const INVENTORY_CONTENT_FALLBACK = '棚卸しで登録';

export function buildInventoryContent(common: InventoryCommon, item: InventoryItemFields): string {
  const lines: [string, string][] = [
    ['保存', common.storageClass],
    ['場所', common.location],
    ['量', item.quantity],
    ['製造日', item.producedOn],
    ['開封', item.openState],
    ['メモ', item.memo],
  ];
  const content = lines
    .map(([label, value]) => [label, value.trim()] as const)
    .filter(([, value]) => value !== '')
    .map(([label, value]) => `${label}：${value}`)
    .join('\n');
  return content || INVENTORY_CONTENT_FALLBACK;
}

// 製造日をボタンで選ぶ（年 → 月。月は任意）。値は「2025/10」「2025」「2022以前」の文字のまま内容に入る
export const PRODUCED_ON_YEAR_COUNT = 4;

export function producedOnYears(now: Date = new Date()): number[] {
  const y = now.getFullYear();
  return Array.from({ length: PRODUCED_ON_YEAR_COUNT }, (_, i) => y - i);
}

export function producedOnBeforeLabel(now: Date = new Date()): string {
  return `${now.getFullYear() - PRODUCED_ON_YEAR_COUNT}以前`;
}

export function parseProducedOn(value: string): { year: number | null; month: number | null; before: boolean } {
  const v = value.trim();
  if (/^\d{4}以前$/.test(v)) return { year: null, month: null, before: true };
  const m = v.match(/^(\d{4})(?:\/(\d{1,2}))?$/);
  if (!m) return { year: null, month: null, before: false };
  return { year: Number(m[1]), month: m[2] ? Number(m[2]) : null, before: false };
}

export function formatProducedOn(year: number, month: number | null): string {
  return month ? `${year}/${month}` : String(year);
}
