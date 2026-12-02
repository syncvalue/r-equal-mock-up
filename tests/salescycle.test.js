import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const W = await import('../src/warehouse.js');
const L = await import('../src/listingBoard.js');
const P = await import('../src/listingPrep.js');
const C = await import('../src/salesCycle.js');
const S = await import('../src/listingShip.js');
const { DEFAULT_MASTER: M } = await import('../src/warehouseMaster.js');
const { buildSample } = await import('../src/warehouseSample.js');
const [OSAKA] = M.warehouses;

const NOW = new Date(2026, 11, 2, 12, 0).getTime(); // 2026-12-02（水）
const day = (n) => new Date(2026, 11, 2 - n, 10, 0).getTime();
const unit = (code, over = {}) => ({
  code, visitId: `V-${code}`, userId: 'u01', customerName: '山田 花子', at: day(20), date: W.dateOf(day(20)), itemId: code, name: `ルイ・ヴィトン 商品${code}`, category: 'ブランドバッグ', rank: 'A', n: 1, qty: 1, price: 10000,
  sealColor: 'yellow', status: 'stored', storedAt: day(20), location: OSAKA.locations[0], by: 'x', warehouseId: OSAKA.id, ...over,
});
const rows = () => W.buildRows({ units: [unit('A'), unit('B'), unit('C')], records: {}, returns: [], transfers: [] }, NOW);
const readyDraft = (b, code) => {
  let x = P.startDraft(b, rows(), code, { at: NOW, by: '小川 直樹' }).board;
  x = P.addDraftPhoto(x, code, 'p');
  return x;
};

test('週のサイクル: 月曜に公開（オークション開始）→ 日曜に終了 → 次の月曜に出荷。出品の登録は、次の月曜の公開に向けて行う', () => {
  assert.deepEqual(C.cycleFor(NOW), { publish: '2026-12-07', end: '2026-12-13', ship: '2026-12-14' });
  assert.deepEqual(C.cycleFor(new Date(2026, 11, 7, 9).getTime()).publish, '2026-12-14'); // 月曜の登録は、翌週の月曜の公開に回す
  assert.deepEqual(C.cycleFor(new Date(2026, 11, 6, 23).getTime()).publish, '2026-12-07'); // 日曜は、翌日の月曜
  assert.equal(C.weekLabel('2026-12-07'), '12/7(月)');
  assert.equal(C.mondayOf('2026-12-02'), '2026-11-30'); // その週の月曜（出荷日の目安）
});

test('出品の登録: 次の月曜の公開に向けて登録（予約）する。ヤフオクは日曜に終了。公開までは「公開待ち」', () => {
  const r = P.listDraft(readyDraft(L.emptyBoard(), 'A'), rows(), 'A', { at: NOW, by: '中島 里奈', publish: '2026-12-07' });
  assert.ok(r.ok);
  const ls = L.listingsOf(r.board, 'A');
  assert.deepEqual(ls.map((l) => [l.site, l.startsOn, l.endsOn ?? null]), [['yahoo', '2026-12-07', '2026-12-13'], ['rakuten', '2026-12-07', null]]);
  assert.ok(ls.every((l) => l.listingNo)); // 予約の時点で、出品番号が返る（モック）
  const before = L.boardRows(rows(), r.board, NOW).find((x) => x.unit.code === 'A');
  assert.equal(before.state.key, 'scheduled');
  assert.equal(before.days, null); // 公開前は「出品から○日」を数えない
  const after = L.boardRows(rows(), r.board, new Date(2026, 11, 8, 12).getTime()).find((x) => x.unit.code === 'A');
  assert.equal(after.state.key, 'multi');
  assert.equal(L.boardCounts(L.boardRows(rows(), r.board, NOW)).scheduled, 1);
  assert.deepEqual(C.scheduledFor(r.board, '2026-12-07').map((x) => x.code), ['A']); // 次の月曜に公開する商品
});

test('出荷: 売れて、まだ発送していないものが、発送待ち。配送業者が必要。発送した人・日時・追跡番号を残す', () => {
  let b = P.listDraft(readyDraft(L.emptyBoard(), 'A'), rows(), 'A', { at: day(10), publish: '2026-11-23' }).board;
  b = P.listDraft(readyDraft(b, 'B'), rows(), 'B', { at: day(10), publish: '2026-11-23' }).board;
  const id = (code, site) => L.listingsOf(b, code).find((l) => l.site === site).id;
  b = L.markSold(b, id('A', 'yahoo'), { at: day(3) }).board;
  b = L.markSold(b, id('A', 'rakuten'), { at: day(2) }).board; // 二重に売れた（キャンセル連絡）。発送しない
  b = L.markSold(b, id('B', 'rakuten'), { at: day(2) }).board;
  assert.deepEqual(S.awaitingShip(b, rows()).map((l) => [l.code, l.site]), [['A', 'yahoo'], ['B', 'rakuten']]);
  assert.equal(S.shipListing(b, id('A', 'yahoo'), { carrier: '', at: NOW }).reason, 'noCarrier');
  const r = S.shipListing(b, id('A', 'yahoo'), { carrier: 'yamato', tracking: ' 1234-5678 ', buyer: '佐藤 様', at: NOW, by: '山本 大地' });
  assert.ok(r.ok);
  const l = r.board.listings.find((x) => x.id === id('A', 'yahoo'));
  assert.deepEqual([l.shippedAt, l.shippedBy, l.carrier, l.tracking, l.buyer], [NOW, '山本 大地', 'yamato', '1234-5678', '佐藤 様']);
  assert.equal(S.shipListing(r.board, id('A', 'yahoo'), { carrier: 'yamato', at: NOW }).reason, 'alreadyShipped');
  assert.deepEqual(S.awaitingShip(r.board, rows()).map((x) => x.code), ['B']);
  assert.deepEqual(S.recentShipped(r.board, rows()).map((x) => x.code), ['A']);
  // QRで読み取って、発送待ちの記録を探す
  assert.equal(S.findForShip(r.board, rows(), ' b ').listing.site, 'rakuten');
  assert.equal(S.findForShip(r.board, rows(), 'A').reason, 'alreadyShipped');
  assert.equal(S.findForShip(r.board, rows(), 'C').reason, 'notSold');
  assert.equal(S.findForShip(r.board, rows(), 'ZZ').reason, 'unknown');
});

test('見本: 1週間より前に売れたものは発送済み、最近売れたものは発送待ち', () => {
  const s = buildSample(NOW);
  const all = W.buildRows(s, NOW);
  const b = L.demoBoard(all, M, NOW);
  const sold = b.listings.filter((l) => l.status === 'sold');
  assert.ok(sold.some((l) => l.shippedAt) && sold.some((l) => !l.shippedAt));
  assert.ok(sold.filter((l) => l.shippedAt).every((l) => NOW - l.soldAt > 7 * 86400000 && l.shippedBy && l.carrier));
});

test('画面: 出品する（次の公開日・登録済み）と、出荷（発送待ち・発送済み）を描画できる', async () => {
  const { prepTab } = await import('../warehouse/prepTab.js');
  const { shipTab } = await import('../warehouse/shipTab.js');
  let b = readyDraft(L.emptyBoard(), 'A');
  const ps = { mode: 'web', open: 'A', cart: [], sites: [], last: null };
  const html = prepTab(rows(), b, ps, NOW);
  for (const t of ['12/7(月)', '12/13(日)', '12/7(月)の公開に登録する']) assert.ok(html.includes(t), t);
  b = P.listDraft(b, rows(), 'A', { at: NOW, publish: '2026-12-07' }).board;
  assert.ok(prepTab(rows(), b, { ...ps, open: '' }, NOW).includes('12/7(月)に公開する商品（1点）'));
  b = L.markSold(b, L.listingsOf(b, 'A')[0].id, { at: NOW }).board;
  const sh = shipTab(rows(), b, { open: '', last: null, f: {} }, NOW);
  for (const t of ['発送待ち（1点）', 'data-sh-ship', 'ヤマト運輸', 'QRで読む', '発送済み']) assert.ok(sh.includes(t), t);
  for (const h of [html, sh]) assert.ok(!h.includes('undefined') && !h.includes('NaN'));
});
