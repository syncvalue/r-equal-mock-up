import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const S = await import('../src/listingSites.js');

test('出品先のマスタ: 初期値は5つ。追加・変更・無効にでき、保存して読める。業者へ出荷の出品先は、業者が発送まで行う', () => {
  assert.deepEqual(S.loadSites().map((s) => s.label), ['ヤフオク', 'ラクマ', 'メルカリ', 'アプレ', 'スターバイヤーズ']);
  assert.equal(S.loadSites().find((s) => s.key === 'apre').vendorShips, true);
  assert.equal(S.saveSite(S.loadSites(), { label: '', how: 'web' }).reason, 'noLabel');
  assert.equal(S.saveSite(S.loadSites(), { label: 'メルカリ', how: 'web' }).reason, 'dupLabel');
  const r = S.saveSite(S.loadSites(), { label: 'エコリング', how: 'sheet', api: true });
  assert.ok(r.ok);
  assert.deepEqual([r.site.key, r.site.how, r.site.api, r.site.vendorShips, r.site.active], ['S-6', 'sheet', false, true, true]); // 業者へ出荷は、APIなし
  const off = S.setSiteActive(r.list, 'S-6', false);
  assert.ok(S.saveSites(off));
  assert.equal(S.loadSites().find((s) => s.key === 'S-6').active, false);
  const e = S.saveSite(S.loadSites(), { key: 'mercari', label: 'メルカリShops', how: 'web' });
  assert.equal(e.list.find((s) => s.key === 'mercari').label, 'メルカリShops');
});
