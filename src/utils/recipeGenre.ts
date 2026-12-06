// レシピのジャンル（決めた一覧から選ぶ）。作業名の言葉で自動で決め、違えばレシピ入力の時に選び直す。
// 選んだジャンルはレシピの文章に「ジャンル：○○」として入る（保存先は増やさない）。
// icarus_work_log_recipe_field_design.md v4

export const GENRE_LINE_PREFIX = 'ジャンル：';

// 上から順に判定する（例: 「燻製ビーツピクルス」はピクルス、「塩麹」は麹）。
// 名前はほかの名前の頭と重ならないようにする（検索「ジャンル：○○」で取り違えないため）
export const RECIPE_GENRES: { name: string; words: string[] }[] = [
  { name: '酒・飲み物', words: ['薬草酒', 'ブランデー', 'コンブチャ', 'リキュール', '果実酒', '澱', '紹興酒'] },
  { name: 'ピクルス・酢漬け', words: ['ピクルス', '酢漬', '甘酢', 'ビネガー漬', 'ガリ', 'がり', 'しば漬', '福神漬'] },
  { name: 'ジャム・シロップ・甘味', words: ['ジャム', 'シロップ', 'ハチミツ', 'はちみつ', '蜂蜜', 'コンポート', 'キャラメル', 'メイプル', 'パンナコッタ'] },
  { name: '麹・味噌・醤油', words: ['麹', '味噌', '醤油', '魚醤', 'しょっつる'] },
  { name: '乾物・燻製', words: ['干し', '乾燥', 'ドライ', '燻製'] },
  { name: '肉・魚介', words: ['アンチョビ', 'ベーコン', 'ラルド', 'ラード', '佃煮', '飯寿司', '鮭', '鱈', '海老', 'ナマコ', 'ウニ', 'カニ', 'ガニ', '蟹', '貝'] },
  { name: 'オイル・ソース', words: ['オイル', 'ソース', 'タバスコ', 'ケチャップ', 'マヨ', '醬', 'サルサ', '酒粕', 'ラー油'] },
  { name: '塩漬け・発酵', words: ['塩', 'ザワークラウト', '発酵', 'メンマ', '梅しそ'] },
  { name: '酢・ビネガー', words: ['ビネガー', '酢'] },
];
export const OTHER_GENRE = '料理・その他';
export const GENRE_NAMES = [...RECIPE_GENRES.map((g) => g.name), OTHER_GENRE];

export function autoGenre(title: string): string {
  const t = (title ?? '').normalize('NFKC');
  for (const g of RECIPE_GENRES) if (g.words.some((w) => t.includes(w.normalize('NFKC')))) return g.name;
  if (/\d\s*%/.test(t)) return '塩漬け・発酵'; // 「人参2％」など塩分濃度だけの名前
  return OTHER_GENRE;
}

export const isGenre = (name: string) => GENRE_NAMES.includes(name);
