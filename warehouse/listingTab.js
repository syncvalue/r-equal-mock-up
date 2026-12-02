// 出品状況（たたき）: 出品したあとの画面。各商品が、どの出品先に・いつ・誰の作業で出品されているかを一覧で見る（出品番号つき）。
// 売れたら「先に売れた方が優先」: ほかの出品先の取り下げ、後から売れた出品先の購入者へのキャンセル連絡を、要対応として出す。出品作業の記録も出す。
// 出品の作業は「出品する」（prepTab.js）。ロジックは src/listingBoard.js。既存の「販売（出品）」タブ（いったん非表示）・売上管理とは、まだ連動しない（検討用）。
import { activeSites, siteOf, roundOf, LISTING_STATUS, REASONS, VIA_LABEL, boardRows, boardCounts, filterBoard, todos, openBySite, listingsOf, workLog } from '../src/listingBoard.js';
import { yen, esc } from '../src/format.js';
import { helpIcon } from '../src/help.js';
import { dateOf } from '../src/warehouse.js';
import { weekLabel } from '../src/salesCycle.js';
import { badge, md, mdTime } from './ui.js';

const STATE_CLS = {
  todo: 'bg-rose-100 text-rose-800', scheduled: 'bg-sky-100 text-sky-800', multi: 'bg-indigo-100 text-indigo-800', listed: 'bg-teal-100 text-teal-800', handed: 'bg-amber-100 text-amber-800',
  sold: 'bg-slate-200 text-slate-800', none: 'bg-white text-slate-600 border', cooling: 'bg-slate-100 text-slate-500',
};
const FILTERS = [['all', 'すべて'], ['todo', '要対応'], ['none', '未出品'], ['scheduled', '登録済み（非公開）'], ['listed', '出品中'], ['multi', '2か所以上'], ['handed', '業者へ出荷済み'], ['sold', '売れた'], ['cooling', '保管中']];
const mini = 'rounded border px-1.5 py-0.5 text-[11px] font-bold leading-tight';
const d = (ms) => md(dateOf(ms));
// 一覧の状態の表示。2か所以上は、か所の数も出す
const stateText = (r) => (r.state.key === 'cooling' ? `保管中（${md(r.row.coolEnd)}まで）` : r.state.key === 'multi' ? `${r.listings.filter((l) => l.status === 'active').length}か所に出品中` : r.state.label);

// 出品番号（ヤフオクのオークションID・ラクマの商品番号）と、出品作業をした人・日時。どの状態でも出す
const who = (l) => `<div class="text-[11px] text-slate-500" title="出品作業: ${esc(mdTime(l.listedAt))} ${esc(l.by)}（${esc(VIA_LABEL[l.via] ?? '')}）">${esc(mdTime(l.listedAt))} ${esc(l.by)}${l.via === 'api' ? ' <span class="rounded bg-indigo-100 text-indigo-800 px-1 font-bold">API</span>' : ''}</div>`;
const no = (l) => (l.listingNo ? `<div class="text-[11px] font-mono text-slate-700 select-all" title="${esc(siteOf(l.site).noLabel)}">${esc(siteOf(l.site).noLabel)} ${esc(l.listingNo)}</div>` : '');

// 出品先ごとのマス
function cell(l, today, board) {
  if (!l) return '<span class="text-slate-300">−</span>';
  return `${cellBody(l, today)}<div class="text-[10px] text-slate-500">${roundOf(board, l)}回目の出品</div>`;
}
function cellBody(l, today) {
  if (l.status === 'toRegister') return `<div class="leading-tight"><span class="font-bold text-amber-700">◷ 登録待ち（管理画面）</span>${l.plannedOn ? `<div class="text-[11px] text-amber-800">${weekLabel(l.plannedOn)}公開予定</div>` : ''}${who(l)}</div>`;
  if (l.status === 'registered') return `<div class="leading-tight"><span class="font-bold text-sky-700">◷ 登録済み（非公開）</span> <span class="text-[11px] text-slate-500">${yen(l.price)}</span>${l.plannedOn ? `<div class="text-[11px] text-sky-800">${weekLabel(l.plannedOn)}公開予定</div>` : ''}${no(l)}${who(l)}</div>`;
  if (l.status === 'active' && l.startsOn && l.startsOn > today) return `<div class="leading-tight"><span class="font-bold text-sky-700">◷ 公開待ち</span> <span class="text-[11px] text-slate-500">${yen(l.price)}</span><div class="text-[11px] text-sky-800">${weekLabel(l.startsOn)}に公開${l.endsOn ? `〜${weekLabel(l.endsOn)}` : ''}</div>${no(l)}${who(l)}</div>`;
  const sheet = siteOf(l.site).how === 'sheet';
  if (l.status === 'active') {
    return `<div class="leading-tight"><span class="font-bold text-teal-700">● ${sheet ? '出荷済み' : '出品中'}</span> <span class="text-[11px] text-slate-500">${yen(l.price)}${l.minPrice ? `（最低 ${yen(l.minPrice)}）` : ''}</span>${l.endsOn ? `<div class="text-[11px] text-slate-600">${l.endsOn < today ? '終了' : '終了予定'} ${weekLabel(l.endsOn)}</div>` : ''}${no(l)}${who(l)}
      ${sheet ? '' : `<div class="mt-0.5 flex gap-1"><button class="${mini} text-slate-500" data-lb-close="${esc(l.id)}" title="出品を取り下げる">取下げ</button></div>`}</div>`; // 売れた（落札済み）・売れ残りの記録は、落札・販売状況管理の画面で（業者の出品も。2026-12-02）
  }
  if (l.status === 'sold') return `<div class="leading-tight"><span class="font-bold">✓ 売れた</span> <span class="text-[11px] text-slate-500">${d(l.soldAt)}</span>${no(l)}${who(l)}</div>`;
  if (l.status === 'withdraw') return `<div class="leading-tight"><span class="font-bold text-amber-700">⚠ 取り下げ待ち</span>${no(l)}${who(l)}</div>`; // 操作は、上の要対応で
  if (l.status === 'cancel') return `<div class="leading-tight"><span class="font-bold text-rose-700">⚠ キャンセル連絡</span>${no(l)}${who(l)}</div>`;
  return `<div class="leading-tight text-slate-400 text-xs">${esc(l.status === 'unsold' && sheet ? '売れ残り（倉庫に戻った）' : LISTING_STATUS[l.status])}<div class="text-[11px]">${l.closedAt ? d(l.closedAt) : ''}</div>${no(l)}</div>`;
}

function todoPanel(list, unitsByCode, board) {
  if (!list.length) return '';
  return `<section class="rounded-xl border-2 border-rose-300 bg-rose-50 p-4 space-y-2">
    <h2 class="font-bold text-lg text-rose-800">要対応（${list.length}件）${helpIcon('同じ商品を複数の出品先に出しているとき、先に売れた方が優先です。\nほかの出品先は、すぐに取り下げてください。\n取り下げが間に合わず、後から売れてしまった出品先では、購入者にキャンセルの連絡をします。')}</h2>
    ${list.map((l) => {
      const u = unitsByCode.get(l.code);
      const won = listingsOf(board, l.code).find((x) => x.status === 'sold');
      const wonText = won ? `${siteOf(won.site).label}で ${d(won.soldAt)} に売れました` : '';
      return `<div class="flex flex-wrap items-center gap-3 rounded-lg bg-white border p-2">
        ${badge(l.status === 'cancel' ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white', l.status === 'cancel' ? 'キャンセル連絡' : '取り下げ')}
        <div class="flex-1 min-w-[14rem]"><div class="font-bold">${esc(u?.name ?? l.code)} <span class="font-mono text-xs text-slate-500">${esc(l.code)}</span></div>
          <div class="text-sm">${esc(wonText)}。→ ${l.status === 'cancel' ? `<b>${esc(siteOf(l.site).label)}でも落札されました。購入者にキャンセルの連絡をしてください</b>` : `<b>${esc(siteOf(l.site).label)}の出品を取り下げてください</b>`}</div></div>
        <button class="b ${l.status === 'cancel' ? 'b-sec' : 'b-pri'} !min-h-[36px] !py-1" data-lb-close="${esc(l.id)}">${l.status === 'cancel' ? '連絡した' : '取り下げた'}</button>
        ${l.status === 'withdraw' ? `<button class="b b-sec !min-h-[36px] !py-1 text-rose-700" data-lb-sold="${esc(l.id)}">間に合わず、売れてしまった</button>` : ''}
      </div>`;
    }).join('')}
  </section>`;
}

// 出品作業の記録（誰が・いつ・どこへ・何点）。自分の倉庫の商品の分
function workLogPanel(board, mine) {
  const log = workLog({ listings: board.listings.filter((l) => mine.has(l.code)) }).slice(0, 8);
  return `<section class="rounded-xl border bg-white p-4 space-y-2">
    <h2 class="font-bold">出品作業の記録${helpIcon('誰が・いつ・どの出品先に・何点出品したかの記録です（新しい順に8件）。\n出品ごとの作業者と日時は、一覧の各マスにも出ます。')}</h2>
    ${log.length ? `<table class="w-full text-sm"><tbody>${log.map((w) => `<tr class="border-b"><td class="text-slate-500">${esc(mdTime(w.at))}</td><td class="font-bold">${esc(w.by)}</td>
      <td class="!whitespace-normal">${w.sites.map((k) => `${esc(siteOf(k).label)}${siteOf(k).api ? '<span class="text-[10px] text-indigo-700">（API）</span>' : ''}`).join('・')}</td><td class="text-right">${w.count}点</td></tr>`).join('')}</tbody></table>`
      : '<div class="text-sm text-slate-400">まだ出品作業の記録はありません。</div>'}
  </section>`;
}

function siteCards(board) {
  const c = openBySite(board);
  return `<div class="flex flex-wrap gap-2">${activeSites().map((s) => `<div class="rounded-xl bg-white border px-3 py-2 min-w-[7.5rem]"><div class="text-xs text-slate-500">${esc(s.label)}${s.how === 'sheet' ? '（出荷済み）' : ''}</div><div class="text-xl font-bold">${c[s.key]}<span class="text-sm font-normal"> 点</span></div></div>`).join('')}</div>`;
}

function boardTable(list, lb, counts, today, board) {
  const chip = ([k, l]) => `<button class="b b-sec !min-h-[34px] !py-0.5 !px-3 text-sm ${lb.filter === k ? 'on' : ''}" data-lb-filter="${k}">${l} <span class="opacity-70">${counts[k]}</span></button>`;
  return `<section class="rounded-xl border bg-white p-4 space-y-3">
    <div class="flex flex-wrap items-center gap-2"><h2 class="font-bold text-lg mr-2">出品の一覧${helpIcon('商品ごとに、どの出品先に・いつから出品しているかを並べます。\n「出品から」は、最初に出品した日からの日数です。長く売れていない商品の、値下げ・出品先の追加の判断に使います。\n要対応（取り下げ・キャンセル連絡）を先に並べます。')}</h2>
      <input class="inp !w-64 !py-1" data-lb-q value="${esc(lb.q)}" placeholder="商品名・シールNo.・出品番号で探す" />
      <select class="inp !w-auto !py-1" data-lb-site-filter><option value="">出品先: すべて</option>${activeSites().map((s) => `<option value="${s.key}" ${lb.site === s.key ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></div>
    <div class="flex flex-wrap gap-1">${FILTERS.map(chip).join('')}</div>
    <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-slate-500 border-b">
      <th>商品</th><th>状態</th><th class="text-right">原価</th>${activeSites().map((s) => `<th class="min-w-[7rem]">${esc(s.label)}</th>`).join('')}<th class="text-right">出品から</th></tr></thead><tbody>
      ${list.length ? list.map((r) => {
        return `<tr class="border-b align-top ${r.state.key === 'todo' ? 'bg-rose-50/60' : ''}">
          <td class="!whitespace-normal min-w-[12rem]"><div class="font-bold">${esc(r.unit.name)}</div><div class="text-xs text-slate-500"><span class="font-mono">${esc(r.unit.code)}</span>　${esc(r.unit.category)}</div></td>
          <td><span class="rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${STATE_CLS[r.state.key]}">${esc(stateText(r))}</span>${r.state.key === 'none' ? `<div class="mt-1"><button class="${mini} border-teal-600 text-teal-700" data-pp-start="${esc(r.unit.code)}" title="「出品する」の画面で、準備を始める">出品する →</button></div>` : ''}</td>
          <td class="text-right">${yen(r.unit.price)}</td>
          ${activeSites().map((s) => `<td>${cell(r.cells[s.key], today, board)}</td>`).join('')}
          <td class="text-right">${r.days == null ? '<span class="text-slate-300">−</span>' : `<b class="${r.days >= 30 ? 'text-rose-700' : ''}">${r.days}日</b>`}</td></tr>`;
      }).join('') : `<tr><td colspan="${4 + activeSites().length}" class="text-slate-400 p-3">該当する商品はありません。</td></tr>`}
    </tbody></table></div>
  </section>`;
}

// rows: 自分の倉庫の buildRows／board: 出品の記録／lb: 一覧の絞り込み { filter, site, q }
export function listingTab(rows, board, lb, now = Date.now()) {
  const all = boardRows(rows, board, now);
  const list = filterBoard(all, lb);
  const unitsByCode = new Map(rows.map((r) => [r.unit.code, r.unit]));
  const mine = new Set(rows.map((r) => r.unit.code));
  return `
  <div class="text-xs rounded border border-indigo-200 bg-indigo-50 text-indigo-900 p-2">たたき（検討用）の画面です。出品の作業は「出品する」の画面で。ここでの記録は、「売上管理」とは、まだ連動しません。最終更新: ${mdTime(now)}</div>
  ${todoPanel(todos(board).filter((l) => mine.has(l.code)), unitsByCode, board)}
  ${siteCards({ listings: board.listings.filter((l) => mine.has(l.code)) })}
  <div class="grid 2xl:grid-cols-[1fr_22rem] gap-4 items-start">
    ${boardTable(list, lb, boardCounts(all), dateOf(now), board)}
    ${workLogPanel(board, mine)}
  </div>`;
}

export const reasonText = (reason) => REASONS[reason] ?? reason;
