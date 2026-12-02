import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const W = await import('../src/warehouse.js');
const L = await import('../src/listingBoard.js');
const P = await import('../src/listingPrep.js');
const { DEFAULT_MASTER: M } = await import('../src/warehouseMaster.js');
const { buildSample } = await import('../src/warehouseSample.js');
const [OSAKA] = M.warehouses;

const NOW = new Date(2026, 11, 2, 12, 0).getTime();
const day = (n) => new Date(2026, 11, 2 - n, 10, 0).getTime();
const unit = (code, over = {}) => ({
  code, visitId: `V-${code}`, userId: 'u01', customerName: '山田 花子', at: day(20), date: W.dateOf(day(20)), itemId: code, name: `ルイ・ヴィトン 商品${code}`, category: 'ブランドバッグ', rank: 'A', n: 1, qty: 1, price: 10000,
  sealColor: 'yellow', status: 'stored', storedAt: day(20), location: OSAKA.locations[0], by: 'x', warehouseId: OSAKA.id, ...over,
});
const rows = () => W.buildRows({ units: [unit('A'), unit('B'), unit('D', { at: day(3), date: W.dateOf(day(3)) })], records: {}, returns: [], transfers: [] }, NOW);
const start = (b, raw) => P.startDraft(b, rows(), raw, { at: NOW, by: '小川 直樹' });
const ready = (b, code) => {
  let x = P.updateDraft(b, code, { title: 'ルイ・ヴィトン 商品A', description: '状態の良い品です' });
  x = P.addDraftPhoto(x, code, 'data:image/png;base64,AAA');
  return x;
};

test('出品の準備: QRで商品を特定すると、準備（下書き）ができる。タイトル・説明文はひな形、価格は目安、出品先はヤフオク・ラクマ', () => {
  const r = start(L.emptyBoard(), ' a ');
  assert.ok(r.ok && !r.existing);
  assert.equal(r.code, 'A');
  const d = P.draftOf(r.board, 'A');
  assert.ok(d.title.includes('ルイ・ヴィトン 商品A'));
  assert.ok(d.description.includes('ブランドバッグ') && d.description.includes('A'));
  assert.deepEqual([d.price, d.sites, d.photos, d.by, d.createdAt], [13000, ['yahoo', 'rakuma'], [], '小川 直樹', NOW]);
  assert.ok(start(r.board, 'A').existing); // 同じ商品をもう一度読んでも、準備は1つ
  assert.equal(P.draftsOf(start(r.board, 'A').board).length, 1);
  assert.equal(start(L.emptyBoard(), 'D').reason, 'cooling');
  assert.equal(start(L.emptyBoard(), 'ZZ').reason, 'unknown');
  assert.equal(start(L.emptyBoard(), '').reason, 'empty');
});

test('出品の準備: そろっていないもの（タイトル・説明文・写真・価格・出品先）を出す。出品先は、Web（ヤフオク・ラクマ・メルカリ）だけ', () => {
  let b = start(L.emptyBoard(), 'A').board;
  assert.deepEqual(P.draftProblems(P.draftOf(b, 'A')), ['photos']); // ひな形でタイトル・説明文は入っている
  b = P.updateDraft(b, 'A', { title: '  ', description: '', price: 0 });
  assert.deepEqual(P.draftProblems(P.draftOf(b, 'A')), ['title', 'description', 'photos', 'price']);
  b = P.updateDraft(b, 'A', { site: 'yahoo' });
  b = P.updateDraft(b, 'A', { site: 'rakuma' });
  assert.deepEqual(P.draftOf(b, 'A').sites, []);
  assert.ok(P.draftProblems(P.draftOf(b, 'A')).includes('sites'));
  b = P.updateDraft(b, 'A', { site: 'apre' }); // 業者に渡す出品先は、ここでは選べない
  assert.deepEqual(P.draftOf(b, 'A').sites, []);
  b = P.updateDraft(b, 'A', { site: 'mercari' });
  assert.deepEqual(P.draftOf(b, 'A').sites, ['mercari']);
  assert.equal(P.CHECKS.photos, '出品用の写真');
});

test('出品用の写真: 撮った順に足す。外せる。上限は10枚', () => {
  let b = start(L.emptyBoard(), 'A').board;
  for (let i = 0; i < 12; i++) b = P.addDraftPhoto(b, 'A', `p${i}`);
  assert.equal(P.draftOf(b, 'A').photos.length, 10);
  b = P.removeDraftPhoto(b, 'A', 0);
  assert.deepEqual(P.draftOf(b, 'A').photos.slice(0, 2), ['p1', 'p2']);
  assert.equal(P.addDraftPhoto(b, 'A', ''), b);
});

test('出品する: そろったらAPIで出品。出品番号・タイトル・写真の枚数が出品の記録に残り、準備は消える。そろっていなければ出品できない', () => {
  let b = start(L.emptyBoard(), 'A').board;
  const ng = P.listDraft(b, rows(), 'A', { at: NOW, by: '中島 里奈' });
  assert.deepEqual([ng.ok, ng.reason, ng.problems], [false, 'notReady', ['photos']]);
  b = ready(b, 'A');
  const r = P.listDraft(b, rows(), 'A', { at: NOW, by: '中島 里奈' });
  assert.ok(r.ok);
  const ls = L.listingsOf(r.board, 'A');
  assert.deepEqual(ls.map((l) => [l.site, l.via, l.by, l.title, l.photoCount]), [['yahoo', 'api', '中島 里奈', 'ルイ・ヴィトン 商品A', 1], ['rakuma', 'manual', '中島 里奈', 'ルイ・ヴィトン 商品A', 1]]);
  assert.ok(ls[0].listingNo && !ls[1].listingNo); // 出品番号はヤフオク（API）だけ
  assert.equal(P.draftOf(r.board, 'A'), undefined); // 下書きとしては、もう開かない
  const c = P.registeredContent(r.board, 'A'); // 登録した内容は残る（管理画面に手でコピペするため）
  assert.deepEqual([c.photos.length, c.price, P.textOf(c, 'rakuma').title, Boolean(c.registeredAt)], [1, 13000, 'ルイ・ヴィトン 商品A', true]);
  assert.equal(P.listDraft(r.board, rows(), 'A', { at: NOW }).reason, 'noDraft');
});

test('準備をやめる。保存してあった古い記録（準備なし）も読める', () => {
  const b = start(L.emptyBoard(), 'A').board;
  assert.equal(P.draftsOf(P.discardDraft(b, 'A')).length, 0);
  assert.deepEqual(P.draftsOf({ listings: [], batches: [], seq: 0 }), []);
});

test('画面: 出品する（準備の一覧・編集・業者に渡す）と、出品状況（要対応・一覧）を描画できる', async () => {
  const { prepTab } = await import('../warehouse/prepTab.js');
  const { listingTab } = await import('../warehouse/listingTab.js');
  const s = buildSample(NOW);
  const own = W.buildRows(W.scopeState(s, OSAKA.id, M), NOW);
  let b = L.demoBoard(W.buildRows(s, NOW), M, NOW);
  const code = L.unlistedStock(own, b)[0].unit.code;
  b = P.startDraft(b, own, code, { at: NOW, by: '小川 直樹' }).board;
  const ps = { mode: 'web', open: code, cart: [], sites: [], last: null };
  const html = prepTab(own, b, ps, NOW);
  for (const t of ['QRで読む', '今日 出品できる商品', '明日から 出品できる', 'タイトル', '説明文', '出品用の写真', 'ヤフオク', 'ラクマ', 'メルカリ', 'あと1つ', 'data-pp-list', 'data-pp-photo-file']) assert.ok(html.includes(t), t);
  assert.ok(!html.includes('data-pp-sheet-site')); // Webに出品するときは、業者に渡す出品先を選ばせない
  const sheet = prepTab(own, b, { ...ps, mode: 'sheet', sites: ['apre'] }, NOW);
  assert.ok(sheet.includes('data-pp-sheet-site="starbuyers"') && sheet.includes('出品リスト（CSV）'));
  const st = listingTab(own, b, { filter: 'all', site: '', q: '' }, NOW);
  for (const t of ['要対応', '出品の一覧', 'オークションID', 'data-lb-sold', 'data-pp-start']) assert.ok(st.includes(t), t);
  assert.ok(!st.includes('まとめて出品') && !st.includes('data-lb-pick'));
  assert.ok(!st.includes('出品作業の記録') && !st.includes('たたき')); // 作業の記録の欄と「（たたき）」の表記は出さない
  for (const t of ['data-lb-cam', 'data-lb-by', 'data-lb-days', 'data-lb-category']) assert.ok(st.includes(t), t);
  for (const h of [html, sheet, st]) assert.ok(!h.includes('undefined') && !h.includes('NaN'));
});

test('出品を待つ在庫（まだどこにも出していない、出品できる在庫）の数を出す。0点なら、理由と、見本の在庫を入れるボタンを出す', async () => {
  const { prepTab } = await import('../warehouse/prepTab.js');
  const b = L.emptyBoard();
  assert.deepEqual(L.unlistedStock(rows(), b).map((r) => r.unit.code), ['A', 'B']);
  const listed = start(b, 'A').board; // 準備中は、まだ出品を待つ在庫に数える
  assert.equal(L.unlistedStock(rows(), listed).length, 2);
  const ps = { mode: 'web', open: '', cart: [], sites: [], last: null };
  assert.ok(prepTab(rows(), b, ps).includes('今日 出品できる商品（2点）'));
  const empty = prepTab([], b, ps);
  assert.ok(empty.includes('今日 出品できる商品はありません') && !empty.includes('いま出品できる在庫がありません')); // 在庫がないことは、一覧で分かる（黄色い枠は出さない。2026-12-02）
});

test('出品の作業量: 今日出品できる（一覧）／明日クーリングオフが明けて出品できる（数）／明後日以降（数）', () => {
  const T = new Date(2026, 11, 2, 12).getTime(); // 12/2
  const mk = (code, daysAgo) => unit(code, { at: new Date(2026, 11, 2 - daysAgo, 10).getTime(), date: W.dateOf(new Date(2026, 11, 2 - daysAgo, 10).getTime()) });
  // 買取から10日間は保管（買取日を1日目として10日目まで）。A: 20日前（出品できる）／B: 9日前（今日が10日目＝明日から）／C: 5日前（明後日以降）／D: 9日前だが出品済み
  const r = W.buildRows({ units: [mk('A', 20), mk('B', 9), mk('C', 5), mk('D', 20)], records: {}, returns: [], transfers: [] }, T);
  let b = L.listBatch(L.emptyBoard(), r, { codes: ['D'], sites: ['yahoo'], at: T }).board;
  const f = L.listingForecast(r, b, W.dateOf(T));
  assert.deepEqual([f.today.map((x) => x.unit.code), f.tomorrow, f.later], [['A'], 1, 1]);
});

test('出品できない商品を読み取ったら、理由を出して、下書きを始めない（出品中・公開待ち・クーリングオフ中・入庫前）', () => {
  let b = L.listBatch(L.emptyBoard(), rows(), { codes: ['A'], sites: ['yahoo', 'mercari'], at: NOW }).board;
  const listed = start(b, 'A');
  assert.deepEqual([listed.ok, listed.reason, listed.message], [false, 'listed', 'すでに出品中です（ヤフオク・メルカリ）']);
  assert.equal(P.draftsOf(listed.board).length, 0);
  b = P.listDraft(P.addDraftPhoto(start(L.emptyBoard(), 'B').board, 'B', 'p'), rows(), 'B', { at: NOW, publish: '2026-12-07' }).board;
  assert.equal(start(b, 'B').message, 'すでに出品先に登録済みです（非公開。12/7(月)に公開予定。ヤフオク・ラクマ）');
  const c = start(L.emptyBoard(), 'D');
  assert.equal(c.reason, 'cooling');
  assert.match(c.message, /^まだ出品できません。クーリングオフ期間中です（\d+\/\d+\(.\)から出品できます）$/);
  const pending = P.startDraft(L.emptyBoard(), W.buildRows({ units: [unit('E', { status: 'pending', storedAt: null })], records: {}, returns: [], transfers: [] }, NOW), 'E');
  assert.equal(pending.message, 'まだ出品できません。入庫していないか、移動中・返品対応中などです');
});

test('タイトル・説明文は、出品先ごと（ヤフオク・ラクマ・メルカリ。最大3つ）。出品先を足すと、ひな形から始まる。登録の記録にも、出品先ごとに残る', () => {
  let b = start(L.emptyBoard(), 'A').board;
  b = P.updateDraft(b, 'A', { text: { site: 'rakuma', title: 'ラクマ用のタイトル' } });
  const d = P.draftOf(b, 'A');
  assert.equal(P.textOf(d, 'rakuma').title, 'ラクマ用のタイトル');
  assert.ok(P.textOf(d, 'yahoo').title.includes('ルイ・ヴィトン 商品A')); // ヤフオクはひな形のまま
  b = P.updateDraft(b, 'A', { site: 'mercari' });
  assert.ok(P.textOf(P.draftOf(b, 'A'), 'mercari').description.includes('ブランドバッグ'));
  b = P.updateDraft(b, 'A', { text: { site: 'mercari', description: ' ' } });
  assert.deepEqual(P.draftProblems(P.draftOf(b, 'A')), ['description', 'photos']); // どれか1つでも空なら、そろっていない
  b = P.updateDraft(b, 'A', { text: { site: 'mercari', description: 'メルカリ用' } });
  b = P.addDraftPhoto(b, 'A', 'p');
  const r = P.listDraft(b, rows(), 'A', { at: NOW, publish: '2026-12-07' });
  assert.deepEqual(L.listingsOf(r.board, 'A').map((l) => [l.site, l.title, l.description.slice(0, 4)]), [['yahoo', 'ルイ・ヴィトン 商品A Aランク', '商品名:'], ['rakuma', 'ラクマ用のタイトル', '商品名:'], ['mercari', 'ルイ・ヴィトン 商品A Aランク', 'メルカリ']]);
});

test('デモ: 読み取りを試す商品を、種類ごとに1つずつ選ぶ（出品できる・出品中・登録済み・売れた・クーリングオフ中・返品対応中など・入庫前）。入庫前は「まだ入庫していません」', () => {
  const mkr = (units) => W.buildRows({ units, records: {}, returns: [], transfers: [] }, NOW);
  const r = mkr([unit('A'), unit('B'), unit('C'), unit('D', { at: day(3), date: W.dateOf(day(3)) })]);
  let b = L.listBatch(L.emptyBoard(), r, { codes: ['B'], sites: ['yahoo'], at: NOW }).board;
  const pending = [unit('P', { status: 'pending', storedAt: null })];
  const demo = P.demoScanCodes(r, b, pending);
  assert.deepEqual(demo.map((d) => [d.kind, d.code]), [['ok', 'A'], ['listed', 'B'], ['cooling', 'D'], ['pending', 'P']]);
  const s = P.startDraft(b, r, 'P', { pending });
  assert.deepEqual([s.ok, s.reason, s.message], [false, 'pending', 'まだ出品できません。まだ入庫していません（入庫待ち）']);
});

test('出品状況: 要対応は一覧の列に出す（やることとボタン）。QRで読んだ商品は、その行だけを光らせて出す', async () => {
  const { listingTab } = await import('../warehouse/listingTab.js');
  let b = L.listBatch(L.emptyBoard(), rows(), { codes: ['A'], sites: ['yahoo', 'rakuma'], at: day(3), by: '小川 直樹' }).board;
  const [y, r] = L.listingsOf(b, 'A');
  b = L.markSold(b, y.id, { at: NOW }).board; // ヤフオクで売れた → ラクマは取り下げ待ち
  const lb = { filter: 'all', site: '', q: '', by: '', days: 0, category: '' };
  const st = listingTab(rows(), b, lb, NOW);
  assert.ok(st.includes('ラクマを取り下げる') && st.includes(`data-lb-close="${r.id}"`) && st.includes(`data-lb-sold="${r.id}"`) && st.includes('ヤフオクで'));
  const hit = listingTab(rows(), b, { ...lb, q: 'A', scanned: 'A' }, NOW);
  assert.ok(hit.includes('A を読み取りました') && hit.includes('outline-amber-400') && hit.includes('data-lb-clear'));
  const miss = listingTab(rows(), b, { ...lb, q: 'ZZZ', scanned: 'ZZZ' }, NOW);
  assert.ok(miss.includes('ZZZ は、この倉庫の出品の一覧にありません'));
});
