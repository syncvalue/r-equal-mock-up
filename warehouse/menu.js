// 左側の開閉式メニュー（鑑定士のタブレットと同じ。☰ で開き、項目を選ぶか、外側・✕で閉じる）
import { modalBadgeHtml } from '../src/screenIds.js';
import { icon } from '../src/icons.js';
import { esc } from '../src/format.js';

export const TABS = [
  { key: 'stock', icon: 'box', label: '商品管理', sub: '在庫の確認・検索・QR読取' },
  { key: 'receive', icon: 'inbox', label: '入庫', sub: '届いた商品の入庫・シール貼り替え' },
  { key: 'transfer', icon: 'truck', label: '倉庫間移動', sub: '他の倉庫へ送る・受け取る' },
  // 販売（出品）（key: 'list'。出品・委託・売却の登録）は、いったん不要（2026-12-02 設計者）。メニューから外した。画面のコード（listTab.js）は残してある
  { key: 'prep', icon: 'cart', label: '出品する（たたき）', sub: 'QRで特定・タイトル・説明文・写真 → APIで出品' },
  { key: 'listing', icon: 'grid', label: '出品状況（たたき）', sub: 'どこに・いつ・誰が出品したか、売れた後の対応' },
  { key: 'ship', icon: 'truck', label: '落札・販売状況管理（たたき）', sub: 'ヤフオクはAPI・ラクマ・メルカリは管理画面' },
  { key: 'sales', icon: 'chart', label: '売上管理', sub: '売上・利益（会社全体も）' },
  { key: 'return', icon: 'undo', label: 'クーリングオフ返品', sub: '依頼の一覧・やり取り・回答・返送' },
];
export const tabLabel = (key) => TABS.find((t) => t.key === key)?.label ?? '';

// badges: { receive: 入庫待ちの点数, transfer: 受け取り待ちの件数, listing: 出品の要対応の件数, ship: 終わったのに落札状況を確かめていない出品の数, return: 返品の未対応の件数 }
export function menuView({ tab, badges, staff, warehouseName }) {
  const badge = { receive: ['bg-amber-500', '入庫待ち'], transfer: ['bg-slate-500', '受け取り待ち'], listing: ['bg-rose-600', '要対応'], ship: ['bg-amber-500', '終了・未確認'], return: ['bg-rose-600', '未対応'] };
  return `
  <div class="fixed inset-0 z-[55]">
    <button class="absolute inset-0 bg-black/50 cursor-default" data-menu-close aria-label="メニューを閉じる"></button>
    <nav class="absolute inset-y-0 left-0 w-80 max-w-[85vw] bg-slate-900 text-white flex flex-col menu-slide" aria-label="メインメニュー">
      <div class="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <span class="font-bold text-xl">メニュー</span>
        <button class="w-12 h-12 rounded-xl text-2xl hover:bg-white/10" data-menu-close aria-label="メニューを閉じる">✕</button>
      </div>
      <div class="flex-1 overflow-y-auto p-3 space-y-2">
        <div>${modalBadgeHtml('WH-M01')}</div>
        ${TABS.map((t) => `
        <button class="w-full text-left flex items-center gap-4 rounded-xl px-4 py-3 min-h-[64px] ${tab === t.key ? 'bg-slate-700' : 'hover:bg-white/10 active:bg-white/20'}" data-tab="${t.key}">
          <span class="text-3xl">${icon(t.icon, 28)}</span>
          <span class="flex-1 min-w-0"><span class="block font-bold text-lg leading-tight">${t.label}</span><span class="text-xs text-slate-300">${t.sub}</span>${badges[t.key] ? `<span class="flex flex-wrap gap-1 mt-1.5"><span class="text-xs font-bold rounded-full ${badge[t.key][0]} px-2 py-0.5 whitespace-nowrap">${badge[t.key][1]} ${badges[t.key]}</span></span>` : ''}</span>
        </button>`).join('')}
      </div>
      <div class="px-5 py-3 border-t border-white/10 flex items-center justify-between gap-2"><span class="text-xs text-slate-400">${esc(staff.name)}（${esc(warehouseName)}）</span>
        <button class="rounded-lg border border-white/30 px-3 py-1.5 text-sm font-bold hover:bg-white/10" data-logout>ログアウト</button></div>
    </nav>
  </div>`;
}
