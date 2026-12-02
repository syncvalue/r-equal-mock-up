import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const W = await import('../src/warehouse.js');
const L = await import('../src/listingBoard.js');
const P = await import('../src/listingPrep.js');
const A = await import('../src/auctionResults.js');
const { DEFAULT_MASTER: M } = await import('../src/warehouseMaster.js');
const { buildSample } = await import('../src/warehouseSample.js');
const [OSAKA] = M.warehouses;

const NOW = new Date(2026, 11, 2, 12, 0).getTime(); // 2026-12-02（水）
const TODAY = '2026-12-02';
const day = (n) => new Date(2026, 11, 2 - n, 10, 0).getTime();
const unit = (code) => ({
  code, visitId: `V-${code}`, userId: 'u01', customerName: '山田 花子', at: day(30), date: W.dateOf(day(30)), itemId: code, name: `商品${code}`, category: 'ブランドバッグ', rank: 'A', n: 1, qty: 1, price: 10000,
  sealColor: 'yellow', status: 'stored', storedAt: day(30), location: OSAKA.locations[0], by: 'x', warehouseId: OSAKA.id,
});
const rows = () => W.buildRows({ units: ['A', 'B', 'C', 'D'].map(unit), records: {}, returns: [], transfers: [] }, NOW);
const list = (b, code, sites, publish) => {
  let x = P.startDraft(b, rows(), code, { at: day(15), by: '小川 直樹' }).board;
  x = P.updateDraft(x, code, { site: 'yahoo' }); // 初期値（ヤフオク・ラクマ）からヤフオクを外す
  x = P.updateDraft(x, code, { site: 'rakuma' });
  sites.forEach((s) => { x = P.updateDraft(x, code, { site: s }); });
  x = P.addDraftPhoto(x, code, 'p');
  const b2 = P.listDraft(x, rows(), code, { at: day(15), by: '小川 直樹', publish }).board;
  if (publish > TODAY) return b2; // 登録済み（非公開）のまま
  const b3 = L.listingsOf(b2, code).reduce((acc, l) => L.markManualRegistered(acc, l.id), b2); // APIのない出品先は、管理画面に登録した
  return L.markStarted(b3, L.listingsOf(b3, code).map((l) => l.id), { at: new Date(`${publish}T10:00:00`).getTime() }).board; // 公開日に、管理画面でオークションを開始して「出品済みにする」
};
// A: ヤフオク（11/23公開・11/29終了）＋ラクマ／B: ヤフオク（11/23公開・11/29終了）／C: メルカリ（11/23公開）／D: ヤフオク（12/7公開＝公開待ち）
const board = () => {
  let b = list(L.emptyBoard(), 'A', ['yahoo', 'rakuma'], '2026-11-23');
  b = list(b, 'B', ['yahoo'], '2026-11-23');
  b = list(b, 'C', ['mercari'], '2026-11-23');
  return list(b, 'D', ['yahoo'], '2026-12-07');
};
const yahooOf = (b, code) => L.listingsOf(b, code).find((l) => l.site === 'yahoo');

test('落札・販売状況管理: 公開中の出品（公開待ちは除く）。終わったヤフオクのオークションを先に。出品先で絞り込める', () => {
  const b = board();
  const c = A.toConfirm(b, rows(), TODAY);
  assert.deepEqual(c.map((l) => [l.code, l.site]), [['A', 'yahoo'], ['A', 'rakuma'], ['B', 'yahoo'], ['C', 'mercari']]);
  assert.deepEqual(A.endedAuctions(b, rows(), TODAY).map((l) => l.code), ['A', 'B']);
  assert.deepEqual(A.endedAuctions(b, rows(), '2026-11-29').length, 0); // 日曜（終了日）は、まだ終わっていない
  assert.deepEqual(A.bySite(c, 'mercari').map((l) => l.code), ['C']);
  assert.equal(A.bySite(c, '').length, 4);
});

test('ヤフオクの落札状況をAPIで取得（モック）: 落札されたものは売れた（落札額・落札者つき）→ 発送待ちへ。落札なしは「落札なし」で、再出品できる', () => {
  const b = board();
  const res = A.mockYahooResults(A.endedAuctions(b, rows(), TODAY));
  assert.equal(res.length, 2);
  const forced = [{ id: yahooOf(b, 'A').id, sold: true, price: 26000, winner: 'yahoo_user_1' }, { id: yahooOf(b, 'B').id, sold: false }];
  const r = A.applyAuctionResults(b, forced, { at: NOW, by: '山本 大地' });
  assert.deepEqual([r.sold, r.unsold], [1, 1]);
  const a = yahooOf(r.board, 'A');
  assert.deepEqual([a.status, a.soldPrice, a.buyer, a.soldVia, a.soldBy, a.soldAt], ['sold', 26000, 'yahoo_user_1', 'api', '山本 大地', NOW]);
  assert.equal(L.listingsOf(r.board, 'A').find((l) => l.site === 'rakuma').status, 'withdraw'); // 先に売れた方が優先。ラクマは取り下げ待ち
  assert.equal(yahooOf(r.board, 'B').status, 'unsold');
  assert.equal(L.itemState(L.listingsOf(r.board, 'B'), null, TODAY).key, 'none'); // 再出品できる
  assert.equal(A.applyAuctionResults(r.board, forced, { at: NOW }).sold, 0); // 取得済みは、もう一度は変えない
});

test('手動で売れた（落札済み）にする: 発送画面から。売れたら発送待ちへ', () => {
  const b = board();
  const id = L.listingsOf(b, 'C')[0].id;
  const r = L.markSold(b, id, { at: NOW, by: '山本 大地', via: 'manual' });
  assert.equal(r.board.listings.find((l) => l.id === id).soldVia, 'manual');
});

test('画面: 発送に、出品先の絞り込み・落札・販売状況管理（APIで取得・手動）・発送待ち・発送済み。出品状況からは「売れた」の操作を外す', async () => {
  const { shipTab } = await import('../warehouse/shipTab.js');
  const { listingTab } = await import('../warehouse/listingTab.js');
  const b = board();
  const sh = { last: null, site: '', soldOpen: '', onlyOpen: false };
  const html = shipTab(rows(), b, sh, NOW);
  for (const t of ['data-sh-site="yahoo"', '落札・販売状況管理', '終了 11/29(日)', 'data-sh-sold', 'data-sh-only-open']) assert.ok(html.includes(t), t);
  assert.ok(!html.includes('data-sh-fetch') && shipTab(rows(), b, { ...sh, site: 'yahoo' }, NOW).includes('ヤフオクの落札状況を取得（API）')); // 出品先でヤフオクを選んだときだけ
  const merc = shipTab(rows(), b, { ...sh, site: 'mercari' }, NOW);
  assert.ok(!merc.includes('ヤフオクの落札状況を取得') && merc.includes('商品C') && !merc.includes('商品A'));
  const st = listingTab(rows(), b, { filter: 'all', site: '', q: '' }, NOW);
  assert.ok(!st.includes('data-lb-sold="') || st.includes('間に合わず')); // 売れたの操作は、要対応の「間に合わず」だけ
  assert.ok(!/data-lb-sold="[^"]+">売れた</.test(st));
  const s = buildSample(NOW);
  const own = W.buildRows(W.scopeState(s, OSAKA.id, M), NOW);
  const demo = L.demoBoard(W.buildRows(s, NOW), M, NOW);
  assert.ok(A.endedAuctions(demo, own, TODAY).length > 0); // 見本でも、取得を試せる
  for (const h of [html, merc, st]) assert.ok(!h.includes('undefined') && !h.includes('NaN'));
});

test('手で落札済み・販売済みにするときは、落札額と落札日時が必要。APIの落札日時は、オークションの終了（日曜の夜）', () => {
  const b = board();
  const id = L.listingsOf(b, 'C')[0].id;
  assert.equal(A.recordSold(b, id, { soldAt: day(1), now: NOW }).reason, 'noPrice');
  assert.equal(A.recordSold(b, id, { price: 30000, now: NOW }).reason, 'noDate');
  assert.equal(A.recordSold(b, id, { price: 30000, soldAt: NOW + 86400000, now: NOW }).reason, 'futureDate');
  assert.equal(A.recordSold(b, id, { price: 30000, soldAt: day(1), now: NOW }).reason, 'noPayment'); // 支払い方法も必要
  const r = A.recordSold(b, id, { price: 30000, soldAt: day(1), payment: 'bank', by: '山本 大地', now: NOW });
  const l = r.board.listings.find((x) => x.id === id);
  assert.deepEqual([l.status, l.soldPrice, l.soldAt, l.soldBy, l.soldVia, l.payment], ['sold', 30000, day(1), '山本 大地', 'manual', 'bank']);
  assert.ok(A.mockYahooResults(A.endedAuctions(b, rows(), TODAY)).filter((x) => x.sold).every((x) => A.paymentOf(x.payment))); // APIでも、支払い方法が分かる
  const res = A.mockYahooResults(A.endedAuctions(b, rows(), TODAY));
  assert.ok(res.filter((x) => x.sold).every((x) => x.soldAt === new Date('2026-11-29T22:00:00').getTime()));
});

test('落札・販売状況管理の一覧: 落札済み・落札なしも、状態を変えて残す（直近1週間）。未落札だけに絞れる。終わった未落札を先に', () => {
  let b = board();
  b = A.applyAuctionResults(b, [{ id: yahooOf(b, 'A').id, sold: true, price: 26000, winner: 'w', soldAt: day(3) }, { id: yahooOf(b, 'B').id, sold: false }], { at: NOW }).board;
  const all = A.confirmRows(b, rows(), TODAY, NOW);
  assert.deepEqual(all.map((l) => [l.code, l.site, l.status]), [['C', 'mercari', 'active'], ['B', 'yahoo', 'unsold'], ['A', 'yahoo', 'sold']]); // 取り下げ待ち（ラクマ）は、出品状況の要対応で扱うので出さない
  assert.deepEqual(A.confirmRows(b, rows(), TODAY, NOW, { onlyOpen: true }).map((l) => [l.code, l.status]), [['C', 'active']]);
  assert.ok(all.some((l) => l.code === 'A' && l.status === 'sold') && all.some((l) => l.code === 'B' && l.status === 'unsold'));
  assert.ok(!all.some((l) => l.code === 'D')); // 公開待ちは出さない
  assert.equal(A.confirmRows(b, rows(), TODAY, NOW + 8 * 86400000).filter((l) => l.status !== 'active').length, 0); // 1週間より前に落札・終了したものは、出さない
});

test('見本: 出品中（公開中）の商品が、倉庫ごとに数点あり、終わったヤフオクのオークションも数点ある', () => {
  const s = buildSample(NOW);
  const own = W.buildRows(W.scopeState(s, OSAKA.id, M), NOW);
  const demo = L.demoBoard(W.buildRows(s, NOW), M, NOW);
  assert.ok(A.toConfirm(demo, own, TODAY).length >= 5);
  assert.ok(A.endedAuctions(demo, own, TODAY).length >= 3);
  assert.ok(L.unlistedStock(own, demo).length >= 2); // 出品する画面で試せる在庫も残す
});

test('業者（アプレ・スターバイヤーズ）の出品も、落札・販売状況管理で記録する。入れる内容はヤフオクなどと同じ（落札額・落札日時・支払い方法）。売れ残りは未出品に戻る', () => {
  let b = L.listBatch(L.emptyBoard(), rows(), { codes: ['A', 'B'], sites: ['starbuyers'], at: day(10) }).board;
  assert.deepEqual(A.toConfirm(b, rows(), TODAY).map((l) => [l.code, l.site]), [['A', 'starbuyers'], ['B', 'starbuyers']]);
  const id = (c) => L.listingsOf(b, c)[0].id;
  assert.equal(A.recordSold(b, id('A'), { price: 50000, soldAt: day(1), now: NOW }).reason, 'noPayment');
  b = A.recordSold(b, id('A'), { price: 50000, soldAt: day(1), payment: 'bank', now: NOW }).board;
  b = L.markUnsold(b, id('B'), { at: NOW });
  assert.deepEqual(A.confirmRows(b, rows(), TODAY, NOW).map((l) => [l.code, l.status]), [['B', 'unsold'], ['A', 'sold']]);
});

test('最低落札価格: 出品の準備で入れ、出品の記録に残る（ヤフオク・ラクマ・メルカリ）', () => {
  let x = P.startDraft(L.emptyBoard(), rows(), 'A', { at: day(15) }).board;
  assert.equal(P.draftOf(x, 'A').minPrice, 13000); // 初期値は目安（原価の1.3倍）
  x = P.updateDraft(x, 'A', { minPrice: 20000 });
  x = P.addDraftPhoto(x, 'A', 'p');
  const b = P.listDraft(x, rows(), 'A', { at: day(15), publish: '2026-11-23' }).board;
  assert.deepEqual(L.listingsOf(b, 'A').map((l) => [l.site, l.minPrice]), [['yahoo', 20000], ['rakuma', 20000]]);
});

test('入札者数: 落札済みには入札者数を残せる。落札なしは、入札なし／入札はあったが最低落札価格に届かず不成立（入札者数・最高入札額）を分けて残す', () => {
  const b = board();
  const id = (code, site) => L.listingsOf(b, code).find((l) => l.site === site).id;
  const s = A.recordSold(b, id('C', 'mercari'), { price: 30000, soldAt: day(1), payment: 'card', bidders: 4, now: NOW });
  assert.equal(s.board.listings.find((l) => l.id === id('C', 'mercari')).bidders, 4);
  assert.equal(A.recordUnsold(b, id('B', 'yahoo'), { bidders: 2, now: NOW }).reason, 'noTopBid'); // 入札があれば、最高入札額が必要
  const u = A.recordUnsold(b, id('B', 'yahoo'), { bidders: 2, topBid: 9000, at: NOW, by: '山本 大地' });
  const l = u.board.listings.find((x) => x.id === id('B', 'yahoo'));
  assert.deepEqual([l.status, l.bidders, l.topBid, A.unsoldLabel(l)], ['unsold', 2, 9000, '不成立（最低落札価格に届かず）']);
  const n = A.recordUnsold(b, id('B', 'yahoo'), { bidders: 0, at: NOW });
  assert.equal(A.unsoldLabel(n.board.listings.find((x) => x.id === id('B', 'yahoo'))), '入札なし');
  // APIでも、入札者数・最高入札額が分かる（モック）
  const res = A.mockYahooResults(A.endedAuctions(b, rows(), TODAY));
  assert.ok(res.every((r) => Number.isInteger(r.bidders) && (r.sold ? r.bidders >= 1 : r.bidders === 0 || r.topBid > 0)));
  const ap = A.applyAuctionResults(b, [{ id: id('B', 'yahoo'), sold: false, bidders: 3, topBid: 8000 }], { at: NOW });
  assert.equal(A.unsoldLabel(ap.board.listings.find((x) => x.id === id('B', 'yahoo'))), '不成立（最低落札価格に届かず）');
});

test('落札済みにできるのは、オークションが終わったものだけ（業者は終了日がないので、いつでも）。落札額は最低落札価格以上', () => {
  let b = board();
  const y = yahooOf(b, 'A');
  assert.equal(A.canCloseAuction(y, '2026-11-29'), false); // 終了日（日曜）当日は、まだ終わっていない
  assert.equal(A.canCloseAuction(y, TODAY), true);
  assert.equal(A.canCloseAuction({ site: 'starbuyers', status: 'active' }, TODAY), true);
  const min = y.minPrice;
  assert.equal(A.recordSold(b, y.id, { price: min - 1, soldAt: day(1), payment: 'bank', now: NOW }).reason, 'belowMin');
  assert.ok(A.recordSold(b, y.id, { price: min, soldAt: day(1), payment: 'bank', now: NOW }).ok);
});
