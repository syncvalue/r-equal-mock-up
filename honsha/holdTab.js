// 査定部「持ち帰り査定」の画面（HQ-06）。現場で査定できず、鑑定士がお預かりして持ち帰った商品を、
// 実物を見て査定し、想定販売価格と買取金額を確定する。確定すると、鑑定士がお客様に連絡して、成約・不成約を記録する。
// 画面の部品だけ（状態は honsha.js が持つ）。判定は src/holds.js。
import { yen, fmtDateTime, esc } from '../src/format.js';
import { PRODUCTS } from '../src/data.js';
import { helpIcon } from '../src/help.js';
import { moneyInputHtml } from '../src/moneyInput.js';
import { suggestedPrice, rateLabel, accessoryText, remarkText, PURCHASE_RATE } from '../src/purchaseRate.js';
import { holdItemPrice, appraisalReady } from '../src/holds.js';

export const HD_FILTERS = [['pending', '査定待ち'], ['done', '査定済み・回答']];
const ST_CLS = { 査定待ち: 'bg-amber-100 text-amber-800', 査定済み: 'bg-slate-100 text-slate-900', 成約: 'bg-teal-100 text-teal-700', 不成約: 'bg-slate-200 text-slate-700' };
const inFilter = (h, f) => (f === 'pending' ? h.status === '査定待ち' : h.status !== '査定待ち');
const badge = (st) => `<span class="rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${ST_CLS[st]}">${st === '査定済み' ? '査定済み（鑑定士の連絡待ち）' : st}</span>`;

function listPane(holds, filter, sel) {
  const rows = holds.filter((h) => inFilter(h, filter)).sort((a, b) => a.at - b.at);
  return `
  <aside class="bg-white border-r overflow-y-auto">
    <div class="p-3 border-b bg-slate-50 space-y-2">
      <div class="flex items-center justify-between"><b>持ち帰り査定の一覧</b>${helpIcon('現場の鑑定士も、リモートの査定部も査定できず、鑑定士がお預かりして持ち帰った商品です。実物を見て、金額を確定します。')}</div>
      <div class="flex gap-1">${HD_FILTERS.map(([k, l]) => `<button class="flex-1 rounded border px-2 py-1 text-sm font-bold ${filter === k ? 'bg-teal-700 text-white border-teal-700' : 'bg-white'}" data-hd-filter="${k}">${l} ${holds.filter((h) => inFilter(h, k)).length}</button>`).join('')}</div>
    </div>
    ${rows.length ? rows.map((h) => `
    <button class="w-full text-left p-3 border-b hover:bg-slate-50 ${h.id === sel ? 'bg-slate-100' : ''}" data-hd-open="${esc(h.id)}">
      <div class="flex justify-between items-center gap-2"><b class="truncate">${esc(h.customer.name)} 様</b>${badge(h.status)}</div>
      <div class="text-xs text-slate-500">鑑定士 ${esc(h.staff)} ／ お預かり ${fmtDateTime(h.at)}</div>
      <div class="text-sm truncate">${h.items.map((i) => esc(i.name)).join('、')}</div>
    </button>`).join('') : `<p class="p-6 text-slate-400 text-sm">${filter === 'pending' ? '査定待ちの商品はありません' : 'まだありません'}</p>`}
  </aside>`;
}

function itemCard(h, i) {
  const m = PRODUCTS.find((p) => p.id === i.id);
  const edit = h.status === '査定待ち';
  const price = edit ? holdItemPrice(i) : i.price;
  const r = rateLabel(price, i.expectedPrice);
  const base = (PURCHASE_RATE * 10).toFixed(0);
  return `<div class="rounded-lg border-2 ${edit && !(i.expectedPrice > 0) ? 'border-rose-300' : 'border-slate-200'} bg-white p-3 space-y-2">
    <div class="flex justify-between items-baseline gap-2"><b class="text-lg">${esc(i.name)}</b><span class="text-sm text-slate-500">${esc(i.category)}</span></div>
    ${i.photos?.length ? `<div class="grid grid-cols-6 gap-1">${i.photos.map((p, k) => `<img src="${p}" alt="写真${k + 1}" class="w-full aspect-square object-cover rounded border" />`).join('')}</div>` : ''}
    <dl class="grid grid-cols-[6rem_1fr] gap-x-2 gap-y-0.5 text-sm">
      <dt class="text-slate-500">鑑定士の記録</dt><dd class="font-bold">ランク${esc(i.rank)} ／ ${i.qty}点${i.fieldPrice ? ` ／ 現場の目安 ${yen(i.fieldPrice)}` : ''}</dd>
      <dt class="text-slate-500">付属品</dt><dd>${esc(accessoryText(i))}</dd>
      <dt class="text-slate-500">備考</dt><dd>${esc(remarkText(i)) || '<span class="text-slate-400">なし</span>'}</dd>
      ${m ? `<dt class="text-slate-500">参考値（1点）</dt><dd>マスタ ${yen(m.range.min)}〜${yen(m.range.max)} ／ 過去実績 ${yen(m.history.min)}〜${yen(m.history.max)}</dd>` : ''}
    </dl>
    ${edit ? `<div class="grid grid-cols-2 gap-3">
      <label class="text-sm font-bold space-y-1 block">想定販売価格（${i.qty}点分）<span class="ml-1 rounded bg-rose-100 text-rose-700 px-1.5 py-0.5 text-xs">必須</span>
        ${moneyInputHtml({ attrs: `data-hd-ep="${esc(i.id)}"`, value: i.expectedPrice || 0, placeholder: '実物を見て入力', cls: 'w-full border rounded px-3 py-1.5 font-normal' })}</label>
      <label class="text-sm font-bold space-y-1 block">買取金額（${i.qty}点分）<span class="font-normal text-xs text-slate-500">空なら${base}掛け</span>
        ${moneyInputHtml({ attrs: `data-hd-price="${esc(i.id)}"`, value: i.price || 0, placeholder: i.expectedPrice ? `${yen(suggestedPrice(i.expectedPrice))}（${base}掛け）` : `想定販売価格の${base}掛け`, cls: 'w-full border rounded px-3 py-1.5 font-normal' })}</label>
    </div>` : `<div class="text-sm">想定販売価格 <b>${yen(i.expectedPrice)}</b> ／ 買取金額 <b class="text-lg">${yen(i.price)}</b>${r ? `（${r.text}）` : ''}${h.status === '成約' ? (i.sell ? ' <span class="text-teal-700 font-bold">売る</span>' : ' <span class="text-slate-500 font-bold">売らない</span>') : ''}</div>`}
  </div>`;
}

function detailPane(h, note) {
  if (!h) return '<main class="p-10 text-slate-400 text-center">左の一覧から選んでください</main>';
  const edit = h.status === '査定待ち';
  return `
  <main class="p-5 overflow-y-auto space-y-3">
    <div class="flex justify-between items-end gap-3">
      <div><h1 class="text-2xl font-bold">${esc(h.customer.name)} 様 <span class="text-base font-normal text-slate-500">鑑定士 ${esc(h.staff)}</span></h1>
        <p class="text-sm text-slate-500">お預かり ${fmtDateTime(h.at)} ／ ${esc(h.customer.address)}</p></div>${badge(h.status)}</div>
    ${h.items.map((i) => itemCard(h, i)).join('')}
    ${edit ? `<div class="rounded-lg border bg-white p-3 space-y-2">
      <label class="block text-sm font-bold">鑑定士へのメモ（任意）<textarea class="w-full border rounded px-3 py-2 mt-1 font-normal" rows="2" data-hd-note placeholder="査定の根拠、お客様に伝えてほしいことなど">${esc(note)}</textarea></label>
      <button class="w-full bg-teal-600 text-white font-bold rounded py-3 disabled:opacity-40" data-hd-confirm="${esc(h.id)}" ${appraisalReady(h) ? '' : 'disabled'}>この金額で査定を確定し、鑑定士に知らせる</button>
      ${appraisalReady(h) ? '' : '<p class="text-xs text-rose-700 font-bold">すべての商品に、想定販売価格を入れてください</p>'}
    </div>` : `<div class="rounded-lg border bg-white p-3 text-sm space-y-1">
      ${h.appraisal ? `<div>査定 ${esc(h.appraisal.by)}（${fmtDateTime(h.appraisal.at)}）${h.appraisal.note ? `：${esc(h.appraisal.note)}` : ''}</div>` : ''}
      ${h.result ? `<div class="font-bold">${h.status === '成約' ? `成約 ${yen(h.result.total)}（鑑定士が、あらためて訪問して契約・お支払い）` : `不成約：${esc(h.result.reason)}（商品をお返しする）`}　<span class="font-normal text-slate-500">${fmtDateTime(h.result.at)} ${esc(h.result.by)}</span></div>` : '<div class="text-slate-500">鑑定士が、お客様に連絡して回答を記録するのを待っています</div>'}
    </div>`}
  </main>`;
}

export const holdTab = ({ holds, filter, sel, note }) => `<div class="grid grid-cols-[22rem_1fr] h-full min-h-0">${listPane(holds, filter, sel)}${detailPane(holds.find((h) => h.id === sel), note)}</div>`;
