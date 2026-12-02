// 真贋の相談（倉庫 ⇄ 査定部。2026-12-03）のモーダル（WH-M08）。出品状況・出品するの画面から開く。ロジックは src/authCheck.js
import { modalBadgeHtml } from '../src/screenIds.js';
import { authStatus, authTurn } from '../src/authCheck.js';
import { authBadge, authBubbles } from '../src/authCheckView.js';
import { helpIcon } from '../src/help.js';
import { esc } from '../src/format.js';

export function authModalHtml(unit, draft) {
  const s = authStatus(unit);
  const turn = authTurn(unit);
  const ask = s !== 'open';
  return `<div class="fixed inset-0 z-[65] flex items-center justify-center p-4" role="dialog" aria-label="真贋の相談">
  <button class="absolute inset-0 bg-black/60 cursor-default" data-au-close aria-label="閉じる"></button>
  <div class="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col p-4 gap-3">
    <div>${modalBadgeHtml('WH-M08')}</div>
    <div class="flex items-start justify-between gap-3"><div><h2 class="text-xl font-bold">真贋の相談（査定部）${helpIcon('出品の作業中に「偽物では？」と気づいたら、気になった点を書いて、査定部に相談します。査定部が、買取のときの鑑定士とのやり取りもさかのぼって確かめ、「本物（出品してよい）」か「偽物（出品しない）」を決めます。相談中は、出品できません。')}</h2>
      <div class="text-sm text-slate-700 mt-0.5"><b>${esc(unit.name)}</b>　<span class="font-mono">${esc(unit.code)}</span>　${esc(unit.category ?? '')} ${authBadge(unit)}</div></div>
      <button class="w-11 h-11 rounded-full hover:bg-slate-100 text-2xl leading-none" data-au-close aria-label="閉じる">✕</button></div>
    ${unit.auth ? `<div class="min-h-0 overflow-y-auto space-y-2 rounded-lg bg-slate-50 p-3" id="au-chat">${authBubbles(unit, 'wh')}</div>` : ''}
    ${s === 'open' ? `<div class="text-xs font-bold ${turn === 'wh' ? 'text-rose-700' : 'text-slate-500'}">${turn === 'wh' ? '査定部から返信があります。答えてください' : '査定部の返信・判断を待っています（それまで出品できません）'}</div>` : ''}
    ${s === 'genuine' ? '<div class="rounded bg-teal-50 border border-teal-300 text-teal-800 text-sm font-bold p-2">本物と判断されました。出品できます。</div>' : ''}
    ${s === 'fake' ? '<div class="rounded bg-rose-50 border border-rose-300 text-rose-800 text-sm font-bold p-2">偽物と判断されました。出品しません（商品の扱いは、査定部の指示に従ってください）。</div>' : ''}
    ${ask
    ? `<label class="block text-sm font-bold">${s === 'none' ? '気になった点' : 'もう一度相談する（気になった点）'}<textarea class="inp mt-1 font-normal" rows="3" data-au-text placeholder="例：ロゴの刻印が浅く、縫い目が不揃い">${esc(draft)}</textarea></label>
      <div class="flex justify-end gap-2"><button class="b b-sec" data-au-close>閉じる</button><button class="b b-pri" data-au-request="${esc(unit.code)}">査定部に相談する</button></div>`
    : `<div class="flex gap-2 items-end"><input class="inp font-normal flex-1" data-au-msg="${esc(unit.code)}" value="${esc(draft)}" placeholder="メッセージを入力（Enterで送信）" autocomplete="off" /><button class="b b-pri" data-au-send="${esc(unit.code)}">送信</button></div>`}
  </div></div>`;
}
