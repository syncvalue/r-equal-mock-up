// 落札・販売状況管理（たたき）: 出品した商品が、落札されたかを確かめて記録する画面（2026-12-02）。
// 落札されたあとの梱包・発送・落札者への連絡は、各出品先の管理画面で行う。このシステムで管理するのは、落札されたという状態（落札額・落札日時）だけ。
// ヤフオクは、終わったオークションの落札状況をAPIで取得（ストア全体）。ラクマ・メルカリは、管理画面を見て手で「落札済みにする」。
// 業者（アプレ・スターバイヤーズ）も、ここで記録する。業者から届く売れたリスト（郵送など）を見て、同じ内容（落札額・落札日時・支払い方法）を入れる。売れ残って戻ってきたら「売れ残り」（2026-12-02）。
// ロジックは src/auctionResults.js・src/salesCycle.js。
import { activeSites, siteOf, roundOf } from '../src/listingBoard.js';
import { confirmRows, endedAuctions, bySite, PAYMENT_METHODS, paymentOf, unsoldLabel, canCloseAuction } from '../src/auctionResults.js';
import { cycleFor, mondayOf, weekLabel } from '../src/salesCycle.js';
import { dateOf } from '../src/warehouse.js';
import { yen, esc } from '../src/format.js';
import { moneyInputHtml } from '../src/moneyInput.js';
import { helpIcon } from '../src/help.js';
import { mdTime } from './ui.js';

// datetime-local の値（YYYY-MM-DDTHH:MM）
const localDateTime = (ms) => { const d = new Date(ms); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const lastMsg = (last) => (last ? `<div class="text-sm rounded px-2 py-1 font-bold ${last.ok ? 'bg-teal-50 text-teal-800' : 'bg-rose-50 text-rose-700'}">${last.ok ? '✓' : '⚠'} ${esc(last.text)}</div>` : '');
const no = (l) => (l.listingNo ? `<div class="text-[11px] font-mono text-slate-500 select-all">${esc(siteOf(l.site).noLabel)} ${esc(l.listingNo)}</div>` : '');
const item = (l, units) => `<div class="font-bold">${esc(units.get(l.code)?.name ?? l.code)}</div><div class="text-xs text-slate-500 font-mono">${esc(l.code)}</div>`;
const siteCell = (l, board) => `<div class="font-bold">${esc(siteOf(l.site).label)} <span class="text-[11px] font-normal rounded bg-slate-100 px-1">${roundOf(board, l)}回目</span></div>${no(l)}`;
const table = (head, body, cols, empty) => `<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-slate-500 border-b">${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>
  ${body || `<tr><td colspan="${cols}" class="text-slate-400 p-3">${empty}</td></tr>`}</tbody></table></div>`;


// ① 落札・販売状況管理（公開中の出品）。ヤフオクは、終わったオークションの落札状況をAPIで取得する
function confirmStep(list, units, ended, site, today, soldOpen, nowLocal, onlyOpen, board) {
  const showApi = site === 'yahoo'; // 出品先でヤフオクを選んだときだけ（2026-12-02）
  const openN = list.filter((l) => l.status === 'active').length;
  const status = (l) => (l.status === 'sold' ? `<span class="font-bold text-teal-700">✓ 落札済み</span>${l.soldVia === 'api' ? ' <span class="text-[10px] rounded bg-indigo-100 text-indigo-800 px-1 font-bold">API</span>' : ''}<div class="text-[11px]">${yen(l.soldPrice ?? l.price)}／${esc(mdTime(l.soldAt))}${l.payment ? `／${esc(paymentOf(l.payment)?.label ?? '')}` : ''}${Number.isInteger(l.bidders) ? `／入札 ${l.bidders}人` : ''}</div>`
    : l.status === 'unsold' ? `<span class="font-bold text-slate-500">${siteOf(l.site).vendorShips ? '売れ残り' : esc(unsoldLabel(l))}</span>${l.bidders > 0 ? `<div class="text-[11px]">入札 ${l.bidders}人／最高 ${yen(l.topBid)}</div>` : ''}<div class="text-[11px] text-slate-500">再出品できます</div>`
      : l.endsOn && l.endsOn < today ? '<span class="font-bold text-amber-800">終了・未確認</span>' : '<span class="text-slate-600">出品中</span>');
  return `<div class="flex flex-wrap items-center gap-3"><h2 class="font-bold text-lg mr-1">落札・販売状況管理（未落札 ${openN}点）${helpIcon('公開中の出品と、この1週間に落札済み・落札なしになったものです（公開待ちは除く）。\\nヤフオク: 日曜にオークションが終わったら「落札状況を取得」。落札されたものは「落札済み」になります（落札額・落札者つき。発送は管理画面で）。落札されなかったものは「落札なし」になり、出品する画面から再出品できます。\\nラクマ・メルカリ: 管理画面で落札されたものを見て、「落札済みにする」を押します。\nアプレ・スターバイヤーズ: 業者から届く売れたリストを見て、「落札済みにする」を押します。売れ残って戻ってきたら「売れ残り」。\\n同じ商品をほかの出品先にも出していたら、そちらは「取り下げ待ち」になります（出品状況の要対応）。')}</h2>
      <label class="text-sm flex items-center gap-1"><input type="checkbox" data-sh-only-open ${onlyOpen ? 'checked' : ''} /> 未落札のものだけ表示</label>
      ${showApi ? `<button class="b b-pri" data-sh-fetch ${ended ? '' : 'disabled'}>ヤフオクの落札状況を取得（API）${ended ? `<span class="ml-1 text-xs font-normal">終わったオークション ${ended}点</span>` : ''}</button>` : ''}</div>
    ${table(['商品', '出品先', '公開・終了', '<span class="block text-right">開始・最低落札価格</span>', '状態', ''], list.map((l) => {
      const open = l.status === 'active';
      const done = open && l.endsOn && l.endsOn < today;
      return `<tr class="border-b ${done ? 'bg-amber-50/60' : open ? '' : 'bg-slate-50 text-slate-600'}"><td class="!whitespace-normal min-w-[12rem]">${item(l, units)}</td><td>${siteCell(l, board)}</td>
        <td class="text-xs">${l.startsOn ? `公開 ${weekLabel(l.startsOn)}` : `出品 ${esc(mdTime(l.listedAt))}`}${l.endsOn ? `<div class="${done ? 'font-bold text-amber-800' : ''}">${l.endsOn < today ? '終了' : '終了予定'} ${weekLabel(l.endsOn)}</div>` : ''}</td>
        <td class="text-right">${yen(l.price)}${l.minPrice ? `<div class="text-[11px] text-slate-500">最低 ${yen(l.minPrice)}</div>` : ''}</td>
        <td class="text-xs">${status(l)}</td>
        <td>${open && !canCloseAuction(l, today) ? '<span class="text-[11px] text-slate-400">終了後に記録</span>' : ''}${canCloseAuction(l, today) ? `<button class="b b-sec !min-h-[34px] !py-1 text-sm" data-sh-sold="${esc(l.id)}">落札済みにする</button>${siteOf(l.site).vendorShips ? ` <button class="b b-sec !min-h-[34px] !py-1 text-sm text-slate-600" data-sh-unsold="${esc(l.id)}" title="売れ残って、業者から倉庫に戻ってきた">売れ残り</button>` : ` <button class="b b-sec !min-h-[34px] !py-1 text-sm text-slate-600" data-sh-unsold-open="${esc(l.id)}" title="入札なし、または最低落札価格に届かず不成立">落札なし・不成立</button>`}` : ''}</td></tr>
        ${soldOpen === l.id && canCloseAuction(l, today) ? `<tr class="bg-slate-50 border-b"><td colspan="6"><div class="flex flex-wrap items-end gap-3 p-2">
          <label class="text-sm font-bold">落札額${moneyInputHtml({ attrs: `data-sh-sold-price="${esc(l.id)}"`, value: 0, placeholder: String(l.minPrice ?? l.price), cls: 'inp mt-1 font-normal !w-40' })}${l.minPrice ? `<span class="block text-[11px] font-normal text-slate-500">最低落札価格 ${yen(l.minPrice)} 以上</span>` : ''}</label>
          <label class="text-sm font-bold">落札日時<input type="datetime-local" class="inp mt-1 font-normal !w-56" data-sh-sold-at="${esc(l.id)}" value="${esc(nowLocal)}" /></label>
          <label class="text-sm font-bold">入札者数<input type="number" min="0" class="inp mt-1 font-normal !w-24" data-sh-sold-bids="${esc(l.id)}" placeholder="人" /></label>
          <label class="text-sm font-bold">支払い方法<select class="inp mt-1 font-normal !w-44" data-sh-sold-pay="${esc(l.id)}"><option value="">選んでください</option>${PAYMENT_METHODS.map((p) => `<option value="${p.key}">${esc(p.label)}</option>`).join('')}</select></label>
          <button class="b b-pri" data-sh-sold-ok="${esc(l.id)}">落札済みにする</button><button class="b b-sec" data-sh-sold-cancel>やめる</button></div></td></tr>` : ''}
        ${soldOpen === `u:${l.id}` && canCloseAuction(l, today) ? `<tr class="bg-slate-50 border-b"><td colspan="6"><div class="flex flex-wrap items-end gap-3 p-2">
          <label class="text-sm font-bold">入札者数<input type="number" min="0" class="inp mt-1 font-normal !w-24" data-sh-unsold-bids="${esc(l.id)}" value="0" /></label>
          <label class="text-sm font-bold">最高入札額<span class="font-normal text-xs text-slate-500">（入札があったとき）</span>${moneyInputHtml({ attrs: `data-sh-unsold-top="${esc(l.id)}"`, value: 0, cls: 'inp mt-1 font-normal !w-40' })}</label>
          <span class="text-xs text-slate-500">入札者数が0なら「入札なし」、1人以上なら「不成立（最低落札価格に届かず）」</span>
          <button class="b b-pri" data-sh-unsold-ok="${esc(l.id)}">落札なし・不成立にする</button><button class="b b-sec" data-sh-sold-cancel>やめる</button></div></td></tr>` : ''}`;
    }).join(''), 6, onlyOpen ? '未落札の出品はありません。' : '公開中の出品はありません。')}`;
}

// rows: 選んだ倉庫の buildRows／board: 出品の記録／sh: { last, site: 絞り込む出品先（空ならすべて）, soldOpen: 落札済みの入力を開いている記録のID, onlyOpen: 未落札だけ表示 }
export function shipTab(rows, board, sh, now = Date.now()) {
  const units = new Map(rows.map((r) => [r.unit.code, r.unit]));
  const site = sh.site ?? '';
  const today = dateOf(now);
  const list = bySite(confirmRows(board, rows, today, now, { onlyOpen: Boolean(sh.onlyOpen) }), site);
  const chip = (k, l) => `<button class="b b-sec !min-h-[36px] !py-1 !px-3 text-sm ${site === k ? 'on' : ''}" data-sh-site="${k}">${esc(l)}</button>`;
  const cyc = cycleFor(now);
  return `<div class="text-xs rounded border border-indigo-200 bg-indigo-50 text-indigo-900 p-2">たたき（検討用）の画面です。落札されたかだけを記録します。落札後の梱包・発送・落札者への連絡は、各出品先の管理画面で行います。</div>
  <div class="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border bg-white px-4 py-3">
    <div><span class="text-xs text-slate-500">今週のオークション終了</span> <b class="text-lg">${weekLabel(addSun(mondayOf(today)))}</b></div>
    <div><span class="text-xs text-slate-500">次の公開</span> <b>${weekLabel(cyc.publish)}</b></div>
    <div class="text-xs text-slate-500">週のサイクル: 月曜に公開 → 日曜にオークション終了 → 月曜に発送（発送は各出品先の管理画面で）</div>
  </div>
  <div class="flex flex-wrap items-center gap-1"><span class="text-sm font-bold mr-1">出品先</span>${chip('', 'すべて')}${activeSites().map((s) => chip(s.key, s.label)).join('')}</div>
  ${lastMsg(sh.last)}
  <section class="rounded-xl border bg-white p-4 space-y-3">${confirmStep(list, units, endedAuctions(board, rows, today).length, site, today, sh.soldOpen ?? '', localDateTime(now), Boolean(sh.onlyOpen), board)}</section>`;
}
const addSun = (mon) => { const [y, m, d] = mon.split('-').map(Number); const x = new Date(y, m - 1, d + 6); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
