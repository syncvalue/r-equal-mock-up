// 発送（たたき）: 売れた商品を、購入者へ発送する。週のサイクルでは、日曜にオークションが終わり、月曜に発送する（src/salesCycle.js）。
// 出品する人と、発送する人は別（2026-12-02 設計者から）。そのため、画面も分ける（warehouse/shipTab.js）。
// 発送の流れ（2026-12-02 設計者から）:
//   ① 売れたかの確認（ヤフオクはAPIで落札を取り込む。src/auctionResults.js）② 楽天などは管理画面で見て、販売済みにする
//   ③ 1つずつ梱包する（配送業者・追跡番号）→ 発送待ち ④ 集荷（ヤマトなどが来る）に渡して、発送済み ⑤ 出品先の管理画面で、落札者に発送連絡
// 段階（shipStageOf）: pack 梱包待ち → pickup 発送待ち（集荷待ち）→ notify 発送連絡待ち → done 完了。二重に売れた（キャンセル連絡）ものは、発送しない。
// 操作はすべて新しい board を返す。
import { listingsOf, norm, rowByCode } from './listingBoard.js';

export const SHIP_STAGES = { pack: '梱包待ち', pickup: '発送待ち', notify: '発送連絡待ち', done: '完了' };
export function shipStageOf(l) {
  if (l.status !== 'sold') return null;
  if (l.shippedAt) return l.notifiedAt || !l.packedAt ? 'done' : 'notify'; // 梱包の記録がない古い発送（見本）は、完了として扱う
  return l.packedAt ? 'pickup' : 'pack';
}

// 出品先で絞り込む（空ならすべて）
export const bySite = (list, site) => (site ? list.filter((l) => l.site === site) : list);

const mine = (rows) => new Set(rows.map((r) => r.unit.code));
const ofStage = (board, rows, stage) => { const m = mine(rows); return board.listings.filter((l) => m.has(l.code) && shipStageOf(l) === stage); };
export const awaitingPack = (board, rows) => ofStage(board, rows, 'pack').sort((a, b) => a.soldAt - b.soldAt || a.code.localeCompare(b.code));
export const awaitingPickup = (board, rows) => ofStage(board, rows, 'pickup').sort((a, b) => a.packedAt - b.packedAt || a.code.localeCompare(b.code));
export const awaitingNotify = (board, rows) => ofStage(board, rows, 'notify').sort((a, b) => a.shippedAt - b.shippedAt || a.code.localeCompare(b.code));
// まだ発送していない（梱包待ち・発送待ち）。メニューの件数
export const awaitingShip = (board, rows) => [...awaitingPack(board, rows), ...awaitingPickup(board, rows)];
export const recentShipped = (board, rows, n = 20) => { const m = mine(rows); return board.listings.filter((l) => l.status === 'sold' && l.shippedAt && m.has(l.code)).sort((a, b) => b.shippedAt - a.shippedAt || a.code.localeCompare(b.code)).slice(0, n); };
export const stageCounts = (board, rows) => ({ pack: awaitingPack(board, rows).length, pickup: awaitingPickup(board, rows).length, notify: awaitingNotify(board, rows).length });

const patch = (board, ids, p) => ({ ...board, listings: board.listings.map((x) => (ids.includes(x.id) ? { ...x, ...p } : x)) });

// ③ 梱包した（発送待ちへ）。配送業者は必須。追跡番号・購入者は任意（購入者を入れなければ、落札者を残す）。reason: notSold／alreadyPacked／noCarrier
export function packListing(board, id, { carrier = '', tracking = '', buyer = '', at = Date.now(), by = '' } = {}) {
  const l = board.listings.find((x) => x.id === id);
  const stage = l && shipStageOf(l);
  if (!stage) return { ok: false, board, reason: 'notSold' };
  if (stage !== 'pack') return { ok: false, board, reason: 'alreadyPacked' };
  if (!carrier) return { ok: false, board, reason: 'noCarrier' };
  return { ok: true, board: patch(board, [id], { packedAt: at, packedBy: by, carrier, tracking: String(tracking).trim(), buyer: String(buyer).trim() || l.buyer || '' }) };
}

// ③ 集荷: 配送業者ごとに、発送待ちのものを、まとめて集荷に渡す（発送済み）
export function pickupGroups(board, rows) {
  const list = awaitingPickup(board, rows);
  return [...new Set(list.map((l) => l.carrier))].map((carrier) => ({ carrier, listings: list.filter((l) => l.carrier === carrier) }));
}
export function pickup(board, rows, carrier, { at = Date.now(), by = '' } = {}) {
  const ids = awaitingPickup(board, rows).filter((l) => l.carrier === carrier).map((l) => l.id);
  return { board: ids.length ? patch(board, ids, { shippedAt: at, shippedBy: by }) : board, count: ids.length };
}

// ④ 発送連絡: 出品先の管理画面で、落札者に発送の連絡をした。reason: notShipped
export function notifyListing(board, id, { at = Date.now(), by = '' } = {}) {
  const l = board.listings.find((x) => x.id === id);
  if (!l || shipStageOf(l) !== 'notify') return { ok: false, board, reason: 'notShipped' };
  return { ok: true, board: patch(board, [id], { notifiedAt: at, notifiedBy: by }) };
}

// QRで読み取った商品の、梱包待ちの記録。reason: empty／unknown／notSold／alreadyPacked／alreadyShipped
export function findForPack(board, rows, raw) {
  const code = norm(raw);
  if (!code) return { ok: false, reason: 'empty' };
  const row = rowByCode(rows, code);
  if (!row) return { ok: false, code, reason: 'unknown' };
  const sold = listingsOf(board, row.unit.code).filter((l) => l.status === 'sold');
  if (!sold.length) return { ok: false, code, reason: 'notSold' };
  const wait = sold.find((l) => shipStageOf(l) === 'pack');
  if (wait) return { ok: true, code: row.unit.code, unit: row.unit, listing: wait };
  return { ok: false, code, reason: sold.some((l) => shipStageOf(l) === 'pickup') ? 'alreadyPacked' : 'alreadyShipped' };
}

export const SHIP_REASONS = {
  empty: 'シールNo.を読み取ってください', unknown: '見つからない商品です', notSold: 'まだ売れていない商品です（① 売れたかの確認で、落札済み・販売済みにしてください）',
  alreadyPacked: 'すでに梱包済みです（③ 集荷を待っています）', alreadyShipped: 'すでに発送済みです', noCarrier: '配送業者を選んでください', notShipped: 'まだ発送していません',
};
