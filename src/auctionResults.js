// 落札状況確認（発送の画面。2026-12-02）。ヤフオクは、終わったオークションの落札状況をAPIで取得する（ボタンで取得）。それ以外の出品先は、手で「売れた」にする。
// 落札されたものは「売れた」（発送待ちへ）。落札されなかったものは「落札なし」（再出品できる）。
// 方針の変更: 2026-12-02 の初めは「出品状況はAPIで管理しない」だったが、同じ日に「ヤフオクの落札状況はAPIで取り込む」に変えた（設計者）。
import { markSold, markUnsold, isScheduled, siteOf } from './listingBoard.js';

const mine = (rows) => new Set(rows.map((r) => r.unit.code));
const ended = (l, today) => Boolean(l.endsOn) && l.endsOn < today; // 日曜の夜に終わるので、終了日の翌日から。ヤフオク・ラクマ・メルカリとも、オークション（2026-12-02）

// 落札状況を確かめる出品: 公開中（公開待ちは除く）。終わったオークションを先に。業者が販売管理・発送まで行う出品先（アプレ・スターバイヤーズ）は除く（出品状況で記録する）。終わったヤフオクのオークションを先に、公開の早い順
export function toConfirm(board, rows, today) {
  const m = mine(rows);
  return board.listings.filter((l) => l.status === 'active' && m.has(l.code) && !isScheduled(l, today) && !siteOf(l.site)?.vendorShips)
    .sort((a, b) => Number(ended(b, today)) - Number(ended(a, today)) || (a.startsOn ?? '').localeCompare(b.startsOn ?? '') || a.listedAt - b.listedAt || a.id.localeCompare(b.id, 'en', { numeric: true }));
}
// 落札状況をAPIで取得する対象: 終わったヤフオクのオークション（APIで取り込むのはヤフオクだけ）
export const endedAuctions = (board, rows, today) => toConfirm(board, rows, today).filter((l) => l.site === 'yahoo' && ended(l, today));

// ヤフオクの落札状況のAPIの代わり（モック）。出品番号から決まる結果（3件に2件は落札）。実際は、オークションIDごとに落札額・落札者が返る
export function mockYahooResults(listings) {
  return listings.map((l) => {
    const h = [...String(l.listingNo ?? l.id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1000003, 7);
    const soldAt = l.endsOn ? new Date(`${l.endsOn}T22:00:00`).getTime() : undefined; // 落札日時（オークションの終了。日曜の夜）
    return h % 3 === 0 ? { id: l.id, sold: false } : { id: l.id, sold: true, price: Math.round((l.price * (90 + (h % 40))) / 100 / 100) * 100, winner: `yahoo_${(h % 99991).toString(36)}`, soldAt, payment: PAYMENT_METHODS[h % PAYMENT_METHODS.length].key };
  });
}

// 取得した結果を、出品の記録に反映する。出品中のものだけ変える（取得済みは変えない）
export function applyAuctionResults(board, results, { at = Date.now(), by = '' } = {}) {
  let b = board;
  let sold = 0;
  let unsold = 0;
  results.forEach((r) => {
    const l = b.listings.find((x) => x.id === r.id);
    if (l?.status !== 'active') return;
    if (r.sold) {
      const m = markSold(b, r.id, { at: r.soldAt ?? at, by, price: r.price, buyer: r.winner, payment: r.payment, via: 'api' });
      if (m.ok) { b = m.board; sold += 1; }
    } else {
      b = markUnsold(b, r.id, { at, by });
      unsold += 1;
    }
  });
  return { board: b, sold, unsold };
}

// 手で、落札済み・販売済みにする。**落札額（売れた金額）・落札日時（売れた日時）・支払い方法の入力が必要**（2026-12-02）。未来の日時は不可。
// reason: noPrice／noDate／futureDate／noPayment／markSold の理由
export function recordSold(board, id, { price, soldAt, payment = '', by = '', now = Date.now() } = {}) {
  if (!(Number(price) > 0)) return { ok: false, board, reason: 'noPrice' };
  if (!Number.isFinite(soldAt)) return { ok: false, board, reason: 'noDate' };
  if (soldAt > now) return { ok: false, board, reason: 'futureDate' };
  const vendor = siteOf(board.listings.find((x) => x.id === id)?.site)?.vendorShips; // 業者（アプレ・スターバイヤーズ）で売れたものは、業者が代金を受け取るので、支払い方法は聞かない
  if (!vendor && !paymentOf(payment)) return { ok: false, board, reason: 'noPayment' };
  const r = markSold(board, id, { at: soldAt, by, price: Number(price), payment, via: 'manual' });
  return r.ok ? r : { ...r, reason: 'notOpen' };
}
export const SOLD_REASONS = { noPrice: '落札額（売れた金額）を入れてください', noDate: '落札日時（売れた日時）を入れてください', futureDate: '落札日時が、未来になっています', noPayment: '支払い方法を選んでください', notOpen: '出品中ではありません' };

// 落札者の支払い方法（2026-12-02）。選択肢は仮（出品先ごとに違う。要確認）
export const PAYMENT_METHODS = [
  { key: 'bank', label: '銀行振込' }, { key: 'card', label: 'クレジットカード' }, { key: 'conveni', label: 'コンビニ払い' },
  { key: 'qr', label: 'QR・電子マネー' }, { key: 'carrier', label: 'キャリア決済' }, { key: 'other', label: 'その他' },
];
export const paymentOf = (key) => PAYMENT_METHODS.find((p) => p.key === key) ?? null;

// 落札状況確認の一覧（2026-12-02）: 公開中（未落札）に加え、**落札済み・落札なしも、状態を変えて残す**（落札・終了から1週間）。
// onlyOpen: 未落札（出品中）だけ。並び: 終わった未落札 → 未落札 → 落札済み・落札なし（新しい順）
export function confirmRows(board, rows, today, now = Date.now(), { onlyOpen = false } = {}) {
  const open = toConfirm(board, rows, today);
  if (onlyOpen) return open;
  const m = mine(rows);
  const closed = board.listings.filter((l) => ['sold', 'unsold'].includes(l.status) && m.has(l.code) && !siteOf(l.site)?.vendorShips && now - (l.soldAt ?? l.closedAt ?? 0) <= 7 * 86400000)
    .sort((a, b) => (b.soldAt ?? b.closedAt) - (a.soldAt ?? a.closedAt));
  return [...open, ...closed];
}

// 出品先で絞り込む（空ならすべて）
export const bySite = (list, site) => (site ? list.filter((l) => l.site === site) : list);
// 終わったのに、まだ落札状況を確かめていない出品（メニューの件数）
export const endedOpen = (board, rows, today) => toConfirm(board, rows, today).filter((l) => ended(l, today));
