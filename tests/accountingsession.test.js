import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const ss = new Map();
globalThis.sessionStorage = { getItem: (k) => ss.get(k) ?? null, setItem: (k, v) => ss.set(k, String(v)), removeItem: (k) => ss.delete(k) };

const S = await import('../src/accountingSession.js');
const { DEFAULT_EMPLOYEES, accountantsOf } = await import('../src/employees.js');
const { ACCOUNTING_SESSION_KEY, clearTransactions } = await import('../src/store.js');
// 最後の経理担当は名簿の画面では無効にできない（setEmployeeActive の lastActive）ので、直接作る
const inactive = DEFAULT_EMPLOYEES.map((u) => (u.id === 'ac01' ? { ...u, active: false } : u));

test('経理部のログイン: 経理担当のIDで入れる。パスワードは何でもよいが、空は不可。IDの大文字・小文字・前後の空白は問わない', () => {
  const ok = S.login(' AC01 ', 'x', DEFAULT_EMPLOYEES);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.staff, { id: 'ac01', loginId: 'ac01', name: '木村 真理' });
  assert.equal(S.login('ac01', '', DEFAULT_EMPLOYEES).ok, false);
  assert.equal(S.login('ac01', null, DEFAULT_EMPLOYEES).ok, false);
  assert.equal(S.login('nope', 'x', DEFAULT_EMPLOYEES).error, 'IDまたはパスワードが違います');
  assert.equal(S.login('op01', 'x', DEFAULT_EMPLOYEES).ok, false); // オペレーターは経理部に入れない
  assert.equal(S.login('wh01', 'x', DEFAULT_EMPLOYEES).ok, false);
  assert.equal(S.login('ac01', 'x', inactive).ok, false); // 無効な社員は不可
  assert.deepEqual(accountantsOf(DEFAULT_EMPLOYEES).map((s) => s.loginId), ['ac01']);
});

test('経理部のログイン状態: タブを閉じるまで保つ。無効になった・名簿にいない人は、ログアウト扱い', () => {
  assert.equal(S.loadSession(DEFAULT_EMPLOYEES), null);
  S.saveSession('ac01');
  assert.equal(ss.get(ACCOUNTING_SESSION_KEY), 'ac01');
  assert.equal(S.loadSession(DEFAULT_EMPLOYEES).name, '木村 真理');
  assert.equal(S.loadSession(inactive), null);
  assert.equal(S.loadSession([]), null);
  S.clearSession();
  assert.equal(S.loadSession(DEFAULT_EMPLOYEES), null);
});

test('経理部のログイン状態: 取引データの初期化で、ログイン状態も消える', () => {
  S.saveSession('ac01');
  clearTransactions();
  assert.equal(S.loadSession(DEFAULT_EMPLOYEES), null);
});
