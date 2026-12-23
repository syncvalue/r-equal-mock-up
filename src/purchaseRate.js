// 買取金額の目安（想定販売価格の3掛け）と、掛け率。
// 流れ: 鑑定士が商品・状態・写真・付属品・備考を登録 → 査定部が想定販売価格を入れる → 鑑定士には、想定販売価格と、
// その3掛けの「買取金額案」が出る → お客様との交渉で、鑑定士が買取金額を決める（決めた額が、想定販売価格の何掛けかを出す）。

export const PURCHASE_RATE = 0.3; // 買取金額案＝想定販売価格 × 0.3（3掛け）

// 買取金額案（数量分の合計）。1,000円以上は100円単位で切り捨て。想定販売価格がなければ 0
export function suggestedPrice(expectedPrice, rate = PURCHASE_RATE) {
  if (!(expectedPrice > 0)) return 0;
  const v = expectedPrice * rate;
  return v >= 1000 ? Math.floor(v / 100) * 100 : Math.floor(v);
}

// 買取金額が、想定販売価格の何掛けか（10分率。小数1桁）。どちらかがなければ null
export function rateOf(price, expectedPrice) {
  if (!(price > 0) || !(expectedPrice > 0)) return null;
  return Math.round((price / expectedPrice) * 100) / 10;
}

// 掛け率の表示（例: 「3.2掛け」）。目安（3掛け）より高いか・低いかも返す
export function rateLabel(price, expectedPrice, rate = PURCHASE_RATE) {
  const r = rateOf(price, expectedPrice);
  if (r == null) return null;
  const base = Math.round(rate * 100) / 10;
  return { rate: r, text: `${r.toFixed(1)}掛け`, level: r > base ? 'high' : r < base ? 'low' : 'even' };
}

// ---- 付属品・備考（できるだけ選択式。キーボード入力を避ける） ------------------------------------
// 付属品は「なし」か、ある付属品を選ぶ（複数）。どちらかを選ぶまで、明細として整わない
export const ACCESSORY_NONE = 'なし';
const COMMON_ACC = ['箱', '保存袋', '取扱説明書', '保証書'];
export const ACCESSORIES = {
  ブランドバッグ: ['箱', '保存袋', 'ギャランティカード', 'レシート', 'ショルダーストラップ', '鍵・カデナ', 'ショップ袋'],
  腕時計: ['箱', '保証書', '取扱説明書', '余りコマ', '替えベルト', 'タグ', 'レシート'],
  'ジュエリー・貴金属': ['箱', '保証書', '鑑定書・鑑別書', 'ケース', '保存袋', 'レシート'],
  'カメラ・家電': ['箱', '取扱説明書', '保証書', '充電器・ケーブル', 'バッテリー', 'リモコン', 'レンズキャップ'],
  'ゲーム・ホビー': ['箱', '取扱説明書', 'コントローラー', 'ケーブル類', 'ソフト', '特典・付録'],
};
export const accessoryOptions = (category) => ACCESSORIES[category] ?? COMMON_ACC;

// 備考（状態の補足）。カテゴリをまたいで使う定型
export const REMARKS = ['目立つ傷あり', '小傷あり', '汚れ・シミあり', '色あせ・変色', '角スレ', '臭いあり', '破損・欠けあり', '動作未確認', '動作不良', '電池切れ', '刻印・名入れあり', 'サイズ直しあり', '未使用・未開封', '並行輸入品', '真贋要確認'];

// 付属品の有無を選んだか（「なし」か、1つ以上）
export const accessoryChosen = (item) => (item.accessories?.length ?? 0) > 0;

// 選択の切り替え。「なし」を選ぶと他を外し、他を選ぶと「なし」を外す
export function toggleAccessory(list, value) {
  const cur = list ?? [];
  if (cur.includes(value)) return cur.filter((x) => x !== value);
  if (value === ACCESSORY_NONE) return [ACCESSORY_NONE];
  return [...cur.filter((x) => x !== ACCESSORY_NONE), value];
}
export const toggleRemark = (list, value) => ((list ?? []).includes(value) ? list.filter((x) => x !== value) : [...(list ?? []), value]);

// 表示用（付属品・備考の1行）
export const accessoryText = (item) => (accessoryChosen(item) ? item.accessories.join('・') : '未選択');
export const remarkText = (item) => [...(item.remarks ?? []), ...(item.remarkNote?.trim() ? [item.remarkNote.trim()] : [])].join('・');

// ---- 不成約（査定したが、契約に至らなかった） -----------------------------------------------------
// 業績では「不成約」（dashboard.js の lost）として数える
export const NODEAL_OUTCOME_KEY = 'lost';
export const NODEAL_OUTCOME = { key: NODEAL_OUTCOME_KEY, icon: '', label: '不成約', hint: '査定したが、契約に至らなかった' };
export const NODEAL_REASONS = ['金額が合わない', '家族と相談したい', '他社と比較したい', '思い入れがあり手放せない', '今は売る時期ではない', 'その他'];
export const nodealReady = (d) => Boolean(d?.reason);
