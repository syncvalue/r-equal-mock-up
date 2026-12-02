import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const W = await import('../src/warehouse.js');
const L = await import('../src/listingBoard.js');
const P = await import('../src/listingPrep.js');
const C = await import('../src/salesCycle.js');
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

test('出品の登録: 出品先には非公開で登録（登録済み）。管理画面でオークションを開始したら「出品済みにする」で出品中になり、その週の日曜に終わる', () => {
  const r = P.listDraft(readyDraft(L.emptyBoard(), 'A'), rows(), 'A', { at: NOW, by: '中島 里奈', publish: '2026-12-07' });
  assert.ok(r.ok);
  let ls = L.listingsOf(r.board, 'A');
  assert.deepEqual(ls.map((l) => [l.site, l.status, l.plannedOn, l.startsOn ?? null]), [['yahoo', 'registered', '2026-12-07', null], ['rakuma', 'toRegister', '2026-12-07', null]]); // ラクマ（APIなし）は、管理画面への登録待ち
  assert.ok(ls.find((l) => l.site === 'yahoo').listingNo); // 非公開の登録の時点で、ヤフオクの出品番号が返る（モック）
  const later = new Date(2026, 11, 8, 12).getTime();
  const before = L.boardRows(rows(), r.board, later).find((x) => x.unit.code === 'A');
  assert.deepEqual([before.state.key, before.days], ['scheduled', null]); // 公開日を過ぎても、出品済みにするまでは登録済みのまま
  assert.deepEqual(L.registeredList(r.board).map((x) => [x.code, x.plannedOn, x.listings.length]), [['A', '2026-12-07', 2]]);
  assert.equal(L.markStarted(r.board, ls.map((l) => l.id), { at: NOW }).count, 1); // 登録待ち（ラクマ）は、出品済みにできない
  const reg = L.markManualRegistered(r.board, ls[1].id, { by: '中島 里奈' }); // ラクマの管理画面に登録した
  assert.equal(L.listingsOf(reg, 'A')[1].status, 'registered');
  const st = L.markStarted(reg, ls.map((l) => l.id), { at: new Date(2026, 11, 7, 10).getTime(), by: '中島 里奈' });
  assert.equal(st.count, 2);
  ls = L.listingsOf(st.board, 'A');
  assert.deepEqual(ls.map((l) => [l.status, l.startsOn, l.endsOn, l.startedBy]), [['active', '2026-12-07', '2026-12-13', '中島 里奈'], ['active', '2026-12-07', '2026-12-13', '中島 里奈']]);
  assert.equal(L.boardRows(rows(), st.board, later).find((x) => x.unit.code === 'A').state.key, 'multi');
  assert.equal(L.markStarted(st.board, ls.map((l) => l.id)).count, 0); // 出品中は変えない
});

test('画面: 出品する（次の公開日・登録済み）と、発送（梱包待ち）を描画できる', async () => {
  const { prepTab } = await import('../warehouse/prepTab.js');
  let b = readyDraft(L.emptyBoard(), 'A');
  const ps = { mode: 'web', open: 'A', cart: [], sites: [], last: null };
  const html = prepTab(rows(), b, ps, NOW);
  for (const t of ['12/7(月)', '12/13(日)', '12/7(月)の公開に向けて登録する（非公開）']) assert.ok(html.includes(t), t);
  b = P.listDraft(b, rows(), 'A', { at: NOW, publish: '2026-12-07' }).board;
  assert.ok(prepTab(rows(), b, { ...ps, open: '' }, NOW).includes('登録済み・非公開（1点）'));
  for (const h of [html]) assert.ok(!h.includes('undefined') && !h.includes('NaN'));
});
