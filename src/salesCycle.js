// 販売の週のサイクル（2026-12-02 設計者から。現行の運用）:
// 月曜に出品を公開（オークション開始）→ 日曜にオークション終了 → 次の月曜に、売れた商品の出荷。同じ月曜に、次の商品を公開する。
// 出品の登録は、次の月曜の公開に向けて、1週間かけて順に行う（月曜に登録したものは、翌週の月曜の公開）。
import { dateKey } from './workday.js';

const parse = (date) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (date, n) => { const d = parse(date); return dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
// その日を含む週の月曜
export const mondayOf = (date) => addDays(date, -((parse(date).getDay() + 6) % 7));
export const weekLabel = (date) => { const d = parse(date); return `${d.getMonth() + 1}/${d.getDate()}(${'日月火水木金土'[d.getDay()]})`; };

// いま登録する出品の、公開日（次の月曜。今日が月曜なら翌週）・オークションの終了日（その日曜）・出荷日（その次の月曜）
export function cycleFor(now = Date.now()) {
  const publish = addDays(mondayOf(dateKey(new Date(now))), 7);
  const end = addDays(publish, 6);
  return { publish, end, ship: addDays(end, 1) };
}

// その公開日に向けて登録した出品（商品ごとに1つ）
export function scheduledFor(board, publish) {
  const codes = [...new Set(board.listings.filter((l) => l.status === 'active' && l.startsOn === publish).map((l) => l.code))];
  return codes.map((code) => ({ code, listings: board.listings.filter((l) => l.code === code && l.startsOn === publish) }));
}
