// 左側の開閉式メニュー（鑑定士のタブレット・倉庫・物流と同じ。☰ で開き、項目を選ぶか、外側・✕で閉じる）
import { modalBadgeHtml } from '../src/screenIds.js';
import { icon } from '../src/icons.js';
import { isHidden } from '../src/outOfScope.js';
export const TABS = [
  { key: 'claims', icon: 'receipt', label: '経費精算', sub: '営業サポートの一次チェック（日ごと・鑑定士ごと）' },
  { key: 'balance', icon: 'bank', label: '残高・入出金管理', sub: '鑑定士の補充金・支払・入金・日次残高' },
  { key: 'receipt', icon: 'yen', label: '入金管理', sub: '落札済みの商品の入金を、1件ずつ確かめる' },
  { key: 'refund', icon: 'receipt', label: 'クーリングオフの返金', sub: 'お客様からの返金の入金を確かめる（確かめたら倉庫が返送）' },
  { key: 'weekly', icon: 'chart', label: '週間収支', sub: '週の入出金・粗利・固定費・残高' },
].filter((t) => !isHidden(t.key)); // 入金管理（receipt）は、見積もり外のため非表示（outOfScope.js）
export const tabLabel = (key) => TABS.find((t) => t.key === key)?.label ?? '';

// badges: { balance: 対応待ち（振込待ちのお客様への支払＋鑑定士からの補充の依頼）の件数, claims: 経理部の対応待ち（ボールを持っている）の件数, receipt: 未入金の件数, refund: クーリングオフの返金の未入金の件数 }
export function menuView({ tab, badges }) {
  const badge = { balance: ['bg-amber-500', '対応待ち'], claims: ['bg-rose-600', '対応待ち'], receipt: ['bg-amber-500', '未入金'], refund: ['bg-rose-600', '未入金'] };
  return `
  <div class="fixed inset-0 z-[55]">
    <button class="absolute inset-0 bg-black/50 cursor-default" data-menu-close aria-label="メニューを閉じる"></button>
    <nav class="absolute inset-y-0 left-0 w-80 max-w-[85vw] bg-slate-900 text-white flex flex-col menu-slide" aria-label="メインメニュー">
      <div class="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <span class="font-bold text-xl">メニュー</span>
        <button class="w-12 h-12 rounded-xl text-2xl hover:bg-white/10" data-menu-close aria-label="メニューを閉じる">✕</button>
      </div>
      <div class="flex-1 overflow-y-auto p-3 space-y-2">
        <div>${modalBadgeHtml('ACC-M01')}</div>
        ${TABS.map((t) => `
        <button class="w-full text-left flex items-center gap-4 rounded-xl px-4 py-3 min-h-[64px] ${tab === t.key ? 'bg-teal-700' : 'hover:bg-white/10 active:bg-white/20'}" data-tab="${t.key}">
          <span class="text-3xl">${icon(t.icon, 28)}</span>
          <span class="flex-1 min-w-0"><span class="block font-bold text-lg leading-tight">${t.label}</span><span class="text-xs text-slate-300">${t.sub}</span>${badges[t.key] ? `<span class="flex flex-wrap gap-1 mt-1.5"><span class="text-xs font-bold rounded-full ${badge[t.key][0]} px-2 py-0.5 whitespace-nowrap">${badge[t.key][1]} ${badges[t.key]}</span></span>` : ''}</span>
        </button>`).join('')}
      </div>
    </nav>
  </div>`;
}
