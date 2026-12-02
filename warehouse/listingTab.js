// 出品管理（たたき）: 各商品が、どの出品先に・いつ出品されているかを一覧で見る。QRで読み取って、まとめて出品する。
// 売れたら「先に売れた方が優先」: ほかの出品先の取り下げ、後から売れた出品先の購入者へのキャンセル連絡を、要対応として出す。
// ロジックは src/listingBoard.js。既存の「販売（出品）」タブとは、まだ連動しない（検討用）。
import { SITES, siteOf, LISTING_STATUS, REASONS, VIA_LABEL, boardRows, boardCounts, filterBoard, todos, openBySite, listingsOf, workLog } from '../src/listingBoard.js';
import { moneyInputHtml } from '../src/moneyInput.js';
import { yen, esc } from '../src/format.js';
import { helpIcon } from '../src/help.js';
import { icon } from '../src/icons.js';
import { dateOf } from '../src/warehouse.js';
import { badge, md, mdTime } from './ui.js';

const STATE_CLS = {
  todo: 'bg-rose-100 text-rose-800', multi: 'bg-indigo-100 text-indigo-800', listed: 'bg-teal-100 text-teal-800', handed: 'bg-amber-100 text-amber-800',
  sold: 'bg-slate-200 text-slate-800', none: 'bg-white text-slate-600 border', cooling: 'bg-slate-100 text-slate-500',
};
const FILTERS = [['all', 'すべて'], ['todo', '要対応'], ['none', '未出品'], ['listed', '出品中'], ['multi', '2か所以上'], ['handed', '業者に渡した'], ['sold', '売れた'], ['cooling', '保管中']];
const mini = 'rounded border px-1.5 py-0.5 text-[11px] font-bold leading-tight';
const d = (ms) => md(dateOf(ms));
// 一覧の状態の表示。2か所以上は、か所の数も出す
const stateText = (r) => (r.state.key === 'cooling' ? `保管中（${md(r.row.coolEnd)}まで）` : r.state.key === 'multi' ? `${r.listings.filter((l) => l.status === 'active').length}か所に出品中` : r.state.label);

// 出品番号（ヤフオクのオークションID・楽天の商品番号）と、出品作業をした人・日時。どの状態でも出す
const who = (l) => `<div class="text-[11px] text-slate-500" title="出品作業: ${esc(mdTime(l.listedAt))} ${esc(l.by)}（${esc(VIA_LABEL[l.via] ?? '')}）">${esc(mdTime(l.listedAt))} ${esc(l.by)}${l.via === 'api' ? ' <span class="rounded bg-indigo-100 text-indigo-800 px-1 font-bold">API</span>' : ''}</div>`;
const no = (l) => (l.listingNo ? `<div class="text-[11px] font-mono text-slate-700 select-all" title="${esc(siteOf(l.site).noLabel)}">${esc(siteOf(l.site).noLabel)} ${esc(l.listingNo)}</div>` : '');

// 出品先ごとのマス
function cell(l) {
  if (!l) return '<span class="text-slate-300">−</span>';
  const sheet = siteOf(l.site).how === 'sheet';
  if (l.status === 'active') {
    return `<div class="leading-tight"><span class="font-bold text-teal-700">● ${sheet ? '渡した' : '出品中'}</span> <span class="text-[11px] text-slate-500">${yen(l.price)}</span>${no(l)}${who(l)}
      <div class="mt-0.5 flex gap-1"><button class="${mini} border-teal-600 text-teal-700" data-lb-sold="${esc(l.id)}">売れた</button>${sheet ? '' : `<button class="${mini} text-slate-500" data-lb-close="${esc(l.id)}" title="出品を取り下げる">取下げ</button>`}</div></div>`;
  }
  if (l.status === 'sold') return `<div class="leading-tight"><span class="font-bold">✓ 売れた</span> <span class="text-[11px] text-slate-500">${d(l.soldAt)}</span>${no(l)}${who(l)}</div>`;
  if (l.status === 'withdraw') return `<div class="leading-tight"><span class="font-bold text-amber-700">⚠ 取り下げ待ち</span>${no(l)}<div class="mt-0.5 flex gap-1"><button class="${mini} border-amber-600 text-amber-800" data-lb-close="${esc(l.id)}">取り下げた</button><button class="${mini} text-rose-700" data-lb-sold="${esc(l.id)}" title="取り下げる前に、ここでも売れてしまった">ここでも売れた</button></div></div>`;
  if (l.status === 'cancel') return `<div class="leading-tight"><span class="font-bold text-rose-700">⚠ キャンセル連絡</span>${no(l)}<div class="mt-0.5"><button class="${mini} border-rose-600 text-rose-700" data-lb-close="${esc(l.id)}">連絡した</button></div></div>`;
  return `<div class="leading-tight text-slate-400 text-xs">${esc(LISTING_STATUS[l.status])}<div class="text-[11px]">${l.closedAt ? d(l.closedAt) : ''}</div>${no(l)}</div>`;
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

function cartPanel(lb, rowsByCode, board) {
  const sheet = lb.sites.length === 1 && siteOf(lb.sites[0])?.how === 'sheet';
  const n = lb.cart.length;
  const siteBtn = (s) => `<button class="b b-sec !min-h-[40px] !py-1 !px-3 ${lb.sites.includes(s.key) ? 'on' : ''}" data-lb-site="${s.key}">${lb.sites.includes(s.key) ? '✓ ' : ''}${esc(s.label)}</button>`;
  const names = lb.sites.map((k) => siteOf(k).label).join('・');
  const apiNames = lb.sites.filter((k) => siteOf(k).api).map((k) => siteOf(k).label).join('・');
  const manualNames = lb.sites.filter((k) => !siteOf(k).api && siteOf(k).how === 'web').map((k) => siteOf(k).label).join('・');
  const last = lb.last ? `<div class="text-sm rounded px-2 py-1 font-bold ${lb.last.ok ? 'bg-teal-50 text-teal-800' : 'bg-rose-50 text-rose-700'}">${lb.last.ok ? '✓' : '⚠'} ${esc(lb.last.text)}</div>` : '';
  return `<section class="rounded-xl border bg-white p-4 space-y-4">
    <h2 class="font-bold text-lg">まとめて出品${helpIcon('① 商品のシールのQRを、続けて読み取ります（かごに入ります）。一覧の「＋」でも入れられます。\n② 出品先を選びます。ヤフオク・楽天・メルカリは、同時にいくつでも選べます。\n③ Webの出品先は、各サイトの管理画面で出品してから「出品済みにする」を押します。\nアプレ・スターバイヤーズは、出品リスト（CSV）を出力し、商品と一緒に渡します。')}</h2>
    <div class="space-y-2">
      <div class="text-sm font-bold">① 商品を読み取る</div>
      <div class="flex gap-2"><button class="b b-pri flex items-center gap-1" data-lb-cam>${icon('search', 18)} QRで読む</button>
        <input class="inp flex-1" data-lb-scan-input placeholder="シールNo.（読取機・手入力してEnter）" /></div>
      ${last}
      <div class="rounded-lg border divide-y max-h-72 overflow-y-auto">
        ${n ? lb.cart.map((c) => {
          const r = rowsByCode.get(c.code);
          const already = listingsOf(board, c.code).filter((l) => l.status === 'active').map((l) => siteOf(l.site).label);
          return `<div class="flex items-center gap-2 p-2"><div class="flex-1 min-w-0"><div class="font-bold text-sm truncate">${esc(r?.unit.name ?? c.code)}</div>
            <div class="text-xs text-slate-500"><span class="font-mono">${esc(c.code)}</span>　原価 ${yen(r?.unit.price)}${already.length ? `　<span class="text-teal-700">出品中: ${esc(already.join('・'))}</span>` : ''}</div></div>
            <div class="w-32">${moneyInputHtml({ attrs: `data-lb-price="${esc(c.code)}"`, value: c.price, cls: 'inp !py-1 text-right' })}</div>
            <button class="text-slate-400 hover:text-rose-600 px-2 text-lg" data-lb-remove="${esc(c.code)}" aria-label="かごから外す">×</button></div>`;
        }).join('') : '<div class="p-3 text-sm text-slate-400">かごは空です。QRを読み取るか、右の一覧の「＋」で入れてください。</div>'}
      </div>
      ${n ? `<div class="flex justify-between text-xs text-slate-500"><span>${n}点（価格は目安＝原価の1.3倍。直せます）</span><button class="underline" data-lb-clear>かごを空にする</button></div>` : ''}
    </div>
    <div class="space-y-1">
      <div class="text-sm font-bold">② 出品先を選ぶ</div>
      <div class="flex flex-wrap items-center gap-1"><span class="text-xs text-slate-500 w-16">自分で出品</span>${SITES.filter((s) => s.how === 'web').map(siteBtn).join('')}</div>
      <div class="flex flex-wrap items-center gap-1"><span class="text-xs text-slate-500 w-16">商品を渡す</span>${SITES.filter((s) => s.how === 'sheet').map(siteBtn).join('')}</div>
      <div class="text-xs text-slate-500">ヤフオク・楽天・メルカリは同時に選べます。先に売れた方が優先です。</div>
    </div>
    <div class="space-y-1">
      <div class="text-sm font-bold">③ 出品する</div>
      ${sheet
        ? `<button class="b b-pri w-full" data-lb-list ${n ? '' : 'disabled'}>出品リスト（CSV）を出力して、${esc(names)}に渡した記録をつける（${n}点）</button>
           <div class="text-xs text-slate-500">出力した出品リストを印刷し、商品と一緒に渡してください（列は仮。${esc(names)}の指定の形式に合わせます）。</div>`
        : `<button class="b b-pri w-full" data-lb-list ${n && lb.sites.length ? '' : 'disabled'}>${listLabel(lb.sites, n)}</button>
           <div class="text-xs text-slate-500 space-y-0.5">${apiNames ? `<div><b>${esc(apiNames)}</b>: APIで出品します（管理画面での作業は不要）。出品番号が記録されます。</div>` : ''}${manualNames ? `<div><b>${esc(manualNames)}</b>: 管理画面で出品してから押してください（出品した記録だけ残します）。</div>` : ''}<div>出品作業をした人（ログイン中の倉庫担当）と日時が、出品ごとに記録されます。</div></div>`}
    </div>
  </section>`;
}

// ③のボタンの文言。APIで出品する出品先が含まれれば「出品する」、手で記録するだけなら「出品済みにする」
function listLabel(sites, n) {
  if (!sites.length) return '出品先を選んでください';
  const names = sites.map((k) => siteOf(k).label).join('・');
  return `${esc(names)}に${sites.some((k) => siteOf(k).api) ? '出品する' : '、出品済みにする'}（${n}点 × ${sites.length}か所）`;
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
  return `<div class="flex flex-wrap gap-2">${SITES.map((s) => `<div class="rounded-xl bg-white border px-3 py-2 min-w-[7.5rem]"><div class="text-xs text-slate-500">${esc(s.label)}${s.how === 'sheet' ? '（渡した）' : ''}</div><div class="text-xl font-bold">${c[s.key]}<span class="text-sm font-normal"> 点</span></div></div>`).join('')}</div>`;
}

function boardTable(list, lb, counts, cartCodes) {
  const chip = ([k, l]) => `<button class="b b-sec !min-h-[34px] !py-0.5 !px-3 text-sm ${lb.filter === k ? 'on' : ''}" data-lb-filter="${k}">${l} <span class="opacity-70">${counts[k]}</span></button>`;
  return `<section class="rounded-xl border bg-white p-4 space-y-3">
    <div class="flex flex-wrap items-center gap-2"><h2 class="font-bold text-lg mr-2">出品の一覧${helpIcon('商品ごとに、どの出品先に・いつから出品しているかを並べます。\n「出品から」は、最初に出品した日からの日数です。長く売れていない商品の、値下げ・出品先の追加の判断に使います。\n要対応（取り下げ・キャンセル連絡）を先に並べます。')}</h2>
      <input class="inp !w-64 !py-1" data-lb-q value="${esc(lb.q)}" placeholder="商品名・シールNo.・出品番号で探す" />
      <select class="inp !w-auto !py-1" data-lb-site-filter><option value="">出品先: すべて</option>${SITES.map((s) => `<option value="${s.key}" ${lb.site === s.key ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></div>
    <div class="flex flex-wrap gap-1">${FILTERS.map(chip).join('')}</div>
    <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-slate-500 border-b">
      <th></th><th>商品</th><th>状態</th><th class="text-right">原価</th>${SITES.map((s) => `<th class="min-w-[7rem]">${esc(s.label)}</th>`).join('')}<th class="text-right">出品から</th></tr></thead><tbody>
      ${list.length ? list.map((r) => {
        const inCart = cartCodes.has(r.unit.code);
        const can = !['sold', 'todo', 'handed', 'cooling'].includes(r.state.key);
        return `<tr class="border-b align-top ${r.state.key === 'todo' ? 'bg-rose-50/60' : ''}">
          <td>${can ? `<button class="w-8 h-8 rounded border text-lg leading-none ${inCart ? 'bg-teal-600 text-white border-teal-600' : 'hover:bg-slate-100'}" data-lb-pick="${esc(r.unit.code)}" title="${inCart ? 'かごに入っています（押すと外す）' : 'かごに入れる'}">${inCart ? '✓' : '＋'}</button>` : ''}</td>
          <td class="!whitespace-normal min-w-[12rem]"><div class="font-bold">${esc(r.unit.name)}</div><div class="text-xs text-slate-500"><span class="font-mono">${esc(r.unit.code)}</span>　${esc(r.unit.category)}</div></td>
          <td><span class="rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${STATE_CLS[r.state.key]}">${esc(stateText(r))}</span></td>
          <td class="text-right">${yen(r.unit.price)}</td>
          ${SITES.map((s) => `<td>${cell(r.cells[s.key])}</td>`).join('')}
          <td class="text-right">${r.days == null ? '<span class="text-slate-300">−</span>' : `<b class="${r.days >= 30 ? 'text-rose-700' : ''}">${r.days}日</b>`}</td></tr>`;
      }).join('') : `<tr><td colspan="${5 + SITES.length}" class="text-slate-400 p-3">該当する商品はありません。</td></tr>`}
    </tbody></table></div>
  </section>`;
}

// rows: 自分の倉庫の buildRows／board: 出品の記録／lb: 画面の状態 { cart, sites, filter, site, q, last }
export function listingTab(rows, board, lb, now = Date.now()) {
  const all = boardRows(rows, board, now);
  const list = filterBoard(all, lb);
  const unitsByCode = new Map(rows.map((r) => [r.unit.code, r.unit]));
  const rowsByCode = new Map(rows.map((r) => [r.unit.code, r]));
  const mine = new Set(rows.map((r) => r.unit.code));
  return `
  <div class="text-xs rounded border border-indigo-200 bg-indigo-50 text-indigo-900 p-2">たたき（検討用）の画面です。ここでの出品・売れたの記録は、「販売（出品）」「売上管理」とは、まだ連動しません。最終更新: ${mdTime(now)}</div>
  ${todoPanel(todos(board).filter((l) => mine.has(l.code)), unitsByCode, board)}
  <div class="grid xl:grid-cols-[26rem_1fr] gap-4 items-start">
    <div class="space-y-4">${cartPanel(lb, rowsByCode, board)}${workLogPanel(board, mine)}</div>
    <div class="space-y-3">${siteCards({ listings: board.listings.filter((l) => mine.has(l.code)) })}${boardTable(list, lb, boardCounts(all), new Set(lb.cart.map((c) => c.code)))}</div>
  </div>`;
}

export const reasonText = (reason) => REASONS[reason] ?? reason;
