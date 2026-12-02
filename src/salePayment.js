// 入金管理（経理部。2026-12-03）: 落札済み（売れた）の商品の、購入者からの入金を、1件ずつ確かめて「入金済み」にする。
// 対象は、出品の記録（listingBoard.js）のうち、状態が「売れた」（sold）のもの。キャンセル連絡待ち・キャンセル済み（後から売れた）は、入金がないので対象外。
// 入金の記録は、出品の記録とは別に持つ（SALE_PAY_KEY）。{ [出品の記録のID]: { at: 入金を確かめた日時, by: 確かめた人, amount: 入金額 } }
import { siteOf } from './listingBoard.js';
import { paymentOf } from './auctionResults.js';

export const SALE_PAY_KEY = 'rq-mock-sale-payments';
export const LATE_DAYS = 7; // 落札から、この日数を過ぎても未入金なら、要確認（仮）

export const loadSalePayments = () => {
  try {
    const v = JSON.parse(localStorage.getItem(SALE_PAY_KEY));
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
};
export const saveSalePayments = (p) => {
  try {
    localStorage.setItem(SALE_PAY_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
};

// 一覧の行（落札の新しい順）。units: 商品（シールNo.→商品名を引く）
export function receiptRows(board, units, payments, now = Date.now()) {
  const byCode = new Map(units.map((u) => [u.code, u]));
  return (board?.listings ?? []).filter((l) => l.status === 'sold').map((l) => {
    const paid = payments?.[l.id] ?? null;
    const days = l.soldAt ? Math.max(0, Math.floor((now - l.soldAt) / 86400000)) : null;
    return {
      id: l.id, code: l.code, name: byCode.get(l.code)?.name ?? '', site: siteOf(l.site)?.label ?? l.site, listingNo: l.listingNo ?? '',
      soldAt: l.soldAt ?? null, price: l.soldPrice ?? 0, payment: paymentOf(l.payment)?.label ?? '', buyer: l.buyer ?? '', paid, days,
      late: !paid && days !== null && days >= LATE_DAYS,
    };
  }).sort((a, b) => (b.soldAt ?? 0) - (a.soldAt ?? 0));
}

// 入金日（'YYYY-MM-DD'。入金を確かめた日）
export const paidOn = (r) => {
  if (!r.paid) return '';
  const d = new Date(r.paid.at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// 絞り込み。filter: unpaid（未入金）／paid（入金済み）／all。site: 入金元（出品先）の表示名（空ならすべて）。
// from・to: 入金日の範囲（'YYYY-MM-DD'。片方だけでもよい）。入金日で絞り込むと、未入金のものは出ない（2026-12-03）
export const filterReceipts = (rows, { filter = 'unpaid', site = '', from = '', to = '' } = {}) =>
  rows.filter((r) => (filter === 'all' || (filter === 'paid') === Boolean(r.paid)) && (!site || r.site === site)
    && (!from && !to || (r.paid && (!from || paidOn(r) >= from) && (!to || paidOn(r) <= to))));

export const receiptCounts = (rows) => {
  const unpaid = rows.filter((r) => !r.paid);
  return { unpaid: unpaid.length, late: unpaid.filter((r) => r.late).length, paid: rows.length - unpaid.length, all: rows.length, unpaidAmount: unpaid.reduce((n, r) => n + r.price, 0) };
};

// 入金済みにする（未入金のものだけ）。取り消すと、未入金に戻る
export const markReceived = (payments, row, { at = Date.now(), by = '' } = {}) => (payments[row.id] ? payments : { ...payments, [row.id]: { at, by, amount: row.price } });
export const undoReceived = (payments, id) => {
  const { [id]: _, ...rest } = payments;
  return rest;
};

// 見本: 初めて開いたとき、落札から3日より前のものは、入金済みにしておく（直近は未入金。1件は、落札から日が経っても未入金のまま）
export function demoPayments(board, now = Date.now(), by = '経理部') {
  const sold = (board?.listings ?? []).filter((l) => l.status === 'sold' && l.soldAt).sort((a, b) => a.soldAt - b.soldAt);
  return sold.reduce((p, l, i) => (now - l.soldAt > 3 * 86400000 && i !== 0 ? { ...p, [l.id]: { at: l.soldAt + 2 * 86400000, by, amount: l.soldPrice ?? 0 } } : p), {});
}
