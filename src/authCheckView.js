// 真贋の相談のやり取りの表示（倉庫・物流と査定部で共通。2026-12-03）。me: wh（倉庫の画面）／hq（査定部の画面）。自分の発言を右に出す
import { AUTH_STATUS, authStatus } from './authCheck.js';
import { esc } from './format.js';

const mdTime = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const WHO = { wh: '倉庫', hq: '査定部' };
const STATUS_CLS = { open: 'bg-amber-100 text-amber-900', genuine: 'bg-teal-100 text-teal-800', fake: 'bg-rose-100 text-rose-800' };

export const authBadge = (unit, attrs = '') => {
  const s = authStatus(unit);
  if (s === 'none') return '';
  return `<${attrs ? 'button' : 'span'} class="rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${STATUS_CLS[s]}" ${attrs}>${s === 'open' ? '⚠ ' : ''}${AUTH_STATUS[s]}</${attrs ? 'button' : 'span'}>`;
};

export const authBubbles = (unit, me) => (unit.auth?.messages ?? []).map((m) => (m.from === 'system'
  ? `<div class="flex justify-center"><span class="rounded-full bg-slate-200 px-3 py-0.5 text-xs text-slate-700">${esc(m.text)}（${mdTime(m.at)}）</span></div>`
  : `<div class="flex ${m.from === me ? 'justify-end' : 'justify-start'}"><div class="max-w-[85%] rounded-xl border px-3 py-1.5 text-sm ${m.from === 'hq' ? 'bg-teal-50 border-teal-300' : 'bg-slate-100 border-slate-300'}">
    <div class="text-[11px] text-slate-500">${WHO[m.from]}${m.by ? ` ${esc(m.by)}` : ''}・${mdTime(m.at)}</div>
    <div class="whitespace-pre-line break-words">${esc(m.text)}</div></div></div>`)).join('');
