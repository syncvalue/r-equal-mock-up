// 出品先のマスタ（2026-12-02。今後も増える想定）。マスタ管理の「出品先」で、追加・変更・有効/無効にする。
// how: web（Webに出品する。オークション）／sheet（業者へ出荷。出品リストと商品を渡す。業者が販売管理・発送まで行う）
// api: APIで出品する（いまは、ヤフオクだけ実装済み。ほかの出品先に付けても、モックは出品番号を作るだけ）。noLabel: 出品番号の呼び方
export const SITES_KEY = 'rq-mock-sales-sites';

export const DEFAULT_SITES = [
  { key: 'yahoo', label: 'ヤフオク', how: 'web', api: true, noLabel: 'オークションID', active: true },
  { key: 'rakuma', label: 'ラクマ', how: 'web', api: false, noLabel: '', active: true }, // 楽天＝ラクマ。手で連携
  { key: 'mercari', label: 'メルカリ', how: 'web', api: false, noLabel: '', active: true },
  { key: 'apre', label: 'アプレ', how: 'sheet', api: false, noLabel: '', active: true },
  { key: 'starbuyers', label: 'スターバイヤーズ', how: 'sheet', api: false, noLabel: '', active: true },
];
// 業者へ出荷する出品先は、業者が販売管理・発送まで行う
const norm = (s) => ({ ...s, vendorShips: s.how === 'sheet' ? true : undefined });

const valid = (v) => Array.isArray(v) && v.length > 0 && v.every((s) => s && s.key && s.label && ['web', 'sheet'].includes(s.how));
export function loadSites() {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(SITES_KEY) ?? 'null');
    return (valid(v) ? v : DEFAULT_SITES).map(norm);
  } catch {
    return DEFAULT_SITES.map(norm);
  }
}
export function saveSites(list) {
  try {
    globalThis.localStorage.setItem(SITES_KEY, JSON.stringify(list.map(({ vendorShips, ...s }) => s)));
    return true;
  } catch {
    return false;
  }
}

// 登録・変更。reason: noLabel／badHow／dupLabel。新規は key を採番（S-連番）
export function saveSite(list, form) {
  const label = String(form.label ?? '').trim();
  if (!label) return { ok: false, list, reason: 'noLabel' };
  if (!['web', 'sheet'].includes(form.how)) return { ok: false, list, reason: 'badHow' };
  if (list.some((s) => s.label === label && s.key !== form.key)) return { ok: false, list, reason: 'dupLabel' };
  const site = norm({ key: form.key || `S-${list.length + 1}`, label, how: form.how, api: form.how === 'web' && Boolean(form.api), noLabel: String(form.noLabel ?? '').trim(), active: form.key ? list.find((s) => s.key === form.key)?.active ?? true : true });
  return { ok: true, list: form.key ? list.map((s) => (s.key === form.key ? site : s)) : [...list, site], site };
}
export const setSiteActive = (list, key, active) => list.map((s) => (s.key === key ? { ...s, active } : s));
