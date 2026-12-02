import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const W = await import('../src/warehouse.js');
const L = await import('../src/listingBoard.js');
const { DEFAULT_MASTER: M } = await import('../src/warehouseMaster.js');
const { buildSample } = await import('../src/warehouseSample.js');
const [OSAKA] = M.warehouses;

const NOW = new Date(2026, 11, 2, 12, 0).getTime();
const day = (n) => new Date(2026, 11, 2 - n, 10, 0).getTime();
const unit = (code, over = {}) => ({
  code, visitId: `V-${code}`, userId: 'u01', customerName: '山田 花子', at: day(20), date: W.dateOf(day(20)), itemId: code, name: `ルイ・ヴィトン 商品${code}`, category: 'ブランドバッグ', rank: 'A', n: 1, qty: 1, price: 10000,
  sealColor: 'yellow', status: 'stored', storedAt: day(20), location: OSAKA.locations[0], by: 'x', warehouseId: OSAKA.id, ...over,
});
// A・B・C: 出品できる在庫／D: クーリングオフの保管中（買取から3日）
const rows = () => W.buildRows({ units: [unit('A'), unit('B'), unit('C'), unit('D', { at: day(3), date: W.dateOf(day(3)) })], records: {}, returns: [], transfers: [] }, NOW);
const list = (board, codes, sites, over = {}) => L.listBatch(board, rows(), { codes, sites, prices: {}, at: NOW, by: '小川 直樹', ...over });

test('出品先: ヤフオク・楽天・メルカリは、倉庫担当が自分で出品する。アプレ・スターバイヤーズは、出品リストと商品を渡す', () => {
  assert.deepEqual(L.SITES.map((s) => s.label), ['ヤフオク', '楽天', 'メルカリ', 'アプレ', 'スターバイヤーズ']);
  assert.deepEqual(L.SITES.filter((s) => s.how === 'sheet').map((s) => s.key), ['apre', 'starbuyers']);
});

test('出品先の選び方: Webの出品先は、いくつでも同時に選べる。商品を渡す出品先は、1か所だけで、ほかと一緒に選べない', () => {
  assert.equal(L.sitesProblem([]), 'noSite');
  assert.equal(L.sitesProblem(['yahoo', 'rakuten', 'mercari']), null);
  assert.equal(L.sitesProblem(['apre']), null);
  assert.equal(L.sitesProblem(['apre', 'yahoo']), 'mixSheet');
  assert.equal(L.sitesProblem(['apre', 'starbuyers']), 'mixSheet');
  assert.equal(L.sitesProblem(['nope']), 'noSite');
  assert.deepEqual(L.toggleSite(['yahoo'], 'rakuten'), ['yahoo', 'rakuten']);
  assert.deepEqual(L.toggleSite(['yahoo', 'rakuten'], 'yahoo'), ['rakuten']);
  assert.deepEqual(L.toggleSite(['yahoo', 'rakuten'], 'apre'), ['apre']); // 商品を渡す出品先を選ぶと、ほかは外れる
  assert.deepEqual(L.toggleSite(['apre'], 'mercari'), ['mercari']);
});

test('まとめて出品: 複数の商品を、複数の出品先に一度に出品できる。価格は、指定がなければ目安（原価の1.3倍）', () => {
  const r = list(L.emptyBoard(), ['A', 'B'], ['yahoo', 'rakuten'], { prices: { A: 30000 } });
  assert.ok(r.ok);
  assert.equal(r.added, 4);
  assert.deepEqual(r.rejected, []);
  const a = L.listingsOf(r.board, 'A');
  assert.deepEqual(a.map((l) => [l.site, l.price, l.status, l.listedAt, l.by]), [['yahoo', 30000, 'active', NOW, '小川 直樹'], ['rakuten', 30000, 'active', NOW, '小川 直樹']]);
  assert.equal(L.listingsOf(r.board, 'B')[0].price, 13000);
  assert.equal(L.itemState(L.listingsOf(r.board, 'A')).key, 'multi');
});

test('まとめて出品: 出せない商品は、理由つきで外す（保管中・不明・売れた・業者に渡した）。同じ出品先に出品中なら、重ねない', () => {
  let b = list(L.emptyBoard(), ['A'], ['yahoo']).board;
  const r = list(b, ['A', 'D', 'ZZ'], ['yahoo', 'mercari']);
  assert.equal(r.added, 1); // A のメルカリだけ（ヤフオクは出品中）
  assert.deepEqual(r.rejected, [{ code: 'D', reason: 'cooling' }, { code: 'ZZ', reason: 'unknown' }]);
  b = r.board;
  const sold = L.markSold(b, L.listingsOf(b, 'A').find((l) => l.site === 'yahoo').id, { at: NOW });
  assert.deepEqual(list(sold.board, ['A'], ['rakuten']).rejected, [{ code: 'A', reason: 'sold' }]);
  const handed = list(L.emptyBoard(), ['B'], ['apre']).board;
  assert.deepEqual(list(handed, ['B'], ['yahoo']).rejected, [{ code: 'B', reason: 'handed' }]);
  assert.deepEqual(list(b, ['A'], ['apre']).rejected, [{ code: 'A', reason: 'listedOnWeb' }]); // Webで出品中の商品は、取り下げてから渡す
  assert.equal(list(b, ['A'], ['apre', 'yahoo']).ok, false);
  assert.equal(list(b, [], ['yahoo']).ok, false);
});

test('商品を渡す出品先: 渡した記録（出品リスト）をまとめて残し、出品リストのCSVを作れる', () => {
  const r = list(L.emptyBoard(), ['A', 'B'], ['starbuyers'], { prices: { A: 50000 } });
  assert.ok(r.ok && r.batch);
  assert.deepEqual(r.batch.codes, ['A', 'B']);
  assert.equal(r.batch.site, 'starbuyers');
  assert.equal(L.itemState(L.listingsOf(r.board, 'A')).key, 'handed');
  const units = rows().map((x) => x.unit);
  const csv = L.sheetCsv(r.batch, units, r.board);
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('希望価格'));
  assert.ok(lines[1].includes('"A"') && lines[1].includes('"50000"') && lines[1].includes('"ルイ・ヴィトン"'));
  assert.ok(L.sheetCsv({ ...r.batch, site: 'apre' }, units, r.board).split('\r\n')[0].includes('最低落札価格'));
});

test('売れた: 先に売れた方が優先。ほかの出品先は「取り下げ待ち」。取り下げ待ちのものが後から売れたら、購入者にキャンセルの連絡が必要', () => {
  let b = list(L.emptyBoard(), ['A'], ['yahoo', 'rakuten', 'mercari']).board;
  const id = (site) => L.listingsOf(b, 'A').find((l) => l.site === site).id;
  const s = L.markSold(b, id('rakuten'), { at: NOW });
  assert.ok(s.ok && !s.double);
  b = s.board;
  assert.deepEqual(L.listingsOf(b, 'A').map((l) => [l.site, l.status]), [['yahoo', 'withdraw'], ['rakuten', 'sold'], ['mercari', 'withdraw']]);
  assert.equal(L.itemState(L.listingsOf(b, 'A')).key, 'todo');
  assert.equal(L.todos(b).length, 2);
  b = L.closeListing(b, id('mercari'), { at: NOW }); // メルカリは取り下げた
  const d = L.markSold(b, id('yahoo'), { at: NOW + 1000 }); // 取り下げが間に合わず、ヤフオクでも落札された
  assert.ok(d.ok && d.double);
  b = d.board;
  assert.deepEqual(L.listingsOf(b, 'A').map((l) => l.status), ['cancel', 'sold', 'withdrawn']);
  assert.equal(L.todos(b)[0].status, 'cancel');
  b = L.closeListing(b, id('yahoo'), { at: NOW + 2000 }); // キャンセルの連絡をした
  assert.deepEqual(L.listingsOf(b, 'A').map((l) => l.status), ['cancelled', 'sold', 'withdrawn']);
  assert.equal(L.itemState(L.listingsOf(b, 'A')).key, 'sold');
  assert.equal(L.todos(b).length, 0);
  assert.equal(L.markSold(b, id('rakuten'), { at: NOW }).ok, false); // 売れたものは、もう一度は売れない
});

test('取り下げ: 出品中のものは取り下げられる（未出品に戻る）。売れたものは取り下げられない', () => {
  let b = list(L.emptyBoard(), ['A'], ['yahoo']).board;
  const id = L.listingsOf(b, 'A')[0].id;
  b = L.closeListing(b, id, { at: NOW });
  assert.equal(L.listingsOf(b, 'A')[0].status, 'withdrawn');
  assert.equal(L.itemState(L.listingsOf(b, 'A')).key, 'none');
  const sold = L.markSold(list(L.emptyBoard(), ['A'], ['yahoo']).board, id, { at: NOW });
  const sid = L.listingsOf(sold.board, 'A')[0].id;
  assert.equal(L.closeListing(sold.board, sid, { at: NOW }), sold.board);
});

test('一覧: 出品できる在庫と、出品の記録がある商品を、出品先ごとに並べる。要対応を先に。絞り込み・数', () => {
  let b = list(L.emptyBoard(), ['A'], ['yahoo', 'rakuten']).board;
  b = list(b, ['B'], ['mercari'], { at: day(5) }).board;
  b = L.markSold(b, L.listingsOf(b, 'B')[0].id, { at: NOW }).board;
  const board = L.boardRows(rows(), b, NOW);
  assert.deepEqual(board.map((r) => r.unit.code), ['A', 'B', 'C', 'D']);
  const a = board[0];
  assert.equal(a.cells.yahoo.status, 'active');
  assert.equal(a.cells.apre, undefined);
  assert.equal(a.state.key, 'multi');
  assert.equal(board.find((r) => r.unit.code === 'D').state.key, 'cooling');
  const c = L.boardCounts(board);
  assert.deepEqual([c.all, c.none, c.listed, c.multi, c.sold, c.todo], [4, 1, 1, 1, 1, 0]);
  assert.deepEqual(L.filterBoard(board, { filter: 'listed' }).map((r) => r.unit.code), ['A']);
  assert.deepEqual(L.filterBoard(board, { filter: 'all', site: 'mercari' }).map((r) => r.unit.code), ['B']);
  assert.deepEqual(L.filterBoard(board, { filter: 'all', q: 'c' }).map((r) => r.unit.code), ['C']);
  assert.deepEqual(L.openBySite(b), { yahoo: 1, rakuten: 1, mercari: 0, apre: 0, starbuyers: 0 });
});

test('QRで読み取って、かごに入れる: 出せる商品だけ。同じ商品は2回入らない', () => {
  const b = L.emptyBoard();
  let cart = [];
  const add = (raw) => { const r = L.addToCart(cart, rows(), b, raw); cart = r.cart; return r; };
  assert.deepEqual([add(' a ').ok, cart.map((c) => [c.code, c.price])], [true, [['A', 13000]]]);
  assert.equal(add('A').reason, 'inCart');
  assert.equal(add('D').reason, 'cooling');
  assert.equal(add('ZZ').reason, 'unknown');
  assert.equal(add('').reason, 'empty');
  assert.equal(cart.length, 1);
  assert.equal(L.nextScannable(cart, rows(), b), 'B'); // モックのカメラが次に読む商品（まだ出品していない在庫）
});

test('見本の出品: 既存の記録から作る。複数出品・取り下げ待ち・キャンセル連絡待ち・業者に渡したものを含む', () => {
  const s = buildSample(NOW);
  const all = W.buildRows(s, NOW);
  const b = L.demoBoard(all, M, NOW);
  const states = new Set(L.boardRows(all, b, NOW).map((r) => r.state.key));
  for (const k of ['multi', 'handed', 'sold', 'todo']) assert.ok(states.has(k), k);
  assert.ok(b.listings.some((l) => l.status === 'cancel') && b.listings.some((l) => l.status === 'withdraw'));
});


test('出品管理（たたき）の画面: 要対応・まとめて出品・出品先ごとの一覧を描画できる', async () => {
  const { listingTab } = await import('../warehouse/listingTab.js');
  const s = buildSample(NOW);
  const own = W.buildRows(W.scopeState(s, OSAKA.id, M), NOW);
  const b = L.demoBoard(W.buildRows(s, NOW), M, NOW);
  const lb = { cart: [{ code: own.find((r) => r.canList).unit.code, price: 13000 }], sites: ['yahoo', 'rakuten'], filter: 'all', site: '', q: '', last: { ok: true, text: '入れました' } };
  const html = listingTab(own, b, lb, NOW);
  for (const t of ['要対応', 'まとめて出品', 'QRで読む', 'ヤフオク', 'スターバイヤーズ', '出品の一覧', 'ヤフオク・楽天に出品する（1点 × 2か所）', 'APIで出品します', 'data-lb-sold', 'data-lb-close', 'たたき', '出品作業の記録', 'オークションID', '商品番号']) assert.ok(html.includes(t), t);
  assert.ok(listingTab(own, b, { ...lb, sites: ['mercari'] }, NOW).includes('メルカリに、出品済みにする（1点 × 1か所）'));
  assert.ok(!html.includes('undefined') && !html.includes('NaN'));
  const sheet = listingTab(own, b, { ...lb, sites: ['apre'] }, NOW);
  assert.ok(sheet.includes('出品リスト（CSV）を出力して、アプレに渡した記録をつける'));
});

test('API連携: ヤフオク・楽天は、APIで出品し、出品番号（ヤフオクのオークションID・楽天の商品番号）を記録する。メルカリは手で記録（出品番号なし）', () => {
  assert.deepEqual(L.SITES.filter((s) => s.api).map((s) => s.key), ['yahoo', 'rakuten']);
  const r = list(L.emptyBoard(), ['A', 'B'], ['yahoo', 'rakuten', 'mercari']);
  const a = L.listingsOf(r.board, 'A');
  const y = a.find((l) => l.site === 'yahoo');
  const k = a.find((l) => l.site === 'rakuten');
  const m = a.find((l) => l.site === 'mercari');
  assert.equal(y.via, 'api');
  assert.match(y.listingNo, /^[a-z]\d{10}$/);
  assert.equal(k.via, 'api');
  assert.match(k.listingNo, /^\d{8}$/);
  assert.equal(m.via, 'manual');
  assert.equal(m.listingNo, undefined);
  const nos = r.board.listings.filter((l) => l.listingNo).map((l) => l.listingNo);
  assert.equal(new Set(nos).size, 4); // 出品番号は重ならない
  assert.equal(L.listingsOf(list(L.emptyBoard(), ['A'], ['apre']).board, 'A')[0].via, 'sheet');
  assert.equal(L.siteOf('yahoo').noLabel, 'オークションID');
});

test('出品番号で探せる。出品作業の記録（誰が・いつ・どこへ・何点）を、新しい順に出す', () => {
  let b = list(L.emptyBoard(), ['A'], ['yahoo', 'rakuten'], { at: day(1), by: '中島 里奈' }).board;
  b = list(b, ['B', 'C'], ['mercari'], { at: NOW, by: '小川 直樹' }).board;
  const no = L.listingsOf(b, 'A').find((l) => l.site === 'yahoo').listingNo;
  assert.deepEqual(L.filterBoard(L.boardRows(rows(), b, NOW), { q: no }).map((r) => r.unit.code), ['A']);
  const log = L.workLog(b);
  assert.deepEqual(log.map((w) => [w.at, w.by, w.sites, w.count]), [[NOW, '小川 直樹', ['mercari'], 2], [day(1), '中島 里奈', ['yahoo', 'rakuten'], 1]]);
});
