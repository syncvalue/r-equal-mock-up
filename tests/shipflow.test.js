import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const W = await import('../src/warehouse.js');
const L = await import('../src/listingBoard.js');
const P = await import('../src/listingPrep.js');
const S = await import('../src/listingShip.js');
const { DEFAULT_MASTER: M } = await import('../src/warehouseMaster.js');
const { buildSample } = await import('../src/warehouseSample.js');
const [OSAKA] = M.warehouses;

const NOW = new Date(2026, 11, 7, 10, 0).getTime(); // 2026-12-07（月）発送日
const day = (n) => new Date(2026, 11, 7 - n, 10, 0).getTime();
const unit = (code) => ({
  code, visitId: `V-${code}`, userId: 'u01', customerName: '山田 花子', at: day(30), date: W.dateOf(day(30)), itemId: code, name: `商品${code}`, category: 'ブランドバッグ', rank: 'A', n: 1, qty: 1, price: 10000,
  sealColor: 'yellow', status: 'stored', storedAt: day(30), location: OSAKA.locations[0], by: 'x', warehouseId: OSAKA.id,
});
const rows = () => W.buildRows({ units: ['A', 'B', 'C', 'D'].map(unit), records: {}, returns: [], transfers: [] }, NOW);
// A・B・C: 売れた（販売済み）／D: 出品中
const board = () => {
  let b = L.emptyBoard();
  for (const code of ['A', 'B', 'C', 'D']) {
    let x = P.startDraft(b, rows(), code, { at: day(14) }).board;
    x = P.updateDraft(x, code, { site: 'rakuten' }); // ヤフオクだけ
    x = P.addDraftPhoto(x, code, 'p');
    b = P.listDraft(x, rows(), code, { at: day(14), publish: '2026-11-30' }).board;
  }
  for (const code of ['A', 'B', 'C']) b = L.markSold(b, L.listingsOf(b, code)[0].id, { at: day(1), buyer: `winner_${code}`, via: 'api' }).board;
  return b;
};
const idOf = (b, code) => L.listingsOf(b, code)[0].id;

test('発送の流れ: 販売済み → 梱包（配送業者・追跡番号）→ 発送待ち → 集荷に渡して発送済み → 落札者に発送連絡 → 完了', () => {
  let b = board();
  assert.deepEqual(S.awaitingPack(b, rows()).map((l) => l.code), ['A', 'B', 'C']);
  assert.equal(S.shipStageOf(L.listingsOf(b, 'A')[0]), 'pack');
  assert.equal(S.packListing(b, idOf(b, 'A'), { carrier: 'yamato' }).reason, 'notChecked'); // 箱に入れる前に、QRで照合する
  assert.equal(S.packListing(b, idOf(b, 'A'), { carrier: 'yamato', checkedCode: 'B' }).reason, 'mismatch'); // 違う商品
  assert.equal(S.packListing(b, idOf(b, 'A'), { carrier: '', checkedCode: 'A' }).reason, 'noCarrier');
  assert.deepEqual(S.checkPack(L.listingsOf(b, 'A')[0], ' a '), { ok: true, code: 'A' });
  assert.deepEqual(S.checkPack(L.listingsOf(b, 'A')[0], 'B'), { ok: false, code: 'B', reason: 'mismatch' });
  assert.equal(S.checkPack(L.listingsOf(b, 'A')[0], '').reason, 'empty');
  b = S.packListing(b, idOf(b, 'A'), { carrier: 'yamato', tracking: ' 4321-1 ', checkedCode: 'A', at: NOW, by: '山本 大地' }).board;
  b = S.packListing(b, idOf(b, 'B'), { carrier: 'yamato', tracking: '4321-2', checkedCode: 'B', at: NOW, by: '山本 大地' }).board;
  b = S.packListing(b, idOf(b, 'C'), { carrier: 'sagawa', tracking: '5012-3', buyer: '佐藤 様', checkedCode: 'C', at: NOW, by: '山本 大地' }).board;
  const a = L.listingsOf(b, 'A')[0];
  assert.deepEqual([a.packedAt, a.packedBy, a.carrier, a.tracking, a.buyer, a.packCheckedAt], [NOW, '山本 大地', 'yamato', '4321-1', 'winner_A', NOW]); // 購入者を入れなければ、落札者を残す
  assert.equal(L.listingsOf(b, 'C')[0].buyer, '佐藤 様');
  assert.equal(S.packListing(b, idOf(b, 'A'), { carrier: 'yamato', checkedCode: 'A' }).reason, 'alreadyPacked');
  assert.deepEqual(S.awaitingPack(b, rows()), []);
  assert.deepEqual(S.awaitingPickup(b, rows()).map((l) => l.code), ['A', 'B', 'C']);
  assert.deepEqual(S.pickupGroups(b, rows()).map((g) => [g.carrier, g.listings.length]), [['yamato', 2], ['sagawa', 1]]); // 配送業者ごとに、集荷にまとめて渡す
  const p = S.pickup(b, rows(), 'yamato', { at: NOW + 3600000, by: '山本 大地' });
  assert.equal(p.count, 2);
  b = p.board;
  assert.equal(S.shipStageOf(L.listingsOf(b, 'A')[0]), 'notify');
  assert.deepEqual(S.awaitingPickup(b, rows()).map((l) => l.code), ['C']);
  assert.deepEqual(S.awaitingNotify(b, rows()).map((l) => l.code), ['A', 'B']);
  b = S.notifyListing(b, idOf(b, 'A'), { at: NOW + 7200000, by: '山本 大地' }).board;
  const done = L.listingsOf(b, 'A')[0];
  assert.deepEqual([S.shipStageOf(done), done.notifiedBy], ['done', '山本 大地']);
  assert.equal(S.notifyListing(b, idOf(b, 'C'), { at: NOW }).reason, 'notShipped'); // 発送前には、連絡できない
  assert.deepEqual(S.recentShipped(b, rows()).map((l) => l.code), ['A', 'B']);
  assert.deepEqual(S.awaitingShip(b, rows()).map((l) => l.code), ['C']); // 発送していない（梱包待ち・発送待ち）
  assert.deepEqual(S.stageCounts(b, rows()), { pack: 0, pickup: 1, notify: 1 });
});

test('業者（アプレ・スターバイヤーズ）は、販売管理・発送まで業者が行う。売れても、発送の流れに入らない。売れた・売れ残りは出品状況で記録', () => {
  let b = L.listBatch(L.emptyBoard(), rows(), { codes: ['D'], sites: ['starbuyers'], at: day(10) }).board;
  assert.equal(L.siteOf('starbuyers').vendorShips, true);
  assert.equal(L.siteOf('yahoo').vendorShips, undefined);
  const id = idOf(b, 'D');
  b = L.markSold(b, id, { at: NOW }).board;
  assert.equal(S.shipStageOf(L.listingsOf(b, 'D')[0]), null);
  assert.deepEqual(S.awaitingPack(b, rows()), []);
  let u = L.listBatch(L.emptyBoard(), rows(), { codes: ['D'], sites: ['apre'], at: day(10) }).board;
  u = L.markUnsold(u, idOf(u, 'D'), { at: NOW, by: '小川 直樹' }); // 売れ残って、倉庫に戻った
  assert.equal(L.listingsOf(u, 'D')[0].status, 'unsold');
  assert.equal(L.itemState(L.listingsOf(u, 'D'), null, '2026-12-07').key, 'none'); // 再出品できる
});

test('見本: 古い売却は、発送連絡まで済み。最近の売却は梱包待ち', () => {
  const s = buildSample(NOW);
  const b = L.demoBoard(W.buildRows(s, NOW), M, NOW);
  const sold = b.listings.filter((l) => l.status === 'sold');
  assert.ok(sold.some((l) => S.shipStageOf(l) === 'done') && sold.some((l) => S.shipStageOf(l) === 'pack'));
});

test('画面: 発送は、手順のタブ（① 売れたかの確認 → ② 梱包 → ③ 集荷 → ④ 発送連絡）で、1つずつ出す', async () => {
  const { shipTab } = await import('../warehouse/shipTab.js');
  let b = board();
  const sh = (step) => ({ step, last: null, f: {}, site: '', checked: {} });
  const steps = shipTab(rows(), b, sh('confirm'), NOW);
  for (const t of ['① 売れたかの確認', '② 梱包', '③ 集荷', '④ 発送連絡', 'data-sh-step="pack"', 'ヤフオクの落札状況を取得（API）']) assert.ok(steps.includes(t), t);
  const pack = shipTab(rows(), b, sh('pack'), NOW);
  for (const t of ['梱包待ち（3点）', 'QRで照合', 'data-sh-check', 'data-sh-pack', '梱包した（発送待ちへ）']) assert.ok(pack.includes(t), t);
  assert.ok(!pack.includes('data-sh-scan-input') && !pack.includes('data-sh-site="apre"')); // 行を探すための読み取りはない。業者は、発送の画面に出さない
  const checked = shipTab(rows(), b, { ...sh('pack'), checked: { [idOf(b, 'A')]: 'A', [idOf(b, 'B')]: 'C' } }, NOW);
  assert.ok(checked.includes('照合OK') && checked.includes('違う商品'));
  assert.ok(!pack.includes('ヤフオクの落札状況を取得'));
  b = S.packListing(b, idOf(b, 'A'), { carrier: 'yamato', tracking: '4321-1', checkedCode: 'A', at: NOW }).board;
  const pickup = shipTab(rows(), b, sh('pickup'), NOW);
  for (const t of ['ヤマト運輸（1点）', 'data-sh-pickup="yamato"', '集荷に渡した']) assert.ok(pickup.includes(t), t);
  b = S.pickup(b, rows(), 'yamato', { at: NOW }).board;
  const notify = shipTab(rows(), b, sh('notify'), NOW);
  for (const t of ['発送連絡待ち（1点）', 'winner_A', '4321-1', 'data-sh-notify', '連絡した']) assert.ok(notify.includes(t), t);
  const done = shipTab(rows(), b, sh('done'), NOW);
  assert.ok(done.includes('発送済み'));
  for (const h of [steps, pack, pickup, notify, done]) assert.ok(!h.includes('undefined') && !h.includes('NaN'));
});
