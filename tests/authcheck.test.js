import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const A = await import('../src/authCheck.js');
const V = await import('../src/authCheckView.js');
const L = await import('../src/listingBoard.js');

const T0 = new Date(2026, 11, 3, 9, 0).getTime();
const unit = (code, over = {}) => ({ code, name: `商品${code}`, status: 'stored', visitId: `V-${code}`, itemId: code, customerName: '山田 花子', at: T0 - 20 * 86400000, ...over });
const units0 = [unit('A'), unit('B'), unit('C')];

test('真贋の相談: 倉庫が査定部に相談する。本文は必須（前後の空白は取る）。相談中に重ねて相談できない。見つからない商品は不可', () => {
  assert.equal(A.authStatus(units0[0]), 'none');
  assert.equal(A.authTurn(units0[0]), null);
  const r = A.requestAuth(units0, 'A', { text: '  刻印が浅い  ', by: '小川 直樹', at: T0 });
  assert.equal(r.ok, true);
  const a = r.units[0].auth;
  assert.deepEqual([a.status, a.openedAt, a.openedBy], ['open', T0, '小川 直樹']);
  assert.deepEqual(a.messages, [{ from: 'wh', by: '小川 直樹', text: '刻印が浅い', at: T0 }]);
  assert.equal(units0[0].auth, undefined); // 元の状態は変えない
  assert.equal(A.authTurn(r.units[0]), 'hq'); // 査定部の番
  assert.equal(A.requestAuth(units0, 'Z', { text: 'x' }).reason, 'unknown');
  assert.equal(A.requestAuth(units0, 'A', { text: '   ' }).reason, 'empty');
  const again = A.requestAuth(r.units, 'A', { text: 'もう一度' });
  assert.deepEqual([again.ok, again.reason, again.units], [false, 'already', r.units]);
  assert.ok(Object.keys(A.AUTH_REASONS).includes('already') && A.AUTH_STATUS.open === '真贋を相談中');
});

test('やり取り: 相談中だけ、倉庫・査定部が返信できる。最後に話した側の相手の番になる', () => {
  let s = A.requestAuth(units0, 'A', { text: '偽物では？', by: '小川 直樹', at: T0 }).units;
  assert.equal(A.replyAuth(units0, 'A', { from: 'hq', text: 'x' }).reason, 'notOpen');
  assert.equal(A.replyAuth(s, 'Z', { from: 'hq', text: 'x' }).reason, 'unknown');
  assert.equal(A.replyAuth(s, 'A', { from: 'hq', text: ' ' }).reason, 'empty');
  s = A.replyAuth(s, 'A', { from: 'hq', by: '青木', text: ' 裏側の写真をください ', at: T0 + 1 }).units;
  assert.equal(A.authTurn(s[0]), 'wh');
  assert.deepEqual(s[0].auth.messages.at(-1), { from: 'hq', by: '青木', text: '裏側の写真をください', at: T0 + 1 });
  s = A.replyAuth(s, 'A', { from: 'wh', by: '小川 直樹', text: '送りました', at: T0 + 2 }).units;
  assert.equal(A.authTurn(s[0]), 'hq');
  assert.equal(s[0].auth.messages.length, 3);
});

test('判断: 査定部が本物か偽物かを決める。偽物は理由が必須。相談中でなければ判断できない。判断すると誰の番でもない', () => {
  const s = A.requestAuth(units0, 'A', { text: '偽物では？', at: T0 }).units;
  assert.equal(A.decideAuth(units0, 'A', { result: 'genuine' }).reason, 'notOpen');
  assert.equal(A.decideAuth(s, 'Z', { result: 'genuine' }).reason, 'unknown');
  assert.equal(A.decideAuth(s, 'A', { result: 'maybe' }).reason, 'noResult');
  assert.equal(A.decideAuth(s, 'A', { result: 'fake', note: '  ' }).reason, 'noNote');
  const g = A.decideAuth(s, 'A', { result: 'genuine', by: '青木', at: T0 + 5 });
  assert.equal(g.ok, true);
  assert.deepEqual([g.units[0].auth.status, g.units[0].auth.decidedAt, g.units[0].auth.decidedBy, g.units[0].auth.note], ['genuine', T0 + 5, '青木', '']);
  assert.equal(g.units[0].auth.messages.at(-1).from, 'system');
  assert.ok(g.units[0].auth.messages.at(-1).text.includes('本物（出品してよい）'));
  assert.equal(A.authTurn(g.units[0]), null);
  const f = A.decideAuth(s, 'A', { result: 'fake', note: ' 刻印の書体が違う ', by: '青木', at: T0 + 5 });
  assert.equal(f.units[0].auth.status, 'fake');
  assert.equal(f.units[0].auth.note, '刻印の書体が違う');
  assert.ok(f.units[0].auth.messages.at(-1).text.includes('偽物（出品しない）') && f.units[0].auth.messages.at(-1).text.includes('刻印の書体が違う'));
  assert.equal(A.decideAuth(f.units, 'A', { result: 'genuine' }).reason, 'notOpen'); // 判断済みは、もう一度判断できない
  assert.equal(A.replyAuth(f.units, 'A', { from: 'wh', text: 'x' }).reason, 'notOpen');
});

test('再相談: 判断済みのものも、もう一度相談できる。前のやり取りは残し、区切りの記録を入れる。判断の記録は消える', () => {
  let s = A.requestAuth(units0, 'A', { text: '1回目', at: T0 }).units;
  s = A.decideAuth(s, 'A', { result: 'genuine', by: '青木', at: T0 + 1 }).units;
  const r = A.requestAuth(s, 'A', { text: '2回目', by: '中島 里奈', at: T0 + 2 });
  assert.equal(r.ok, true);
  const a = r.units[0].auth;
  assert.equal(a.status, 'open');
  assert.deepEqual(a.messages.map((m) => m.from), ['wh', 'system', 'system', 'wh']);
  assert.equal(a.messages[2].text, 'もう一度、相談しました');
  assert.deepEqual([a.openedAt, a.openedBy, a.decidedAt, a.note], [T0 + 2, '中島 里奈', undefined, undefined]);
  assert.equal(A.authTurn(r.units[0]), 'hq');
});

test('査定部の一覧と件数: 相談中／判断済み／すべて。査定部の番を先に、相談の古い順。メニューの件数は誰の番かで数える', () => {
  let s = A.requestAuth(units0, 'A', { text: 'a', at: T0 + 10 }).units;
  s = A.requestAuth(s, 'B', { text: 'b', at: T0 + 20 }).units;
  s = A.requestAuth(s, 'C', { text: 'c', at: T0 + 5 }).units;
  s = A.replyAuth(s, 'C', { from: 'hq', text: '写真をください', at: T0 + 30 }).units; // C は倉庫の番
  assert.deepEqual(A.authQueue(s).map((u) => u.code), ['A', 'B', 'C']);
  assert.equal(A.hqTurnCount(s), 2);
  assert.equal(A.whTurnCount(s), 1);
  assert.equal(A.whTurnCount(s, new Set(['A', 'B'])), 0); // 倉庫ごとの商品だけ数える
  assert.equal(A.whTurnCount(s, new Set(['C'])), 1);
  s = A.decideAuth(s, 'A', { result: 'genuine', at: T0 + 40 }).units;
  s = A.decideAuth(s, 'C', { result: 'fake', note: 'x', at: T0 + 50 }).units;
  assert.deepEqual(A.authQueue(s, 'open').map((u) => u.code), ['B']);
  assert.deepEqual(A.authQueue(s, 'done').map((u) => u.code), ['C', 'A']); // 判断の新しい順
  assert.deepEqual(A.authQueue(s, 'all').map((u) => u.code).sort(), ['A', 'B', 'C']);
  assert.equal(A.authQueue(s, 'all')[0].code, 'B'); // 査定部の番が先
  assert.deepEqual([A.hqTurnCount(s), A.whTurnCount(s)], [1, 0]); // 判断済みは数えない（B だけ）
  assert.deepEqual(A.authQueue([unit('X')]), []);
});

test('デモ: 在庫の商品2点に倉庫からの相談を入れる。1点目には、買取のときの査定依頼のやり取りを付ける', () => {
  const us = [unit('P', { status: 'pending' }), unit('A'), unit('B'), unit('C'), unit('N', { visitId: '' })];
  const d = A.demoAuth(us, T0, '小川 直樹');
  assert.deepEqual(d.units.filter((u) => u.auth).map((u) => u.code), ['A', 'B']);
  assert.ok(d.units.filter((u) => u.auth).every((u) => A.authTurn(u) === 'hq' && u.auth.openedBy === '小川 直樹'));
  assert.equal(d.appraisals.length, 1);
  assert.deepEqual([d.appraisals[0].visitId, d.appraisals[0].itemId], ['V-A', 'A']);
  assert.deepEqual(A.demoAuth([], T0), { units: [], appraisals: [] });
});

test('表示: 状態のバッジ（相談中は⚠つき。属性を渡すとボタン）。やり取りは自分の発言を右に、記録は中央に。本文はエスケープする', () => {
  assert.equal(V.authBadge(unit('A')), '');
  let s = A.requestAuth(units0, 'A', { text: '<b>偽物</b>？', by: '小川 直樹', at: T0 }).units;
  const badge = V.authBadge(s[0]);
  assert.ok(badge.startsWith('<span') && badge.includes('⚠ 真贋を相談中'));
  assert.ok(V.authBadge(s[0], 'data-auth="A"').startsWith('<button') && V.authBadge(s[0], 'data-auth="A"').includes('data-auth="A"'));
  s = A.replyAuth(s, 'A', { from: 'hq', by: '青木', text: '確認します', at: T0 + 60000 }).units;
  s = A.decideAuth(s, 'A', { result: 'fake', note: '刻印', at: T0 + 120000 }).units;
  assert.ok(V.authBadge(s[0]).includes('偽物（出品しない）') && !V.authBadge(s[0]).includes('⚠'));
  const wh = V.authBubbles(s[0], 'wh');
  assert.ok(wh.includes('&lt;b&gt;偽物&lt;/b&gt;') && !wh.includes('<b>偽物'));
  assert.ok(wh.includes('倉庫 小川 直樹') && wh.includes('査定部 青木') && wh.includes('12/3 09:00'));
  const parts = (html) => html.split('<div class="flex ').slice(1).map((x) => x.slice(0, x.indexOf('"')));
  assert.deepEqual(parts(wh), ['justify-end', 'justify-start', 'justify-center']);
  assert.deepEqual(parts(V.authBubbles(s[0], 'hq')), ['justify-start', 'justify-end', 'justify-center']);
  assert.equal(V.authBubbles(unit('X'), 'wh'), '');
});

test('出品できない理由: 真贋の相談中・偽物は出品できない。本物と判断されたら出品できる', () => {
  const row = (auth) => ({ unit: unit('A', auth ? { auth } : {}), stage: 'stock', cooling: false, canList: true });
  assert.equal(L.listReason(row(null), []), null);
  assert.equal(L.listReason(row({ status: 'open', messages: [] }), []), 'authOpen');
  assert.equal(L.listReason(row({ status: 'fake', messages: [] }), []), 'fake');
  assert.equal(L.listReason(row({ status: 'genuine', messages: [] }), []), null);
  assert.equal(L.listReason(row({ status: 'open', messages: [] }), [{ status: 'registered', site: 'yahoo' }]), 'registered'); // 登録済みが先
  assert.ok(L.REASONS.authOpen.includes('相談中') && L.REASONS.fake.includes('偽物'));
  const rows = [row({ status: 'open', messages: [] }), { ...row(null), unit: unit('B') }];
  assert.deepEqual(L.unlistedStock(rows, L.emptyBoard()).map((r) => r.unit.code), ['B']);
});
