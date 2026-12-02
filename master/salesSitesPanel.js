// マスタ管理「出品先」パネル（2026-12-02）。倉庫が商品を出品するところ（ヤフオク・ラクマ・メルカリ・アプレ・スターバイヤーズなど）。今後も増える想定。
import { esc } from '../src/format.js';
import { helpIcon } from '../src/help.js';

export const blankSite = () => ({ key: '', label: '', how: 'web', api: false, noLabel: '' });
export const formFromSite = (s) => ({ key: s.key, label: s.label, how: s.how, api: Boolean(s.api), noLabel: s.noLabel ?? '' });

const badge = (cls, label) => `<span class="rounded-full px-2 py-0.5 text-xs font-bold ${cls}">${esc(label)}</span>`;
const HOW = { web: 'Webに出品（オークション）', sheet: '業者へ出荷（出品リストと商品を渡す。業者が販売管理・発送まで）' };

function table(sites) {
  return `<table class="w-full text-sm"><thead><tr class="text-left text-slate-500 border-b"><th>出品先</th><th>出品のしかた</th><th>API連携</th><th>出品番号の呼び方</th><th>状態</th><th>操作</th></tr></thead><tbody>
    ${sites.map((s) => `<tr class="border-b ${s.active !== false ? '' : 'text-slate-400'}"><td class="font-bold">${esc(s.label)}</td><td class="!whitespace-normal text-xs">${esc(HOW[s.how] ?? s.how)}</td>
      <td>${s.api ? badge('bg-indigo-100 text-indigo-800', 'APIで出品') : '<span class="text-xs text-slate-500">手で（管理画面）</span>'}</td><td class="text-xs">${esc(s.noLabel || '−')}</td>
      <td>${s.active !== false ? badge('bg-teal-100 text-teal-700', '有効') : badge('bg-slate-200 text-slate-700', '無効')}</td>
      <td><button class="b b-sec !min-h-0 !py-1 !px-2 text-xs" data-mss-edit="${esc(s.key)}">編集</button> <button class="b b-sec !min-h-0 !py-1 !px-2 text-xs" data-mss-toggle="${esc(s.key)}">${s.active !== false ? '無効にする' : '有効にする'}</button></td></tr>`).join('')}
  </tbody></table>`;
}

function form(f) {
  return `<div class="rounded-lg border bg-slate-50 p-3 space-y-3">
    <h3 class="font-bold">${f.key ? '出品先の編集' : '出品先の新規登録'}</h3>
    <div class="grid sm:grid-cols-2 gap-3">
      <label class="text-sm font-bold">出品先の名前<input class="inp mt-1 font-normal" data-f="mss.label" value="${esc(f.label)}" placeholder="例: ヤフオク" /></label>
      <label class="text-sm font-bold">出品のしかた<select class="inp mt-1 font-normal" data-f="mss.how">${Object.entries(HOW).map(([k, l]) => `<option value="${k}" ${f.how === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="text-sm font-bold flex items-center gap-2"><input type="checkbox" data-f="mss.api" ${f.api ? 'checked' : ''} ${f.how === 'sheet' ? 'disabled' : ''} /> APIで出品する${helpIcon('APIで、出品先に非公開で登録します（出品番号が返ります）。いまは、ヤフオクだけ実装済みです。\nAPIのない出品先は、管理画面に手でコピペします。')}</label>
      <label class="text-sm font-bold">出品番号の呼び方<input class="inp mt-1 font-normal" data-f="mss.noLabel" value="${esc(f.noLabel)}" placeholder="例: オークションID" /></label>
    </div>
    <div class="flex gap-2"><button class="b b-pri" data-mss-save>${f.key ? '更新する' : '登録する'}</button>${f.key ? '<button class="b b-sec" data-mss-cancel>やめる</button>' : ''}</div>
  </div>`;
}

export function salesSitesPanelHtml({ sites, ui }) {
  return `<section class="rounded-xl border bg-white p-4 space-y-3">
    <h2 class="font-bold text-lg">出品先（${sites.filter((s) => s.active !== false).length}か所）${helpIcon('倉庫が商品を出品するところです。今後も増える想定です。\n無効にした出品先は、出品・絞り込みの選択肢に出ません（これまでの記録は残ります）。')}</h2>
    ${table(sites)}${form(ui.mss)}
  </section>`;
}
