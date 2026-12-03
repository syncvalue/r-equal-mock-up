// クーリングオフの返金（2026-12-03）: お客様から、買取代金の返金（所定の口座への入金）を、経理部が1件ずつ確かめる。
// 入金を確かめると、倉庫が返送する（通常）。入金前に先に返却したもの（例外）は、入金が確かめられるまで、いちばん上に赤で出し続ける（取りっぱぐれを防ぐ）。
import { refundRows, reasonOf } from '../src/warehouse.js';
import { helpIcon } from '../src/help.js';
import { yen, esc } from '../src/format.js';
import { card } from './ui.js';

const TH = 'text-left text-slate-700 bg-slate-200 border-b-2 border-slate-300';
const FILTERS = [['unpaid', '未入金'], ['paid', '入金済み'], ['all', 'すべて']];
const mdTime = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export function refundTab(c, rows) {
  const f = c.st.refund;
  const unpaid = rows.filter((r) => !r.paid);
  const early = unpaid.filter((r) => r.early);
  const n = { unpaid: unpaid.length, paid: rows.length - unpaid.length, all: rows.length };
  const list = rows.filter((r) => f === 'all' || (f === 'paid') === r.paid);
  const stateCell = (r) => {
    if (r.paid) return `<span class="rounded bg-teal-100 text-teal-700 text-xs font-bold px-2 py-0.5">入金済み</span><div class="text-xs text-slate-500">${mdTime(r.paidAt)}　${esc(r.paidBy)}</div>${r.done ? '<div class="text-xs text-slate-500">クーリングオフ完了</div>' : `<button class="text-xs underline text-slate-500" data-refund-undo="${esc(r.id)}">取り消す</button>`}`;
    const head = r.early
      ? `<div class="text-xs font-bold text-rose-700">⚠ 入金前に返却済み（${r.earlyDays}日経過）</div>${r.earlyNote ? `<div class="text-[11px] text-rose-800 max-w-[18rem] whitespace-normal">理由: ${esc(r.earlyNote)}</div>` : ''}`
      : '<div class="text-xs text-amber-800">入金待ち（入金を確かめたら、倉庫が返送します）</div>';
    return `${head}${r.waitingAnswer ? '<div class="text-xs text-slate-500">同じ契約に、倉庫の回答待ちがあります</div>' : `<button class="b b-pri !min-h-0 !py-1.5 !px-3 text-sm mt-1" data-refund-done="${esc(r.id)}">入金を確認した</button>`}`;
  };
  const line = (r) => `<tr class="border-b align-top ${r.early && !r.paid ? '!bg-rose-50' : ''}">
    <td>${mdTime(r.requestedAt)}<div class="text-xs text-slate-500">依頼 ${esc(r.key)}</div></td>
    <td><b>${esc(r.customerName)} 様</b>${r.phone ? `<div class="text-xs text-slate-500">${esc(r.phone)}</div>` : ''}</td>
    <td class="!whitespace-normal max-w-[18rem]"><div class="text-xs">${esc(r.names.slice(0, 2).join('、'))}${r.names.length > 2 ? ` ほか${r.names.length - 2}点` : ''}</div><div class="text-[11px] text-slate-500">${esc(reasonOf(r.reason).label)}</div></td>
    <td class="text-right font-bold">${yen(r.amount)}</td>
    <td>${r.shipped ? '返送済み' : '<span class="text-slate-500">まだ（入金待ち）</span>'}</td>
    <td>${stateCell(r)}</td></tr>`;
  return `
  ${early.length ? `<div class="rounded-xl border-2 border-rose-500 bg-rose-50 p-3 text-rose-800"><b class="text-lg">入金前に返却したのに、まだ入金がない契約が ${early.length} 件あります（${yen(early.reduce((s, r) => s + r.amount, 0))}）</b>${helpIcon('お客様の事情で、入金の前に商品を先に返したものです。入金が確かめられるまで、ここに出し続けます。入金が遅れているときは、コールセンターからお客様に連絡します。')}</div>` : ''}
  <div class="flex flex-wrap gap-3">
    ${card('未入金', `${n.unpaid}件`, n.unpaid ? 'text-amber-700' : '')}
    ${card('うち、入金前に返却済み', `${early.length}件`, early.length ? 'text-rose-700' : '')}
    ${card('未入金の合計', yen(unpaid.reduce((s, r) => s + r.amount, 0)))}
  </div>
  <section class="rounded-xl bg-white border p-4 space-y-3">
    <div class="flex flex-wrap items-center gap-2">
      <h2 class="font-bold text-lg mr-2">クーリングオフの返金（お客様からの入金）${helpIcon('クーリングオフでは、お客様に買取代金を、所定の口座に返金していただきます。口座で入金を確かめたら「入金を確認した」を押します。入金を確かめると、倉庫が商品を返送します。\n同じ契約の商品が複数の倉庫に分かれていても、入金は契約ごとに1回です。')}</h2>
      ${FILTERS.map(([k, l]) => `<button class="b b-sec !min-h-0 !py-1 text-sm ${f === k ? 'on' : ''}" data-refund-filter="${k}">${l}（${n[k]}）</button>`).join('')}
    </div>
    <div class="overflow-x-auto"><table class="w-full text-sm border border-slate-200 rounded">
      <thead><tr class="${TH}"><th>受付</th><th>お客様</th><th>商品・理由</th><th class="text-right">返金額</th><th>返送</th><th>入金</th></tr></thead>
      <tbody class="[&>tr:nth-child(even)]:bg-slate-50">${list.map(line).join('') || `<tr><td colspan="6" class="text-slate-400">${f === 'unpaid' ? '入金待ちの返金はありません' : '該当する返金はありません'}</td></tr>`}</tbody>
    </table></div>
  </section>`;
}
