// 出荷（たたき）: 売れた商品を、購入者へ発送する。週のサイクルでは、日曜にオークションが終わり、月曜に出荷する（src/salesCycle.js）。
// 出品する人と、出荷する人は別（2026-12-02 設計者から）。そのため、画面も分ける（warehouse/shipTab.js）。
// 発送待ち: 売れた（status: sold）出品の記録で、まだ発送していないもの。二重に売れた（キャンセル連絡）ものは、発送しない。
// 操作はすべて新しい board を返す。
import { listingsOf, norm, rowByCode } from './listingBoard.js';

// 出品先で絞り込む（空ならすべて）
export const bySite = (list, site) => (site ? list.filter((l) => l.site === site) : list);

const mine = (rows) => new Set(rows.map((r) => r.unit.code));
export const awaitingShip = (board, rows) => { const m = mine(rows); return board.listings.filter((l) => l.status === 'sold' && !l.shippedAt && m.has(l.code)).sort((a, b) => a.soldAt - b.soldAt); };
export const recentShipped = (board, rows, n = 20) => { const m = mine(rows); return board.listings.filter((l) => l.status === 'sold' && l.shippedAt && m.has(l.code)).sort((a, b) => b.shippedAt - a.shippedAt).slice(0, n); };

// 発送した。配送業者は必須。追跡番号・購入者は任意。reason: notSold／alreadyShipped／noCarrier
export function shipListing(board, id, { carrier = '', tracking = '', buyer = '', at = Date.now(), by = '' } = {}) {
  const l = board.listings.find((x) => x.id === id);
  if (l?.status !== 'sold') return { ok: false, board, reason: 'notSold' };
  if (l.shippedAt) return { ok: false, board, reason: 'alreadyShipped' };
  if (!carrier) return { ok: false, board, reason: 'noCarrier' };
  const p = { shippedAt: at, shippedBy: by, carrier, tracking: String(tracking).trim(), buyer: String(buyer).trim() || l.buyer || '' }; // 入れなければ、落札者（APIで取得）を残す
  return { ok: true, board: { ...board, listings: board.listings.map((x) => (x.id === id ? { ...x, ...p } : x)) } };
}

// QRで読み取った商品の、発送待ちの記録。reason: empty／unknown／notSold／alreadyShipped
export function findForShip(board, rows, raw) {
  const code = norm(raw);
  if (!code) return { ok: false, reason: 'empty' };
  const row = rowByCode(rows, code);
  if (!row) return { ok: false, code, reason: 'unknown' };
  const sold = listingsOf(board, row.unit.code).filter((l) => l.status === 'sold');
  if (!sold.length) return { ok: false, code, reason: 'notSold' };
  const wait = sold.find((l) => !l.shippedAt);
  return wait ? { ok: true, code: row.unit.code, unit: row.unit, listing: wait } : { ok: false, code, reason: 'alreadyShipped' };
}

export const SHIP_REASONS = { empty: 'シールNo.を読み取ってください', unknown: '見つからない商品です', notSold: 'まだ売れていない商品です（上の「売れたかの確認」で、売れた・落札済みにしてください）', alreadyShipped: 'すでに発送済みです', noCarrier: '配送業者を選んでください' };
