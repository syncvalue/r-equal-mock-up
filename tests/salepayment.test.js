import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const P = await import('../src/salePayment.js');
const L = await import('../src/listingBoard.js');

const NOW = new Date(2026, 11, 3, 12, 0).getTime(); // 2026-12-03
const daysAgo = (n) => NOW - n * 86400000;
const listing = (id, code, over = {}) => ({ id, code, site: 'yahoo', status: 'sold', listingNo: `x${id}`, soldAt: daysAgo(1), soldPrice: 10000, payment: 'bank', buyer: `buyer${id}`, ...over });
const units = [{ code: 'A', name: 'バッグA' }, { code: 'B', name: '時計B' }, { code: 'C', name: '財布C' }, { code: 'D', name: '指輪D' }, { code: 'E', name: 'E' }];
const board = {
  listings: [
    listing('L1', 'A', { soldAt: daysAgo(2), soldPrice: 30000 }),
    listing('L2', 'B', { site: 'mercari', soldAt: daysAgo(8), soldPrice: 50000, payment: 'card' }),
    listing('L3', 'C', { status: 'cancel' }), // キャンセル連絡待ち: 対象外
    listing('L4', 'C', { status: 'cancelled' }), // キャンセル済み: 対象外
    listing('L5', 'D', { status: 'active', soldAt: undefined }), // 出品中: 対象外
    listing('L6', 'E', { site: 'rakuma', soldAt: daysAgo(7), soldPrice: 20000 }),
  ],
};

test('入金管理の一覧: 売れた（落札済み）の出品だけ。キャンセル連絡待ち・キャンセル済み・出品中は出ない。落札の新しい順', () => {
  const rows = P.receiptRows(board, units, {}, NOW);
  assert.deepEqual(rows.map((r) => r.id), ['L1', 'L6', 'L2']);
  const r = rows[0];
  assert.deepEqual([r.code, r.name, r.site, r.listingNo, r.price, r.payment, r.buyer, r.paid, r.days], ['A', 'バッグA', 'ヤフオク', 'xL1', 30000, '銀行振込', 'buyerL1', null, 2]);
  assert.equal(rows[2].site, 'メルカリ');
  assert.equal(rows[2].payment, 'クレジットカード');
  assert.deepEqual(P.receiptRows(null, units, {}, NOW), []);
});

test('要確認: 落札から7日以上たっても未入金なら late。入金済みなら late にしない。落札日がなければ日数は出さない', () => {
  const rows = P.receiptRows(board, units, {}, NOW);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(P.LATE_DAYS, 7);
  assert.equal(by.L1.late, false);
  assert.equal(by.L6.late, true); // ちょうど7日
  assert.equal(by.L2.late, true);
  const paid = P.receiptRows(board, units, { L2: { at: NOW, by: '木村 真理', amount: 50000 } }, NOW);
  assert.equal(paid.find((r) => r.id === 'L2').late, false);
  const noDate = P.receiptRows({ listings: [listing('L9', 'A', { soldAt: undefined })] }, units, {}, NOW)[0];
  assert.deepEqual([noDate.days, noDate.late, noDate.soldAt], [null, false, null]);
});

test('入金済みにする: 入金額は落札価格。確かめた日時・人を記録。入金済みのものは変えない。取り消すと未入金に戻る', () => {
  const rows = P.receiptRows(board, units, {}, NOW);
  const p1 = P.markReceived({}, rows[0], { at: NOW, by: '木村 真理' });
  assert.deepEqual(p1, { L1: { at: NOW, by: '木村 真理', amount: 30000 } });
  assert.equal(P.markReceived(p1, rows[0], { at: NOW + 1, by: '別の人' }), p1); // 二重に記録しない
  const p2 = P.markReceived(p1, rows[1], { at: NOW });
  assert.deepEqual(Object.keys(p2), ['L1', 'L6']);
  assert.deepEqual(P.undoReceived(p2, 'L1'), { L6: p2.L6 });
  assert.deepEqual(p2.L1.amount, 30000); // 元の記録は変えない
  assert.deepEqual(P.undoReceived(p2, 'nope'), p2);
});

test('件数と合計: 未入金・要確認・入金済み・すべて、未入金の金額の合計', () => {
  const pays = { L1: { at: NOW, by: 'x', amount: 30000 } };
  const rows = P.receiptRows(board, units, pays, NOW);
  assert.deepEqual(P.receiptCounts(rows), { unpaid: 2, late: 2, paid: 1, all: 3, unpaidAmount: 70000 });
  assert.deepEqual(P.receiptCounts([]), { unpaid: 0, late: 0, paid: 0, all: 0, unpaidAmount: 0 });
});

test('絞り込み: 未入金（既定）・入金済み・すべて。入金元（出品先の表示名）。入金日の範囲（片方だけでもよい。指定すると未入金は出ない）', () => {
  const pays = { L1: { at: new Date(2026, 11, 1, 9).getTime(), by: 'x', amount: 30000 }, L2: { at: new Date(2026, 10, 28, 9).getTime(), by: 'x', amount: 50000 } };
  const rows = P.receiptRows(board, units, pays, NOW);
  const ids = (opt) => P.filterReceipts(rows, opt).map((r) => r.id);
  assert.deepEqual(ids(), ['L6']);
  assert.deepEqual(ids({ filter: 'paid' }), ['L1', 'L2']);
  assert.deepEqual(ids({ filter: 'all' }), ['L1', 'L6', 'L2']);
  assert.deepEqual(ids({ filter: 'all', site: 'メルカリ' }), ['L2']);
  assert.deepEqual(ids({ filter: 'all', site: 'ラクマ' }), ['L6']);
  assert.deepEqual(ids({ filter: 'all', from: '2026-11-29' }), ['L1']);
  assert.deepEqual(ids({ filter: 'all', to: '2026-11-30' }), ['L2']);
  assert.deepEqual(ids({ filter: 'all', from: '2026-11-28', to: '2026-12-01' }), ['L1', 'L2']); // 両端を含む
  assert.deepEqual(ids({ filter: 'unpaid', from: '2026-11-01' }), []); // 入金日で絞ると、未入金は出ない
  assert.deepEqual(ids({ filter: 'paid', site: 'ヤフオク', from: '2026-12-01', to: '2026-12-01' }), ['L1']);
  assert.equal(P.paidOn(rows.find((r) => r.id === 'L1')), '2026-12-01');
  assert.equal(P.paidOn(rows.find((r) => r.id === 'L6')), '');
});

test('合計: 絞り込んだ行の件数・未入金の金額を出せる（入金元ごと）', () => {
  const rows = P.receiptRows(board, units, {}, NOW);
  assert.equal(P.receiptCounts(P.filterReceipts(rows, { filter: 'all', site: 'ヤフオク' })).unpaidAmount, 30000);
  assert.equal(P.receiptCounts(P.filterReceipts(rows, { filter: 'unpaid' })).unpaidAmount, 100000);
});

test('見本: 落札から3日より前のものは入金済み（落札の2日後に確認）。直近と、いちばん古い1件は未入金のまま', () => {
  const p = P.demoPayments(board, NOW, '経理部');
  assert.deepEqual(Object.keys(p).sort(), ['L6']); // L2 はいちばん古いので未入金、L1 は直近
  assert.deepEqual(p.L6, { at: daysAgo(7) + 2 * 86400000, by: '経理部', amount: 20000 });
  assert.deepEqual(P.demoPayments(null, NOW), {});
});

test('保存: 入金の記録は保存して読み戻せる。壊れたデータは null', () => {
  assert.equal(P.loadSalePayments(), null);
  assert.equal(P.saveSalePayments({ L1: { at: 1, by: 'x', amount: 1 } }), true);
  assert.deepEqual(P.loadSalePayments(), { L1: { at: 1, by: 'x', amount: 1 } });
  localStorage.setItem(P.SALE_PAY_KEY, '{broken');
  assert.equal(P.loadSalePayments(), null);
  localStorage.setItem(P.SALE_PAY_KEY, '5');
  assert.equal(P.loadSalePayments(), null);
});

test('出品の記録と連動: markSold で売れた出品は入金管理に出る。後から売れた（キャンセル連絡待ち）は出ない', () => {
  let b = { ...L.emptyBoard(), listings: [listing('X1', 'A', { status: 'active', soldAt: undefined }), listing('X2', 'A', { site: 'rakuma', status: 'active', soldAt: undefined })] };
  b = L.markSold(b, 'X1', { at: daysAgo(1), price: 12000, payment: 'bank' }).board;
  b = { ...b, listings: b.listings.map((l) => (l.id === 'X2' ? { ...l, status: 'active' } : l)) }; // 取り下げが間に合わなかった
  b = L.markSold(b, 'X2', { at: NOW, price: 11000 }).board;
  assert.deepEqual(b.listings.map((l) => l.status), ['sold', 'cancel']);
  assert.deepEqual(P.receiptRows(b, units, {}, NOW).map((r) => [r.id, r.price]), [['X1', 12000]]);
});
