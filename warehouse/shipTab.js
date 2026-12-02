// 発送（たたき）: 売れた商品を、購入者へ発送する画面。出品する人とは別の人が使う（2026-12-02 設計者から）。
// 週のサイクル: 日曜にオークションが終わり、月曜に発送する。出品先で絞り込める。
// 設計者の想定する流れ（2026-12-02）に合わせ、手順のタブで1つずつ出す:
//   ① 落札状況確認（ヤフオクは落札状況をAPIで取得、ラクマ・メルカリは管理画面を見て販売済みにする）→ ② 梱包（1つずつ。箱に入れる前にQRで照合。配送業者・追跡番号）→ 発送待ち
//   → ③ 集荷（ヤマトなどが来たら、配送業者ごとにまとめて渡す）→ 発送済み → ④ 発送連絡（出品先の管理画面で、落札者に連絡）→ 完了
// 業者（アプレ・スターバイヤーズ）は、販売管理・発送まで業者が行うので、この画面には出さない（売れた・売れ残りは「出品状況」で記録）。
// ロジックは src/listingShip.js・src/auctionResults.js・src/salesCycle.js。業者（アプレ・スターバイヤーズ）へ商品を渡すのは「出荷」（業務としては出品作業）で、「出品する」の画面で行う。
import { SITES, siteOf } from '../src/listingBoard.js';
import { awaitingPack, awaitingPickup, awaitingNotify, recentShipped, bySite, checkPack } from '../src/listingShip.js';
import { confirmRows, endedAuctions } from '../src/auctionResults.js';
import { cycleFor, mondayOf, weekLabel } from '../src/salesCycle.js';
import { CARRIERS, carrierOf } from '../src/shipping.js';
import { dateOf } from '../src/warehouse.js';
import { yen, esc } from '../src/format.js';
import { moneyInputHtml } from '../src/moneyInput.js';

// datetime-local の値（YYYY-MM-DDTHH:MM）
const localDateTime = (ms) => { const d = new Date(ms); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
import { helpIcon } from '../src/help.js';
import { mdTime } from './ui.js';

const lastMsg = (last) => (last ? `<div class="text-sm rounded px-2 py-1 font-bold ${last.ok ? 'bg-teal-50 text-teal-800' : 'bg-rose-50 text-rose-700'}">${last.ok ? '✓' : '⚠'} ${esc(last.text)}</div>` : '');
const no = (l) => (l.listingNo ? `<div class="text-[11px] font-mono text-slate-500 select-all">${esc(siteOf(l.site).noLabel)} ${esc(l.listingNo)}</div>` : '');
const item = (l, units) => `<div class="font-bold">${esc(units.get(l.code)?.name ?? l.code)}</div><div class="text-xs text-slate-500 font-mono">${esc(l.code)}</div>`;
const siteCell = (l) => `<div class="font-bold">${esc(siteOf(l.site).label)}</div>${no(l)}`;
const soldCell = (l) => `${esc(mdTime(l.soldAt))}<div class="text-[11px] text-slate-500">${yen(l.soldPrice ?? l.price)}${l.soldVia === 'api' ? ' <span class="rounded bg-indigo-100 text-indigo-800 px-1 font-bold">API</span>' : ''}</div>`;
const table = (head, body, cols, empty) => `<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-slate-500 border-b">${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>
  ${body || `<tr><td colspan="${cols}" class="text-slate-400 p-3">${empty}</td></tr>`}</tbody></table></div>`;

const STEPS = [
  ['confirm', '① 落札状況確認', 'ヤフオクはAPI・ラクマ・メルカリは管理画面'],
  ['pack', '② 梱包', '1つずつ → 発送待ち'],
  ['pickup', '③ 集荷', 'ヤマトなどに渡す → 発送済み'],
  ['notify', '④ 発送連絡', '管理画面で落札者に'],
  ['done', '発送済みの記録', ''],
];

// ① 落札状況確認（公開中の出品）。ヤフオクは、終わったオークションの落札状況をAPIで取得する
function confirmStep(list, units, ended, site, today, soldOpen, nowLocal, onlyOpen) {
  const showApi = site === 'yahoo'; // 出品先でヤフオクを選んだときだけ（2026-12-02）
  const openN = list.filter((l) => l.status === 'active').length;
  const status = (l) => (l.status === 'sold' ? `<span class="font-bold text-teal-700">✓ 落札済み</span>${l.soldVia === 'api' ? ' <span class="text-[10px] rounded bg-indigo-100 text-indigo-800 px-1 font-bold">API</span>' : ''}<div class="text-[11px]">${yen(l.soldPrice ?? l.price)}／${esc(mdTime(l.soldAt))}</div><div class="text-[11px] text-slate-500">→ ② 梱包へ</div>`
    : l.status === 'unsold' ? '<span class="font-bold text-slate-500">落札なし</span><div class="text-[11px] text-slate-500">再出品できます</div>'
      : l.endsOn && l.endsOn < today ? '<span class="font-bold text-amber-800">終了・未確認</span>' : '<span class="text-slate-600">出品中</span>');
  return `<div class="flex flex-wrap items-center gap-3"><h2 class="font-bold text-lg mr-1">落札状況確認（未落札 ${openN}点）${helpIcon('公開中の出品と、この1週間に落札済み・落札なしになったものです（公開待ちは除く）。\\nヤフオク: 日曜にオークションが終わったら「落札状況を取得」。落札されたものは「落札済み」になり、② 梱包へ（落札額・落札者つき）。落札されなかったものは「落札なし」になり、出品する画面から再出品できます。\\nラクマ・メルカリ: 管理画面で落札されたものを見て、「落札済みにする」を押します。\\n同じ商品をほかの出品先にも出していたら、そちらは「取り下げ待ち」になります（出品状況の要対応）。')}</h2>
      <label class="text-sm flex items-center gap-1"><input type="checkbox" data-sh-only-open ${onlyOpen ? 'checked' : ''} /> 未落札のものだけ表示</label>
      ${showApi ? `<button class="b b-pri" data-sh-fetch ${ended ? '' : 'disabled'}>ヤフオクの落札状況を取得（API）${ended ? `<span class="ml-1 text-xs font-normal">終わったオークション ${ended}点</span>` : ''}</button>` : ''}</div>
    ${table(['商品', '出品先', '公開・終了', '<span class="block text-right">価格</span>', '状態', ''], list.map((l) => {
      const open = l.status === 'active';
      const done = open && l.endsOn && l.endsOn < today;
      return `<tr class="border-b ${done ? 'bg-amber-50/60' : open ? '' : 'bg-slate-50 text-slate-600'}"><td class="!whitespace-normal min-w-[12rem]">${item(l, units)}</td><td>${siteCell(l)}</td>
        <td class="text-xs">${l.startsOn ? `公開 ${weekLabel(l.startsOn)}` : `出品 ${esc(mdTime(l.listedAt))}`}${l.endsOn ? `<div class="${done ? 'font-bold text-amber-800' : ''}">${l.endsOn < today ? '終了' : '終了予定'} ${weekLabel(l.endsOn)}</div>` : ''}</td>
        <td class="text-right">${yen(l.price)}</td>
        <td class="text-xs">${status(l)}</td>
        <td>${open ? `<button class="b b-sec !min-h-[34px] !py-1 text-sm" data-sh-sold="${esc(l.id)}">落札済みにする</button>` : ''}</td></tr>
        ${soldOpen === l.id && open ? `<tr class="bg-slate-50 border-b"><td colspan="6"><div class="flex flex-wrap items-end gap-3 p-2">
          <label class="text-sm font-bold">落札額${moneyInputHtml({ attrs: `data-sh-sold-price="${esc(l.id)}"`, value: 0, placeholder: String(l.price), cls: 'inp mt-1 font-normal !w-40' })}</label>
          <label class="text-sm font-bold">落札日時<input type="datetime-local" class="inp mt-1 font-normal !w-56" data-sh-sold-at="${esc(l.id)}" value="${esc(nowLocal)}" /></label>
          <button class="b b-pri" data-sh-sold-ok="${esc(l.id)}">落札済みにする</button><button class="b b-sec" data-sh-sold-cancel>やめる</button></div></td></tr>` : ''}`;
    }).join(''), 6, onlyOpen ? '未落札の出品はありません。' : '公開中の出品はありません。')}`;
}

// ② 梱包: 1つずつ。箱に入れる前に、その行の商品のシールをQRで照合する（商品の取り違えを防ぐ）。照合が合ってから「梱包した」→ 発送待ち
function packStep(list, units, sh) {
  const checked = sh.checked ?? {};
  return `<h2 class="font-bold text-lg">梱包待ち（${list.length}点）${helpIcon('売れた商品を、1つずつ梱包します。\\n箱に入れる前に、行の「QRで照合」で、手元の商品のシールを読み取ります。この行の商品と合っていれば「照合OK」になり、「梱包した」を押せます（違う商品なら止まります）。\\n配送業者（必須）・追跡番号（伝票）を入れて「梱包した」を押すと、発送待ちになります（③ 集荷へ）。購入者を入れなければ、落札者（API）を残します。')}</h2>
    ${table(['商品', '出品先', '売れた日時', '箱に入れる前の照合', '配送業者', '追跡番号', '購入者', ''], list.map((l) => {
      const f = sh.f[l.id] ?? {};
      const c = checked[l.id] ? checkPack(l, checked[l.id]) : null;
      return `<tr class="border-b align-top ${c?.ok ? 'bg-teal-50' : c ? 'bg-rose-50' : ''}"><td class="!whitespace-normal min-w-[12rem]">${item(l, units)}</td><td>${siteCell(l)}</td><td>${soldCell(l)}</td>
        <td>${c?.ok ? '<span class="font-bold text-teal-700">✓ 照合OK</span>' : `<button class="b b-sec !min-h-[34px] !py-1 text-sm" data-sh-check="${esc(l.id)}">QRで照合</button>${c ? `<div class="text-xs font-bold text-rose-700 mt-1">⚠ 違う商品（読み取り: ${esc(c.code)}）</div>` : ''}`}</td>
        <td><select class="inp !py-1 !w-36" data-sh-field="${esc(l.id)}|carrier"><option value="">配送業者</option>${CARRIERS.map((x) => `<option value="${x.key}" ${f.carrier === x.key ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></td>
        <td><input class="inp !py-1 !w-40" data-sh-field="${esc(l.id)}|tracking" value="${esc(f.tracking ?? '')}" placeholder="追跡番号" /></td>
        <td><input class="inp !py-1 !w-36" data-sh-field="${esc(l.id)}|buyer" value="${esc(f.buyer ?? '')}" placeholder="${esc(l.buyer || '購入者（任意）')}" /></td>
        <td><button class="b b-pri !min-h-[36px] !py-1" data-sh-pack="${esc(l.id)}" ${c?.ok ? '' : 'disabled title="先に、QRで照合してください"'}>梱包した（発送待ちへ）</button></td></tr>`;
    }).join(''), 8, '梱包待ちの商品はありません。')}`;
}

// ③ 集荷: 配送業者ごとに、発送待ちをまとめて渡す → 発送済み
function pickupStep(list, units) {
  const groups = [...new Set(list.map((l) => l.carrier))].map((c) => [c, list.filter((l) => l.carrier === c)]);
  return `<h2 class="font-bold text-lg">発送待ち（${list.length}点）${helpIcon('梱包が済んだ商品です。ヤマト運輸などが集荷に来たら、配送業者ごとに「集荷に渡した」を押します。発送した人・日時が残り、④ 発送連絡へ進みます。')}</h2>
    ${groups.length ? groups.map(([c, ls]) => `<div class="rounded-lg border p-3 space-y-2">
      <div class="flex flex-wrap items-center gap-3"><span class="font-bold">${esc(carrierOf(c)?.label ?? c)}（${ls.length}点）</span><button class="b b-pri !min-h-[36px] !py-1" data-sh-pickup="${esc(c)}">集荷に渡した（${ls.length}点）</button></div>
      ${table(['商品', '出品先', '追跡番号', '梱包'], ls.map((l) => `<tr class="border-b"><td class="!whitespace-normal">${item(l, units)}</td><td>${siteCell(l)}</td><td class="font-mono">${esc(l.tracking || '（なし）')}</td><td class="text-xs">${esc(mdTime(l.packedAt))} ${esc(l.packedBy ?? '')}</td></tr>`).join(''), 4, '')}
    </div>`).join('') : '<div class="text-sm text-slate-400">発送待ちの商品はありません。</div>'}`;
}

// ④ 発送連絡: 出品先の管理画面で、落札者に発送の連絡（追跡番号）をしたら「連絡した」
function notifyStep(list, units) {
  return `<h2 class="font-bold text-lg">発送連絡待ち（${list.length}点）${helpIcon('発送した商品です。ヤフオク・ラクマなどの管理画面で、落札者に発送の連絡（追跡番号）をしたら「連絡した」を押します。\\n出品番号・追跡番号は、押すと全体を選べます（コピー用）。')}</h2>
    ${table(['商品', '出品先・出品番号', '落札者・購入者', '配送業者・追跡番号', '発送', ''], list.map((l) => `<tr class="border-b"><td class="!whitespace-normal min-w-[12rem]">${item(l, units)}</td><td>${siteCell(l)}</td>
      <td class="font-bold">${esc(l.buyer || '−')}</td><td>${esc(carrierOf(l.carrier)?.label ?? '')}<div class="font-mono select-all">${esc(l.tracking || '（なし）')}</div></td>
      <td class="text-xs">${esc(mdTime(l.shippedAt))} ${esc(l.shippedBy ?? '')}</td>
      <td><button class="b b-pri !min-h-[36px] !py-1" data-sh-notify="${esc(l.id)}">連絡した</button></td></tr>`).join(''), 6, '発送連絡待ちの商品はありません。')}`;
}

function doneStep(list, units, thisMonday) {
  return `<h2 class="font-bold text-lg">発送済み（直近${list.length}点）</h2>
    ${table(['発送日時', '商品', '出品先', '配送業者・追跡番号', '購入者', '梱包・発送・連絡'], list.map((l) => `<tr class="border-b"><td>${esc(mdTime(l.shippedAt))}${dateOf(l.shippedAt) >= thisMonday ? ' <span class="text-[10px] rounded bg-teal-100 text-teal-800 px-1">今週</span>' : ''}</td>
      <td class="!whitespace-normal">${item(l, units)}</td><td>${siteCell(l)}</td><td>${esc(carrierOf(l.carrier)?.label ?? '')} <span class="font-mono text-xs">${esc(l.tracking ?? '')}</span></td><td>${esc(l.buyer ?? '')}</td>
      <td class="text-xs">${l.packedAt ? `梱包 ${esc(l.packedBy ?? '')}<br />` : ''}発送 ${esc(l.shippedBy ?? '')}<br />${l.notifiedAt ? `連絡 ${esc(l.notifiedBy ?? '')}` : '<span class="text-amber-700 font-bold">連絡まだ</span>'}</td></tr>`).join(''), 6, 'まだありません。')}`;
}

// rows: 自分の倉庫の buildRows／board: 出品の記録／sh: { step: 手順のタブ, last, f: 記録ID → 入力中の { carrier, tracking, buyer }, site: 絞り込む出品先（空ならすべて）, checked: 記録ID → 照合で読み取ったシールNo. }
export function shipTab(rows, board, sh, now = Date.now()) {
  const units = new Map(rows.map((r) => [r.unit.code, r.unit]));
  const site = sh.site ?? '';
  const step = sh.step || 'confirm';
  const today = dateOf(now);
  const thisMonday = mondayOf(today);
  const lists = {
    confirm: bySite(confirmRows(board, rows, today, now, { onlyOpen: Boolean(sh.onlyOpen) }), site), pack: bySite(awaitingPack(board, rows), site), pickup: bySite(awaitingPickup(board, rows), site),
    notify: bySite(awaitingNotify(board, rows), site), done: bySite(recentShipped(board, rows), site),
  };
  const chip = (k, l) => `<button class="b b-sec !min-h-[36px] !py-1 !px-3 text-sm ${site === k ? 'on' : ''}" data-sh-site="${k}">${esc(l)}</button>`;
  const tab = ([k, l, sub]) => `<button class="flex-1 min-w-[9rem] rounded-lg px-3 py-2 text-left ${step === k ? 'bg-teal-700 text-white' : 'bg-white border hover:bg-slate-50'}" data-sh-step="${k}">
    <span class="flex items-center justify-between gap-2"><span class="font-bold">${l}</span>${k !== 'done' && k !== 'confirm' ? `<span class="rounded-full px-2 text-xs font-bold ${lists[k].length ? (step === k ? 'bg-white text-teal-800' : 'bg-amber-500 text-white') : 'opacity-60'}">${lists[k].length}</span>` : ''}</span>
    ${sub ? `<span class="block text-[11px] ${step === k ? 'text-teal-100' : 'text-slate-500'}">${sub}</span>` : ''}</button>`;
  const body = { confirm: () => confirmStep(lists.confirm, units, endedAuctions(board, rows, today).length, site, today, sh.soldOpen ?? '', localDateTime(now), Boolean(sh.onlyOpen)), pack: () => packStep(lists.pack, units, sh), pickup: () => pickupStep(lists.pickup, units), notify: () => notifyStep(lists.notify, units), done: () => doneStep(lists.done, units, thisMonday) }[step];
  return `<div class="text-xs rounded border border-indigo-200 bg-indigo-50 text-indigo-900 p-2">たたき（検討用）の画面です。売れた商品を、購入者へ発送します。上の手順のタブを、左から順に進めます。</div>
  <div class="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border bg-white px-4 py-3">
    <div><span class="text-xs text-slate-500">今週の発送日</span> <b class="text-lg">${weekLabel(thisMonday)}</b></div>
    <div><span class="text-xs text-slate-500">次の発送日</span> <b>${weekLabel(cycleFor(now).publish)}</b></div>
    <div class="text-xs text-slate-500">週のサイクル: 月曜に公開 → 日曜にオークション終了 → 月曜に発送</div>
  </div>
  <div class="flex flex-wrap items-center gap-1"><span class="text-sm font-bold mr-1">出品先</span>${chip('', 'すべて')}${SITES.filter((s) => !s.vendorShips).map((s) => chip(s.key, s.label)).join('')}<span class="text-xs text-slate-500 ml-2">アプレ・スターバイヤーズは、業者が発送まで行うので、ここには出ません</span></div>
  <div class="flex flex-wrap gap-2">${STEPS.map(tab).join('')}</div>
  ${lastMsg(sh.last)}
  <section class="rounded-xl border bg-white p-4 space-y-3">${body()}</section>`;
}
