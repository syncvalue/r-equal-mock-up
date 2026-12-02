// 査定部「真贋の相談」（2026-12-03）: 倉庫から届いた「偽物では？」の相談に、買取のときの査定依頼のやり取りをさかのぼって確かめ、倉庫とやり取りして、本物か偽物かを決める。
// 画面の部品だけ（状態は honsha.js が持つ）。ロジックは src/authCheck.js
import { authQueue, authTurn, authStatus } from '../src/authCheck.js';
import { authBadge, authBubbles } from '../src/authCheckView.js';
import { threadFor, messagesOf } from '../src/appraisalThread.js';
import { USERS } from '../src/dashboard.js';
import { photoOf } from '../src/image.js';
import { helpIcon } from '../src/help.js';
import { yen, esc } from '../src/format.js';
import { sealBadge } from '../warehouse/ui.js';

export const AUTH_FILTERS = [['open', '相談中'], ['done', '判断済み']];
const mdTime = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const staffName = (u) => USERS.find((x) => x.id === u.userId)?.name ?? '';
const info = (k, v) => `<div><div class="text-xs text-slate-500">${k}</div><div class="font-bold">${v}</div></div>`;

function listPane(units, filter, code) {
  const rows = authQueue(units, filter);
  return `<aside class="bg-white border-r overflow-y-auto">
    <div class="p-3 border-b bg-slate-50 space-y-2">
      <div class="flex items-center justify-between"><b>真贋の相談</b>${helpIcon('倉庫で、出品の作業中に「偽物では？」と気づいた商品です。買取のときのやり取りを確かめ、倉庫とやり取りして、本物か偽物かを決めます。相談中の商品は、出品できません。')}</div>
      <div class="flex gap-1">${AUTH_FILTERS.map(([k, l]) => `<button class="flex-1 rounded border px-2 py-1 text-sm font-bold ${filter === k ? 'bg-teal-700 text-white border-teal-700' : 'bg-white'}" data-au-filter="${k}">${l} ${authQueue(units, k).length}</button>`).join('')}</div>
    </div>
    ${rows.length ? rows.map((u) => `<button class="w-full text-left p-3 border-b hover:bg-slate-50 ${u.code === code ? 'bg-slate-100' : ''}" data-au-pick="${esc(u.code)}">
      <div class="flex justify-between items-center gap-2"><b class="truncate">${esc(u.name)}</b>${authTurn(u) === 'hq' ? '<span class="rounded bg-rose-600 text-white text-[11px] font-bold px-1.5">返信待ち</span>' : authBadge(u)}</div>
      <div class="text-xs text-slate-500 font-mono">${esc(u.code)}</div>
      <div class="text-xs text-slate-600 truncate mt-0.5">${esc(u.auth.messages.filter((m) => m.from === 'wh').at(-1)?.text ?? '')}</div>
      <div class="text-[11px] text-slate-400">相談 ${mdTime(u.auth.openedAt)} ${esc(u.auth.openedBy ?? '')}</div>
    </button>`).join('') : `<div class="p-6 text-slate-400 text-sm space-y-3"><p>${filter === 'open' ? '相談中の商品はありません' : '判断済みの商品はまだありません'}</p>${filter === 'open' ? '<button class="demo-only" data-au-demo>デモ用の相談を入れる</button>' : ''}</div>`}
  </aside>`;
}

// 買取のときの、鑑定士 ⇄ 査定部のやり取り（読むだけ）
function purchaseThread(unit, aps) {
  const t = unit.visitId ? threadFor(aps, unit.visitId, unit.itemId) : null;
  if (!t) return '<p class="text-sm text-slate-400">買取のときの査定依頼は、ありません（鑑定士は、査定部に相談せずに買い取りました）。</p>';
  return `<div class="space-y-2 rounded-lg bg-slate-50 p-3 max-h-72 overflow-y-auto">${messagesOf(t).map((m) => `<div class="flex ${m.from === 'hq' ? 'justify-end' : 'justify-start'}"><div class="max-w-[85%] rounded-xl border px-3 py-1.5 text-sm ${m.from === 'hq' ? 'bg-teal-50 border-teal-300' : 'bg-white border-slate-300'}">
    <div class="text-[11px] text-slate-500">${m.from === 'hq' ? '査定部' : esc(t.sender ?? '鑑定士')}・${m.at ? mdTime(m.at) : ''}</div>
    <div class="whitespace-pre-line break-words">${esc(m.text || '（写真のみ）')}</div>${m.price ? `<div class="text-xs font-bold text-teal-800">提案査定額 ${yen(m.price)}</div>` : ''}
    ${(m.photos ?? []).length ? `<div class="flex gap-1 mt-1">${m.photos.map((p) => `<img src="${p}" alt="" class="h-14 rounded border" />`).join('')}</div>` : ''}</div></div>`).join('')}
    <div class="text-[11px] text-slate-500 text-center">状態: ${esc(t.status ?? '')}</div></div>`;
}

function detail(unit, aps, d) {
  const s = authStatus(unit);
  return `<div class="rounded-lg border-2 ${s === 'open' ? 'border-amber-400' : s === 'fake' ? 'border-rose-300' : 'border-teal-300'} bg-white p-4 space-y-4">
    <div class="flex items-start justify-between gap-3"><div><div class="text-xl font-bold">${esc(unit.name)}</div><div class="text-sm text-slate-500"><span class="font-mono">${esc(unit.code)}</span> ／ ${sealBadge(unit)}</div></div>${authBadge(unit)}</div>
    <div class="flex gap-4"><img src="${photoOf(unit)}" alt="${esc(unit.name)}" class="h-24 w-24 object-cover rounded border bg-slate-100" />
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2 text-sm flex-1">
        ${info('お客様', `${esc(unit.customerName ?? '')} 様`)}${info('買い取った鑑定士', esc(staffName(unit)) || '—')}${info('買取日', esc(unit.date ?? ''))}
        ${info('カテゴリ', esc(unit.category ?? ''))}${info('ランク', esc(unit.rank ?? ''))}${info('買取金額（1点）', yen(unit.price))}
      </div></div>
    <section class="space-y-2"><h3 class="text-sm font-bold text-slate-700">買取のときの査定依頼のやり取り（鑑定士 ⇄ 査定部）${helpIcon('この商品を買い取ったときに、鑑定士が査定部に相談した内容です。判断の参考に、さかのぼって確かめます。')}</h3>${purchaseThread(unit, aps)}</section>
    <section class="space-y-2"><h3 class="text-sm font-bold text-slate-700">倉庫とのやり取り</h3>
      <div class="space-y-2 rounded-lg bg-slate-50 p-3 max-h-80 overflow-y-auto" id="au-chat">${authBubbles(unit, 'hq')}</div>
      ${s === 'open' ? `<div class="flex gap-2 items-end"><input class="inp font-normal flex-1" data-au-msg value="${esc(d.msg)}" placeholder="倉庫へのメッセージ（写真の追加の依頼など。Enterで送信）" autocomplete="off" /><button class="b b-pri" data-au-send>送信</button></div>` : ''}</section>
    ${s === 'open' ? `<section class="space-y-2 border-t pt-3"><h3 class="text-sm font-bold text-slate-700">判断する${helpIcon('本物なら、倉庫は出品できるようになります。偽物なら、出品できなくなります（理由は必須）。判断は、倉庫とのやり取りに残ります。')}</h3>
      <textarea class="inp" rows="2" data-au-note placeholder="判断の理由・倉庫への指示（偽物のときは必須。例：本社に送ってください）">${esc(d.note)}</textarea>
      <div class="flex gap-2 justify-end"><button class="b !bg-rose-700 text-white" data-au-decide="fake">偽物（出品しない）</button><button class="b b-pri" data-au-decide="genuine">本物（出品してよい）</button></div></section>`
    : `<div class="text-sm text-slate-600">${esc(unit.auth.decidedBy ?? '')}が ${unit.auth.decidedAt ? mdTime(unit.auth.decidedAt) : ''} に判断しました。倉庫からもう一度相談されると、相談中に戻ります。</div>`}
  </div>`;
}

export function authTab({ units, aps, filter, code, draft }) {
  const unit = code ? units.find((u) => u.code === code && u.auth) : null;
  return `<div class="grid grid-cols-[22rem_1fr] h-full min-h-0">
    ${listPane(units, filter, code)}
    <main class="p-5 overflow-y-auto">${unit ? detail(unit, aps, draft) : '<p class="text-slate-400 p-10 text-center">左の一覧から、相談を選んでください</p>'}</main>
  </div>`;
}
