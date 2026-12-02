// 入金管理（2026-12-03）: 落札済みの商品のうち、未入金のものを一覧にし、1件ずつ入金を確かめて「入金済み」にする
import { filterReceipts, receiptCounts, LATE_DAYS } from '../src/salePayment.js';
import { SITES } from '../src/listingBoard.js';
import { helpIcon } from '../src/help.js';
import { yen, esc } from '../src/format.js';
import { card } from './ui.js';

const TH = 'text-left text-slate-700 bg-slate-200 border-b-2 border-slate-300';
const fmtDateTime = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const FILTERS = [['unpaid', '未入金'], ['paid', '入金済み'], ['all', 'すべて']];

export function receiptTab(c, rows) {
  const f = c.st.receipt;
  const n = receiptCounts(rows);
  const sites = [...new Set([...SITES.map((x) => x.label), ...rows.map((r) => r.site)])]; // 入金元は、出品先のマスタのすべて（落札がまだない出品先も選べる）
  const list = filterReceipts(rows, f);
  const line = (r) => `<tr class="border-b ${r.late ? '!bg-rose-50' : ''}">
    <td>${r.soldAt ? fmtDateTime(r.soldAt) : '—'}${r.paid ? '' : `<div class="text-xs ${r.late ? 'text-rose-700 font-bold' : 'text-slate-500'}">${r.days ?? 0}日経過${r.late ? '（要確認）' : ''}</div>`}</td>
    <td><b>${esc(r.code)}</b><div class="text-xs text-slate-600 max-w-[16rem] truncate">${esc(r.name)}</div></td>
    <td>${esc(r.site)}${r.listingNo ? `<div class="text-xs text-slate-500">${esc(r.listingNo)}</div>` : ''}</td>
    <td>${esc(r.buyer) || '<span class="text-slate-400">—</span>'}</td>
    <td>${esc(r.payment) || '<span class="text-slate-400">—</span>'}</td>
    <td class="text-right font-bold">${yen(r.price)}</td>
    <td>${r.paid
    ? `<span class="rounded bg-teal-100 text-teal-700 text-xs font-bold px-2 py-0.5">入金済み</span><div class="text-xs text-slate-500">${fmtDateTime(r.paid.at)}　${esc(r.paid.by)}</div><button class="text-xs underline text-slate-500" data-receipt-undo="${esc(r.id)}">取り消す</button>`
    : `<button class="b b-pri !min-h-0 !py-1.5 !px-3 text-sm" data-receipt-done="${esc(r.id)}">入金済みにする</button>`}</td>
  </tr>`;
  return `
  <div class="flex flex-wrap gap-3">
    ${card('未入金', `${n.unpaid}件`, n.unpaid ? 'text-amber-700' : '')}
    ${card(`要確認（落札から${LATE_DAYS}日以上）`, `${n.late}件`, n.late ? 'text-rose-700' : '')}
    ${card('未入金の合計', yen(n.unpaidAmount))}
    ${card('入金済み', `${n.paid}件`)}
  </div>
  <section class="rounded-xl bg-white border p-4 space-y-3">
    <div class="flex flex-wrap items-center gap-2">
      <h2 class="font-bold text-lg mr-2">落札済みの商品の入金${helpIcon('出品先で売れた（落札された）商品です。購入者からの入金を、出品先の管理画面・口座で確かめて、1件ずつ「入金済みにする」を押します。間違えたときは「取り消す」で未入金に戻せます。')}</h2>
      ${FILTERS.map(([k, l]) => `<button class="b b-sec !min-h-0 !py-1 text-sm ${f.filter === k ? 'on' : ''}" data-receipt-filter="${k}">${l}（${n[k]}）</button>`).join('')}
    </div>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <label>入金元 <select class="rounded border border-slate-400 px-2 py-1" data-receipt-site><option value="">すべて</option>${sites.map((s) => `<option ${f.site === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
      <span>入金日 <input type="date" class="rounded border border-slate-400 px-2 py-1" data-receipt-from value="${esc(f.from)}" max="${esc(f.to || '')}" /> 〜 <input type="date" class="rounded border border-slate-400 px-2 py-1" data-receipt-to value="${esc(f.to)}" min="${esc(f.from || '')}" />${helpIcon('入金を確かめた日（入金済みにした日）で絞り込みます。入金日で絞り込むと、未入金の商品は出ません。')}</span>
      ${f.site || f.from || f.to ? `<button class="text-xs underline text-slate-500" data-receipt-clear>絞り込みを外す</button>` : ''}
      ${f.from || f.to ? `<span class="ml-auto">表示中の入金の合計 <b>${yen(list.filter((r) => r.paid).reduce((n, r) => n + r.paid.amount, 0))}</b>（${list.filter((r) => r.paid).length}件）</span>` : ''}
    </div>
    <div class="overflow-x-auto"><table class="w-full text-sm border border-slate-200 rounded">
      <thead><tr class="${TH}"><th>落札日時</th><th>商品（シールNo.）</th><th>入金元（出品先）</th><th>落札者</th><th>支払い方法</th><th class="text-right">落札額</th><th>入金</th></tr></thead>
      <tbody class="[&>tr:nth-child(even)]:bg-slate-50">${list.map(line).join('') || `<tr><td colspan="7" class="text-slate-400">${f.filter === 'unpaid' ? '未入金の商品はありません' : '該当する商品はありません'}</td></tr>`}</tbody>
    </table></div>
  </section>`;
}
