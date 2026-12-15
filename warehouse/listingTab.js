// 出品状況: 出品したあとの画面。各商品が、どの出品先に・いつ・誰の作業で出品されているかを一覧で見る（出品番号つき）。
// 売れたら「先に売れた方が優先」: ほかの出品先の取り下げ、後から売れた出品先の購入者へのキャンセル連絡を、一覧の「要対応」の列に出す。各出品のマスに、出品作業をした人・日時を出す。
// 出品の作業は「出品する」（prepTab.js）。ロジックは src/listingBoard.js。既存の「販売（出品）」タブ（いったん非表示）・売上管理とは、まだ連動しない（検討用）。
import { activeSites, siteOf, roundOf, LISTING_STATUS, REASONS, VIA_LABEL, boardRows, boardCounts, filterBoard, openBySite, listingsOf, boardOptions } from '../src/listingBoard.js';
import { yen, esc } from '../src/format.js';
import { helpIcon } from '../src/help.js';
import { dateOf } from '../src/warehouse.js';
import { weekLabel } from '../src/salesCycle.js';
import { badge, md, mdTime } from './ui.js';
import { authBadge } from '../src/authCheckView.js';
import { authStatus as authStatusRaw } from '../src/authCheck.js';
import { isHidden } from '../src/outOfScope.js';
const authStatus = (u) => (isHidden('authConsult') ? 'none' : authStatusRaw(u)); // 真贋の相談は、見積もり外のため非表示（outOfScope.js）

const DAYS = [[0, '出品から: すべて'], [14, '出品から14日以上'], [30, '出品から30日以上'], [60, '出品から60日以上']];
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
  if (l.status === 'withdraw') return `<div class="leading-tight"><span class="font-bold text-amber-700">⚠ 取り下げ待ち</span>${no(l)}${who(l)}</div>`; // 操作は、一覧の要対応の列で
  if (l.status === 'cancel') return `<div class="leading-tight"><span class="font-bold text-rose-700">⚠ キャンセル連絡</span>${no(l)}${who(l)}</div>`;
  return `<div class="leading-tight text-slate-400 text-xs">${esc(l.status === 'unsold' && sheet ? '売れ残り（倉庫に戻った）' : LISTING_STATUS[l.status])}<div class="text-[11px]">${l.closedAt ? d(l.closedAt) : ''}</div>${no(l)}</div>`;
}

// 要対応の列: 取り下げ待ち・キャンセル連絡待ちの、やること と ボタン（先に売れた方が優先）
function todoCell(r, board) {
  const ls = r.listings.filter((l) => ['withdraw', 'cancel'].includes(l.status)).sort((a, b) => Number(b.status === 'cancel') - Number(a.status === 'cancel'));
  if (!ls.length) return '<span class="text-slate-300">−</span>';
  const won = listingsOf(board, r.unit.code).find((x) => x.status === 'sold');
  return `${won ? `<div class="text-[11px] text-slate-500">${esc(siteOf(won.site).label)}で ${d(won.soldAt)} に売れた</div>` : ''}${ls.map((l) => `<div class="mt-1">
    <div class="text-xs font-bold ${l.status === 'cancel' ? 'text-rose-700' : 'text-amber-700'}">${l.status === 'cancel' ? `${esc(siteOf(l.site).label)}の購入者にキャンセル連絡` : `${esc(siteOf(l.site).label)}を取り下げる`}</div>
    <div class="mt-0.5 flex flex-wrap gap-1"><button class="${mini} ${l.status === 'cancel' ? 'border-rose-600 text-rose-700' : 'border-teal-600 text-teal-700'}" data-lb-close="${esc(l.id)}">${l.status === 'cancel' ? '連絡した' : '取り下げた'}</button>
    ${l.status === 'withdraw' ? `<button class="${mini} text-rose-700" data-lb-sold="${esc(l.id)}">間に合わず売れた</button>` : ''}</div></div>`).join('')}`;
}

function siteCards(board) {
  const c = openBySite(board);
  return `<div class="flex flex-wrap gap-2">${activeSites().map((s) => `<div class="rounded-xl bg-white border px-3 py-2 min-w-[7.5rem]"><div class="text-xs text-slate-500">${esc(s.label)}${s.how === 'sheet' ? '（出荷済み）' : ''}</div><div class="text-xl font-bold">${c[s.key]}<span class="text-sm font-normal"> 点</span></div></div>`).join('')}</div>`;
}

function boardTable(list, lb, counts, today, board, opts) {
  const chip = ([k, l]) => `<button class="b b-sec !min-h-[34px] !py-0.5 !px-3 text-sm ${lb.filter === k ? 'on' : ''} ${k === 'todo' && counts.todo ? '!border-rose-400 !text-rose-700 font-bold' : ''}" data-lb-filter="${k}">${k === 'todo' && counts.todo ? '⚠ ' : ''}${l} <span class="opacity-70">${counts[k]}</span></button>`;
  const sel = (attr, v, items, all) => `<select class="inp !w-auto !py-1" ${attr}><option value="">${all}</option>${items.map(([k, l]) => `<option value="${esc(k)}" ${String(v ?? '') === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<section class="rounded-xl border bg-white p-4 space-y-3">
    <div class="flex flex-wrap items-center gap-2"><h2 class="font-bold text-lg mr-2">出品の一覧${helpIcon('商品ごとに、どの出品先に・いつから出品しているかを並べます。\n「出品から」は、最初に出品した日からの日数です。長く売れていない商品の、値下げ・出品先の追加の判断に使います。\n要対応（取り下げ・キャンセル連絡）は先に並べ、「要対応」の列に、やることとボタンを出します。\n同じ商品を複数の出品先に出しているとき、先に売れた方が優先です。ほかの出品先は、すぐに取り下げます。間に合わず後から売れた出品先では、購入者にキャンセルの連絡をします。')}</h2>
      <button class="b b-pri !min-h-[36px] !py-1 shrink-0" data-lb-cam title="手元の商品のシールのQRを読み取って、その商品の出品の状態を出す">QRで読む</button>
      <input class="inp !w-64 !py-1" data-lb-q value="${esc(lb.q)}" placeholder="商品名・シールNo.・出品番号で探す" />
      <select class="inp !w-auto !py-1" data-lb-site-filter><option value="">出品先: すべて</option>${activeSites().map((s) => `<option value="${s.key}" ${lb.site === s.key ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>
      ${sel('data-lb-by', lb.by, opts.by.map((x) => [x, x]), '出品した人: すべて')}
      ${sel('data-lb-days', lb.days || '', DAYS.slice(1), DAYS[0][1])}
      ${sel('data-lb-category', lb.category, opts.category.map((x) => [x, x]), 'カテゴリ: すべて')}
      ${lb.q || lb.site || lb.by || lb.days || lb.category ? '<button class="text-xs underline text-slate-500" data-lb-clear>条件を外す</button>' : ''}</div>
    ${lb.scanned ? `<div class="text-sm rounded px-2 py-1 font-bold ${list.length ? 'bg-teal-50 text-teal-800' : 'bg-rose-50 text-rose-700'}">${list.length ? `✓ ${esc(lb.scanned)} を読み取りました` : `⚠ ${esc(lb.scanned)} は、この倉庫の出品の一覧にありません（出品できる在庫でも、出品の記録がある商品でもありません）`} <button class="text-xs underline font-normal ml-2" data-lb-clear>一覧に戻る</button></div>` : ''}
    <div class="flex flex-wrap gap-1">${FILTERS.map(chip).join('')}</div>
    <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-slate-500 border-b">
      <th>商品</th><th>状態</th><th class="min-w-[9rem]">要対応</th><th class="text-right">原価</th>${activeSites().map((s) => `<th class="min-w-[7rem]">${esc(s.label)}</th>`).join('')}<th class="text-right">出品から</th></tr></thead><tbody>
      ${list.length ? list.map((r) => {
        return `<tr class="border-b align-top ${lb.scanned && r.unit.code === lb.scanned ? 'bg-amber-50 outline outline-2 outline-amber-400' : r.state.key === 'todo' ? 'bg-rose-50/60' : ''}">
          <td class="!whitespace-normal min-w-[12rem]"><div class="font-bold">${esc(r.unit.name)}</div><div class="text-xs text-slate-500"><span class="font-mono">${esc(r.unit.code)}</span>　${esc(r.unit.category)}</div></td>
          <td><span class="rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${STATE_CLS[r.state.key]}">${esc(stateText(r))}</span>${authStatus(r.unit) !== 'none' ? `<div class="mt-1">${authBadge(r.unit, `data-au-open="${esc(r.unit.code)}" title="査定部とのやり取りを見る"`)}</div>` : ''}${r.state.key === 'none' && !['open', 'fake'].includes(authStatus(r.unit)) ? `<div class="mt-1"><button class="${mini} border-teal-600 text-teal-700" data-pp-start="${esc(r.unit.code)}" title="「出品する」の画面で、準備を始める">出品する →</button></div>` : ''}${!isHidden('authConsult') && r.state.key !== 'sold' && authStatus(r.unit) === 'none' ? `<div class="mt-1"><button class="${mini} border-slate-400 text-slate-600" data-au-open="${esc(r.unit.code)}" title="偽物かもしれないと思ったら、査定部に相談する">真贋を相談</button></div>` : ''}</td>
          <td class="!whitespace-normal">${todoCell(r, board)}</td>
          <td class="text-right">${yen(r.unit.price)}</td>
          ${activeSites().map((s) => `<td>${cell(r.cells[s.key], today, board)}</td>`).join('')}
          <td class="text-right">${r.days == null ? '<span class="text-slate-300">−</span>' : `<b class="${r.days >= 30 ? 'text-rose-700' : ''}">${r.days}日</b>`}</td></tr>`;
      }).join('') : `<tr><td colspan="${5 + activeSites().length}" class="text-slate-400 p-3">該当する商品はありません。</td></tr>`}
    </tbody></table></div>
  </section>`;
}

// rows: 自分の倉庫の buildRows／board: 出品の記録／lb: 一覧の絞り込み { filter, site, q, by, days, category }
export function listingTab(rows, board, lb, now = Date.now()) {
  const all = boardRows(rows, board, now);
  const list = filterBoard(all, lb);
  const mine = new Set(rows.map((r) => r.unit.code));
  return `
  <div class="text-xs rounded border border-indigo-200 bg-indigo-50 text-indigo-900 p-2">出品の作業は「出品する」の画面で。ここでの記録は、「売上管理」とは、まだ連動しません。最終更新: ${mdTime(now)}</div>
  ${siteCards({ listings: board.listings.filter((l) => mine.has(l.code)) })}
  ${boardTable(list, lb, boardCounts(all), dateOf(now), board, boardOptions(all))}`;
}

export const reasonText = (reason) => REASONS[reason] ?? reason;
