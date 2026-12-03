// 経理部デスク画面（ダミー・PC想定）。経費精算／残高・入出金管理／入金管理／週間収支。（固定費の画面は、メニューから外している）
import { setScreenBadge, accountingScreenId } from '../src/screenIds.js';
import { WORKDAY_KEY, DEPOSIT_KEY, CUSTOMER_PAY_KEY, LEDGER_KEY, FIXED_KEY, DAILY_CHECK_KEY, ITEM_CHECK_KEY, CHAT_KEY, ADVANCE_REQ_KEY } from '../src/store.js';
import { USERS, userById } from '../src/dashboard.js';
import { AREAS, areaById, areaOfUser } from '../src/dispatch.js';
import { dateKey } from '../src/workday.js';
import { officeUsers, giveAdvance, advanceReady, addCustomerPayment, paymentReady, markPaid, loadCustomerPayments, onlyOffice } from '../src/accounting.js';
import { loadLedger, saveLedger, makeEntry, addEntry, entryReady, kindOf } from '../src/ledger.js';
import { loadFixed, saveFixed, fixedReady, saveFixedCost, setFixedActive } from '../src/fixedCosts.js';
import { loadChecks, saveChecks, loadItemChecks, saveItemChecks, toggleItem, markAllItems, markOk, markReturned, reopen, shiftDate } from '../src/dailyCheck.js';
import { weekStart, shiftWeek } from '../src/weekly.js';
import { tabLabel, menuView } from './menu.js';
import { zoomView } from './ui.js';
import { balanceTab } from './balanceTab.js';
import { claimsTab, dayRows, acctBalls, bulkTargets, chatModalView } from './claimsTab.js';
import { loadChats, saveChats, post, markRead as markChatRead } from '../src/expenseChat.js';
import { loadRequests, accountingTurn, postAdv, markAdvRead } from '../src/advanceRequest.js';
import { fixedTab, shiftMonth, fixedRows } from './fixedTab.js';
import { weeklyTab } from './weeklyTab.js';
import { receiptTab } from './receiptTab.js';
import { refundTab } from './refundTab.js';
import { loadBoard, saveBoard, demoBoard, reloadSites, LISTING_KEY } from '../src/listingBoard.js';
import { loadState, saveState as saveWarehouse, buildRows, refundRows, confirmRefund, undoRefund, REFUND_REASONS } from '../src/warehouse.js';
import { RETURN_KEY } from '../src/store.js';
import { loadMaster } from '../src/warehouseMaster.js';
import { seedSample as seedWarehouse } from '../src/warehouseSample.js';
import { SALE_PAY_KEY, loadSalePayments, saveSalePayments, receiptRows, receiptCounts, markReceived, undoReceived, demoPayments } from '../src/salePayment.js';
import { seedSample } from '../src/accountingSample.js';
import { initTheme, themeToggleHtml } from '../src/theme.js';
import { initHelp } from '../src/help.js';
import { formatMoneyInput } from '../src/moneyInput.js';
import { esc } from '../src/format.js';
import { loadEmployees, accountantsOf } from '../src/employees.js';
import { login, loadSession, saveSession, clearSession } from '../src/accountingSession.js';
import { loginView } from './loginView.js';

const $ = (s) => document.querySelector(s);
let BY = '経理部'; // 操作した人（ログインした経理担当の名前。2026-12-03）
let me = loadSession(loadEmployees()); // ログインしている経理担当（なければ、ログイン画面）
let loginError = '';
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const today = () => dateKey();

const blank = {
  led: () => ({ kind: 'in', category: 'sales', date: today(), amount: 0, cost: 0, userId: '', memo: '' }),
  pay: () => ({ customerName: '', amount: 0, reason: '', userId: '', memo: '' }),
  fix: () => ({ id: '', type: 'rent', name: '', amount: 0, payDay: 25 }),
  ret: () => ({ id: '', reason: '' }),
};

const st = {
  tab: 'claims', menuOpen: false,
  office: AREAS.some((a) => a.id === pref('rq-mock-acc-office', '')) ? pref('rq-mock-acc-office', '') : '', // 絞り込み中の営業所（空は全営業所）
  ledger: loadLedger(), selDay: null, selUser: null,
  led: blank.led(), pay: blank.pay(), fix: blank.fix(), returning: null, chatModal: null,
  claimFilter: 'pending', claimUser: null, receipt: { filter: 'unpaid', site: '', from: '', to: '' }, refund: 'unpaid', chat: { text: '' }, calOpen: false, zoom: null, openPurchase: [], calMonth: shiftDate(today(), -1).slice(0, 7), checkDate: shiftDate(today(), -1), month: today().slice(0, 7), week: weekStart(today()),
};
let dirty = false; // 入力中に届いた更新を、入力完了後に反映するためのフラグ

const scoped = () => officeUsers(USERS, st.office, areaOfUser);
const scopedIds = () => scoped().map((u) => u.id);
const officeOf = (userId) => areaById(areaOfUser(userId))?.name.replace('エリア', '') ?? '所属不明';
const withOffice = (u) => `${u.name}（${officeOf(u.id)}）`;
const ctx = { st, scoped, scopedIds, officeOf, withOffice, today };
const FILTERED_TABS = ['claims', 'balance']; // 営業所での絞り込みが効く画面（鑑定士の記録がある画面）
const VIEWS = { balance: balanceTab, claims: claimsTab, fixed: fixedTab, weekly: weeklyTab, receipt: (c) => receiptTab(c, receipts()), refund: (c) => refundTab(c, refunds()) };

// ---- 入金管理: 落札済みの商品（倉庫・物流の出品の記録）。まだ記録がなければ、倉庫・物流と同じ見本を作る ----
function saleBoard() {
  const b = loadBoard();
  if (b) return b;
  seedWarehouse();
  const demo = demoBoard(buildRows(loadState()), loadMaster(), Date.now());
  saveBoard(demo);
  return demo;
}
function salePayments(board) {
  const p = loadSalePayments();
  if (p) return p;
  const demo = demoPayments(board);
  saveSalePayments(demo);
  return demo;
}
// クーリングオフの返金（倉庫・物流の返品の依頼から）
function refunds() {
  seedWarehouse();
  const s = loadState();
  return refundRows(s.returns, s.units);
}
function receipts() {
  reloadSites();
  const board = saleBoard();
  return receiptRows(board, loadState().units, salePayments(board));
}

function render() {
  me = me ? loadSession(loadEmployees()) : null; // 無効になった人は、ログアウトになる
  if (!me) { document.title = '経理部'; $('#root').innerHTML = loginView(loginError, accountantsOf(loadEmployees())); setScreenBadge(accountingScreenId(st.tab, false)); return; }
  BY = me.name;
  if (st.chatModal) { // 開いているやり取りは、読んだことにする
    const chats = loadChats();
    const m = st.chatModal;
    const next = m.kind === 'claim' ? markChatRead(chats, m.userId, m.date, 'accounting') : markAdvRead(chats, m.id, 'accounting');
    if (next !== chats) saveChats(next);
  }
  st.ledger = loadLedger();
  if (!scopedIds().includes(st.led.userId)) st.led = { ...st.led, userId: scopedIds()[0] ?? '' };
  if (st.pay.userId && !scopedIds().includes(st.pay.userId)) st.pay = { ...st.pay, userId: '' };
  const pending = onlyOffice(loadCustomerPayments(), scopedIds(), Boolean(st.office)).filter((p) => p.status === 'pending').length;
  const balls = acctBalls(ctx);
  const advPending = accountingTurn(loadRequests(), loadChats(), scopedIds()).length; // 鑑定士からの補充の依頼（経理部の番）
  const unpaid = receiptCounts(receipts()).unpaid; // 未入金の落札済み商品
  const refundUnpaid = refunds().filter((r) => !r.paid).length; // クーリングオフの返金の未入金
  const badges = { balance: pending + advPending, claims: balls.length, receipt: unpaid, refund: refundUnpaid };
  document.title = `${balls.length + advPending ? `(${balls.length + advPending}) ` : ''}経理部`; // タブを見るだけで、対応待ちに気づけるように
  const filter = FILTERED_TABS.includes(st.tab)
    ? `<label class="text-xs font-bold">営業所 <select class="rounded bg-white/20 text-white px-1 py-0.5 font-bold" data-office><option class="text-slate-900" value="">全営業所（${USERS.length}人）</option>${AREAS.map((a) => `<option class="text-slate-900" value="${a.id}" ${st.office === a.id ? 'selected' : ''}>${esc(a.name.replace('エリア', ''))}（${officeUsers(USERS, a.id, areaOfUser).length}人）</option>`).join('')}</select></label>` : '';
  $('#root').innerHTML = `<div class="flex flex-col h-screen">
  <header class="bg-teal-800 text-white px-4 md:px-6 py-2 flex flex-wrap gap-2 justify-between items-center">
    <div class="flex items-center gap-2"><button class="relative w-11 h-11 -ml-2 rounded-xl text-2xl leading-none hover:bg-white/10 active:bg-white/20" data-menu-open aria-label="メニューを開く">☰${Object.values(badges).some(Boolean) ? '<span class="absolute top-1 right-1 w-3 h-3 rounded-full bg-amber-400"></span>' : ''}</button>
      <span class="font-bold text-xl">経理部</span><span class="text-teal-700">›</span><span class="font-bold">${tabLabel(st.tab)}</span>
      ${advPending && st.tab !== 'balance' ? `<button class="ml-2 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-900 text-sm font-bold px-3 py-1 animate-pulse" data-tab="balance">補充の依頼 ${advPending}件</button>` : ''}
      ${balls.length ? `<button class="ml-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold px-3 py-1 animate-pulse" data-ball-jump="${balls[0].date}|${balls[0].userId}" title="${esc(balls[0].why)}">対応待ち ${balls.length}件</button>` : ''}</div>
    <div class="text-sm flex flex-wrap items-center gap-x-3 gap-y-1">${filter}<button class="text-xs underline text-white/70" data-sample>サンプルデータを入れ直す</button> <span class="font-bold">${esc(me.name)}</span> ${themeToggleHtml()} <button class="text-xs underline text-white/80" data-logout>ログアウト</button></div>
  </header>
  <main class="p-4 space-y-4 overflow-y-auto flex-1 min-h-0">${VIEWS[st.tab](ctx)}</main>${st.menuOpen ? menuView({ tab: st.tab, badges }) : ''}${st.chatModal ? chatModalView(ctx) : ''}${st.zoom ? zoomView(st.zoom) : ''}</div>`;
  setScreenBadge(accountingScreenId(st.tab)); // 画面の隅の、画面ID
  document.querySelectorAll('[data-chat]').forEach((e) => { e.scrollTop = e.scrollHeight; }); // チャットは、いちばん新しい発言が見えるように
}

// ---- 操作 -----------------------------------------------------------------------
function addLedger() {
  const f = st.led;
  if (!entryReady(f)) return alert('区分・金額を入力してください（「その他」は、メモも必要です）');
  if (f.category === 'advance') {
    if (!advanceReady(f)) return alert('鑑定士を選んでください');
    if (!giveAdvance(f, { by: BY })) return alert('保存できませんでした（容量超過）');
    if (f.date !== today()) alert('鑑定士への補充金は、今日の日付で記録しました（鑑定士に今日振り込まれるため）');
  } else if (!saveLedger(addEntry(loadLedger(), makeEntry(f, { by: BY })))) return alert('保存できませんでした（容量超過）');
  st.led = { ...blank.led(), kind: f.kind, category: f.category, userId: f.userId };
}
function addPay() {
  if (!paymentReady(st.pay)) return alert('お客様名・金額・理由を入力してください（理由が「その他」のときは、メモも必要です）');
  addCustomerPayment(st.pay);
  st.pay = blank.pay();
}
function payFixed(id) {
  const row = fixedRows(st).find((r) => r.id === id);
  if (!row || row.paid) return;
  if (!confirm(`${row.name}（${st.month.replace('-', '年')}月分）を、支払済みにします。よろしいですか？`)) return;
  saveLedger(addEntry(loadLedger(), makeEntry({ category: 'fixed', amount: row.amount, memo: row.name, fixedId: row.id, month: st.month }, { by: BY })));
}
function saveFix() {
  if (!fixedReady(st.fix)) return alert('名前・金額・支払日（1〜28日）を入力してください');
  saveFixed(saveFixedCost(loadFixed(), st.fix));
  st.fix = blank.fix();
}
const review = (fn) => saveChecks(fn(loadChecks()));
// 差戻し・チェック済みの記録を、その鑑定士とのやり取りに残す
const event = (userId, kind, text) => saveChats(post(loadChats(), userId, st.checkDate, { from: 'accounting', by: BY, kind, text }));

function doLogin() {
  const r = login($('[data-login-id]')?.value, $('[data-login-pw]')?.value, loadEmployees());
  loginError = r.ok ? '' : r.error;
  if (r.ok) { saveSession(r.staff.id); me = r.staff; }
}

const ACTIONS = {
  login: doLogin,
  logout: () => { clearSession(); me = null; st.menuOpen = false; st.chatModal = null; },
  tab: (d) => { st.tab = d.tab; st.menuOpen = false; st.calOpen = false; },
  menuOpen: () => { st.menuOpen = true; },
  menuClose: () => { st.menuOpen = false; },
  zoom: (d, el) => { const img = el.querySelector('img'); if (img) st.zoom = { src: img.getAttribute('src'), alt: img.alt }; },
  zoomClose: () => { st.zoom = null; },
  selUser: (d) => { st.selUser = st.selUser === d.selUser ? null : d.selUser; },
  selDay: (d) => { st.selDay = st.selDay === d.selDay ? null : d.selDay; },
  ledKind: (d) => { st.led = { ...st.led, kind: d.ledKind, category: d.ledKind === 'in' ? 'sales' : 'advance' }; },
  ledAdd: addLedger,
  payAdd: addPay,
  payDone: (d) => markPaid(d.payDone),
  refundFilter: (d) => { st.refund = d.refundFilter; },
  refundDone: (d) => {
    const r = refunds().find((x) => x.id === d.refundDone);
    if (!r || !confirm(`${r.customerName} 様からの入金 ${r.amount.toLocaleString('ja-JP')}円 を、口座で確かめましたか？\n入金済みにします${r.shipped ? '' : '（倉庫が返送します）'}。`)) return false;
    const x = confirmRefund(loadState(), r.id, { by: BY });
    if (!x.ok) return alert(REFUND_REASONS[x.reason]);
    if (!saveWarehouse(x.state)) return alert('保存できませんでした（容量超過）');
  },
  refundUndo: (d) => {
    if (!confirm('入金の確認を取り消して、未入金に戻します。よろしいですか？')) return false;
    saveWarehouse(undoRefund(loadState(), d.refundUndo));
  },
  receiptFilter: (d) => { st.receipt = { ...st.receipt, filter: d.receiptFilter }; },
  receiptClear: () => { st.receipt = { ...st.receipt, site: '', from: '', to: '' }; },
  receiptDone: (d) => {
    const r = receipts().find((x) => x.id === d.receiptDone);
    if (!r || !confirm(`${r.code}（${r.name}）の入金 ${r.price.toLocaleString('ja-JP')}円を確かめました。入金済みにします。よろしいですか？`)) return false;
    if (!saveSalePayments(markReceived(loadSalePayments() ?? {}, r, { by: BY }))) return alert('保存できませんでした（容量超過）');
  },
  receiptUndo: (d) => {
    if (!confirm('入金済みを取り消して、未入金に戻します。よろしいですか？')) return false;
    saveSalePayments(undoReceived(loadSalePayments() ?? {}, d.receiptUndo));
  },
  chatOpen: (d) => { // 'claim|鑑定士ID|日付' または 'adv|依頼ID'
    const [kind, a, b] = d.chatOpen.split('|');
    st.chatModal = kind === 'claim' ? { kind, userId: a, date: b } : { kind, id: a };
    st.chat = { text: '' };
  },
  chatClose: () => { st.chatModal = null; st.chat = { text: '' }; },
  chatModalSend: () => {
    const m = st.chatModal;
    if (!m || !st.chat.text.trim()) return false;
    const msg = { from: 'accounting', by: BY, text: st.chat.text };
    saveChats(m.kind === 'claim' ? post(loadChats(), m.userId, m.date, msg) : postAdv(loadChats(), m.id, msg));
    st.chat = { text: '' };
  },
  claimFilter: (d) => { st.claimFilter = d.claimFilter; },
  claimUser: (d) => { st.claimUser = d.claimUser; st.returning = null; },
  ballJump: (d) => { const [date, userId] = d.ballJump.split('|'); st.tab = 'claims'; st.checkDate = date; st.claimUser = userId; st.claimFilter = 'all'; st.returning = null; st.chatModal = null; st.menuOpen = false; st.calOpen = false; },
  calToggle: () => { st.calOpen = !st.calOpen; st.calMonth = st.checkDate.slice(0, 7); },
  calShift: (d) => { st.calMonth = shiftMonth(st.calMonth, Number(d.calShift)); },
  calPick: (d) => { st.checkDate = d.calPick; st.claimUser = null; st.returning = null; st.calOpen = false; },
  checkShift: (d) => { st.checkDate = shiftDate(st.checkDate, Number(d.checkShift)); st.claimUser = null; st.returning = null; st.calOpen = false; },
  checkYesterday: () => { st.checkDate = shiftDate(today(), -1); st.claimUser = null; st.returning = null; st.calOpen = false; },
  purchaseToggle: (d) => { st.openPurchase = st.openPurchase.includes(d.purchaseToggle) ? st.openPurchase.filter((x) => x !== d.purchaseToggle) : [...st.openPurchase, d.purchaseToggle]; },
  itemToggle: (d) => { saveItemChecks(toggleItem(loadItemChecks(), d.itemToggle, { by: BY })); },
  claimOk: (d) => { review((c) => markOk(c, d.claimOk, st.checkDate, { by: BY })); event(d.claimOk, 'ok', 'チェック済みにしました'); },
  claimRet: (d) => { st.returning = { id: d.claimRet, reason: '' }; },
  claimRetCancel: () => { st.returning = null; },
  claimRetSend: () => {
    if (!st.returning?.reason.trim()) return alert('差戻しの理由を入力してください');
    review((c) => markReturned(c, st.returning.id, st.checkDate, st.returning.reason, { by: BY }));
    event(st.returning.id, 'returned', st.returning.reason.trim());
    st.returning = null;
  },
  claimReopen: (d) => review((c) => reopen(c, d.claimReopen, st.checkDate)),
  claimBulk: () => {
    const targets = bulkTargets(dayRows(ctx));
    if (targets.length && confirm(`指摘のない未チェックの鑑定士 ${targets.length}人を、まとめてチェック済みにします（経費・お客様への支払・現金も、すべて確認済みにします）。よろしいですか？`)) {
      saveItemChecks(targets.reduce((acc, r) => markAllItems(acc, r, { by: BY }), loadItemChecks()));
      review((c) => targets.reduce((acc, r) => markOk(acc, r.userId, st.checkDate, { by: BY }), c));
      targets.forEach((r) => event(r.userId, 'ok', 'チェック済みにしました'));
    }
  },
  month: (d) => { st.month = shiftMonth(st.month, Number(d.month)); },
  fixPay: (d) => payFixed(d.fixPay),
  fixEdit: (d) => { const f = loadFixed().find((x) => x.id === d.fixEdit); if (f) st.fix = { id: f.id, type: f.type, name: f.name, amount: f.amount, payDay: f.payDay }; },
  fixToggle: (d) => saveFixed(setFixedActive(loadFixed(), d.fixToggle, !loadFixed().find((x) => x.id === d.fixToggle)?.active)),
  fixSave: saveFix,
  fixCancel: () => { st.fix = blank.fix(); },
  week: (d) => { st.week = shiftWeek(st.week, Number(d.week)); },
  pickWeek: (d) => { st.week = d.pickWeek; },
  sample: () => {
    if (!confirm('鑑定士の始業・経費・補充金、入出金の帳簿、固定費、経費精算（一次チェック）の結果を、サンプルデータに置き換えます。よろしいですか？')) return false;
    try { localStorage.removeItem(FIXED_KEY); localStorage.removeItem(SALE_PAY_KEY); } catch { /* 固定費は、初期の登録に戻らないだけ（モック） */ }
    seedSample(Date.now(), true); st.selUser = null; st.selDay = null; st.fix = blank.fix();
    return true;
  },
};
// data属性名（camelCase）の対応: 押された要素の dataset のうち、最初に ACTIONS にあるもの
const toKey = (d) => Object.keys(d).find((k) => ACTIONS[k]);

document.addEventListener('click', (e) => {
  const t = e.target.closest('button, tr[data-sel-user], tr[data-sel-day], tr[data-pick-week], tr[data-claim-user]');
  if (!t || t.disabled) return;
  const key = toKey(t.dataset);
  if (!key) return;
  if (ACTIONS[key](t.dataset, t) === false) return;
  render();
});

const FORMS = ['led', 'pay', 'fix', 'ret', 'chat'];
const MONEY = ['amount', 'cost'];
const SLOT = { ret: 'returning' }; // 入力欄の名前と、状態の名前が違うもの
const setForm = (name, value) => { st[SLOT[name] ?? name] = value; };
const getForm = (name) => st[SLOT[name] ?? name];
function onField(e, isInput) {
  const [form, key] = (e.target.dataset.f ?? '').split('.');
  if (!FORMS.includes(form)) return false;
  const isMoney = MONEY.includes(key);
  const live = isMoney || e.target.tagName === 'INPUT' && e.target.type !== 'date' && e.target.type !== 'number';
  if (isInput !== live) return true; // 文字入力欄は入力中に、選択欄・日付は選択時に反映
  const value = isMoney ? formatMoneyInput(e.target) : key === 'payDay' ? Number(e.target.value) : e.target.value;
  setForm(form, { ...getForm(form), [key]: value });
  return true;
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches?.('[data-login-id], [data-login-pw]')) { doLogin(); render(); return; }
  if (e.key === 'Escape' && (st.zoom || st.chatModal)) { if (st.zoom) st.zoom = null; else st.chatModal = null; render(); return; }
  // チャットの入力欄では、Enterで送る（日本語入力の変換中は、送らない）
  if (e.key === 'Enter' && !e.isComposing && e.target.matches?.('[data-f="chat.text"]')) { e.preventDefault(); if (ACTIONS.chatModalSend() !== false) render(); }
});
document.addEventListener('input', (e) => { onField(e, true); });
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-receipt-site]')) { st.receipt = { ...st.receipt, site: e.target.value }; render(); return; }
  if (e.target.matches('[data-receipt-from], [data-receipt-to]')) {
    const key = e.target.matches('[data-receipt-from]') ? 'from' : 'to';
    st.receipt = { ...st.receipt, [key]: e.target.value, ...(st.receipt.filter === 'unpaid' && e.target.value ? { filter: 'paid' } : {}) }; // 入金日で絞るなら、入金済みを出す
    render(); return;
  }
  if (e.target.matches('[data-office]')) {
    st.office = e.target.value;
    try { localStorage.setItem('rq-mock-acc-office', st.office); } catch { /* 保存できなくても動作は継続（モック） */ }
    st.selUser = null; render(); return;
  }
  if (!onField(e, false)) return;
  if (e.target.dataset.f === 'led.category') st.led = { ...st.led, kind: kindOf(st.led.category) };
  if (['led.category', 'pay.reason'].includes(e.target.dataset.f)) render(); // 入力欄・入力例が変わるもの
});

// 鑑定士側（タブレット）などの更新を即時反映。入力中なら、入力欄から離れたときに反映する
const isEditing = () => Boolean(document.activeElement?.dataset?.f);
window.addEventListener('storage', (e) => {
  if (![WORKDAY_KEY, DEPOSIT_KEY, CUSTOMER_PAY_KEY, LEDGER_KEY, FIXED_KEY, DAILY_CHECK_KEY, ITEM_CHECK_KEY, CHAT_KEY, ADVANCE_REQ_KEY, LISTING_KEY, SALE_PAY_KEY, RETURN_KEY].includes(e.key)) return;
  if (isEditing()) dirty = true;
  else render();
});
document.addEventListener('focusout', () => { if (dirty) setTimeout(() => !isEditing() && ((dirty = false), render()), 0); });

seedSample(); // 初めて開いたとき（記録が空のとき）だけ、サンプルデータを入れる
initTheme();
initHelp();
render();
