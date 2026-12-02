// 発送（たたき）: 売れた商品を、購入者へ発送する画面。出品する人とは別の人が使う（2026-12-02 設計者から）。
// 週のサイクル: 日曜にオークションが終わり、月曜に発送する。出品先で絞り込める。
// ① 売れたかの確認: ヤフオクは落札状況をAPIで取得（ボタン）、ほかの出品先は手で「売れた」にする → ② 発送待ち: QRで読み取って行を開き、配送業者・追跡番号を入れて「発送した」。
// ロジックは src/listingShip.js・src/salesCycle.js。業者（アプレ・スターバイヤーズ）へ商品を渡すのは「出荷」（業務としては出品作業）で、「出品する」の画面で行う。
import { SITES, siteOf } from '../src/listingBoard.js';
import { awaitingShip, recentShipped, bySite } from '../src/listingShip.js';
import { toConfirm, endedAuctions } from '../src/auctionResults.js';
import { cycleFor, mondayOf, weekLabel } from '../src/salesCycle.js';
import { CARRIERS, carrierOf } from '../src/shipping.js';
import { dateOf } from '../src/warehouse.js';
import { yen, esc } from '../src/format.js';
import { helpIcon } from '../src/help.js';
import { icon } from '../src/icons.js';
import { mdTime } from './ui.js';

const lastMsg = (last) => (last ? `<div class="text-sm rounded px-2 py-1 font-bold ${last.ok ? 'bg-teal-50 text-teal-800' : 'bg-rose-50 text-rose-700'}">${last.ok ? '✓' : '⚠'} ${esc(last.text)}</div>` : '');
const no = (l) => (l.listingNo ? `<div class="text-[11px] font-mono text-slate-500">${esc(siteOf(l.site).noLabel)} ${esc(l.listingNo)}</div>` : '');

function row(l, u, sh) {
  const f = sh.f[l.id] ?? {};
  const open = sh.open === l.id;
  return `<tr class="border-b align-top ${open ? 'bg-teal-50' : ''}">
    <td class="!whitespace-normal min-w-[12rem]"><div class="font-bold">${esc(u?.name ?? l.code)}</div><div class="text-xs text-slate-500 font-mono">${esc(l.code)}</div></td>
    <td><div class="font-bold">${esc(siteOf(l.site).label)}</div>${no(l)}</td>
    <td>${esc(mdTime(l.soldAt))}<div class="text-[11px] text-slate-500">${yen(l.soldPrice ?? l.price)}${l.soldVia === 'api' ? ' <span class="rounded bg-indigo-100 text-indigo-800 px-1 font-bold">API</span>' : ''}</div></td>
    <td><select class="inp !py-1 !w-36" data-sh-field="${esc(l.id)}|carrier"><option value="">配送業者</option>${CARRIERS.map((c) => `<option value="${c.key}" ${f.carrier === c.key ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></td>
    <td><input class="inp !py-1 !w-40" data-sh-field="${esc(l.id)}|tracking" value="${esc(f.tracking ?? '')}" placeholder="追跡番号" /></td>
    <td><input class="inp !py-1 !w-36" data-sh-field="${esc(l.id)}|buyer" value="${esc(f.buyer ?? '')}" placeholder="${esc(l.buyer || '購入者（任意）')}" /></td>
    <td><button class="b b-pri !min-h-[36px] !py-1" data-sh-ship="${esc(l.id)}">発送した</button></td></tr>`;
}

// ① 売れたかの確認（公開中の出品）。ヤフオクは、終わったオークションの落札状況をAPIで取得する
function confirmSection(list, units, ended, site, today) {
  const showApi = !site || site === 'yahoo';
  return `<section class="rounded-xl border bg-white p-4 space-y-3">
    <div class="flex flex-wrap items-center gap-2"><h2 class="font-bold text-lg mr-2">売れたかの確認（${list.length}点）${helpIcon('公開中の出品です（公開待ちは除く）。\nヤフオク: 日曜にオークションが終わったら、「落札状況を取得」で、落札されたものが発送待ちに移ります（落札額・落札者つき）。落札されなかったものは「落札なし」になり、出品する画面から再出品できます。\nほかの出品先: 売れたら「売れた」を押します。\n同じ商品をほかの出品先にも出していたら、そちらは「取り下げ待ち」になります（出品状況の要対応）。')}</h2>
      ${showApi ? `<button class="b b-pri" data-sh-fetch ${ended ? '' : 'disabled'}>ヤフオクの落札状況を取得（API）${ended ? `<span class="ml-1 text-xs font-normal">終わったオークション ${ended}点</span>` : ''}</button>` : ''}</div>
    <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-slate-500 border-b"><th>商品</th><th>出品先</th><th>公開・終了</th><th class="text-right">価格</th><th></th></tr></thead><tbody>
      ${list.length ? list.map((l) => {
        const done = l.endsOn && l.endsOn < today;
        return `<tr class="border-b ${done ? 'bg-amber-50/60' : ''}"><td class="!whitespace-normal min-w-[12rem]"><div class="font-bold">${esc(units.get(l.code)?.name ?? l.code)}</div><div class="text-xs text-slate-500 font-mono">${esc(l.code)}</div></td>
          <td><div class="font-bold">${esc(siteOf(l.site).label)}</div>${no(l)}</td>
          <td class="text-xs">${l.startsOn ? `公開 ${weekLabel(l.startsOn)}` : `出品 ${esc(mdTime(l.listedAt))}`}${l.endsOn ? `<div class="${done ? 'font-bold text-amber-800' : ''}">${done ? '終了' : '終了予定'} ${weekLabel(l.endsOn)}</div>` : ''}</td>
          <td class="text-right">${yen(l.price)}</td>
          <td><button class="b b-sec !min-h-[34px] !py-1 text-sm" data-sh-sold="${esc(l.id)}">${l.site === 'yahoo' ? '落札済みにする' : '売れた'}</button></td></tr>`;
      }).join('') : '<tr><td colspan="5" class="text-slate-400 p-3">公開中の出品はありません。</td></tr>'}
    </tbody></table></div>
  </section>`;
}

// rows: 自分の倉庫の buildRows／board: 出品の記録／sh: { open: 読み取って開いた記録のID, last, f: 記録ID → 入力中の { carrier, tracking, buyer }, site: 絞り込む出品先（空ならすべて）}
export function shipTab(rows, board, sh, now = Date.now()) {
  const units = new Map(rows.map((r) => [r.unit.code, r.unit]));
  const site = sh.site ?? '';
  const today = dateOf(now);
  const wait = bySite(awaitingShip(board, rows), site);
  const done = bySite(recentShipped(board, rows), site);
  const confirm = bySite(toConfirm(board, rows, today), site);
  const ended = endedAuctions(board, rows, today).length;
  const chip = (k, l) => `<button class="b b-sec !min-h-[36px] !py-1 !px-3 text-sm ${site === k ? 'on' : ''}" data-sh-site="${k}">${esc(l)}</button>`;
  const thisMonday = mondayOf(today);
  return `<div class="text-xs rounded border border-indigo-200 bg-indigo-50 text-indigo-900 p-2">たたき（検討用）の画面です。売れた商品を、購入者へ発送します。出品先で絞り込み、売れたかを確かめてから（ヤフオクはAPIで取得）、発送します。</div>
  <div class="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border bg-white px-4 py-3">
    <div><span class="text-xs text-slate-500">今週の発送日</span> <b class="text-lg">${weekLabel(thisMonday)}</b></div>
    <div><span class="text-xs text-slate-500">次の発送日</span> <b>${weekLabel(cycleFor(now).publish)}</b></div>
    <div class="text-xs text-slate-500">週のサイクル: 月曜に公開 → 日曜にオークション終了 → 月曜に発送${helpIcon('日曜にオークションが終わった商品を、月曜にまとめて発送します。\nシールのQRを読み取ると、その商品の発送待ちの行が開きます。配送業者（必須）・追跡番号を入れて「発送した」を押すと、発送した人・日時が残ります。')}</div>
  </div>
  <div class="flex flex-wrap items-center gap-1"><span class="text-sm font-bold mr-1">出品先</span>${chip('', 'すべて')}${SITES.map((s) => chip(s.key, s.label)).join('')}</div>
  ${lastMsg(sh.last)}
  ${confirmSection(confirm, units, ended, site, today)}
  <section class="rounded-xl border bg-white p-4 space-y-3">
    <div class="flex flex-wrap items-center gap-2"><h2 class="font-bold text-lg mr-2">発送待ち（${wait.length}点）</h2>
      <button class="b b-pri flex items-center gap-1" data-sh-cam>${icon('search', 18)} QRで読む</button>
      <input class="inp !w-64" data-sh-scan-input placeholder="シールNo.（読取機・手入力してEnter）" /></div>
    <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-slate-500 border-b"><th>商品</th><th>出品先</th><th>売れた日時</th><th>配送業者</th><th>追跡番号</th><th>購入者</th><th></th></tr></thead><tbody>
      ${wait.length ? wait.map((l) => row(l, units.get(l.code), sh)).join('') : '<tr><td colspan="7" class="text-slate-400 p-3">発送待ちの商品はありません。</td></tr>'}
    </tbody></table></div>
  </section>
  <section class="rounded-xl border bg-white p-4 space-y-2">
    <h2 class="font-bold">発送済み（直近${done.length}点）</h2>
    <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-slate-500 border-b"><th>発送日時</th><th>発送した人</th><th>商品</th><th>出品先</th><th>配送業者・追跡番号</th><th>購入者</th></tr></thead><tbody>
      ${done.length ? done.map((l) => `<tr class="border-b"><td>${esc(mdTime(l.shippedAt))}${dateOf(l.shippedAt) >= thisMonday ? ' <span class="text-[10px] rounded bg-teal-100 text-teal-800 px-1">今週</span>' : ''}</td><td class="font-bold">${esc(l.shippedBy ?? '')}</td>
        <td>${esc(units.get(l.code)?.name ?? l.code)} <span class="text-xs text-slate-500 font-mono">${esc(l.code)}</span></td><td>${esc(siteOf(l.site).label)}</td>
        <td>${esc(carrierOf(l.carrier)?.label ?? '')} <span class="font-mono text-xs">${esc(l.tracking ?? '')}</span></td><td>${esc(l.buyer ?? '')}</td></tr>`).join('') : '<tr><td colspan="6" class="text-slate-400 p-3">まだありません。</td></tr>'}
    </tbody></table></div>
  </section>`;
}
