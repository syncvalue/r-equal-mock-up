import { modalBadgeHtml, TAB_MODAL_IDS } from './screenIds.js';
import { icon } from './icons.js';
import { recordingsOf, loadRecordings, fmtDuration, recordingReady, RECORDING_ENABLED } from './recording.js';
import { PRODUCTS, RANKS } from './data.js';
import { mapView, tileUrl } from './mapView.js';
import { packTargets, packProgress } from './packing.js';
import { customersView as customersScreen, customerCallModal } from './customersView.js';
import { masterBodyView } from './masterView.js';
import { approvalState, latestApproval, loadContracts } from './store.js';
import { contractPanelHtml, blankKycDraft, CONTRACT_COPIES } from './contractPanel.js';
import { contractFormHtml } from '../gmosign/contractForm.js';
import { threadFor, messagesOf, hasUnread, hasProposal, adoptLabel } from './appraisalThread.js';
import { themeToggleHtml } from './theme.js';
import { roleLabel, userById } from './dashboard.js';
import { eventById } from './schedule.js';
import { historyOf, customerProfile, declinedList } from './customerHistory.js';
import { salesCustomerCard, salesDeclinedCard } from './customerProfileView.js';
import { repeatBadge, pastEvalView } from './customerHistoryView.js';
import { dashVisitsModal, dashReportsModal } from './dashboardView.js';
import { hearingModal } from './hearingView.js';
import { outcomeResultView } from './workdayView.js';
import { messagesFor, unreadCount } from './messages.js';
import { pendingCount } from './stockView.js';
import { SEAL_COLORS } from './stock.js';
import { fakeQr } from './fakeQr.js';
import { yen, fmtTime, fmtDateTime, fmtElapsed, esc, total } from './format.js';
import { helpIcon } from './help.js';
import { hasPhoto, itemReady, itemsBlocker } from './itemPhotos.js';
import { evalFilled } from './visitEval.js';
import { holdsOf, holdSoldTotal, decisionReady } from './holds.js';
import { suggestedPrice, rateLabel, accessoryOptions, ACCESSORY_NONE, accessoryChosen, accessoryText, remarkText, REMARKS, NODEAL_REASONS, nodealReady, PURCHASE_RATE } from './purchaseRate.js';

export const STEPS = ['訪問開始', 'お客様確認', '説明事項', '買取明細', '買取商品の確認', 'シール紐づけ', '契約・終了'];

export const selectedItems = (s) => s.items.filter((i) => i.sell);
// 持ち帰り査定（査定保留）にした商品。お預かりして持ち帰り、査定部が実物を見て金額を確定する
export const heldItems = (s) => s.items.filter((i) => !i.sell && i.hold);

// 買取商品の確認で「売る」にした商品ごとの、査定部の承認状態
export const approvalOf = (s, item) => {
  const rec = latestApproval(s.approvals, s.visitId, item.id);
  return { state: approvalState(rec, item), rec };
};
export const allApproved = (s) => selectedItems(s).every((i) => approvalOf(s, i).state === 'ok');

// 実物1点ごとのシール枠（数量分に展開）
export const labelSlots = (s) =>
  selectedItems(s).flatMap((i) =>
    Array.from({ length: i.qty }, (_, k) => ({ key: `${i.id}-${k + 1}`, item: i, n: k + 1 })),
  );
// 買取明細の段階（売る・見送るを決める前）でシールを貼る場合に使う、全商品のシール枠
export const itemSlots = (s, item) => Array.from({ length: item.qty }, (_, k) => ({ key: `${item.id}-${k + 1}`, item, n: k + 1 }));
export const sealCount = (s, item) => itemSlots(s, item).filter((x) => s.labels[x.key]).length;
export const codesOf = (s, item) =>
  labelSlots(s).filter((x) => x.item.id === item.id).map((x) => s.labels[x.key]).filter(Boolean);

const STATUS = (s) =>
  s.visitEndedAt
    ? { label: '訪問完了', cls: 'bg-slate-500' }
    : s.visitStartedAt
      ? { label: '訪問中', cls: 'bg-teal-500' }
      : { label: '訪問前', cls: 'bg-amber-500' };


const unackedComments = (s) => s.comments.filter((c) => !c.ack);

const commentBadge = (s) => {
  if (!s.comments.length) return '';
  const n = unackedComments(s).length;
  return n
    ? `<button class="relative bg-rose-600 rounded-full w-11 h-11 text-2xl font-bold animate-pulse" data-action="open-comments" aria-label="本社からのコメント">!<span class="absolute -top-1 -right-1 bg-white text-rose-700 text-xs rounded-full min-w-[20px] h-5 flex items-center justify-center">${n}</span></button>`
    : `<button class="bg-slate-700 rounded-full w-11 h-11 flex items-center justify-center" data-action="open-comments" aria-label="本社からのコメント">${icon('chat', 22)}</button>`;
};

// 明細行に出す査定依頼の状態
const apTag = (s, itemId) => {
  const t = threadFor(s.appraisals, s.visitId, itemId);
  if (!t) return '';
  const [label, cls] = { 依頼中: ['査定中', 'bg-amber-100 text-amber-800'], 回答済み: ['返信あり', 'bg-slate-100 text-slate-900'], 完結: ['査定完結', 'bg-teal-100 text-teal-700'] }[t.status];
  return `<span class="ml-1 rounded whitespace-nowrap inline-block ${cls} text-xs font-bold px-2 py-0.5">${label}</span>`;
};

const itemWarn = (s, itemId) => {
  const t = threadFor(s.appraisals, s.visitId, itemId);
  return s.comments.some((c) => c.itemId === itemId && !c.ack) || (t && hasUnread(t, 'sales')) ? '<span class="text-rose-700 text-xl ml-1" title="査定部からのコメント・返信"></span>' : '';
};

// 査定の前に、お客様へ説明する事項。説明したことを記録してから査定に進む
const ALL_BRIEFING_CHECKS = [
  { key: 'flow', text: '買取の流れ（査定→提示→同意→契約・支払い）を説明した' },
  { key: 'refuse', text: '査定額に納得できない場合は、断れることを説明した' },
  { key: 'photo', text: '商品の撮影と、本社への写真送信の了承を得た' },
  { key: 'kyc', text: '本人確認書類の確認が必要なことを説明した（古物営業法）' },
  { key: 'cooling', text: 'クーリング・オフ制度を説明した（満了日は契約時に再度案内）' },
  { key: 'record', text: 'やり取りを録音することを説明し、了承を得た' },
];
export const BRIEFING_CHECKS = ALL_BRIEFING_CHECKS.filter((c) => RECORDING_ENABLED || c.key !== 'record');
export const PROPOSE_OPTIONS = [
  { value: 'yes', label: '提案してよい', sub: '他の買取可能な商品もご案内', cls: 'border-teal-600 bg-teal-50' },
  { value: 'no', label: '提案は不要', sub: '依頼商品のみ査定', cls: 'border-slate-500 bg-slate-100' },
];
// 録音は必須。録音を始める（または登録済み）まで、査定に進めない
const recordingStarted = (s) => !RECORDING_ENABLED || Boolean(s.rec) || recordingsOf(loadRecordings(), s.visitId).length > 0;
const briefingHint = (s) => {
  const left = BRIEFING_CHECKS.filter((c) => !s.briefing.checks[c.key]).length;
  if (left) return `説明事項があと${left}項目`;
  if (!s.briefing.propose) return 'お客様の回答を選んでください';
  return recordingStarted(s) ? '' : '「録音を開始」を押してください（録音は必須です）';
};
export const briefingDone = (s) => BRIEFING_CHECKS.every((c) => s.briefing.checks[c.key]) && Boolean(s.briefing.propose) && recordingStarted(s);

// ---- メインメニュー（開閉式ドロワー）。機能の中身は準備中 -------------------------------
export const MENU = [
  { key: 'dashboard', icon: 'chart', label: 'ダッシュボード', sub: '本社からのお知らせ・業績の確認' },
  { key: 'start', view: 'workday', icon: 'sun', label: '始業', sub: '始業点検をして、業務を開始' },
  { key: 'schedule', icon: 'calendar', label: '今日の予定', sub: '3日間の予定・ルート確認・訪問開始' },
  { key: 'customers', icon: 'card', label: '顧客検索', sub: '自分のお客様に電話して、再訪のアポを取る' },
  { key: 'expense', icon: 'yen', label: '経費管理', sub: '前日繰越金・補充金（入）と、経費・買取代金（出）' },
  { key: 'return', icon: 'box', label: '商品の入庫', sub: '買取商品のQR読取・倉庫への入庫' },
  { key: 'holds', icon: 'search', label: '持ち帰り査定', sub: '査定部の金額を、お客様に伝えて、成約・不成約を記録' },
  { key: 'end', view: 'workday', icon: 'moon', label: '終業・日報', sub: '現金の締めと、日報の提出' },
];
const viewOf = (m) => m.view ?? m.key;
// 画面の見出し。始業・終業は同じ画面で、状況によって中身が変わる
export const viewTitle = (s) => (s.view === 'workday' ? (s.phase === 'before' ? '始業' : '終業・日報') : MENU.find((m) => viewOf(m) === s.view)?.label);

const menuBadge = (s) =>
  (s.visitStartedAt && !s.visitEndedAt && s.view !== 'visit') || s.balls?.length || s.undrawn > 0
    ? '<span class="absolute top-1 right-1 w-3 h-3 rounded-full bg-teal-400 border-2 border-slate-900"></span>'
    : '';

// 始業は始業前だけ、終業・日報は始業後だけ使える
const isDisabled = (s, m) => (m.key === 'start' ? s.phase !== 'before' : m.key === 'end' ? s.phase === 'before' : false);
const isActive = (s, m) => s.view === viewOf(m) && (m.key === 'start' ? s.phase === 'before' : m.key === 'end' ? s.phase !== 'before' : true);

export function menuView(s) {
  if (!s.menuOpen) return '';
  return `
  <div class="fixed inset-0 z-[55]">
    <div class="absolute inset-0 bg-black/50" data-action="close-menu"></div>
    <nav class="absolute inset-y-0 left-0 w-80 max-w-[85vw] bg-slate-900 text-white flex flex-col menu-slide" aria-label="メインメニュー">
      <div class="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <span class="font-bold text-xl">メニュー</span>
        <button class="w-12 h-12 rounded-xl text-2xl hover:bg-white/10" data-action="close-menu" aria-label="メニューを閉じる">✕</button>
      </div>
      <div class="flex-1 overflow-y-auto p-3 space-y-2">
        <div>${modalBadgeHtml('TAB-M01')}</div>
        ${MENU.map((m) => `
        <button class="w-full text-left flex items-center gap-4 rounded-xl px-4 py-3 min-h-[68px] ${isActive(s, m) ? 'bg-teal-600' : 'hover:bg-white/10 active:bg-white/20'} ${isDisabled(s, m) ? 'opacity-40' : ''}" data-action="nav" data-value="${viewOf(m)}" data-menu="${m.key}" ${isDisabled(s, m) ? 'disabled' : ''}>
          <span>${icon(m.icon, 28)}</span>
          <span class="flex-1 min-w-0"><span class="block font-bold text-lg leading-tight">${m.label}</span><span class="text-xs text-slate-300">${m.sub}</span>${m.key === 'expense' && (s.undrawn > 0 || s.balls?.length) ? `<span class="flex flex-wrap gap-1 mt-1.5">${s.undrawn > 0 ? `<span class="text-xs font-bold rounded-full bg-amber-400 text-slate-900 px-2 py-0.5 whitespace-nowrap">未引き出し ${yen(s.undrawn)}</span>` : ''}${s.balls?.length ? `<span class="text-xs font-bold rounded-full bg-rose-600 px-2 py-0.5 whitespace-nowrap">対応待ち ${s.balls.length}</span>` : ''}</span>` : ''}</span>
          ${m.key === 'start' && s.phase !== 'before' ? '<span class="text-xs font-bold rounded-full bg-white/20 px-2 py-0.5">実施済み</span>' : ''}
          ${m.key === 'start' && s.phase === 'before' ? '<span class="text-xs font-bold rounded-full bg-amber-500 px-2 py-0.5">未実施</span>' : ''}
          ${m.key === 'end' && s.phase === 'before' ? `<span>${icon('lock', 18)}</span>` : ''}
          ${m.key === 'end' && s.phase === 'closed' ? '<span class="text-xs font-bold rounded-full bg-white/20 px-2 py-0.5">提出済み</span>' : ''}
          ${m.key === 'dashboard' && unreadCount(userById(s.user)) ? `<span class="text-xs font-bold rounded-full bg-rose-600 px-2 py-0.5">未読 ${unreadCount(userById(s.user))}</span>` : ''}
          ${m.key === 'holds' && (s.holds ?? []).some((h) => h.userId === s.user && h.status === '査定済み') ? `<span class="text-xs font-bold rounded-full bg-rose-600 px-2 py-0.5">連絡 ${(s.holds ?? []).filter((h) => h.userId === s.user && h.status === '査定済み').length}</span>` : ''}
          ${m.key === 'return' && pendingCount(s) ? `<span class="text-xs font-bold rounded-full bg-amber-500 px-2 py-0.5">入庫待ち ${pendingCount(s)}</span>` : ''}
        </button>`).join('')}
      </div>
      <div class="px-5 pt-3 md:hidden"><button class="demo-only" data-action="reset-all">データ初期化</button></div>
      <div class="px-5 py-3 border-t border-white/10 flex items-center justify-between gap-2"><span class="text-xs text-slate-400">${esc(userById(s.user).name)}（${roleLabel(userById(s.user))}）</span>
        <button class="rounded-lg border border-white/30 px-3 py-1.5 text-sm font-bold hover:bg-white/10" data-action="logout">ログアウト</button></div>
    </nav>
  </div>`;
}

// 準備中の画面（機能の中身は今後）
export function placeholderView(s) {
  const m = MENU.find((x) => viewOf(x) === s.view);
  const visiting = s.visitStartedAt && !s.visitEndedAt;
  return `
  <section class="${SEC} flex items-center justify-center">
    <div class="card w-full max-w-2xl space-y-4">
      <div class="flex items-center gap-4"><span>${icon(m.icon, 44)}</span>
        <div><h2 class="text-2xl font-bold">${m.label}</h2><p class="text-slate-500">${m.sub}</p></div>
        <span class="ml-auto rounded-full bg-amber-100 text-amber-800 font-bold px-3 py-1">準備中</span></div>
      <div class="rounded-xl bg-slate-50 border p-4"><div class="font-bold mb-2">予定している機能</div>
        <ul class="list-disc pl-5 space-y-1 text-slate-700">${m.plan.map((t) => `<li>${t}</li>`).join('')}</ul></div>
      ${visiting ? `<button class="btn btn-primary w-full" data-action="nav" data-value="visit">現地買取に戻る（${esc(s.customer.name)} 様 訪問中）</button>` : ''}
    </div>
  </section>`;
}

export function headerView(s) {
  const st = STATUS(s);
  const alertPills = `
        ${s.undrawn > 0 && s.view !== 'visit' && s.view !== 'expense' ? `<button class="rounded-full bg-amber-400 hover:bg-amber-300 text-slate-900 text-sm font-bold px-3 py-1 animate-pulse" data-action="nav" data-value="expense">補充金 未引き出し ${yen(s.undrawn)}</button>` : ''}
        ${s.balls?.length && s.view !== 'visit' ? `<button class="rounded-full bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold px-3 py-1 animate-pulse" data-action="rv-open" data-date="${s.balls[0].date}" title="${esc(s.balls[0].why)}">経費の対応待ち ${s.balls.length}件</button>` : ''}
  `;
  return `
  <header class="shrink-0 bg-slate-900 text-white">
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 sm:px-4 py-1">
      <div class="flex items-center gap-2 min-w-0">
        <button class="relative w-10 h-10 -ml-2 rounded-xl text-2xl leading-none hover:bg-white/10 active:bg-white/20" data-action="open-menu" aria-label="メニューを開く">☰${menuBadge(s)}</button>
        <span class="font-bold text-lg hidden md:inline">出張買取</span>
        ${s.view !== 'visit' ? `<span class="text-slate-300 hidden md:inline">›</span><span class="font-bold truncate">${esc(viewTitle(s))}</span>` : ''}
        <span class="${st.cls} rounded-full px-3 py-0.5 font-bold text-sm whitespace-nowrap">${st.label}</span>
      </div>
      <div class="flex items-center justify-end gap-x-2 md:gap-x-3 text-sm ml-auto">
        <button class="demo-only hidden md:inline-block" data-action="reset-all">データ初期化</button>
        ${themeToggleHtml()}
        ${recordBadge(s)}
        ${isCustomerFacing(s) ? '' : commentBadge(s)}
        ${s.visitStartedAt && !s.visitEndedAt ? `<span class="text-slate-300 hidden md:inline">開始 ${fmtTime(s.visitStartedAt).slice(0, 5)}</span>
        <span class="text-base md:text-lg font-mono font-bold" id="timer">${fmtElapsed(s.visitStartedAt)}</span>` : ''}
      </div>
      ${alertPills.trim() ? `<div class="w-full flex flex-wrap items-center gap-2 md:w-auto">${alertPills}</div>` : ''}
    </div>
    ${s.view !== 'visit' ? '' : `<div class="md:hidden bg-slate-800 px-3 pt-1 pb-1.5"><div class="flex items-baseline justify-between text-sm"><b class="text-teal-300">${s.step + 1}. ${STEPS[s.step]}</b><span class="text-xs text-slate-400">${s.step + 1} / ${STEPS.length}</span></div>
      <div class="flex gap-1 mt-1">${STEPS.map((n, i) => `<span class="h-1.5 flex-1 rounded-full ${i <= s.step ? 'bg-teal-500' : 'bg-slate-600'}"></span>`).join('')}</div></div>
    <ol class="hidden md:flex bg-slate-800 text-xs">
      ${STEPS.map((n, i) => `<li class="flex-1 text-center py-1 ${i === s.step ? 'bg-teal-600 font-bold' : i < s.step ? 'text-teal-700' : 'text-slate-400'}">${i + 1}. ${n}</li>`).join('')}
    </ol>`}
  </header>`;
}

export function footerView(s) {
  if (s.step === 0 || s.step === STEPS.length - 1) return '';
  const ok = canProceed(s);
  return `
  <footer class="shrink-0 bg-white border-t px-3 sm:px-4 py-1.5 flex flex-wrap sm:flex-nowrap justify-between items-center gap-x-2">
    <span class="order-first sm:order-none w-full sm:w-auto sm:flex-1 min-w-0 sm:px-3 text-center text-sm font-bold text-rose-700 empty:hidden sm:empty:block">${ok ? '' : hint(s)}</span>
    <button class="btn btn-secondary w-28 sm:w-40 sm:order-first" data-action="back">← 戻る</button>
    ${s.step >= 3 && s.items.length && !isCustomerFacing(s) && !allSkipped(s) ? '<button class="btn btn-secondary !px-3 text-rose-700 sm:order-first" data-action="nodeal-open">不成約</button>' : ''}
    ${allSkipped(s)
      ? '<button class="btn bg-rose-600 text-white flex-1 sm:flex-none" data-action="nodeal-open">不成約で訪問を終える →</button>'
      : s.step === 4 && !selectedItems(s).length && heldItems(s).length
      ? '<button class="btn btn-primary flex-1 sm:flex-none" data-action="holdend-open">持ち帰り査定で訪問を終える →</button>'
      : s.step === STEPS.length - 2
      ? `<button class="btn btn-primary flex-1 sm:flex-none" data-action="send-gmo" ${ok ? '' : 'disabled'}>契約書の作成、本人確認に進む →</button>`
      : `<button class="btn btn-primary flex-1 sm:flex-none sm:w-40" data-action="next" ${ok ? '' : 'disabled'}>次へ →</button>`}
  </footer>`;
}

// 買取商品の確認で、すべて「見送る」にした（売る商品も、持ち帰り査定もない）。不成約で終える
const allSkipped = (s) => s.step === 4 && s.items.length > 0 && !selectedItems(s).length && !heldItems(s).length;

export function canProceed(s) {
  switch (s.step) {
    case 1: return s.customerConfirmed && s.customer.name.trim() !== '' && s.customer.phone.trim() !== '';
    case 2: return briefingDone(s);
    case 3: return s.items.length > 0 && s.items.every(itemReady);
    case 4: return selectedItems(s).length > 0 && allApproved(s);
    case 5: return labelSlots(s).every((x) => s.labels[x.key] && s.sealColors[x.key]);
    default: return true;
  }
}

const hint = (s) =>
  ({
    1: 'お客様確認を済ませてください（氏名・電話は必須）',
    2: briefingHint(s),
    3: itemsBlocker(s.items),
    4: allSkipped(s) ? 'すべて見送りのため、契約はしません' : !selectedItems(s).length && heldItems(s).length ? '売る商品がないため、契約はしません' : isCustomerFacing(s) ? '最終確認中です。少々お待ちください' : selectedItems(s).length ? '全商品に査定部の承認が必要です' : heldItems(s).length ? '売る商品がないため、契約はしません。持ち帰り査定の商品をお預かりして終えます' : '売る商品がありません。お客様が売らない場合は「不成約」で終えてください',
    5: '全商品にシールを紐づけてください',
  })[s.step] ?? '';


const field = (label, key, value, { type = 'text', placeholder = '', required = false } = {}) => `
  <label class="block">
    <span class="font-bold text-base">${label}${required ? '<span class="text-rose-700 ml-1">必須</span>' : ''}</span>
    <input class="field mt-1" data-field="${key}" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" />
  </label>`;

const SEC = 'h-full min-h-0 p-3';

// 訪問先を中心にした周辺地図と、自分の位置。訪問先の印をタップすると、訪問開始
function arrivalMap(s, ev) {
  if (ev?.lat == null) return '';
  const v = mapView({ dest: ev, me: s.geo?.ok ? s.geo : null });
  const at = (x, y) => `left:calc(50% + ${x}px);top:calc(50% + ${y}px)`;
  const status = s.geo?.pending ? '現在地を確認しています…'
    : v.far ? `現在地は、訪問先の${v.far.dir}、約${v.far.km < 10 ? v.far.km.toFixed(1) : Math.round(v.far.km)}kmにあります（まだ着いていません）`
    : v.me ? '● 現在地' : '現在地を取得できませんでした（位置情報の許可を確認してください）';
  return `<div class="w-full max-w-3xl space-y-1 flex-1 min-h-[300px] flex flex-col">
    <div class="relative flex-1 min-h-[280px] rounded-2xl overflow-hidden border-2 border-teal-600 bg-slate-200 select-none">
      ${v.tiles.map((t) => `<img src="${tileUrl(t)}" alt="" draggable="false" class="absolute max-w-none pointer-events-none" style="${at(t.left, t.top)};width:256px;height:256px;margin:0" />`).join('')}
      ${v.me ? `<span class="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-500 border-[3px] border-white shadow-lg ring-4 ring-slate-400/40" style="${at(v.me.x, v.me.y)}" title="現在地"></span>` : ''}
      <button class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full flex flex-col items-center active:scale-95" data-action="start" aria-label="訪問先をタップして、訪問開始">
        <span class="rounded-full bg-teal-600 text-white text-sm font-bold px-3 py-1 shadow-lg whitespace-nowrap">タップで訪問開始</span>
        <span class="leading-none drop-shadow">${icon('map', 48)}</span></button>
      <span class="absolute right-1 bottom-0 text-[10px] bg-white/80 px-1 rounded">© OpenStreetMap contributors</span>
    </div>
    <div class="text-xs text-center ${v.far ? 'text-amber-800 font-bold' : 'text-slate-500'}">${status}</div>
  </div>`;
}

export function startView(s) {
  if (s.outcome) return outcomeResultView(s);
  const ev = eventById(s.visitEventId);
  return `
  <section class="h-full flex flex-col items-center gap-3 p-4 overflow-y-auto">
    <h1 class="text-2xl font-bold">訪問先に到着しましたか？</h1>
    ${arrivalMap(s, ev) || '<button class="btn btn-primary text-2xl px-16 py-4" data-action="start">訪問開始</button>'}
    <button class="card !p-3 w-full max-w-3xl text-center space-y-0.5 border-2 border-teal-600 active:bg-teal-50 shrink-0" data-action="hearing-open" data-id="${ev?.id ?? ''}" ${ev ? '' : 'disabled'}>
      <div class="text-xs text-slate-500">${ev ? `予定 ${ev.start}–${ev.end}` : '訪問先'}</div>
      <div class="text-xl font-bold">${esc(s.customer.name)} 様</div>
      <div class="text-sm text-slate-700">${esc(s.customer.address)}</div>
      ${ev ? '<div class="text-sm font-bold text-teal-700 pt-0.5">受電時のヒアリングを見る ›</div>' : ''}
    </button>
    <button class="btn btn-secondary !min-h-[48px] !py-2 text-base" data-action="oc-open">不在・日程変更など、訪問できなかった場合</button>
    <button class="text-sm underline text-slate-400" data-action="nav" data-value="schedule">今日の予定に戻る</button>
  </section>`;
}

export function customerView(s) {
  const c = s.customer;
  const h = historyOf(c, { visitId: s.visitId, before: s.visitStartedAt ?? Infinity });
  const call = s.callInfo;
  const row = (k, v) => `<dt class="text-slate-500">${k}</dt><dd class="font-bold">${esc(v) || '-'}</dd>`;
  return `
  <section class="${SEC} cust flex items-center justify-center">
    <div class="card w-full max-w-3xl space-y-4">
      <div class="flex justify-between items-baseline">
        <h2 class="text-2xl font-bold flex items-center gap-3">お客様のご確認 ${repeatBadge(h)}</h2>
        <span class="text-sm text-slate-500">受付 ${esc(call.receptionNo)} ／ ${esc(call.receivedAt)} ／ 担当 ${esc(call.operator)}</span>
      </div>
      ${h.isRepeat ? `<div class="space-y-2"><button class="text-xs underline ${s.showStaff ? 'text-rose-700 font-bold' : 'text-slate-400'}" data-action="staff-toggle">${s.showStaff ? '鑑定士用の情報（過去の評価）を隠す' : '鑑定士用の情報（過去の評価）を表示'}</button>${s.showStaff ? `${salesCustomerCard(customerProfile([c.phone, c.phone2]))}${salesDeclinedCard(declinedList([c.phone, c.phone2]))}${pastEvalView(h)}` : ''}</div>` : ''}
      <dl class="grid grid-cols-[5.5rem_1fr] sm:grid-cols-[8rem_1fr] gap-y-2 text-base sm:text-xl">
        ${row('氏名', c.name)}${row('フリガナ', c.kana)}${row('生年月日', c.birth)}
        ${row('電話番号', c.phone2 ? `${c.phone} ／ ${c.phone2}` : c.phone)}${row('住所', `${c.zip} ${c.address}`)}${row('職業', c.occupation)}
      </dl>
      <div class="grid grid-cols-2 gap-4">
        <button class="btn btn-secondary" data-action="edit-customer">相違あり（修正する）</button>
        <button class="btn btn-primary ${s.customerConfirmed ? 'ring-4 ring-teal-300' : ''}" data-action="confirm-customer">
          ${s.customerConfirmed ? '✓ 確認済み' : 'このお客様で間違いありません'}</button>
      </div>
    </div>
  </section>`;
}

const sealChip = (s, i) => {
  const n = sealCount(s, i);
  return n ? `<span class="ml-1 rounded whitespace-nowrap inline-block text-xs font-bold px-2 py-0.5 ${n === i.qty ? 'bg-teal-100 text-teal-700' : 'bg-amber-100 text-amber-800'}">シール ${n}/${i.qty}</span>` : '';
};

// シールの色の選択。紫・赤は、本社で管理する高額品（いったん倉庫に入庫し、倉庫間移動で本社へ移す）。黄・緑・青は、区別しない
const colorChips = (s, key, size) => `<div class="flex flex-wrap items-center gap-1.5 mt-1.5"><span class="${size === 'xs' ? 'text-xs' : 'text-sm'} font-bold text-slate-500">シールの色</span>
  ${SEAL_COLORS.map((c) => `<button class="chip !min-h-[40px] !py-0 !px-3 text-sm ${s.sealColors[key] === c.key ? 'active' : ''}" data-action="seal-color" data-key="${key}" data-value="${c.key}">${c.dot} ${c.label}</button>`).join('')}
  ${s.sealColors[key] === 'purple' || s.sealColors[key] === 'red' ? '<span class="text-xs font-bold text-slate-700">のちに本社へ移動</span>' : s.sealColors[key] ? '<span class="text-xs text-slate-400">倉庫へ納入</span>' : '<span class="text-xs text-rose-700 font-bold">選んでください</span>'}</div>`;

// 想定販売価格は、お客様の目に入らないよう伏せておき、目のアイコンを押している間だけ出す（main.js の data-peek の処理）
const peekHtml = (text, small = false) => `<div class="${small ? 'inline-flex' : 'flex'} items-center gap-2">
  <button type="button" class="shrink-0 ${small ? 'w-8 h-8' : 'w-11 h-11'} rounded-xl border-2 border-slate-300 bg-white flex items-center justify-center text-slate-700 active:bg-slate-200 select-none" style="touch-action:none;-webkit-touch-callout:none" data-peek aria-label="押している間だけ、想定販売価格を表示">${icon('eye', 22)}</button>
  <span class="${small ? 'text-sm' : 'text-xl'} font-bold" data-peek-mask>＊＊＊＊＊</span><span class="${small ? 'text-sm' : 'text-xl'} font-bold hidden" data-peek-value>${text}</span></div>`;

// 掛け率（買取金額が、想定販売価格の何掛けか）。目安（3掛け）より高ければ赤、低ければ緑
const RATE_CLS = { high: 'bg-rose-100 text-rose-700', low: 'bg-teal-100 text-teal-700', even: 'bg-slate-100 text-slate-700' };
const rateChip = (i, size = 'xs') => {
  const r = rateLabel(i.price, i.expectedPrice);
  return r ? `<span class="block mt-0.5"><span class="rounded px-1.5 py-0.5 ${size === 'xs' ? 'text-[11px]' : 'text-sm'} font-bold whitespace-nowrap ${RATE_CLS[r.level]}">${r.text}</span></span>` : '';
};

// ① 商品の状態（状態ランク・数量）
function itemConditionSection(i) {
  return `<div class="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
    <div><div class="font-bold text-sm mb-1">状態ランク</div><div class="grid grid-cols-5 gap-1">
      ${RANKS.map((r) => `<button class="rounded-xl border-2 py-1 leading-tight text-center ${r.value === i.rank ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-300'}" data-action="rank" data-id="${i.id}" data-value="${r.value}"><span class="block text-lg font-bold">${r.value}</span><span class="block text-[10px]">${esc(r.label.slice(2, -1))}</span></button>`).join('')}</div></div>
    <div class="flex items-center gap-2"><span class="font-bold text-sm">数量</span>
      <button class="btn btn-secondary !px-0 w-12 !min-h-[44px]" data-action="qty" data-id="${i.id}" data-delta="-1">−</button>
      <span class="text-2xl font-bold w-10 text-center">${i.qty}</span>
      <button class="btn btn-secondary !px-0 w-12 !min-h-[44px]" data-action="qty" data-id="${i.id}" data-delta="1">＋</button></div>
  </div>`;
}

// 付属品の有無と、その内容（選択式・複数）。「なし」か、1つ以上を選ぶ（必須）
function accessorySection(i) {
  const cur = i.accessories ?? [];
  const chip = (v) => `<button class="chip !min-h-[40px] !py-0 !px-3 text-sm ${cur.includes(v) ? 'active' : ''}" data-action="acc-toggle" data-id="${i.id}" data-value="${esc(v)}">${cur.includes(v) ? '✓ ' : ''}${esc(v)}</button>`;
  return `<div class="rounded-lg ${accessoryChosen(i) ? '' : 'bg-rose-50 border border-rose-400'} p-1.5 -mx-1">
    <div class="font-bold text-sm mb-1 text-slate-700">付属品<span class="${accessoryChosen(i) ? 'text-slate-500' : 'text-rose-700'} text-xs">　必須（「なし」か、あるものを選ぶ・複数可）</span></div>
    <div class="flex flex-wrap gap-1.5">${chip(ACCESSORY_NONE)}<span class="w-px bg-slate-300 mx-0.5"></span>${accessoryOptions(i.category).map(chip).join('')}</div>
  </div>`;
}

// 備考（状態の補足）。定型から選ぶ（複数）。選択肢にないことだけ、任意で文字を入れる
function remarkSection(i) {
  const cur = i.remarks ?? [];
  return `<div class="rounded-xl border-2 ${accessoryChosen(i) ? 'border-slate-200' : 'border-rose-400'} p-2.5 space-y-1.5">
    <div class="font-bold">備考</div>
    ${accessorySection(i)}
    <div class="font-bold text-sm text-slate-700 pt-1">状態など<span class="text-slate-500 text-xs font-normal">　任意・複数可</span></div>
    <div class="flex flex-wrap gap-1.5">${REMARKS.map((v) => `<button class="chip !min-h-[40px] !py-0 !px-3 text-sm ${cur.includes(v) ? 'active' : ''}" data-action="remark-toggle" data-id="${i.id}" data-value="${esc(v)}">${cur.includes(v) ? '✓ ' : ''}${esc(v)}</button>`).join('')}</div>
    <input class="field !py-1.5 !text-base" data-item-field="remarkNote" data-id="${i.id}" value="${esc(i.remarkNote ?? '')}" placeholder="選択肢にないことがあれば（任意）" />
  </div>`;
}

// 査定部とのやり取り（商品ごと・時系列）。鑑定士は右、査定部は左。読んだ・閉じたあとも、ここでいつでも見られる
function itemThreadSection(s, i) {
  const list = (s.threadComments ?? []).filter((c) => c.itemId === i.id).sort((a, b) => a.createdAt - b.createdAt);
  const legacy = i.hqNote?.trim() ? [{ id: 'note', from: '鑑定士', text: i.hqNote, createdAt: i.requestedAt ?? 0 }] : []; // 以前の「査定部へのコメント」
  const bubbles = [...legacy, ...list].map((c) => {
    const mine = c.from === '鑑定士';
    return `<div class="flex ${mine ? 'justify-end' : 'justify-start'}"><div class="max-w-[85%] rounded-2xl px-3 py-1.5 ${mine ? 'bg-slate-600 text-white rounded-br-sm' : 'bg-slate-100 text-slate-900 rounded-bl-sm'}">
      <div class="text-[11px] ${mine ? 'text-slate-200' : 'text-slate-500'}">${mine ? 'あなた' : '査定部'}${c.createdAt ? ` ${fmtTime(c.createdAt).slice(0, 5)}` : ''}${mine && c.id !== 'note' ? (c.hqRead ? '　既読' : '　未読') : ''}${c.tag ? `　<b>${esc(c.tag)}</b>` : ''}</div>
      <div class="whitespace-pre-wrap">${esc(c.text)}</div></div></div>`;
  }).join('');
  return `<div class="rounded-xl border-2 border-slate-200 p-2.5 space-y-2">
    <div class="font-bold text-sm">査定部とのやり取り<span class="text-slate-500 text-xs font-normal">　任意。相談したいこと（真贋が気になる、お客様の希望額など）</span></div>
    ${bubbles ? `<div class="space-y-1.5 max-h-64 overflow-y-auto" data-chat>${bubbles}</div>` : ''}
    <div class="flex gap-2 items-end"><textarea class="field !py-1.5 !text-base flex-1" rows="2" data-item-msg placeholder="査定部に伝えたいこと">${esc(s.itemMsg ?? '')}</textarea>
      <button class="btn btn-primary !min-h-[48px] !py-1 !px-4" data-action="item-msg-send" data-id="${i.id}" ${(s.itemMsg ?? '').trim() ? '' : 'disabled'}>送る</button></div>
  </div>`;
}

// ② 査定依頼。写真と付属品がそろったら、査定部に依頼する。査定部が想定販売価格を入れると、買取金額の欄が出る
function requestSection(i) {
  const lack = [!hasPhoto(i) && '写真', !accessoryChosen(i) && '付属品'].filter(Boolean);
  if (i.expectedPrice) return '';
  if (i.requestedAt) return `<div class="rounded-xl border-2 border-amber-300 bg-amber-50 p-2.5 space-y-1.5">
    <div class="font-bold text-amber-800">✓ 査定依頼済み（${fmtTime(i.requestedAt).slice(0, 5)}）。査定部が、想定販売価格を入力中です</div>
    <div class="text-sm text-slate-700">入力されると、ここに想定販売価格と、買取金額案（${(PURCHASE_RATE * 10).toFixed(0)}掛け）・買取金額の欄が出ます。</div>
    <button class="btn btn-secondary w-full !min-h-[44px] !py-1" data-action="item-request" data-id="${i.id}">内容を直したので、もう一度依頼する</button></div>`;
  return `<p class="text-sm text-center ${lack.length ? 'text-rose-700 font-bold' : 'text-slate-500'}">${lack.length ? `${lack.join('・')}を入れると、査定依頼できます` : '下の「査定依頼」で、査定部に依頼します。想定販売価格が決まると、買取金額を入力できます'}</p>`;
}

// 下のボタン: 依頼前は「査定依頼」（押すと閉じる）、依頼中は「閉じる」、想定販売価格が決まったら「完了」
function itemFooterButton(i) {
  if (i.expectedPrice) return '<button class="btn btn-primary flex-1 !min-h-[48px] !py-2" data-action="close-modal">完了</button>';
  if (i.requestedAt) return '<button class="btn btn-secondary flex-1 !min-h-[48px] !py-2" data-action="close-modal">閉じる（査定部の入力を待つ）</button>';
  const ok = hasPhoto(i) && accessoryChosen(i);
  return `<button class="btn btn-primary flex-1 !min-h-[48px] !py-2 text-lg" data-action="item-request" data-id="${i.id}" ${ok ? '' : 'disabled'}>査定依頼</button>`;
}

// ③ 想定販売価格（査定部が入れる）と、買取金額案（3掛け）、いまの買取金額の掛け率。買取金額の入力のたびに、ここだけ描き直す
export function rateView(i) {
  const ep = i.expectedPrice || 0;
  const sug = suggestedPrice(ep);
  const r = rateLabel(i.price, ep);
  const base = (PURCHASE_RATE * 10).toFixed(0);
  if (!ep) return `<div class="rounded-xl border-2 border-amber-300 bg-amber-50 p-2.5 text-sm"><b class="text-amber-800">査定部が、想定販売価格を入力中です</b><span class="block text-slate-700">入力されると、ここに想定販売価格と、買取金額案（${base}掛け）が出ます。</span></div>`;
  return `<div class="rounded-xl border-2 border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
    <div class="grid grid-cols-2 gap-2">
      <div><div class="text-xs text-slate-500">想定販売価格（査定部・${i.qty}点分）</div>${peekHtml(yen(ep))}</div>
      <div><div class="text-xs text-slate-500">買取金額案（${base}掛け）</div><div class="text-xl font-bold text-teal-700">${yen(sug)}</div></div>
    </div>
    <div class="flex items-center justify-between gap-2 flex-wrap">
      ${r ? `<span class="text-sm">いまの買取金額は、想定販売価格の <span class="rounded px-2 py-0.5 text-base font-bold ${RATE_CLS[r.level]}">${r.text}</span></span>` : '<span class="text-sm text-slate-500">買取金額は未入力です</span>'}
      ${i.price === sug ? '<span class="text-sm font-bold text-teal-700">✓ 案の金額です</span>' : `<button class="btn btn-primary !min-h-[40px] !py-1 !px-3 text-sm" data-action="price-suggest" data-id="${i.id}">案の金額（${yen(sug)}）を入れる</button>`}
    </div>
  </div>`;
}

function itemPriceSection(i) {
  return `<div class="rounded-xl border-2 border-teal-600 p-2.5 space-y-2">
    <div class="font-bold">買取金額<span class="font-normal text-xs text-slate-500">　${i.qty}点分の合計。お客様との交渉で決めます</span></div>
    <div id="rate-box">${rateView(i)}</div>
    <div class="relative">
      <span class="absolute left-3 top-1/2 -translate-y-1/2 text-xl text-slate-400 pointer-events-none">¥</span>
      <input class="field !py-2 text-right text-2xl font-bold tracking-wide pl-8 pr-10" type="text" inputmode="numeric" autocomplete="off" value="${i.price ? i.price.toLocaleString('ja-JP') : ''}" placeholder="買取金額" data-item-field="price" data-id="${i.id}" />
      <span class="absolute right-3 top-1/2 -translate-y-1/2 text-lg text-slate-500 pointer-events-none">円</span>
    </div>
    <div class="grid grid-cols-6 gap-1">${[-100, -10, -1, 1, 10, 100].map((d) => `<button class="btn btn-secondary !px-0 !py-0 !min-h-[40px] text-base ${d < 0 ? 'text-rose-700' : 'text-teal-700'}" data-action="price-add" data-id="${i.id}" data-delta="${d}">${d > 0 ? '＋' : '−'}${Math.abs(d)}</button>`).join('')}</div>
  </div>`;
}

// 商品の写真（必須・複数枚）。査定依頼の写真とは別で、買取商品そのものの記録
function itemPhotoSection(item) {
  const ph = item.photos ?? [];
  return `
  <div class="rounded-xl border-2 ${ph.length ? 'border-slate-200' : 'border-rose-400 bg-rose-50'} p-2.5">
    <div class="font-bold text-sm mb-1">商品の写真（${ph.length}枚）<span class="${ph.length ? 'text-slate-500' : 'text-rose-700'} text-xs">　必須</span></div>
    <div class="flex gap-2 flex-wrap items-center">
      ${ph.map((p, i) => `<div class="relative"><img src="${p}" class="h-16 w-16 object-cover rounded-lg border" alt="商品の写真${i + 1}" />
        <button class="absolute -top-2 -right-2 bg-rose-600 text-white rounded-full w-7 h-7" data-action="item-photo-remove" data-id="${item.id}" data-idx="${i}" aria-label="写真を削除">✕</button></div>`).join('')}
      <label class="h-16 w-16 rounded-lg border-2 border-dashed border-slate-400 flex items-center justify-center text-3xl cursor-pointer bg-white">＋
        <input type="file" accept="image/*" capture="environment" class="hidden" data-item-photo="${item.id}" /></label>
      <button class="demo-only" data-action="item-photo-dummy" data-id="${item.id}">ダミー写真を追加</button>
    </div>
  </div>`;
}

// （依頼者の指示で、TAB-M05 から外した。2026-12-23。シールは「シール紐づけ」で貼る）商品の詳細モーダル内のシール貼付。買取明細の段階で、貼りながら進める場合に使う（あとの「シール紐づけ」で一括する場合は不要）
function sealSection(s, item) {
  const slots = itemSlots(s, item);
  return `
  <details class="rounded-xl border-2 border-slate-200 p-2.5 space-y-1.5" ${sealCount(s, item) || s.labelError?.key?.startsWith(`${item.id}-`) ? 'open' : ''}>
    <summary class="cursor-pointer flex items-center justify-between"><b class="text-sm">この場でシールを貼る <span class="font-normal text-xs text-slate-400">（任意）</span></b>
      <span class="text-xs font-bold ${sealCount(s, item) === item.qty ? 'text-teal-700' : 'text-slate-500'}">${sealCount(s, item)} / ${item.qty}</span></summary>
    ${slots.map((x) => {
      const code = s.labels[x.key];
      const err = s.labelError?.key === x.key ? s.labelError.msg : '';
      return `<div><div class="flex items-center gap-2">
        <span class="w-12 text-xs font-bold text-slate-500">${item.qty > 1 ? `${x.n}/${item.qty}` : ''}</span>
        <input class="field flex-1 font-mono !py-1.5 !text-base" placeholder="QRを読み取り／手入力" value="${esc(code)}" data-label-key="${x.key}" ${code ? 'readonly' : ''} />
        ${code
          ? `<span class="text-teal-700 font-bold text-sm">✓済</span><button class="btn btn-secondary !py-1 !min-h-[40px] !px-3 text-sm" data-action="clear-label" data-key="${x.key}">解除</button>`
          : `<button class="btn btn-primary !py-1 !min-h-[40px] !px-3 text-sm" data-action="dummy-scan" data-key="${x.key}">QR読取</button>`}</div>
        ${colorChips(s, x.key, 'xs')}
        ${err ? `<p class="text-rose-700 font-bold text-xs">${esc(err)}</p>` : ''}</div>`;
    }).join('')}
  </details>`;
}

export function itemsListView(s) {
  if (!s.items.length) return '<p class="text-slate-400 text-center py-10">商品を追加してください</p>';
  const btn = 'rounded-lg border-2 px-2 min-h-[44px] min-w-[58px] text-sm font-bold leading-tight';
  return s.items
    .map(
      (i) => `
    <div class="flex items-center gap-2 rounded-xl border-2 border-slate-200 pl-3 pr-2 py-1">
      <div class="flex-1 min-w-0 leading-tight">
        <div class="font-bold text-[15px] line-clamp-2">${esc(i.name)}${itemWarn(s, i.id)}</div>
        <div class="text-xs text-slate-400 mt-0.5">ランク${i.rank}・${i.qty}点${i.expectedPrice ? `・案 ${yen(suggestedPrice(i.expectedPrice))}` : i.requestedAt ? '・<span class="text-amber-800 font-bold">査定依頼中</span>' : '・<span class="text-rose-700 font-bold">査定依頼前</span>'}${accessoryChosen(i) ? '' : '<span class="text-rose-700 font-bold">・付属品 未選択</span>'}${hasPhoto(i) ? `・${i.photos.length}枚` : '<span class="text-rose-700 font-bold">・写真なし</span>'}${apvTag(s, i)}${apTag(s, i.id)}${sealChip(s, i)}</div>
      </div>
      ${i.price ? `<div class="font-bold text-right whitespace-nowrap leading-tight">${yen(i.price)}${rateChip(i)}</div>` : '<div class="font-bold text-rose-700 text-sm text-right leading-tight">金額<br>未入力</div>'}
      <button class="${btn} border-slate-300 bg-white text-slate-700" data-action="open-item" data-id="${i.id}" aria-label="詳細を編集">✎<br>編集</button>
    </div>`,
    )
    .join('');
}

export function briefingView(s) {
  const b = s.briefing;
  const left = BRIEFING_CHECKS.filter((c) => !b.checks[c.key]).length;
  return `
  <section class="${SEC} cust flex items-center justify-center">
    <div class="card w-full max-w-4xl space-y-2 !p-4 max-h-full overflow-y-auto" data-scroll="briefing">
      <div class="flex justify-between items-baseline"><h2 class="text-2xl font-bold">査定前の説明事項</h2>
        <span class="font-bold ${left ? 'text-amber-800' : 'text-teal-700'}">${BRIEFING_CHECKS.length - left} / ${BRIEFING_CHECKS.length}</span></div>
      <div class="space-y-1.5">
        ${BRIEFING_CHECKS.map((c) => `<label class="flex items-center gap-3 rounded-xl border-2 px-3 py-1.5 min-h-[46px] cursor-pointer ${b.checks[c.key] ? 'border-teal-400 bg-teal-50' : 'border-slate-200'}">
          <input type="checkbox" class="w-7 h-7 shrink-0" data-action="brief-check" data-key="${c.key}" ${b.checks[c.key] ? 'checked' : ''} />
          <span class="flex-1 ${b.checks[c.key] ? '' : 'font-bold'}">${c.text}</span></label>`).join('')}
      </div>
      <div class="rounded-xl border-2 p-3 space-y-2 ${b.propose ? 'border-teal-300' : 'border-amber-400'}">
        <div class="font-bold">依頼商品以外の買取可能な商品を、ご提案してもよろしいですか？<span class="text-rose-700 ml-1 text-sm">お客様のご回答</span></div>
        <div class="grid grid-cols-2 gap-2">${PROPOSE_OPTIONS.map((o) => `
          <button class="rounded-xl border-2 p-3 text-left ${b.propose === o.value ? o.cls + ' ring-2 ring-offset-1 ring-teal-400' : 'border-slate-200'}" data-action="brief-propose" data-value="${o.value}">
            <span class="block font-bold text-lg">${b.propose === o.value ? '✓ ' : ''}${o.label}</span><span class="block text-xs text-slate-500">${o.sub}</span></button>`).join('')}</div>
      </div>
      ${!RECORDING_ENABLED ? '' : recordingStarted(s)
        ? `<div class="rounded-xl border-2 border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-700">${s.rec ? '● 録音中です' : '✓ 録音を登録済みです'}</div>`
        : `<div class="rounded-xl border-2 border-amber-400 p-3 flex items-center justify-between gap-2"><span class="font-bold">録音を開始してください<span class="text-rose-700 ml-1 text-sm">必須</span></span>
          <button class="btn btn-primary !min-h-[44px] !py-1" data-action="rec-start" ${recordingReady(s.briefing) ? '' : 'disabled'}>録音を開始</button></div>`}
      <button class="demo-only self-end" data-action="brief-all">すべてチェックして「提案してよい」を選ぶ</button>
    </div>
  </section>`;
}

// 見積もり範囲外のため、AIカメラで商品候補を探す機能は画面から隠している（FUTURE_REQUIREMENTS.md の R-11）。true に戻すと出る
const AI_CAMERA_ENABLED = false;

export function itemsView(s) {
  return `
  <section class="${SEC} grid grid-cols-2 stack:grid-cols-1 stack:grid-rows-2 gap-3">
    <div class="card flex flex-col gap-2 min-h-0 !p-4">
      ${AI_CAMERA_ENABLED ? '<button class="btn btn-primary !py-1 !min-h-[48px]" data-action="open-ai">AIカメラで商品候補を探す</button>' : ''}
      <div class="relative">
        <input class="field !py-2 pr-12" id="search" type="search" enterkeyhint="search" autocomplete="off" placeholder="ブランド・商品名・型番で検索" value="${esc(s.search)}" />
        <button id="search-clear" class="${s.search ? '' : 'hidden'} absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 text-2xl text-slate-400" data-action="mclear-search" aria-label="クリア">✕</button>
      </div>
      <div id="master" class="flex flex-col gap-2 min-h-0 flex-1">${masterBodyView(s)}</div>
    </div>
    <div class="card flex flex-col gap-2 min-h-0 !p-4">
      <h2 class="text-xl font-bold flex items-center gap-2">買取明細 ${s.briefing.propose ? `<span class="text-xs font-bold rounded-full px-2 py-0.5 ${s.briefing.propose === 'yes' ? 'bg-teal-100 text-teal-700' : 'bg-slate-200 text-slate-700'}">他商品の提案：${s.briefing.propose === 'yes' ? '可' : '不要'}</span>` : ''}</h2>
      <div class="space-y-1.5 overflow-y-auto min-h-0 flex-1" data-scroll="items">${itemsListView(s)}</div>
      <div class="flex justify-between items-center border-t-2 pt-2">
        <span class="font-bold">合計（${s.items.reduce((n, i) => n + i.qty, 0)}点）</span>
        <span class="text-3xl font-bold text-teal-700">${yen(total(s.items))}</span>
      </div>
    </div>
  </section>`;
}

export function aiView(s) {
  const ai = s.ai;
  const body =
    ai.status === 'loading'
      ? '<p class="text-teal-700 font-bold animate-pulse py-6 text-center">AIが画像を解析中…</p>'
      : ai.status === 'done'
        ? `<div class="space-y-2">${ai.candidates
            .map((c) => {
              const added = s.items.some((i) => i.id === c.id);
              return `<button class="w-full text-left flex justify-between items-center p-3 rounded-xl border-2 ${added ? 'border-slate-200 bg-slate-100' : 'border-teal-300'} active:bg-teal-50 min-h-[60px]" data-action="add-item" data-id="${c.id}">
              <span><span class="block font-bold">${esc(c.name)}</span><span class="text-sm text-slate-500">${c.category}</span></span>
              <span class="text-teal-700 font-bold">一致度 ${c.confidence}% ${added ? '✓追加済み' : '＋追加'}</span></button>`;
            })
            .join('')}</div>`
        : '<p class="text-slate-400 text-center py-6">商品を撮影すると、候補が表示されます</p>';
  return `
    <div class="flex gap-2 items-center">
      ${ai.photo ? `<img src="${ai.photo}" alt="撮影画像" class="h-16 w-16 object-cover rounded-lg border" />` : ''}
      <label class="btn btn-primary flex-1 text-center cursor-pointer">撮影して判定
        <input type="file" accept="image/*" capture="environment" class="hidden" data-ai-photo /></label>
      <button class="demo-only" data-action="ai-dummy">ダミー</button>
    </div>
    ${body}`;
}

const APV = {
  none: ['査定部の承認待ち', 'bg-amber-100 text-amber-800'],
  stale: ['変更あり・再承認待ち', 'bg-amber-100 text-amber-800'],
  ok: ['✓ 承認済み', 'bg-teal-100 text-teal-700'],
  ng: ['差戻し', 'bg-rose-100 text-rose-700'],
};

// 買取明細の行に出す承認の状態（金額入力後のみ）
const apvTag = (s, item) => {
  if (!item.price) return '';
  const { state } = approvalOf(s, item);
  if (state === 'none') return '';
  const [label, cls] = { none: ['承認待ち', 'bg-slate-100 text-slate-700'], stale: ['再承認待ち', 'bg-amber-100 text-amber-800'], ok: ['✓承認', 'bg-teal-100 text-teal-700'], ng: ['差戻し', 'bg-rose-100 text-rose-700'] }[state];
  return `<span class="ml-1 rounded whitespace-nowrap inline-block text-xs font-bold px-2 py-0.5 ${cls}">${label}</span>`;
};

// お客様向けの表示。承認済みは「確認済み」、それ以外（承認待ち・再承認・差戻し）は、社内の事情を出さず「確認中」とする
const confirmTag = (state) => state === 'ok'
  ? '<span class="ml-2 rounded-full whitespace-nowrap inline-block text-sm font-bold px-3 py-0.5 bg-teal-600 text-white">✓ 確認済み</span>'
  : '<span class="ml-2 rounded-full whitespace-nowrap inline-block text-sm font-bold px-3 py-0.5 bg-amber-200 text-amber-800 animate-pulse">⏳ 確認中</span>';

// 買取商品の確認。お客様に画面を見せながら確定する画面。社内向けの情報（査定部の承認・AI査定・本社コメント）は、
// 「鑑定士用の情報」を開いたときだけ表示する
export const isCustomerFacing = (s) => s.view === 'visit' && s.step === 4 && !s.showStaff;

export function selectView(s) {
  const all = total(s.items);
  const sel = total(selectedItems(s));
  const chosen = selectedItems(s);
  const okCount = chosen.filter((i) => approvalOf(s, i).state === 'ok').length;
  const ready = chosen.length > 0 && okCount === chosen.length;
  const staff = s.showStaff;
  const rankLabel = (i) => RANKS.find((r) => r.value === i.rank)?.label ?? i.rank;
  return `
  <section class="${SEC} cust flex flex-col">
    <div class="card flex flex-col min-h-0 flex-1 !p-4 gap-2">
      <div class="flex items-start justify-between gap-3">
        <div><h2 class="text-2xl font-bold">買取商品のご確認</h2>
          <p class="text-slate-700">${esc(s.customer.name)} 様、以下の内容で買取いたします。</p></div>
        <button class="shrink-0 text-xs underline ${staff ? 'text-rose-700 font-bold' : 'text-slate-400'}" data-action="staff-toggle">${staff ? '鑑定士用の情報を隠す' : '鑑定士用の情報を表示'}</button>
      </div>
      ${staff ? `<div class="rounded-lg bg-amber-50 border border-amber-300 px-3 py-1.5 text-xs text-amber-800 font-bold">鑑定士用（お客様には見せないでください）　承認 ${okCount} / ${chosen.length}点。</div>` : ''}
      <div class="space-y-2 overflow-y-auto min-h-0 flex-1" data-scroll="select">
      ${s.items
        .map((i) => {
          const a = i.sell ? approvalOf(s, i) : null;
          const [label, cls] = a ? APV[a.state] : ['', ''];
          const decide = (key, text, on) => `<button class="rounded-lg border-2 px-2 min-h-[40px] text-sm font-bold whitespace-nowrap ${on ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-300 text-slate-700'}" data-action="item-decide" data-id="${i.id}" data-value="${key}">${on ? '✓ ' : ''}${text}</button>`;
          return `
      <div class="px-4 py-3 rounded-xl border-2 ${i.hold && !i.sell ? 'border-slate-400 bg-white' : !i.sell ? 'border-slate-200 bg-slate-100 opacity-70' : a.state === 'ok' ? 'border-teal-500 bg-teal-50' : 'border-amber-300 bg-amber-50'}">
        <div class="flex items-center justify-between gap-3">
          ${i.photos?.[0] ? `<img src="${i.photos[0]}" alt="" class="w-16 h-16 object-cover rounded-lg border shrink-0" />` : ''}
          <div class="flex-1 min-w-0"><div class="text-lg font-bold ${i.sell ? '' : 'line-through'}">${esc(i.name)}${staff ? itemWarn(s, i.id) : ''}
              ${a ? (staff ? `<span class="ml-2 rounded whitespace-nowrap inline-block text-xs font-bold px-2 py-0.5 ${cls}">${label}</span>` : confirmTag(a.state)) : ''}</div>
            <div class="text-sm text-slate-500">状態 ${esc(rankLabel(i))} ／ ${i.qty}点${AI_APPRAISAL_ENABLED && staff && i.aiAppraisal ? ` ／ AI査定 ${yen(i.aiAppraisal.price)}` : ''}</div>
            <div class="text-sm text-slate-700 mt-0.5">付属品：<b>${esc(accessoryText(i))}</b>${remarkText(i) ? `<span class="mx-2 text-slate-300">|</span>備考：<b>${esc(remarkText(i))}</b>` : ''}</div></div>
          <div class="text-2xl font-bold w-32 text-right ${i.sell ? '' : i.hold ? 'text-slate-400 text-base' : 'line-through'}">${i.hold && !i.sell ? '持ち帰って査定' : yen(i.price)}</div>
          <div class="flex flex-col sm:flex-row gap-1">${decide('sell', '売却する', i.sell)}${decide('hold', '持ち帰り査定', !i.sell && i.hold)}${decide('skip', '見送る', !i.sell && !i.hold)}</div>
        </div>
        ${i.hold && !i.sell ? '<p class="text-sm text-slate-700 mt-1">お預かりして、実物を詳しく査定します。金額が決まりましたら、ご連絡します。</p>' : ''}
        ${staff && a?.state === 'ng' ? `<p class="text-sm text-rose-700 font-bold mt-1">差戻し理由：${esc(a.rec.comment)}</p>` : ''}
        ${staff && a?.state === 'stale' ? '<p class="text-sm text-amber-800 font-bold mt-1">承認後に変更されたため、再承認が必要です。</p>' : ''}
      </div>`;
        })
        .join('')}
      </div>
      <div class="border-t-2 pt-2 flex flex-wrap justify-between items-end gap-x-3 gap-y-1">
        <div class="space-y-1">${staff ? `<div class="text-slate-500 text-sm">査定合計 ${yen(all)} ／ 除外 −${yen(all - sel)}</div>` : ''}
          <div class="text-sm font-bold ${ready ? 'text-teal-700' : 'text-amber-800'}">${!chosen.length ? (heldItems(s).length ? '持ち帰り査定の商品をお預かりします' : '今回は、すべてお見送りです') : ready ? '✓ 確認が完了しました' : staff ? `承認待ち ${chosen.length - okCount}点` : '最終確認中です。少々お待ちください…'}</div></div>
        <span class="text-right">${heldItems(s).length ? `<span class="mr-3 text-sm text-slate-700">持ち帰り査定 ${heldItems(s).length}点</span>` : ''}<span class="mr-3 text-lg">買取金額（${chosen.length}点）</span><span class="text-4xl sm:text-5xl font-bold text-teal-700">${yen(sel)}</span></span>
      </div>
    </div>
  </section>`;
}

// QR読取のカメラ画面（モック）。タブレットのカメラが起動しているように見せる
export function scanView(s) {
  if (!s.scan) return '';
  const stock = s.scan.mode === 'stock';
  const pack = s.scan.mode === 'pack';
  const bad = s.scan.status === 'error';
  const slot = stock || pack ? null : s.items.flatMap((i) => itemSlots(s, i)).find((x) => x.key === s.scan.key);
  const found = s.scan.status === 'found';
  const col = bad ? '#ef4444' : found ? '#22c55e' : '#fff';
  const corner = (pos) => `<span class="cam-corner" style="${pos};border-color:${col}"></span>`;
  return `
  <div class="fixed inset-0 z-[70] bg-black text-white flex flex-col" role="dialog" aria-label="QRコード読み取り">
    <div class="flex items-center justify-between px-5 py-3 bg-black/70 z-10">
      <div class="flex items-center gap-3"><span class="inline-block w-3 h-3 rounded-full bg-rose-500 animate-pulse"></span><span class="font-bold">カメラ起動中</span></div>
      <div class="text-center leading-tight">${pack
        ? `<div class="font-bold">箱詰め ${boxProgress(s).done}／${boxProgress(s).total}点</div><div class="text-xs text-slate-300">買い取った商品のQRコードを読み取って、箱に入れます</div>`
        : stock
        ? `<div class="font-bold">入庫 ${s.scan.stored} 点／残り ${s.scan.left} 点</div><div class="text-xs text-slate-300">保管場所: ${esc(s.scan.location)}</div>`
        : `<div class="font-bold">${esc(slot?.item.name ?? '')}${slot && slot.item.qty > 1 ? `（${slot.n}/${slot.item.qty}点目）` : ''}</div><div class="text-xs text-slate-300">貼付したシールのQRコードを読み取ります</div>`}</div>
      <button class="rounded-xl border-2 border-white/50 px-5 min-h-[44px] font-bold" data-action="scan-cancel">${stock ? '完了' : 'キャンセル'}</button>
    </div>
    <div class="relative flex-1 overflow-hidden">
      <div class="absolute left-3 top-3 z-20">${modalBadgeHtml('TAB-M19')}</div>
      <div class="absolute inset-[-6%] cam-bg"></div>
      <div class="absolute inset-0 flex items-center justify-center">
        <div class="relative w-[min(60vh,70vw)] aspect-square">
          <div class="absolute inset-[12%] cam-sticker rounded-md shadow-2xl overflow-hidden">${fakeQr(found || bad ? s.scan.code : 'scanning-preview')}</div>
          ${corner('top:0;left:0;border-top-width:6px;border-left-width:6px;border-top-left-radius:14px')}
          ${corner('top:0;right:0;border-top-width:6px;border-right-width:6px;border-top-right-radius:14px')}
          ${corner('bottom:0;left:0;border-bottom-width:6px;border-left-width:6px;border-bottom-left-radius:14px')}
          ${corner('bottom:0;right:0;border-bottom-width:6px;border-right-width:6px;border-bottom-right-radius:14px')}
          ${found || bad || s.scan.status === 'empty' ? '' : '<div class="cam-line"></div>'}
        </div>
      </div>
      <div class="absolute inset-x-0 bottom-6 flex justify-center">
        ${bad ? `<div class="rounded-2xl bg-rose-600 px-6 py-3 text-center shadow-lg max-w-xl"><div class="font-bold text-lg">${esc(s.scan.message)}</div><div class="font-mono text-xl tracking-wider">${esc(s.scan.code)}</div></div>`
        : s.scan.status === 'empty'
          ? '<div class="rounded-2xl bg-teal-600 px-6 py-3 text-center shadow-lg"><div class="font-bold text-lg">対象の商品をすべて入庫しました</div><div class="text-sm">「完了」を押してください</div></div>'
          : found
          ? `<div class="rounded-2xl bg-teal-600 px-6 py-3 text-center shadow-lg"><div class="font-bold text-lg">✓ ${stock ? `入庫しました（${esc(s.scan.name)}）` : pack ? `箱に入れました（${esc(s.scan.name)}）` : '読み取りました'}</div><div class="font-mono text-2xl tracking-wider">${esc(s.scan.code)}</div></div>`
          : '<div class="rounded-full bg-black/60 px-5 py-2 text-lg">QRコードを枠内に合わせてください</div>'}
      </div>
    </div>
  </div>`;
}

export function labelView(s) {
  const slots = labelSlots(s);
  const done = slots.filter((x) => s.labels[x.key]).length;
  return `
  <section class="${SEC} flex flex-col">
    <div class="card flex flex-col min-h-0 flex-1 !p-4 gap-2">
      <div class="flex justify-between items-end">
        <div><h2 class="text-xl font-bold">商品へのシール貼付・QR紐づけ</h2>
          <p class="text-slate-500 text-sm">QRコードを読み取ってください（${done} / ${slots.length} 点）</p></div>
        <button class="demo-only" data-action="dummy-scan-all">残りを一括で読み取る</button>
      </div>
      <div class="space-y-2 overflow-y-auto min-h-0 flex-1" data-scroll="labels">
      ${slots
        .map((x) => {
          const code = s.labels[x.key];
          const err = s.labelError?.key === x.key ? s.labelError.msg : '';
          return `
      <div class="px-3 py-2 rounded-xl border-2 ${code ? 'border-teal-400' : 'border-slate-200'}">
        <div class="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1">
          <div class="w-full sm:w-64 font-bold text-sm">${esc(x.item.name)}${x.item.qty > 1 ? `（${x.n}/${x.item.qty}）` : ''}</div>
          <input class="field flex-1 min-w-0 font-mono !py-2" placeholder="QRを読み取り／手入力" value="${esc(code)}" data-label-key="${x.key}" ${code ? 'readonly' : ''} />
          ${code
            ? `<span class="text-teal-700 font-bold w-16">✓済</span><button class="btn btn-secondary !py-2 !min-h-[44px]" data-action="clear-label" data-key="${x.key}">解除</button>`
            : `<button class="btn btn-primary !py-2 !min-h-[44px]" data-action="dummy-scan" data-key="${x.key}">QR読取</button>`}
        </div>
        ${colorChips(s, x.key, 'sm')}
        ${err ? `<p class="text-rose-700 font-bold text-sm">${esc(err)}</p>` : ''}
      </div>`;
        })
        .join('')}
      </div>
    </div>
  </section>`;
}

// 訪問終了前（お客様宅を出る前）のチェックリスト。システムで確認できるものは自動、他は鑑定士が確認してチェックする
export const LEAVE_CHECKS = [
  { key: 'kyc', text: '本人確認書類を確認し、登録した' },
  { key: 'paper', text: '契約書を印刷し、お客様がチェック項目・署名を記入した' },
  { key: 'copy', text: '契約書の会社控えを回収し、お客様控えをお渡しした' },
  { key: 'cooling', text: 'クーリング・オフについて説明し、満了日をお伝えした' },
  { key: 'pay', text: '買取代金をお支払いし、お客様の受領を確認した' },
  { key: 'lost', text: '書類・端末・お客様のお預かり品の、忘れ物がない' },
];
// 持ち帰りの箱詰め（QRを読み取りながら、買い取った商品をすべて箱に入れる）。入っていない商品があれば、訪問を終了できない
export const boxProgress = (s) => packProgress(packTargets(labelSlots(s), s.labels), s.box?.packed ?? []);
// 持ち帰り査定の商品があれば、預かり証の確認を足す
export const HOLD_CHECK = { key: 'hold', text: '持ち帰り査定の商品をお預かりし、預かり証をお渡しした（査定後に連絡することを説明した）' };
export const leaveChecksOf = (s) => (heldItems(s).length ? [...LEAVE_CHECKS, HOLD_CHECK] : LEAVE_CHECKS);
export const leaveRemaining = (s) => leaveChecksOf(s).filter((c) => !s.leaveChecks[c.key]).length + (boxProgress(s).complete ? 0 : 1);
export const leaveTotal = (s) => leaveChecksOf(s).length + 1;

// ---- お客様の評価（鑑定士の記録。お客様には見せない） ---------------------------------------
export const EVAL_OPTIONS = {
  attitude: ['良好', '普通', '難あり'],
  repeat: ['高い', '普通', '低い'],
  wealth: ['高そう', '普通', '低そう'],
  timing: ['1か月以内', '3か月以内', '半年以内', '当面不要'],
  cats: ['ブランドバッグ', '腕時計', 'ジュエリー・貴金属', 'カメラ・家電', 'ゲーム・ホビー', 'その他'],
  flags: ['価格交渉が強い', '他社と比較中', '家族の同意が必要', '時間にルーズ', 'クレーム注意', '紹介が見込める'],
};
export const blankEval = () => ({ overall: 0, attitude: '', repeat: '', wealth: '', timing: '', cats: [], flags: [], memo: '' });
export { evalFilled };

function evalModalView(s) {
  const d = s.evalDraft;
  const customer = s.modal.customer;
  const single = (field, label) => `
    <div><div class="font-bold text-sm mb-1">${label}</div><div class="flex flex-wrap gap-1.5">
      ${EVAL_OPTIONS[field].map((o) => `<button class="chip !min-h-[40px] !py-0 !px-3 text-sm ${d[field] === o ? 'active' : ''}" data-action="eval-set" data-field="${field}" data-value="${o}">${o}</button>`).join('')}</div></div>`;
  const multi = (field, label) => `
    <div><div class="font-bold text-sm mb-1">${label}<span class="font-normal text-xs text-slate-500">（複数選択可）</span></div><div class="flex flex-wrap gap-1.5">
      ${EVAL_OPTIONS[field].map((o) => `<button class="chip !min-h-[40px] !py-0 !px-3 text-sm ${d[field].includes(o) ? 'active' : ''}" data-action="eval-toggle" data-field="${field}" data-value="${o}">${o}</button>`).join('')}</div></div>`;
  return modalShell(
    `お客様の評価　<span class="text-sm font-normal text-slate-500">${esc(customer.name)} 様</span>${helpIcon('社内記録です。お客様には表示されません。')}`,
    `<div class="grid sm:grid-cols-2 gap-3 items-start">
      <div class="space-y-2.5">
        <div><div class="font-bold text-sm mb-1">総合評価</div><div class="flex gap-1">
          ${[1, 2, 3, 4, 5].map((n) => `<button class="text-4xl leading-none w-11 h-11 ${n <= d.overall ? 'text-amber-800' : 'text-slate-300'}" data-action="eval-set" data-field="overall" data-value="${n}" aria-label="${n}点">★</button>`).join('')}
          <span class="self-center ml-2 font-bold">${d.overall ? `${d.overall} / 5` : '未評価'}</span></div></div>
        ${single('attitude', 'お客様の態度・対応')}
        ${single('repeat', 'リピート見込み')}
        ${single('wealth', '資力（お金を持っていそうか）')}
      </div>
      <div class="space-y-2.5">
        ${multi('cats', '次回、提案できそうな商材')}
        ${single('timing', '次回アプローチの時期')}
        ${multi('flags', '特記事項')}
        <label class="block"><span class="font-bold text-sm">メモ</span>
          <textarea class="field !py-2 mt-1" rows="2" data-evalmemo placeholder="会話の内容、趣味、家族構成、次回のきっかけなど">${esc(d.memo)}</textarea></label>
      </div>
    </div>
    <button class="btn btn-primary w-full !min-h-[48px] !py-2" data-action="eval-save">保存する</button>`,
    { wide: true },
  );
}

// 録音の状態（ヘッダー）。了承を得たら開始でき、録音中は時間が進む。停止すると、システムに登録される
function recordBadge(s) {
  if (!RECORDING_ENABLED) return '';
  if (!s.visitStartedAt || s.visitEndedAt || s.outcome) return '';
  if (s.rec) return `<span class="rounded-full bg-rose-600 text-white text-sm font-bold px-3 py-1 flex items-center gap-1.5"><span class="animate-pulse">●</span><span class="hidden md:inline">録音中</span> <span class="font-mono" id="rec-timer">${fmtElapsed(s.rec.startedAt)}</span></span>`;
  if (recordingsOf(loadRecordings(), s.visitId).length || !recordingReady(s.briefing)) return '';
  return '<button class="rounded-full bg-white text-rose-700 text-sm font-bold px-3 py-1 hover:bg-rose-50" data-action="rec-start">録音を開始</button>';
}

// 訪問終了画面の、録音カード。停止すると、録音データがシステムに登録される
function recordCard(s) {
  if (!RECORDING_ENABLED) return '';
  const saved = recordingsOf(loadRecordings(), s.visitId);
  if (s.rec) return `<div class="rounded-xl border-2 border-rose-400 bg-rose-50 p-3 space-y-2"><div class="font-bold text-rose-700">● 録音中（<span class="font-mono" id="rec-timer-end">${fmtElapsed(s.rec.startedAt)}</span>）</div>
    <button class="btn w-full bg-rose-600 text-white !min-h-[48px] !py-2" data-action="rec-stop">⏹ 録音を停止して登録</button></div>`;
  if (saved.length) return `<div class="rounded-xl bg-teal-50 border border-teal-300 p-3 text-sm text-teal-700 font-bold">✓ 録音を登録しました（${saved.map((r) => fmtDuration(r.durationSec)).join('・')}）</div>`;
  if (!recordingReady(s.briefing)) return '';
  return '<div class="rounded-xl bg-amber-50 border border-amber-300 p-3 text-sm text-amber-800 flex items-center justify-between gap-2"><span>録音を始めていません。</span><button class="btn btn-secondary !min-h-[40px] !py-1" data-action="rec-start">録音を開始</button></div>';
}

// 持ち帰りの箱詰め。買い取った商品のQRを読み取りながら、箱に入れる。買い取っていない商品のQRは、箱に入れない
function boxPanel(s, done) {
  const targets = packTargets(labelSlots(s), s.labels);
  const p = boxProgress(s);
  const packed = s.box?.packed ?? [];
  const alert = s.box?.alert;
  return `<div class="rounded-xl border-2 p-3 space-y-2 ${p.complete ? 'border-teal-400 bg-teal-50' : 'border-amber-400 bg-amber-50'}">
    <div class="flex items-center justify-between gap-2"><div class="font-bold">持ち帰りの箱詰め${helpIcon('買い取った商品のQRコードを、1点ずつ読み取りながら、持ち帰り用の箱に入れます。\n買い取った商品がすべて箱に入るまで、訪問は終了できません。\n買い取っていない商品のQRを読み取ると、警告が出ます。')}</div>
      <span class="font-bold ${p.complete ? 'text-teal-700' : 'text-amber-800'}">${p.done} / ${p.total}点</span></div>
    ${targets.length ? `<div class="grid sm:grid-cols-2 gap-1">${targets.map((t) => `<div class="flex items-center gap-2 text-sm rounded-lg px-2 py-1 ${packed.includes(t.code) ? 'bg-white text-teal-700' : 'bg-white/70 text-slate-700 font-bold'}">
      <span class="w-5 text-center">${packed.includes(t.code) ? '✓' : '☐'}</span><span class="min-w-0 flex-1 truncate">${esc(t.name)}${t.qty > 1 ? `（${t.n}/${t.qty}）` : ''}</span><span class="font-mono text-[11px] text-slate-400">${esc(t.code.slice(-4))}</span></div>`).join('')}</div>` : '<div class="text-sm text-slate-500">持ち帰る商品はありません</div>'}
    ${alert ? `<div class="rounded-lg bg-rose-600 text-white px-3 py-2 text-sm font-bold">${esc(alert.message)}<span class="block font-mono text-xs font-normal">${esc(alert.code)}</span></div>` : ''}
    ${p.complete ? (targets.length ? '<div class="text-sm font-bold text-teal-700">✓ 買い取った商品が、すべて箱に入りました</div>' : '')
      : `<div class="text-sm font-bold text-amber-800">箱に入っていない商品が、あと${p.left}点あります。お客様宅に置き忘れていないか、確認してください</div>`}
    ${done || p.complete ? '' : `<button class="btn btn-primary w-full !min-h-[48px] !py-2" data-action="pack-scan">QRを読み取って、箱に入れる</button>
      <button class="demo-only" data-action="pack-scan-foreign">買い取っていない商品のQRを読み取る</button>`}
  </div>`;
}

export function endView(s) {
  const done = Boolean(s.visitEndedAt);
  const left = leaveRemaining(s);
  const auto = [
    ['契約書を作成した', Boolean(s.contract)],
    ['買取商品すべてに、シールのQRコードを紐づけ、シールの色を選択済み', labelSlots(s).every((x) => s.labels[x.key] && s.sealColors[x.key])],
  ];
  return `
  <section class="${SEC} flex items-center justify-center">
    <div class="w-full max-w-5xl grid md:grid-cols-[2fr_3fr] gap-4 items-stretch max-h-full">
      <div class="card space-y-3 flex flex-col justify-between !p-4 overflow-y-auto min-h-0">
        <div class="text-center space-y-1">
          <div class="font-bold text-lg">契約書の作成・本人確認${helpIcon('本人確認書類を登録してから、契約書を印刷します。')}</div>
          <div class="text-slate-700 text-sm">契約No. ${esc(s.contract.id)}<br>買取金額 <b class="text-xl text-teal-700">${yen(total(selectedItems(s)))}</b></div>
        </div>
        ${contractPanelHtml(loadContracts().find((c) => c.id === s.contract.id), s.kycDraft ?? blankKycDraft())}
        ${done ? '' : recordCard(s)}
        ${
          done
            ? `<div class="rounded-xl bg-slate-100 p-3 text-center text-sm">訪問時間 ${fmtTime(s.visitStartedAt)} 〜 ${fmtTime(s.visitEndedAt)}（${fmtElapsed(s.visitStartedAt, s.visitEndedAt)}）
               <button class="btn btn-secondary block mx-auto mt-2 !min-h-[44px] !py-1" data-action="reset">新しい訪問を開始</button></div>`
            : `<button class="btn btn-primary w-full text-xl !py-3" data-action="finish-ask" ${left ? 'disabled' : ''}>${left ? `あと${left}項目のチェックが必要です` : '訪問終了'}</button>`
        }
      </div>
      <div class="card !p-4 flex flex-col gap-2 min-h-0">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-bold">お客様宅を出る前の確認${helpIcon('すべてチェックすると、訪問を終了できます。')}</h2>
          <span class="font-bold ${left ? 'text-amber-800' : 'text-teal-700'}">${leaveTotal(s) - left} / ${leaveTotal(s)}</span></div>
        <div class="space-y-1.5 overflow-y-auto min-h-0 flex-1" data-scroll="leave">
          ${boxPanel(s, done)}
          ${auto.map(([t, ok]) => `<div class="flex items-center gap-3 rounded-xl border-2 ${ok ? 'border-teal-300 bg-teal-50' : 'border-rose-300'} px-3 py-2 min-h-[48px]">
              <span class="w-7 h-7 rounded-md flex items-center justify-center text-white font-bold ${ok ? 'bg-teal-600' : 'bg-rose-500'}">${ok ? '✓' : '!'}</span>
              <span class="flex-1">${t}</span><span class="text-xs text-slate-500">自動確認</span></div>`).join('')}
          ${leaveChecksOf(s).map((c) => `<label class="flex items-center gap-3 rounded-xl border-2 px-3 py-2 min-h-[48px] ${s.leaveChecks[c.key] ? 'border-teal-400 bg-teal-50' : 'border-slate-200'} ${done ? 'opacity-60' : 'cursor-pointer'}">
              <input type="checkbox" class="w-7 h-7 shrink-0" data-action="leave-check" data-key="${c.key}" ${s.leaveChecks[c.key] ? 'checked' : ''} ${done ? 'disabled' : ''} />
              <span class="flex-1 ${s.leaveChecks[c.key] ? '' : 'font-bold'}">${c.text}</span></label>`).join('')}
        </div>
        ${done ? '' : '<button class="demo-only self-end" data-action="leave-all">すべてチェック</button>'}
      </div>
    </div>
  </section>`;
}

let shellId = ''; // いま組み立てているモーダルの画面ID（modalView が決める）
const modalShell = (title, body, { wide = false, right = null } = {}) => `
  <div class="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-3" data-action="close-backdrop">
    <div class="bg-white rounded-2xl w-full ${wide ? 'max-w-3xl p-4 gap-2' : 'max-w-2xl p-5 gap-3'} max-h-[96dvh] flex flex-col">
      ${shellId ? `<div>${modalBadgeHtml(shellId)}</div>` : ''}
      <div class="flex justify-between items-center gap-2"><h2 class="${wide ? 'text-lg' : 'text-xl'} font-bold leading-tight">${title}</h2>
        ${right ?? '<button class="btn btn-secondary !py-1 !min-h-[40px] !px-4" data-action="close-modal">閉じる</button>'}</div>
      <div class="overflow-y-auto min-h-0 flex-1 ${wide ? 'space-y-2' : 'space-y-3'}" data-scroll="modal">${body}</div>
    </div>
  </div>`;

// 1点あたりの買取額（買取金額は数量分の合計で入力するため、参考値との比較は1点あたりで行う）
export const unitPrice = (item) => (item.price && item.qty ? Math.round(item.price / item.qty) : 0);

// 金額バーの目盛り（入力額に依存しない固定軸）と、操作の刻み幅。いずれも1点あたりの金額
export function priceAxis(m) {
  const lo = Math.min(m.range.min, m.history.min) * 0.8;
  const hi = Math.max(m.range.max, m.history.max) * 1.15;
  const step = hi < 50000 ? 100 : hi < 500000 ? 1000 : 5000;
  return { lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step, step };
}

// 数量2以上の場合は「1点あたり」の算出と、レンジ内かどうかの判定を出す
export function rangeWarn(item) {
  const master = PRODUCTS.find((p) => p.id === item.id);
  if (!item.price) return '';
  const u = unitPrice(item);
  const unitLine = item.qty > 1
    ? `<div class="rounded-lg bg-white border px-2 py-1 text-sm">${yen(item.price)} ÷ ${item.qty}点 ＝ <b class="text-base">1点あたり ${yen(u)}</b></div>`
    : '';
  if (!master?.range) return unitLine;
  const { range, history } = master;
  const who = item.qty > 1 ? '1点あたりの金額が' : '';
  let verdict = '<p class="text-sm font-bold text-teal-700">✓ マスタ登録レンジ内です</p>';
  if (u < range.min || u > range.max) verdict = `<p class="text-sm font-bold text-rose-700">⚠ ${who}マスタ登録レンジの範囲外です（${u < range.min ? '安すぎ' : '高すぎ'}）</p>`;
  else if (u < history.min || u > history.max) verdict = `<p class="text-sm font-bold text-amber-800">レンジ内ですが、${who}過去実績の範囲外です</p>`;
  return unitLine + verdict;
}

// 参考値（マスタのレンジ幅・過去実績。いずれも1点あたり）と、ドラッグで金額を決められるバー
export function rangeView(item) {
  const m = PRODUCTS.find((p) => p.id === item.id);
  if (!m) return `<div class="space-y-2"><p class="text-sm text-slate-500">マスタ未登録（参考値なし）</p><div data-warn>${rangeWarn(item)}</div></div>`;
  // 旧基幹システムのマスタの商品（レンジ・過去実績なし。貴金属は1gあたりの単価だけ）
  if (!m.range) return `<div class="space-y-2"><p class="text-sm text-slate-500">商品コード ${m.code}${m.unitPrice ? ` ／ 単価 <b class="text-slate-900">${yen(m.unitPrice)}/${m.unit}</b>` : ''}（基幹マスタ。レンジ・過去実績なし）</p><div data-warn>${rangeWarn(item)}</div></div>`;
  const { range, history } = m;
  const { lo, hi, step } = priceAxis(m);
  const u = unitPrice(item);
  const ratio = (v) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  const pos = (v) => `${(ratio(v) * 100).toFixed(1)}%`;
  const band = (a, b, cls) => `<div class="absolute h-full rounded ${cls}" style="left:${pos(a)};width:${((ratio(b) - ratio(a)) * 100).toFixed(1)}%"></div>`;
  const out = u && (u < range.min || u > range.max);
  return `
  <div class="rounded-xl bg-slate-50 border p-2.5 space-y-1.5">
    <div class="font-bold text-sm">参考値（1点あたり）${helpIcon(item.qty > 1 ? 'バー＝1点あたり' : 'バーで金額を設定')}</div>
    <div class="grid grid-cols-2 gap-2 text-sm">
      <div><div class="text-slate-500">マスタ登録レンジ</div><div class="font-bold">${yen(range.min)} 〜 ${yen(range.max)}</div></div>
      <div><div class="text-slate-500">過去実績（${history.count}件）</div><div class="font-bold">最安 ${yen(history.min)} 〜 最高 ${yen(history.max)}</div></div>
    </div>
    <div class="relative h-9 mx-3 cursor-pointer select-none" style="touch-action:none" data-slider data-id="${item.id}" data-lo="${lo}" data-hi="${hi}" data-step="${step}">
      <div class="absolute inset-x-0 top-1/2 -translate-y-1/2 h-4 bg-slate-200 rounded pointer-events-none">
        <div class="absolute inset-0">${band(range.min, range.max, 'bg-slate-300')}</div>
        <div class="absolute inset-y-1 inset-x-0">${band(history.min, history.max, 'bg-teal-600')}</div>
      </div>
      <div data-thumb class="${item.price ? '' : 'hidden'} absolute top-1/2 w-8 h-8 -mt-4 -ml-4 rounded-full border-4 border-white shadow-lg pointer-events-none ${out ? 'bg-rose-600' : 'bg-slate-900'}" style="left:${pos(u || lo)}"></div>
    </div>
    <div class="flex gap-3 text-[11px] text-slate-500"><span><span class="inline-block w-3 h-2 bg-slate-300 rounded"></span> マスタレンジ</span><span><span class="inline-block w-3 h-2 bg-teal-600 rounded"></span> 過去実績</span><span><span class="inline-block w-3 h-3 bg-slate-900 rounded-full"></span> 1点あたりの入力額</span></div>
    <div data-warn class="space-y-1">${rangeWarn(item)}</div>
    <div class="flex gap-2 flex-wrap items-center">
      <span class="text-xs text-slate-500">1点あたりを</span>
      <button class="chip !min-h-[36px] !py-0 !px-3 text-sm" data-action="price-set" data-id="${item.id}" data-value="${history.min * item.qty}">実績最安</button>
      <button class="chip !min-h-[36px] !py-0 !px-3 text-sm" data-action="price-set" data-id="${item.id}" data-value="${Math.round((history.min + history.max) / 2 / step) * step * item.qty}">実績中間</button>
      <button class="chip !min-h-[36px] !py-0 !px-3 text-sm" data-action="price-set" data-id="${item.id}" data-value="${history.max * item.qty}">実績最高</button>
    </div>
  </div>`;
}

export function modalView(s) {
  const m = s.modal;
  if (!m) return '';
  shellId = TAB_MODAL_IDS[m.type] ?? '';
  if (m.type === 'contract-preview') {
    const c = loadContracts().find((x) => x.id === s.contract?.id);
    return `<div class="fixed inset-0 z-50 bg-slate-700/90 overflow-auto p-4">
      <div class="sticky top-0 z-10 flex items-center justify-end gap-2 mb-3">${shellId ? modalBadgeHtml(shellId) : ''}
        <button class="btn btn-primary !min-h-[44px] !py-1" data-action="contract-print">印刷／PDF保存</button><button class="btn btn-secondary !min-h-[44px] !py-1" data-action="close-modal">閉じる</button></div>
      <div class="flex flex-col items-center gap-4">${c ? contractFormHtml(c, CONTRACT_COPIES) : ''}</div></div>`;
  }
  if (m.type === 'ai') return modalShell('AIカメラで商品候補を探す', `<div id="ai" class="space-y-3">${aiView(s)}</div>`);
  if (m.type === 'finish-confirm') {
    return modalShell(
      '訪問を終了しますか？',
      `<p class="text-center text-slate-700">${esc(s.customer.name)} 様の訪問を終了します。終了すると、訪問の内容は変更できません。</p>
      <div class="grid grid-cols-2 gap-3">
        <button class="btn btn-secondary w-full text-xl !py-3" data-action="close-modal">いいえ</button>
        <button class="btn btn-primary w-full text-xl !py-3" data-action="finish">はい</button></div>`,
      { right: '<span></span>' },
    );
  }
  if (m.type === 'customer') {
    const c = s.customer;
    return modalShell(
      'お客様情報の修正',
      `<div class="grid grid-cols-2 gap-4">
      ${field('氏名', 'name', c.name, { required: true })}${field('フリガナ', 'kana', c.kana)}
      ${field('生年月日', 'birth', c.birth, { type: 'date' })}${field('電話番号', 'phone', c.phone, { type: 'tel', required: true })}
      ${field('郵便番号', 'zip', c.zip)}${field('職業', 'occupation', c.occupation)}
      <div class="col-span-2">${field('住所', 'address', c.address)}</div></div>
      <button class="btn btn-primary w-full" data-action="confirm-customer">修正を確定する</button>`,
    );
  }
  if (m.type === 'item') {
    const i = s.items.find((x) => x.id === m.id);
    if (!i) return '';
    return modalShell(
      esc(i.name),
      `${itemConditionSection(i)}
      ${itemPhotoSection(i)}
      <label class="block rounded-xl border-2 border-slate-200 p-2.5"><span class="font-bold text-sm">商品詳細<span class="text-slate-500 text-xs font-normal">　任意。型番・サイズ・色・素材など</span></span>
        <input class="field !py-1.5 !text-base mt-1" data-item-field="detail" data-id="${i.id}" value="${esc(i.detail ?? '')}" placeholder="例: 型番 W51008Q3／18K／ケース径 37mm" /></label>
      ${remarkSection(i)}
      ${itemThreadSection(s, i)}
      ${requestSection(i)}
      ${i.expectedPrice ? itemPriceSection(i) : ''}
      <div class="flex gap-3 pt-1">
        <button class="btn btn-secondary text-rose-700 !min-h-[48px] !py-2" data-action="remove-item" data-id="${i.id}">削除</button>
        ${itemFooterButton(i)}</div>`,
      { wide: true },
    );
  }
  if (m.type === 'message') {
    const msg = messagesFor(userById(s.user)).find((x) => x.id === m.id);
    if (!msg) return '';
    return modalShell(
      `${msg.important ? '<span class="text-xs font-bold rounded bg-rose-600 text-white px-2 py-0.5 mr-2 align-middle">重要</span>' : '<span class="text-xs font-bold rounded bg-slate-200 text-slate-700 px-2 py-0.5 mr-2 align-middle">お知らせ</span>'}${esc(msg.title)}`,
      `<div class="text-xs text-slate-500">${esc(msg.sender)}${msg.target !== 'all' ? `（グループ${esc(msg.target)}宛）` : ''} ／ ${fmtDateTime(msg.sentAt)}</div>
       <p class="text-lg whitespace-pre-wrap leading-relaxed">${esc(msg.body)}</p>
       <button class="btn btn-primary w-full" data-action="close-modal">閉じる</button>`,
    );
  }
  if (m.type === 'hearing') { const ev = eventById(m.eventId); if (!ev) return ''; const v = hearingModal(ev); return modalShell(v.title, v.body, { wide: true }); }
  if (m.type === 'leadermsg') {
    const d = s.leaderDraft;
    const g = userById(s.user).group;
    return modalShell(`グループのメンバーへメッセージ${helpIcon(`グループ${g}のメンバー全員のダッシュボードに、「リーダーから」として表示されます。`)}`, `
      <label class="block"><span class="font-bold text-sm">タイトル</span><input class="field !py-2 mt-1" data-ld="title" value="${esc(d.title)}" placeholder="例: 明日の朝の集合について" /></label>
      <label class="block"><span class="font-bold text-sm">本文</span><textarea class="field !py-2 mt-1" rows="4" data-ld="body" placeholder="連絡内容">${esc(d.body)}</textarea></label>
      <button class="flex items-center gap-2 font-bold text-sm" data-action="leader-important"><span class="w-6 h-6 rounded border-2 flex items-center justify-center ${d.important ? 'bg-rose-600 border-rose-600 text-white' : 'border-slate-300'}">${d.important ? '✓' : ''}</span>重要として送る</button>
      <button class="btn btn-primary w-full" data-action="leader-send">送信する</button>`);
  }
  if (m.type === 'dashreports') { const v = dashReportsModal(s); return modalShell(v.title, v.body, { wide: true, right: v.right }); }
  if (m.type === 'custcall') { const v = customerCallModal(s); return modalShell(v.title, v.body, { wide: true }); }
  if (m.type === 'dashvisits') { const v = dashVisitsModal(s); return modalShell(v.title, v.body, { wide: true }); }
  if (m.type === 'eval') return evalModalView(s);
  if (m.type === 'comments') return commentsModalView(s);
  if (m.type === 'appraisal') return appraisalComposeView(s, m);
  if (m.type === 'nodeal') return nodealModalView(s);
  if (m.type === 'holdend') return holdEndModalView(s);
  return '';
}

// 持ち帰り査定だけで訪問を終える（売る商品がない場合。契約・シール・箱詰めはしない）
function holdEndModalView(s) {
  const held = heldItems(s);
  const c = s.holdChecks ?? {};
  const checks = [['receipt', '商品をお預かりし、預かり証をお渡しした'], ['explain', '査定後に金額をご連絡し、そのときに売るかどうかを決めていただくことを説明した']];
  const ok = checks.every(([k]) => c[k]);
  return modalShell(
    `持ち帰り査定で訪問を終える${helpIcon('実物を見ないと正確な金額が出せない商品を、お預かりして持ち帰ります。\n査定部が金額を確定したら、メニューの「持ち帰り査定」から、お客様の回答（成約・不成約）を記録します。')}`,
    `<div class="rounded-xl border p-2 text-sm space-y-0.5">${held.map((i) => `<div class="flex justify-between gap-2"><span class="font-bold">${esc(i.name)}</span><span class="text-slate-500">ランク${esc(i.rank)}・${i.qty}点</span></div>`).join('')}</div>
    ${checks.map(([k, t]) => `<label class="flex items-center gap-3 rounded-xl border-2 px-3 py-2 min-h-[48px] cursor-pointer ${c[k] ? 'border-teal-400 bg-teal-50' : 'border-slate-200'}">
      <input type="checkbox" class="w-7 h-7 shrink-0" data-action="holdend-check" data-key="${k}" ${c[k] ? 'checked' : ''} /><span class="flex-1 ${c[k] ? '' : 'font-bold'}">${t}</span></label>`).join('')}
    <div class="grid grid-cols-2 gap-3">
      <button class="btn btn-secondary" data-action="close-modal">戻る</button>
      <button class="btn btn-primary" data-action="holdend-submit" ${ok ? '' : 'disabled'}>お預かりして訪問を終える</button></div>`,
  );
}

// 持ち帰り査定の一覧（メニュー）。査定部が金額を確定したら、お客様に連絡して、回答（成約・不成約）を記録する
const HOLD_CLS = { 査定待ち: 'bg-amber-100 text-amber-800', 査定済み: 'bg-rose-600 text-white', 成約: 'bg-teal-100 text-teal-700', 不成約: 'bg-slate-200 text-slate-700' };
export function holdsView(s) {
  const list = holdsOf(s.holds ?? [], s.user);
  const d = s.holdDraft ?? {};
  const card = (h) => {
    const open = h.status === '査定済み';
    const items = h.items.map((i) => {
      const r = rateLabel(i.price, i.expectedPrice);
      return `<div class="flex items-center gap-2 rounded-lg border px-2 py-1.5 ${open && !i.sell ? 'opacity-60' : ''}">
        ${i.photos?.[0] ? `<img src="${i.photos[0]}" alt="" class="w-12 h-12 object-cover rounded border shrink-0" />` : ''}
        <div class="flex-1 min-w-0 leading-tight"><div class="font-bold truncate">${esc(i.name)}</div><div class="text-xs text-slate-500">ランク${esc(i.rank)}・${i.qty}点</div>
          ${i.expectedPrice ? `<div class="text-xs mt-0.5">想定販売価格 ${peekHtml(yen(i.expectedPrice), true)}</div>` : ''}</div>
        <div class="text-right">${h.status === '査定待ち' ? '<span class="text-sm text-slate-500">査定中</span>' : `<div class="text-lg font-bold ${h.status === '成約' && !i.sell ? 'line-through text-slate-400' : ''}">${yen(i.price)}</div>${r ? `<span class="rounded px-1.5 py-0.5 text-[11px] font-bold ${RATE_CLS[r.level]}">${r.text}</span>` : ''}`}</div>
        ${open ? `<button class="rounded-lg border-2 px-2 min-h-[44px] text-sm font-bold ${i.sell ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-300'}" data-action="hold-sell" data-id="${h.id}" data-item="${i.id}">${i.sell ? '✓ 売る' : '売らない'}</button>` : ''}
      </div>`;
    }).join('');
    return `<div class="card !p-4 space-y-2 ${open ? 'border-2 border-rose-400' : ''}">
      <div class="flex items-center justify-between gap-2"><div><div class="font-bold text-lg">${esc(h.customer.name)} 様</div>
        <div class="text-xs text-slate-500">お預かり ${fmtDateTime(h.at)} ／ ${esc(h.customer.phone)}</div></div>
        <span class="rounded-full px-3 py-0.5 text-sm font-bold ${HOLD_CLS[h.status]}">${h.status === '査定済み' ? 'お客様に連絡' : h.status}</span></div>
      <div class="space-y-1">${items}</div>
      ${h.appraisal ? `<div class="text-xs text-slate-500">査定部 ${esc(h.appraisal.by)}（${fmtDateTime(h.appraisal.at)}）${h.appraisal.note ? `：${esc(h.appraisal.note)}` : ''}</div>` : ''}
      ${open ? `<div class="rounded-xl bg-slate-50 border p-2 space-y-2">
        <div class="font-bold text-sm">お客様の回答${helpIcon('お客様に電話などで金額を伝え、売る商品を選んでから記録します。1点でも売れば成約、売る商品がなければ不成約です。')}</div>
        ${h.items.some((i) => i.sell) ? `<div class="text-sm">売る商品の買取金額 <b class="text-xl text-teal-700">${yen(holdSoldTotal(h))}</b>（あらためて訪問し、契約・お支払い）</div>`
          : `<div><div class="text-sm font-bold mb-1">売らない理由<span class="text-rose-700 ml-1">必須</span>（商品はお返しします）</div><div class="flex flex-wrap gap-1.5">${NODEAL_REASONS.map((r) => `<button class="chip !min-h-[40px] !py-0 !px-3 text-sm ${d.id === h.id && d.reason === r ? 'active' : ''}" data-action="hold-reason" data-id="${h.id}" data-value="${esc(r)}">${esc(r)}</button>`).join('')}</div></div>`}
        <button class="btn btn-primary w-full !min-h-[48px] !py-2" data-action="hold-decide" data-id="${h.id}" ${decisionReady(h, d.id === h.id ? d.reason : '') ? '' : 'disabled'}>${h.items.some((i) => i.sell) ? '成約として記録する' : '不成約として記録する'}</button></div>` : ''}
      ${h.result ? `<div class="text-sm font-bold ${h.status === '成約' ? 'text-teal-700' : 'text-slate-700'}">${h.status === '成約' ? `成約 ${yen(h.result.total)}（あらためて訪問し、契約・お支払いをします）` : `不成約：${esc(h.result.reason)}（商品をお返しします）`}<span class="font-normal text-xs text-slate-500">　${fmtDateTime(h.result.at)} 記録</span></div>` : ''}
    </div>`;
  };
  const groups = [['お客様に連絡する', list.filter((h) => h.status === '査定済み')], ['査定部が査定中', list.filter((h) => h.status === '査定待ち')], ['回答済み', list.filter((h) => h.status === '成約' || h.status === '不成約')]];
  return `<section class="h-full overflow-y-auto p-3"><div class="max-w-3xl mx-auto space-y-4" data-scroll="holds">
    <h2 class="text-2xl font-bold">持ち帰り査定${helpIcon('現場で査定できず、お預かりして持ち帰った商品です。\n査定部が実物を見て金額を確定すると、「お客様に連絡する」に出ます。')}</h2>
    ${list.length ? groups.filter(([, l]) => l.length).map(([t, l]) => `<div class="space-y-2"><h3 class="font-bold text-slate-700">${t}（${l.length}件）</h3>${l.map(card).join('')}</div>`).join('') : '<p class="text-slate-400 text-center py-10">持ち帰り査定の商品はありません</p>'}
  </div></section>`;
}

// 不成約（査定したが、お客様が売らなかった）の記録。理由は選択式
function nodealModalView(s) {
  const d = s.nodealDraft;
  return modalShell(
    `不成約で訪問を終える${helpIcon('査定したが、契約に至らなかった場合に使います。\n査定した商品は、すべて見送り品として記録し、契約・シール・箱詰めはせずに訪問を終えます。\n業績では「不成約」として数えます。')}`,
    `<p class="text-slate-700">${esc(s.customer.name)} 様　査定した商品 ${s.items.length}点（査定合計 ${yen(total(s.items))}）</p>
    <div><div class="font-bold text-sm mb-1">お客様が売らなかった理由<span class="text-rose-700 ml-1">必須</span></div>
      <div class="grid grid-cols-2 gap-2">${NODEAL_REASONS.map((r) => `<button class="rounded-xl border-2 p-3 text-left font-bold ${d.reason === r ? 'border-teal-600 bg-teal-50' : 'border-slate-200'}" data-action="nodeal-reason" data-value="${esc(r)}">${d.reason === r ? '✓ ' : ''}${esc(r)}</button>`).join('')}</div></div>
    <label class="block"><span class="font-bold text-sm">メモ<span class="font-normal text-xs text-slate-500">（任意）</span></span>
      <textarea class="field !py-2 mt-1" rows="2" data-nodeal="memo" placeholder="お客様の希望額・次回の見込みなど">${esc(d.memo)}</textarea></label>
    <div class="grid grid-cols-2 gap-3">
      <button class="btn btn-secondary" data-action="close-modal">戻る</button>
      <button class="btn bg-rose-600 text-white" data-action="nodeal-submit" ${nodealReady(d) ? '' : 'disabled'}>不成約として記録して終える</button></div>`,
  );
}

const TAG_CLS = { 差戻し: 'bg-rose-600 text-white', 安すぎる: 'bg-slate-100 text-slate-900', 高すぎる: 'bg-rose-100 text-rose-700', 要再確認: 'bg-amber-100 text-amber-800', その他: 'bg-slate-100 text-slate-700' };

function commentsModalView(s) {
  const list = [...s.comments].sort((a, b) => b.createdAt - a.createdAt);
  return modalShell(
    '査定部からのコメント',
    `${list.length ? '' : '<p class="text-slate-400 text-center py-8">コメントはありません</p>'}
    ${list.map((c) => {
      const item = s.items.find((i) => i.id === c.itemId);
      return `<div class="border-2 rounded-xl p-3 space-y-2 ${c.ack ? 'border-slate-200' : 'border-rose-400 bg-rose-50'}">
        <div class="flex justify-between items-center gap-2">
          <span>${c.tag ? `<span class="rounded px-2 py-0.5 text-sm font-bold ${TAG_CLS[c.tag] ?? TAG_CLS['その他']}">${esc(c.tag)}</span>` : ''}
            <span class="font-bold ml-2">${item ? esc(item.name) : '訪問全体'}</span></span>
          <span class="text-xs text-slate-500">${fmtTime(c.createdAt)}</span></div>
        <p class="text-lg whitespace-pre-wrap">${esc(c.text)}</p>
        ${hasProposal(c) && item
          ? `<div class="rounded-lg bg-slate-50 border border-slate-200 p-2 flex items-center justify-between gap-2">
              <span>${c.price ? `本社の提案査定額 <b class="text-xl text-slate-900">${yen(c.price)}</b>（ランク${esc(c.rank)}）` : ''}${c.price && c.expectedPrice ? '　' : ''}${c.expectedPrice ? `想定販売価格 <b class="text-xl text-slate-900">${yen(c.expectedPrice)}</b>` : ''}</span>
              ${c.adopted ? '<span class="text-teal-700 font-bold">✓ 商品に反映済み</span>' : `<button class="btn btn-primary !py-2 !min-h-[44px]" data-action="adopt-comment" data-id="${c.id}">${adoptLabel(c)}</button>`}</div>`
          : ''}
        ${item ? `<button class="underline text-sm text-teal-700" data-action="open-item" data-id="${item.id}">この商品の明細を開く</button>` : ''}
        <label class="flex items-center gap-3 text-lg font-bold min-h-[44px]">
          <input type="checkbox" class="w-7 h-7" data-action="ack-comment" data-id="${c.id}" ${c.ack ? 'checked' : ''} />
          確認しました${c.ack ? `<span class="text-sm font-normal text-slate-500">（${fmtTime(c.ackAt)}）</span>` : ''}</label>
      </div>`;
    }).join('')}`,
  );
}

const photosHtml = (photos) => (photos?.length ? `<div class="flex gap-1 flex-wrap mt-1">${photos.slice(0, 4).map((p) => `<img src="${p}" class="h-16 w-16 object-cover rounded border" alt="" />`).join('')}</div>` : '');

// 査定部とのチャット。鑑定士は右、査定員は左。査定員の提案額は、ここから買取金額に反映する
function chatView(t) {
  const msgs = messagesOf(t);
  const bubbles = msgs.map((m) => {
    const mine = m.from === 'sales';
    return `<div class="flex ${mine ? 'justify-end' : 'justify-start'}">
      <div class="max-w-[85%] rounded-2xl px-3 py-2 space-y-1 ${mine ? 'bg-slate-600 text-white rounded-br-sm' : 'bg-slate-100 text-slate-900 rounded-bl-sm'}">
        <div class="text-xs ${mine ? 'text-slate-100' : 'text-slate-500'}">${mine ? 'あなた' : '査定部'} ${fmtTime(m.at)}</div>
        ${m.tag ? `<span class="rounded px-2 py-0.5 text-xs font-bold ${TAG_CLS[m.tag] ?? TAG_CLS['その他']}">${esc(m.tag)}</span>` : ''}
        ${m.text ? `<p class="whitespace-pre-wrap">${esc(m.text)}</p>` : ''}
        ${photosHtml(m.photos)}
        ${hasProposal(m) ? `<div class="rounded-lg bg-white border border-slate-200 text-slate-900 p-2 text-sm space-y-1">
            ${m.price ? `<div>提案査定額 <b class="text-lg text-slate-900">${yen(m.price)}</b>（ランク${esc(m.rank)}）</div>` : ''}
            ${m.expectedPrice ? `<div>想定販売価格 <b class="text-lg text-slate-900">${yen(m.expectedPrice)}</b></div>` : ''}
            ${m.adopted ? '<div class="text-teal-700 font-bold">✓ 商品に反映済み</div>' : `<button class="btn btn-primary !py-1 !min-h-[40px] w-full" data-action="adopt-reply" data-id="${t.id}" data-msg="${m.id}">${adoptLabel(m)}</button>`}</div>` : ''}
      </div></div>`;
  }).join('');
  const note = t.status === '完結'
    ? '<p class="text-center text-sm font-bold text-teal-700">✓ 査定が完結しました。続きがあれば、下から送ると再開します。</p>'
    : t.status === '依頼中' ? '<p class="text-center text-sm text-amber-800">査定部の返信をお待ちください…</p>'
    : '<p class="text-center text-sm text-slate-700">査定部から返信があります。必要なら、続けて送ってください。</p>';
  return `<div class="rounded-xl border bg-white p-3 space-y-2">${bubbles}${note}</div>`;
}

function aiResultView(s, item) {
  const r = item.aiAppraisal;
  if (s.aiBusy) return '<p class="text-slate-700 font-bold animate-pulse py-6 text-center">AIが画像から査定中…</p>';
  if (!r) return '';
  const adopted = item.price === r.price && item.rank === r.rank;
  return `
  <div class="rounded-xl border-2 border-slate-300 bg-slate-50 p-3 space-y-2">
    <div class="flex justify-between items-center"><b>AI査定結果</b><span class="text-xs text-slate-500">${fmtTime(r.at)}</span></div>
    <div class="flex items-end justify-between gap-3">
      <div><div class="text-sm text-slate-500">推定買取額（数量分の合計）</div><div class="text-3xl font-bold text-slate-900">${yen(r.price)}</div>
        <div class="text-xs text-slate-500">目安 ${yen(r.min)} 〜 ${yen(r.max)}</div></div>
      <div class="text-right text-sm"><div>推定ランク <b class="text-xl">${r.rank}</b></div><div>信頼度 <b class="${r.confidence < 70 ? 'text-rose-700' : 'text-teal-700'}">${r.confidence}%</b></div></div>
    </div>
    <p class="text-sm text-slate-700">${esc(r.reason)}</p>
    ${r.confidence < 70 ? '<p class="text-sm font-bold text-rose-700">⚠ 信頼度が低めです。本社への査定依頼をおすすめします。</p>' : ''}
    ${adopted ? '<p class="text-teal-700 font-bold">✓ 買取金額に反映済み</p>' : `<button class="btn btn-primary w-full !py-2" data-action="ai-adopt" data-id="${item.id}">この査定額・ランクを買取金額に反映</button>`}
  </div>`;
}

// AI査定は、依頼者の指示で削除（2026-12-23）。明細の「査定」ボタン（査定依頼・AI査定の画面を開く）も外した。true に戻すと、AI査定のタブが出る
const AI_APPRAISAL_ENABLED = false;

function appraisalComposeView(s, m) {
  const d = s.draft;
  const item = s.items.find((i) => i.id === m.itemId);
  const thread = threadFor(s.appraisals, s.visitId, m.itemId);
  const ai = s.apMode === 'ai';
  const tab = (key, label) => `<button class="flex-1 py-3 rounded-xl font-bold text-lg ${s.apMode === key ? (key === 'ai' ? 'bg-slate-600' : 'bg-slate-600') + ' text-white' : 'bg-slate-100 text-slate-700'}" data-action="ap-mode" data-value="${key}">${label}</button>`;
  return modalShell(
    ai ? 'AI査定' : '査定部に査定依頼',
    `<p class="font-bold text-lg">${esc(d.name)}${helpIcon(ai ? '画像からAIが買取額とランクを推定します。' : '写真を査定部に送り、査定を依頼します。やり取りは、査定員が完結するまで続けられます。商品の承認は、査定依頼が完結してからです。')}</p>
    ${AI_APPRAISAL_ENABLED ? `<div class="flex gap-2">${tab('hq', '査定部に依頼')}${tab('ai', 'AI査定')}</div>` : ''}
    ${!ai && thread ? chatView(thread) : ''}
    <label class="block"><span class="font-bold">${!ai && thread ? 'メッセージ' : '状態・補足'}</span>
      <textarea class="field mt-1" rows="2" data-draft="note" placeholder="${thread && !ai ? '返信や追加の情報' : '傷、付属品、お客様の希望額など'}">${esc(d.note)}</textarea></label>
    <div><div class="font-bold mb-1">写真（${d.photos.length}枚）${ai ? '' : '<span class="text-sm font-normal text-slate-500">　任意</span>'}</div>
      <div class="flex gap-2 flex-wrap">
        ${d.photos.map((p, i) => `<div class="relative"><img src="${p}" class="h-20 w-20 object-cover rounded-lg border" alt="写真${i + 1}" />
          <button class="absolute -top-2 -right-2 bg-rose-600 text-white rounded-full w-7 h-7" data-action="ap-remove-photo" data-idx="${i}" aria-label="削除">✕</button></div>`).join('')}
        <label class="h-20 w-20 rounded-lg border-2 border-dashed border-slate-300 flex items-center justify-center text-3xl cursor-pointer">＋
          <input type="file" accept="image/*" capture="environment" class="hidden" data-ap-photo /></label>
      </div>
      <button class="demo-only mt-2" data-action="ap-dummy-photo">ダミー写真を追加</button></div>
    ${ai
      ? `${item ? aiResultView(s, item) : ''}
         <button class="btn w-full bg-slate-600 text-white" data-action="ai-run" ${d.photos.length && !s.aiBusy ? '' : 'disabled'}>${item?.aiAppraisal ? 'もう一度AI査定する' : 'AI査定を実行'}</button>`
      : `<button class="btn btn-primary w-full" data-action="send-appraisal" ${d.note.trim() || d.photos.length ? '' : 'disabled'}>${thread ? '査定部に送る' : '査定部に依頼する'}</button>
         <button class="demo-only" data-action="open-hq">本社査定画面を別タブで開く</button>`}`,
  );
}




export { yen, total } from './format.js';
export { masterBodyView, barcodeResultView } from './masterView.js';
export { dashboardView } from './dashboardView.js';
export { scheduleView } from './scheduleView.js';
export { authView } from './authView.js';
export { workdayView, expenseView, receiptModalView, outcomeModalView, outcomeResultView, wdLiveView, cashTotalView, withdrawLiveView, wdStartBottomView, expLiveView, ocLiveView } from './workdayView.js';
export { stockView } from './stockView.js';
export { reviseBanner, reviseSection, reviseModalView, rvLiveView } from './reviseView.js';
export { advanceButton, advanceModalView, advLiveView } from './advanceView.js';

export const customersView = customersScreen;
