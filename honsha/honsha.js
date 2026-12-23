// 査定部デスク画面（ダミー・PC想定）。鑑定士の買取明細をリアルタイムで見て、依頼への回答や提案を行う。
import { setScreenBadge, hqScreenId, modalBadgeHtml } from '../src/screenIds.js';
import {
  AP_STORAGE_KEY, APPROVAL_KEY, sendMessage, EVAL_KEY, loadEvals, newApprovalId, approvalState, latestApproval, loadApprovals, upsertApproval, COMMENT_KEY, RESET_CONFIRM, clearTransactions, LIVE_KEY, loadAppraisals, loadComments, loadLive, newAppraisalId,
  newCommentId, upsertAppraisal, upsertComment, SALES_FROM, loadExpectedPrices, setExpectedPrice, EXPECTED_KEY,
} from '../src/store.js';
import { PRODUCTS } from '../src/data.js';
import { suggestedPrice, rateLabel, accessoryText, remarkText, accessoryChosen, PURCHASE_RATE } from '../src/purchaseRate.js';
import { threadFor, messagesOf, addMessage, closeThread, canApprove, hasUnread, markRead, hasProposal, hasExpectedPrice, currentExpectedPrice } from '../src/appraisalThread.js';
import { USERS } from '../src/dashboard.js';
import { loadEmployees, appraisersOf } from '../src/employees.js';
import { eventsOfDay, eventById } from '../src/schedule.js';
import { initTheme, themeToggleHtml } from '../src/theme.js';
import { initHelp, helpIcon } from '../src/help.js';
import { formatMoneyInput, moneyInputHtml } from '../src/moneyInput.js';
import { STOCK_KEY } from '../src/store.js';
import { loadUnits, saveUnits } from '../src/stock.js';
import { loadMaster } from '../src/warehouseMaster.js';
import { appraisalQueue, lookupForAppraisal, confirmAppraisal, appraisalMessage, demoAppraisalUnits } from '../src/unitAppraisal.js';
import { openMockCamera } from '../warehouse/camera.js';
import { tabLabel, menuView } from './menu.js';
import { appraisalTab } from './appraisalTab.js';
import { authTab } from './authTab.js';
import { holdTab } from './holdTab.js';
import { loadHolds, saveHolds, upsertHold, setHoldItem, appraiseHold, appraisalReady, HOLD_KEY } from '../src/holds.js';
import { replyAuth, decideAuth, hqTurnCount, demoAuth, AUTH_REASONS } from '../src/authCheck.js';
import { previewModalHtml } from './visitPreview.js';
import { salesRefModalHtml } from './salesRefModal.js';
import { similarSales, realPastSales, DEMO_PAST_SALES } from '../src/salesReference.js';
import { loadRecords } from '../src/warehouse.js';
import { yen, fmtTime, fmtElapsed, esc } from '../src/format.js';

const $ = (s) => document.querySelector(s);
let visitId = null;
let sel = null; // { type: 'item' | 'req', id }
let draft = { tag: '', text: '', price: '', expectedPrice: '', rank: null, reason: '' }; // 鑑定士への送信内容（コメント＋任意で提案査定額）
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 保存できなくても動作は継続（モック） */ } };
const appraisers = () => appraisersOf(loadEmployees()); // 査定員は、社員管理から読み込む（有効な人だけ）
let appraiserId = pref('rq-mock-hq-appraiser', appraisers()[0]?.id ?? ''); // 画面を使っている査定員（デモ用に切り替え可）
let hideDone = pref('rq-mock-hq-hidedone', '0') === '1'; // 訪問完了した予定を一覧から隠す
const appraiser = () => appraisers().find((a) => a.id === appraiserId) ?? appraisers()[0] ?? { id: '', name: '', groups: [] };
const scopeUsers = () => USERS.filter((u) => appraiser().groups.includes(u.group));
let tab = 'support'; // support（鑑定士サポート）／appraisal（査定）／auth（真贋の相談）
let auFilter = 'open'; // 真贋の相談の一覧: open（相談中）／done（判断済み）
let auCode = null; // 開いている相談（シールNo.）
let auDraft = { msg: '', note: '' }; // 倉庫へのメッセージ・判断の理由
let menuOpen = false;
let apQuery = ''; // 査定の一覧の検索
let apFilter = 'pending'; // 査定の一覧: pending（査定待ち）／confirmed（確定済み）
const blankAp = () => ({ raw: '', code: null, name: '', rank: 'A', expectedPrice: 0, message: null }); // 査定: 読み取った商品と、確認中の内容
let ap = blankAp();
let preview = null; // 事前確認で開いている予定のID（見るだけ）
let salesRef = null; // 過去の販売実績のモーダル: { for: 'chat' | 'ap', name, category, rank, qty }
let compose = null; // 鑑定士へのお知らせ（本社からのメッセージ）の作成中データ
let dirty = false;
let hdFilter = 'pending'; // 持ち帰り査定の一覧: pending（査定待ち）／done（査定済み・回答）
let hdSel = null; // 開いている持ち帰り査定
let hdNote = ''; // 鑑定士へのメモ
let epDraft = ''; // 想定販売価格の入力中の額（選んだ商品） // 入力中に届いた更新を、入力完了後に反映するためのフラグ

const sum = (items) => items.filter((i) => i.sell).reduce((n, i) => n + i.price, 0);

const visitsSorted = () =>
  Object.values(loadLive()).filter((v) => scopeUsers().some((u) => u.id === (v.userId ?? 'u01'))).sort((a, b) => Number(Boolean(a.endedAt)) - Number(Boolean(b.endedAt)) || b.updatedAt - a.updatedAt);

// 明細の「コメント」の列。鑑定士からの未読があれば、それを優先して出す
const commentMark = (all) => {
  if (all.some((c) => c.from === SALES_FROM && !c.hqRead)) return '<span class="rounded bg-rose-600 text-white px-2 py-0.5 text-xs font-bold">鑑定士から未読</span>';
  const list = all.filter((c) => c.from !== SALES_FROM);
  if (!list.length) return all.length ? '<span class="rounded bg-slate-100 text-slate-700 px-2 py-0.5 text-xs font-bold">鑑定士から（既読）</span>' : '<span class="text-slate-300">-</span>';
  return list.some((c) => !c.ack) ? `<span class="rounded bg-rose-100 text-rose-700 px-2 py-0.5 text-xs font-bold">${list.length}・未確認</span>`
    : `<span class="rounded bg-slate-100 text-slate-700 px-2 py-0.5 text-xs font-bold">${list.length}・確認済</span>`;
};

const APV = {
  none: ['未承認', 'bg-amber-100 text-amber-800'], stale: ['変更あり・再承認', 'bg-amber-100 text-amber-800'],
  ok: ['承認済', 'bg-teal-100 text-teal-700'], ng: ['差戻し', 'bg-rose-100 text-rose-700'],
};
const apvState = (v, item, approvals) => approvalState(latestApproval(approvals, v.visitId, item.id), item);
const apvBadge = (st) => `<span class="rounded px-2 py-0.5 text-xs font-bold ${APV[st][1]}">${APV[st][0]}</span>`;
// 承認作業が必要な商品（金額が入力済みで、未承認または承認後に変更されたもの）
const pendingApprovals = (v, approvals) => v.items.filter((i) => i.sell && i.price > 0 && ['none', 'stale'].includes(apvState(v, i, approvals)));

const AP_BADGE = { 依頼中: 'bg-amber-100 text-amber-800', 回答済み: 'bg-slate-100 text-slate-900', 完結: 'bg-teal-100 text-teal-700' };
// 承認作業が必要で、かつ査定依頼の条件を満たす（依頼がない、または完結している）商品
const approvable = (v, approvals, aps) => pendingApprovals(v, approvals).filter((i) => canApprove(aps, v.visitId, i.id).ok);

// 想定販売価格が決まっているか（承認の条件。査定部だけが入れる）
// いまの想定販売価格（査定部が最後に送った額。なければ商品に入っている額）
const expPrice = (item) => currentExpectedPrice(item, visitId, loadAppraisals(), loadComments(), loadExpectedPrices());
const priceSet = (v, item, aps) => hasExpectedPrice(item, v.visitId, aps, loadComments(), loadExpectedPrices());
const approvableNow = (v, approvals, aps) => approvable(v, approvals, aps).filter((i) => priceSet(v, i, aps));

// 過去の販売実績（倉庫で売れた記録＋ダミー）から、似た商品を探す
const refRows = (ref) => similarSales([...realPastSales({ units: loadUnits(), records: loadRecords() }), ...DEMO_PAST_SALES], ref);
// 見積もり範囲外のため、HQ-02（商品の査定のやり取り）の「過去の販売実績」ボタンは隠している（FUTURE_REQUIREMENTS.md の R-11）。true に戻すと出る
const CHAT_SALES_REF_ENABLED = false;
const salesRefButton = (attrs) => !CHAT_SALES_REF_ENABLED ? '' : `<button type="button" class="rounded border border-slate-500 text-slate-700 text-xs font-bold px-2 py-1 hover:bg-slate-100 whitespace-nowrap" ${attrs}>過去の販売実績</button>`;
const requiredBadge = '<span class="ml-1 rounded bg-rose-100 text-rose-700 px-1.5 py-0.5 text-xs font-bold">必須</span>';

const apStatus = (t) => (t ? `<span class="rounded px-2 py-0.5 text-xs font-bold ${AP_BADGE[t.status]}">${t.status === '依頼中' ? '返信待ち' : t.status}</span>` : '<span class="text-slate-400">依頼なし</span>');
// 担当する鑑定士の、今日の予定（時系列）と訪問状況。ダミーの鑑定士は、予定ごとの見本の状況（demoStatus）を使う
const ST = {
  done: ['完了', 'bg-slate-200 text-slate-700'], visiting: ['訪問中', 'bg-teal-100 text-teal-700'], notyet: ['まだ訪問していない', 'bg-white border border-dashed border-slate-300 text-slate-400'],
};
function scheduleRows(visits) {
  const latest = {};
  visits.forEach((v) => { if (v.eventId && (!latest[v.eventId] || v.updatedAt > latest[v.eventId].updatedAt)) latest[v.eventId] = v; });
  const events = scopeUsers().flatMap((u) => eventsOfDay(0, u.id)).sort((a, b) => a.start.localeCompare(b.start));
  const rows = events.map((e) => {
    const v = latest[e.id] ?? null;
    let key = 'notyet';
    if (v) key = v.endedAt ? 'done' : 'visiting';
    else if (e.dummy) key = e.demoStatus;
    return { e, v, key, label: v?.outcome ? v.outcome.label : ST[key][0] };
  });
  const matched = new Set(rows.map((r) => r.v?.visitId));
  return { rows, extras: visits.filter((v) => !matched.has(v.visitId)) };
}

function sidebar(visits, aps, approvals) {
  const { rows, extras } = scheduleRows(visits);
  const doneN = rows.filter((r) => r.key === 'done').length;
  const shown = rows.filter((r) => !(hideDone && r.key === 'done'));
  const visitCard = (v) => {
    const pending = aps.filter((a) => a.visitId === v.visitId && a.status === '依頼中').length;
    const fromSales = loadComments().filter((c) => c.visitId === v.visitId && c.from === SALES_FROM && !c.hqRead).length;
    return `<div class="flex justify-between text-sm mt-1"><span>${v.items.length}点 ／ ${yen(sum(v.items))}</span>
      <span>${fromSales ? `<span class="rounded-full bg-rose-600 text-white text-xs px-2 py-0.5">相談${fromSales}</span>` : ''}${pending ? `<span class="rounded-full bg-rose-600 text-white text-xs px-2 py-0.5">依頼${pending}</span>` : ''}${v.endedAt ? '' : (() => { const n = v.items.filter((i) => i.requestedAt && !priceSet(v, i, aps)).length; return n ? `<span class="ml-1 rounded-full bg-rose-600 text-white text-xs px-2 py-0.5">査定依頼${n}</span>` : ''; })()}${pendingApprovals(v, approvals).length ? `<span class="ml-1 rounded-full bg-amber-500 text-white text-xs px-2 py-0.5">未承認${pendingApprovals(v, approvals).length}</span>` : ''}</span></div>`;
  };
  const row = ({ e, v, key, label }) => {
    const now = key === 'visiting';
    const done = key === 'done';
    const badge = now ? 'bg-teal-600 text-white font-bold animate-pulse' : v?.outcome ? 'bg-amber-100 text-amber-800 font-bold' : done ? 'bg-slate-600 text-white font-bold' : ST[key][1];
    const inner = `
      <div class="flex justify-between items-center gap-2"><span class="font-bold ${done ? 'text-slate-500' : ''}">${e.start}–${e.end}　${esc(e.customer.name)} 様</span>
        <span class="text-xs rounded px-2 py-0.5 shrink-0 ${badge}">${now ? '● ' : done ? '✓ ' : ''}${esc(label)}</span></div>
      <div class="text-xs text-slate-500">鑑定士 ${esc(USERS.find((u) => u.id === e.userId)?.name ?? '')} ／ ${esc(e.items)}${v ? ` ／ 開始 ${fmtTime(v.startedAt)}` : ''}</div>
      ${v ? visitCard(v) : ''}`;
    const nowCls = now ? 'bg-teal-100 border-l-8 border-l-teal-600' : done ? 'bg-slate-100 border-l-8 border-l-slate-500' : 'border-l-8 border-l-transparent';
    return v
      ? `<button class="w-full text-left p-3 border-b ${nowCls} ${now ? 'hover:bg-teal-200' : done ? 'hover:bg-slate-200' : 'hover:bg-slate-50'} ${v.visitId === visitId ? (now ? 'ring-2 ring-inset ring-slate-500' : done ? 'ring-2 ring-inset ring-slate-400' : 'bg-slate-50') : ''}" data-visit="${v.visitId}">${inner}</button>`
      : e.dummy || eventById(e.id) ? `<button class="w-full text-left p-3 border-b ${nowCls} ${done ? 'opacity-80' : ''} hover:bg-slate-50" data-preview="${esc(e.id)}" title="お客様の情報を確認する">${inner}</button>`
        : `<div class="p-3 border-b ${nowCls} ${done ? 'opacity-80' : ''}">${inner}</div>`;
  };
  const extra = extras.filter((v) => !(hideDone && v.endedAt)).map((v) => row({ e: { start: fmtTime(v.startedAt).slice(0, 5), end: '', customer: { name: v.customerName }, userId: v.userId ?? 'u01', items: '予定外・別日の訪問' }, v, key: v.endedAt ? 'done' : 'visiting', label: v.outcome ? v.outcome.label : v.endedAt ? '完了' : '訪問中' }));
  if (!shown.length && !extra.length) return `<p class="p-6 text-slate-400">${rows.length ? '表示する予定はありません（完了分を隠しています）' : '担当する鑑定士の、今日の予定はありません'}</p>`;
  return shown.map(row).join('') + (extra.length ? `<div class="px-3 py-1 text-xs font-bold text-slate-500 bg-slate-50 border-b">予定外・別日の訪問</div>${extra.join('')}` : '');
}

// 鑑定士が記録した、お客様の評価（次の営業活動用の記録）
function evalCard(e) {
  if (!e) return '';
  const row = (k, v) => (v && v.length ? `<div><span class="text-xs text-slate-500">${k}</span> <b>${Array.isArray(v) ? v.map(esc).join('・') : esc(v)}</b></div>` : '');
  return `
  <div class="rounded-lg border bg-white p-3 space-y-1">
    <div class="flex justify-between items-center"><b>お客様の評価（鑑定士の記録）</b>
      <span class="text-amber-800 text-xl tracking-tight">${'★'.repeat(e.overall)}<span class="text-slate-300">${'★'.repeat(5 - e.overall)}</span></span></div>
    <div class="grid grid-cols-2 gap-x-4 gap-y-0.5 text-sm">
      ${row('態度', e.attitude)}${row('リピート見込み', e.repeat)}${row('資力', e.wealth)}${row('次回時期', e.timing)}
    </div>
    <div class="text-sm">${row('次回の商材', e.cats)}${row('特記事項', e.flags)}</div>
    ${e.memo ? `<div class="text-sm whitespace-pre-wrap rounded bg-slate-50 px-2 py-1">${esc(e.memo)}</div>` : ''}
    <div class="text-xs text-slate-400">${esc(e.by)} ／ ${fmtTime(e.savedAt)} 記録</div>
  </div>`;
}

function itemsTable(v, aps, cs, approvals) {
  const rows = v.items.map((i) => {
    const t = threadFor(aps, v.visitId, i.id);
    const st = apvState(v, i, approvals);
    const gate = canApprove(aps, v.visitId, i.id);
    const apv = i.price > 0
      ? `${apvBadge(st)}${['none', 'stale'].includes(st) ? (!gate.ok ? ' <span class="text-xs text-slate-500">査定の完結待ち</span>' : !priceSet(v, i, aps) ? ' <span class="text-xs font-bold text-rose-700">想定販売価格が未入力</span>' : ` <button class="ml-1 rounded bg-teal-600 text-white text-xs font-bold px-2 py-1" data-approve="${i.id}">承認</button>`) : ''}`
      : '<span class="text-xs text-slate-400">金額未入力</span>';
    return `
    <tr class="border-t cursor-pointer hover:bg-slate-50 ${sel?.type === 'item' && sel.id === i.id ? 'bg-slate-100' : ''}" data-item="${i.id}">
      <td class="p-2 ${i.sell ? '' : 'text-slate-400 line-through'}"><b>${esc(i.name)}</b><div class="text-xs text-slate-500 no-underline">${esc(i.category)}${i.hqNote?.trim() ? ' <span class="rounded bg-amber-100 text-amber-800 font-bold px-1.5">鑑定士のコメントあり</span>' : ''}</div></td>
      <td class="text-center ${i.sell ? '' : 'text-slate-400'}">${i.rank} ×${i.qty}</td>
      <td class="text-right ${i.sell ? 'font-bold' : 'text-slate-400 line-through'}">${yen(i.price)}${rateBadge(i)}</td>
      <td class="text-right ${i.sell ? '' : 'text-slate-400'}">${expPrice(i) ? `${yen(expPrice(i))}<div class="text-xs text-slate-500">案 ${yen(suggestedPrice(expPrice(i)))}</div>` : i.requestedAt ? '<span class="text-xs font-bold text-white bg-rose-600 rounded px-1.5 py-0.5">査定依頼・未入力</span>' : '<span class="text-xs text-slate-400">依頼前</span>'}</td>
      <td class="text-center ${i.sell ? '' : 'text-slate-400'}">${i.sell ? '売る' : i.hold ? '<b class="text-amber-800">持ち帰り査定</b>' : '売らない'}</td>
      <td class="text-center">${apv}</td>
      <td class="text-center">${i.requestedAt ? (priceSet(v, i, aps) ? '<span class="rounded px-2 py-0.5 text-xs font-bold bg-teal-100 text-teal-700">回答済み</span>' : '<span class="rounded px-2 py-0.5 text-xs font-bold bg-rose-600 text-white">依頼あり</span>') : '<span class="text-slate-400">依頼前</span>'}${t ? `<div class="mt-0.5">${apStatus(t)}</div>` : ''}${t && hasUnread(t, 'hq') ? '<div class="mt-0.5 text-xs font-bold text-rose-700">未読あり</div>' : ''}</td>
      <td class="text-center">${commentMark(cs.filter((c) => c.itemId === i.id))}</td></tr>`;
  }).join('');
  const orphans = aps.filter((a) => a.visitId === v.visitId && !v.items.some((i) => i.id === a.itemId));
  return `
  <div class="bg-white rounded-lg shadow overflow-hidden">
    <table class="w-full text-left text-sm"><thead class="bg-slate-100 text-slate-700"><tr>
      <th class="p-2">商品名</th><th>ランク×数</th><th class="text-right">買取金額</th><th class="text-right">想定販売価格</th><th>売却</th><th>承認</th><th>査定依頼</th><th>コメント</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="8" class="p-6 text-center text-slate-400">まだ商品が追加されていません</td></tr>'}</tbody></table>
  </div>
  ${orphans.length ? `<h3 class="font-bold mt-4 mb-1">明細に入っていない査定依頼</h3>
    <div class="bg-white rounded-lg shadow">${orphans.map((a) => `<button class="w-full text-left p-3 border-t first:border-0 hover:bg-slate-50 flex justify-between ${sel?.type === 'req' && sel.id === a.id ? 'bg-slate-100' : ''}" data-req="${a.id}"><span class="font-bold">${esc(a.name)}</span>${apStatus(a)}</button>`).join('')}</div>` : ''}`;
}

// 買取金額が、想定販売価格の何掛けか（目安は3掛け。高ければ赤）
const RATE_CLS = { high: 'bg-rose-100 text-rose-700', low: 'bg-teal-100 text-teal-700', even: 'bg-slate-100 text-slate-700' };
const rateBadge = (i) => {
  const r = rateLabel(i.price, expPrice(i));
  return r ? `<div><span class="rounded px-1.5 py-0.5 text-xs font-bold ${RATE_CLS[r.level]}">${r.text}</span></div>` : '';
};

// 鑑定士が登録した商品の内容（写真・状態・付属品・備考）と、参考値・想定販売価格の入力。
// 想定販売価格を決めると、鑑定士のタブレットに、想定販売価格と買取金額案（3掛け）が出る
function itemInfoPanel(item) {
  const m = PRODUCTS.find((p) => p.id === item.id);
  const ep = expPrice(item);
  const typed = Number(epDraft) || 0;
  const value = typed || ep || 0;
  const base = (PURCHASE_RATE * 10).toFixed(0);
  const fill = (unit, label) => `<button type="button" class="rounded border border-slate-500 text-slate-700 text-xs font-bold px-2 py-1 hover:bg-slate-100" data-ep-fill="${unit * item.qty}">${label}（${yen(unit * item.qty)}）</button>`;
  const ph = item.photos ?? [];
  return `
  <div class="rounded-lg border-2 ${ep ? 'border-slate-200' : 'border-rose-400'} bg-white p-3 space-y-2">
    <div class="flex justify-between items-center"><b>商品の内容と、想定販売価格</b>${ep ? `<span class="text-xs font-bold text-teal-700">送信済み ${yen(ep)}</span>` : requiredBadge}</div>
    ${ph.length ? `<div class="grid grid-cols-4 gap-1">${ph.map((p, k) => `<img src="${p}" alt="商品の写真${k + 1}" class="w-full aspect-square object-cover rounded border" />`).join('')}</div>` : '<div class="text-xs text-slate-400">写真はまだありません</div>'}
    <dl class="grid grid-cols-[4.5rem_1fr] gap-x-2 gap-y-0.5 text-sm">
      <dt class="text-slate-500">査定依頼</dt><dd class="font-bold ${item.requestedAt ? 'text-amber-800' : 'text-slate-400'}">${item.requestedAt ? `${fmtTime(item.requestedAt)} に依頼` : 'まだ（鑑定士が入力中）'}</dd>
      <dt class="text-slate-500">状態</dt><dd class="font-bold">ランク${esc(item.rank)} ／ ${item.qty}点</dd>
      ${item.detail?.trim() ? `<dt class="text-slate-500">商品詳細</dt><dd class="font-bold">${esc(item.detail)}</dd>` : ''}
      <dt class="text-slate-500">付属品</dt><dd class="font-bold ${accessoryChosen(item) ? '' : 'text-rose-700'}">${esc(accessoryText(item))}</dd>
      <dt class="text-slate-500">備考</dt><dd>${esc(remarkText(item)) || '<span class="text-slate-400">なし</span>'}</dd>
    </dl>
    ${item.hqNote?.trim() ? `<div class="rounded bg-amber-50 border border-amber-300 px-2 py-1 text-sm"><span class="text-xs font-bold text-amber-800">鑑定士からのコメント</span><div class="whitespace-pre-wrap font-bold">${esc(item.hqNote)}</div></div>` : ''}
    ${m ? `<div class="rounded bg-slate-50 border p-2 text-sm space-y-1">
      <div class="font-bold">参考値（1点あたり）</div>
      <div class="grid grid-cols-2 gap-2"><div><div class="text-xs text-slate-500">マスタ登録レンジ</div><b>${yen(m.range.min)} 〜 ${yen(m.range.max)}</b></div>
        <div><div class="text-xs text-slate-500">過去実績（${m.history.count}件）</div><b>${yen(m.history.min)} 〜 ${yen(m.history.max)}</b></div></div>
      <div class="flex flex-wrap gap-1 items-center"><span class="text-xs text-slate-500">${item.qty > 1 ? `×${item.qty}点で入れる:` : '入れる:'}</span>${fill(m.history.min, '実績最安')}${fill(Math.round((m.history.min + m.history.max) / 2 / 1000) * 1000, '実績中間')}${fill(m.history.max, '実績最高')}</div>
    </div>` : '<div class="text-xs text-slate-400">マスタ未登録（参考値なし）</div>'}
    <div class="text-sm font-bold space-y-1"><div class="flex items-center justify-between gap-1"><span>想定販売価格（${item.qty}点分の合計）${helpIcon(`お客様の商品を売った場合の、販売の見込み額です。入力するのは査定部だけです。\n決めると、鑑定士のタブレットに、想定販売価格と、その${base}掛けの買取金額案が出ます。`)}</span>${salesRefButton(`data-ref-open="chat" data-ref-item="${esc(item.id)}"`)}</div>
      ${moneyInputHtml({ attrs: 'data-ep', value, placeholder: '円・数量分の合計', cls: `w-full border rounded px-3 py-1.5 font-normal ${value ? '' : '!border-rose-400'}` })}
      <button class="w-full bg-teal-600 text-white font-bold rounded px-4 py-2" data-ep-save="${esc(item.id)}">${ep ? '更新して鑑定士に送る' : '決めて鑑定士に送る'}</button>
      <div class="text-xs font-normal text-slate-500" data-ep-hint>買取金額案（${base}掛け）: <b class="text-slate-900">${value ? yen(suggestedPrice(value)) : '－'}</b>${item.price > 0 && ep ? ` ／ 鑑定士の買取金額 ${yen(item.price)}（${rateLabel(item.price, ep)?.text ?? ''}）` : ''}</div>
    </div>
  </div>`;
}

const emptyDraft = () => ({ tag: '', text: '', price: '', expectedPrice: '', rank: null, reason: '' });

// 鑑定士への送信フォーム（PC想定。タグ・定型文はなく、キーボードで入力する。Ctrl+Enter でも送信）
// 提案査定額は任意（入れると、鑑定士が買取金額に反映できる。ランクは鑑定士の入力のまま）
function sendForm(itemId, item, hasThread = false) {
  return `
  <div class="rounded-lg border bg-white p-3 space-y-2">
    <div class="font-bold">${hasThread || itemId ? '鑑定士へ返信・コメント' : '鑑定士へコメント'} ${itemId ? '' : `（訪問全体）${helpIcon('明細の商品を選ぶと、その商品について鑑定士とやり取りできます。')}`}</div>
    <textarea class="w-full border rounded px-3 py-2" rows="3" data-f="text" placeholder="メッセージ（Ctrl+Enter で送信）">${esc(draft.text)}</textarea>
    <div class="flex items-center gap-2">
      ${item ? '' : '<div class="flex-1"></div>'}
      <button class="ml-auto bg-slate-700 text-white font-bold rounded px-6 py-2" data-send="${itemId ?? ''}">${hasThread ? '返信する' : '送信'}</button>
    </div>
  </div>`;
}

// 鑑定士とのやり取り履歴（時系列）
function thread(cs, itemId) {
  const list = cs.filter((c) => c.itemId === itemId).sort((a, b) => a.createdAt - b.createdAt);
  if (!list.length) return '';
  const bubbles = list.map((c) => {
    const mine = c.from !== SALES_FROM; // 査定部（自分）は右、鑑定士は左
    return `<div class="flex ${mine ? 'justify-end' : 'justify-start'}"><div class="max-w-[88%] rounded-2xl px-3 py-1.5 text-sm ${mine ? 'bg-slate-600 text-white rounded-br-sm' : 'bg-amber-50 border border-amber-300 text-slate-900 rounded-bl-sm'}">
      <div class="text-xs ${mine ? 'text-slate-200' : 'text-slate-500'}">${mine ? (c.tag ? esc(c.tag) : '査定部') : `鑑定士 ${esc(c.by ?? '')}`} ${fmtTime(c.createdAt)}${mine ? (c.ack ? '　既読' : '　未読') : ''}</div>
      <div class="whitespace-pre-wrap ${mine ? '' : 'font-bold'}">${esc(c.text)}</div>
      ${hasProposal(c) ? `<div class="mt-1 font-bold">${c.price ? `提案査定額 ${yen(c.price)}（ランク${c.rank}）` : ''}${c.price && c.expectedPrice ? '　' : ''}${c.expectedPrice ? `想定販売価格 ${yen(c.expectedPrice)}` : ''}</div>` : ''}
    </div></div>`;
  }).join('');
  return `<div class="rounded-lg border bg-white p-3 space-y-2"><div class="font-bold">${itemId ? '鑑定士とのやり取り' : '訪問全体へのコメント'}</div><div class="space-y-1.5">${bubbles}</div></div>`;
}

// 鑑定士とのチャット（査定依頼）。鑑定士は左、査定員（自分）は右
function chatPanel(t) {
  const bubbles = messagesOf(t).map((m) => {
    const mine = m.from === 'hq';
    return `<div class="flex ${mine ? 'justify-end' : 'justify-start'}"><div class="max-w-[88%] rounded-2xl px-3 py-2 space-y-1 ${mine ? 'bg-slate-600 text-white rounded-br-sm' : 'bg-slate-100 text-slate-900 rounded-bl-sm'}">
      <div class="text-xs ${mine ? 'text-slate-100' : 'text-slate-500'}">${mine ? '査定部' : esc(t.sender ?? '鑑定士')} ${fmtTime(m.at)}${mine ? (t.salesReadAt >= m.at ? '　既読' : '　未読') : ''}</div>
      ${m.tag ? `<span class="rounded bg-white/90 text-slate-900 px-2 py-0.5 text-xs font-bold">${esc(m.tag)}</span>` : ''}
      ${m.text ? `<div class="whitespace-pre-wrap ${mine ? '' : 'font-bold'}">${esc(m.text)}</div>` : ''}
      ${m.photos?.length ? `<div class="grid grid-cols-2 gap-1">${m.photos.map((p, i) => `<img src="${p}" alt="写真${i + 1}" class="w-full rounded border" />`).join('')}</div>` : ''}
      ${hasProposal(m) ? `<div class="rounded bg-white text-slate-900 font-bold text-sm px-2 py-1 space-y-0.5">${m.price ? `<div>提案査定額 ${yen(m.price)}（ランク${esc(m.rank)}）</div>` : ''}${m.expectedPrice ? `<div>想定販売価格 ${yen(m.expectedPrice)}</div>` : ''}${m.adopted ? '<div class="text-teal-700">鑑定士が商品に反映済み</div>' : ''}</div>` : ''}
    </div></div>`;
  }).join('');
  const done = t.status === '完結';
  return `
  <div class="border-2 ${t.status === '依頼中' ? 'border-amber-400 shadow-md' : 'border-slate-200'} rounded-lg p-3 space-y-2 bg-white">
    <div class="flex justify-between items-center"><span class="font-bold">査定依頼</span><span class="flex items-center gap-2">${apStatus(t)}${done ? '' : `<button class="rounded border border-teal-600 text-teal-700 text-sm font-bold px-3 py-1 hover:bg-teal-50" data-close-thread="${t.id}">完結する</button>${helpIcon('完結すると、この商品を承認できます。鑑定士が続けて送ると、再開します。')}`}</span></div>
    <div class="space-y-2">${bubbles}</div>
    ${done ? `<div class="text-sm font-bold text-teal-700">✓ 完結しました（${fmtTime(t.closedAt)}）。続きを送ると再開します。</div>` : ''}
  </div>`;
}

function aiCard(item) {
  const r = item?.aiAppraisal;
  if (!r) return '';
  return `<div class="rounded-lg border-2 border-slate-300 bg-slate-50 p-3 text-sm space-y-1">
    <div class="font-bold">鑑定士が実行したAI査定</div>
    <div>推定 <b class="text-lg text-slate-900">${yen(r.price)}</b>（目安 ${yen(r.min)}〜${yen(r.max)}）／ ランク${r.rank} ／ 信頼度 <b>${r.confidence}%</b></div>
    <div class="text-slate-700">${esc(r.reason)}</div></div>`;
}

function approvalBlock(v, item, approvals, aps) {
  const rec = latestApproval(approvals, v.visitId, item.id);
  const st = apvState(v, item, approvals);
  const gate = canApprove(aps, v.visitId, item.id);
  const canDecide = item.price > 0 && st !== 'ok';
  // 査定依頼が続いている間は、隠さずにマスクして見せる（完結すると操作できる）
  const masked = !gate.ok;
  const noPrice = !priceSet(v, item, aps); // 想定販売価格が未入力のうちは、承認できない（差戻しはできる）
  return `
  <div class="sticky top-0 z-10 rounded-lg border-2 ${canDecide ? 'border-amber-400' : 'border-slate-200'} bg-white shadow-md">
    <div class="p-3 space-y-2 ${masked ? 'opacity-40 pointer-events-none select-none' : ''}" ${masked ? 'aria-disabled="true"' : ''}>
    <div class="flex justify-between items-center"><b>✓ 買取の承認</b>${item.price > 0 ? apvBadge(st) : '<span class="text-xs text-slate-400">金額未入力</span>'}</div>
    <div class="text-sm">鑑定士の査定：<b>${item.price > 0 ? yen(item.price) : '未入力'}</b>（${item.qty}点分の合計） ／ ランク${item.rank}${item.sell ? '' : '<span class="ml-2 text-slate-500">（売らない）</span>'}</div>
    ${st === 'stale' ? `<div class="text-sm text-amber-800 font-bold">前回の判断（${yen(rec.price)}・ランク${rec.rank}・${rec.qty}点）から変更されています。</div>` : ''}
    ${st === 'ok' ? `<div class="text-sm text-teal-700 font-bold">承認済み（${fmtTime(rec.decidedAt)}）</div>` : ''}
    ${st === 'ng' ? `<div class="text-sm text-rose-700"><b>差戻し済み：</b>${esc(rec.comment)}（鑑定士の見直しを待っています）</div>` : ''}
    ${canDecide && noPrice ? '<div class="rounded bg-rose-50 border border-rose-300 text-rose-700 text-sm font-bold px-3 py-2">想定販売価格が未入力です。下の「商品の内容と、想定販売価格」で決めてから、承認してください。</div>' : ''}
    ${canDecide ? `
      <textarea class="w-full border rounded px-3 py-2 text-sm" rows="2" data-f="reason" placeholder="差戻しの場合は理由を入力（必須）">${esc(draft.reason)}</textarea>
      <div class="grid grid-cols-2 gap-2">
        <button class="bg-teal-600 text-white font-bold rounded py-3 disabled:opacity-40 disabled:cursor-not-allowed" data-approve="${item.id}" ${masked || noPrice ? 'disabled' : ''}>承認する</button>
        <button class="bg-white border-2 border-rose-500 text-rose-700 font-bold rounded py-3" data-reject="${item.id}" ${masked ? 'disabled' : ''}>差戻し</button></div>` : ''}
    </div>
    ${masked ? `<div class="absolute inset-0 flex items-center justify-center rounded-lg bg-slate-200/50 p-3 text-center text-sm font-bold text-slate-900">査定依頼のやり取り中（${esc(threadFor(aps, v.visitId, item.id).status === '依頼中' ? '返信待ち' : '回答済み')}）。完結すると承認できます</div>` : ''}
  </div>`;
}

function detailPanel(v, aps, cs, approvals) {
  if (!v) return '<p class="p-6 text-slate-400">訪問を選択してください</p>';
  if (!sel) return `<div class="space-y-3">${thread(cs, null)}${sendForm(null, null)}</div>`;
  const reqId = sel.type === 'req' ? sel.id : null;
  const orphan = reqId ? aps.find((x) => x.id === reqId) : null;
  const itemId = orphan ? orphan.itemId : sel.id;
  const item = v.items.find((i) => i.id === itemId);
  const t = orphan ?? threadFor(aps, v.visitId, itemId);
  return `
  <div class="space-y-3">
    ${item ? approvalBlock(v, item, approvals, aps) : ''}
    <div><div class="text-xl font-bold">${esc(item?.name ?? orphan?.name ?? '')}</div>
      ${item ? `<div class="text-sm text-slate-500">ランク${item.rank} ／ ${item.qty}点 ／ 鑑定士の買取金額（合計） ${yen(item.price)}${expPrice(item) ? ` ／ 想定販売価格（合計） ${yen(expPrice(item))}` : ''}</div>` : ''}</div>
    ${item ? itemInfoPanel(item) : ''}
    ${t ? chatPanel(t) : ''}
    ${''/* AI査定は削除（2026-12-23）。aiCard は残す */}
    ${t ? sendForm(item?.id ?? t.itemId, item, true) : ''}
    ${thread(cs, itemId)}
    ${item && !t ? sendForm(item.id, item) : ''}
  </div>`;
}

// 本社からのメッセージ（鑑定士のダッシュボードに表示される）
function composeModal() {
  if (!compose) return '';
  return `
  <div class="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4" data-compose-backdrop>
    <div class="bg-white rounded-2xl w-full max-w-xl p-5 space-y-3">
      <div>${modalBadgeHtml('HQ-M01')}</div>
      <div class="flex justify-between items-center"><h2 class="text-xl font-bold">鑑定士へのお知らせを送る${helpIcon('鑑定士のダッシュボードの「本社からのメッセージ」に表示されます。')}</h2>
        <button class="px-3 py-1 rounded border font-bold" data-compose-close>閉じる</button></div>
            <label class="block font-bold text-sm">タイトル<input class="w-full border rounded px-3 py-2 mt-1 font-normal" data-m="title" value="${esc(compose.title)}" placeholder="例: 今月の買取強化商材について" /></label>
      <label class="block font-bold text-sm">本文<textarea class="w-full border rounded px-3 py-2 mt-1 font-normal" rows="4" data-m="body" placeholder="お知らせの内容">${esc(compose.body)}</textarea></label>
      <div class="flex flex-wrap items-center gap-4">
        <label class="flex items-center gap-2 font-bold"><input type="checkbox" class="w-5 h-5" data-m-important ${compose.important ? 'checked' : ''} />重要として送る</label>
        <label class="flex items-center gap-2 font-bold text-sm">宛先
          <select class="border rounded px-2 py-1 font-normal" data-m="target">
            ${[['all', '全員'], ['A', 'グループA'], ['B', 'グループB']].map(([v, l]) => `<option value="${v}" ${compose.target === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <button class="w-full bg-slate-700 text-white font-bold rounded py-3" data-compose-send>送信する</button>
    </div>
  </div>`;
}

// 開いている商品のやり取りは、読んだことにする（鑑定士に「既読」が出る）
function readSelected() {
  if (tab !== 'support' || !sel || !visitId) return;
  const itemId = sel.type === 'req' ? loadAppraisals().find((x) => x.id === sel.id)?.itemId : sel.id;
  loadComments().filter((c) => c.visitId === visitId && c.itemId === itemId && c.from === SALES_FROM && !c.hqRead).forEach((c) => upsertComment({ ...c, hqRead: true })); // 鑑定士の発言を読んだことにする
  const t = threadFor(loadAppraisals(), visitId, itemId);
  if (t && hasUnread(t, 'hq')) upsertAppraisal(markRead(t, 'hq', Date.now()));
}

// 鑑定士サポート（これまでの査定部の画面）。左: 今日の予定・訪問状況／中央: 買取明細／右: 査定依頼のやり取り・承認
function supportBody(v, visits, aps, cs, approvals) {
  return `
  <div class="grid grid-cols-[19rem_1fr_26rem] flex-1 min-h-0">
    <aside class="bg-white border-r overflow-y-auto">
      <div class="p-3 border-b bg-slate-50 space-y-1"><div class="flex justify-between items-center"><b>今日の予定・訪問状況</b><span class="text-xs text-slate-500">完了 ${scheduleRows(visits).rows.filter((r) => r.key === 'done').length} / ${scheduleRows(visits).rows.length}件</span></div>
        <div class="text-xs text-slate-500">担当：${scopeUsers().map((u) => esc(u.name)).join('、')}</div>
        <label class="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" class="w-4 h-4" data-hidedone ${hideDone ? 'checked' : ''} />訪問完了を隠す</label></div>
      ${sidebar(visits, aps, approvals)}
    </aside>
    <main class="p-5 overflow-y-auto space-y-4">
      ${v ? `
      <div class="flex justify-between items-end">
        <div><h1 class="text-2xl font-bold">${esc(v.customerName)} 様 <span class="text-base font-normal text-slate-500">${esc(v.staff)}</span></h1>
          <p class="text-sm text-slate-500">受付 ${esc(v.callInfo?.receptionNo ?? '')} ／ 開始 ${fmtTime(v.startedAt)} ／ 経過 <span data-elapsed="${v.startedAt}" data-end="${v.endedAt ?? ''}">${fmtElapsed(v.startedAt, v.endedAt ?? Date.now())}</span> ／ 最終更新 ${fmtTime(v.updatedAt)}</p></div>
        <div class="text-right">${approvableNow(v, approvals, aps).length ? `<button class="mr-3 bg-teal-600 text-white font-bold rounded px-3 py-1 text-sm" data-approve-all>承認できる${approvableNow(v, approvals, aps).length}件を一括承認</button>` : ''}<button class="text-sm underline text-rose-700" data-cvisit>訪問全体にコメント</button><div class="text-sm text-slate-500">買取金額（「売る」のみ）</div><div class="text-3xl font-bold text-slate-900">${yen(sum(v.items))}</div></div>
      </div>
      ${v.briefing?.propose ? `<div class="text-sm rounded-lg bg-slate-50 border px-3 py-1.5">査定前の説明：<b>実施済み</b> ／ 他商品の提案：<b class="${v.briefing.propose === 'yes' ? 'text-teal-700' : 'text-slate-700'}">${v.briefing.propose === 'yes' ? '提案してよい' : '提案は不要（お客様の希望）'}</b></div>` : ''}
      ${v.outcome ? `<div class="rounded-xl border-2 border-amber-400 bg-amber-50 p-3"><b>買取に至らず：${esc(v.outcome.label)}</b>${v.outcome.reason ? `（${esc(v.outcome.reason)}）` : ''}${helpIcon(v.outcome.type === 'hold' ? '実物を見ないと査定できないため、鑑定士がお預かりして持ち帰りました。メニューの「持ち帰り査定」で査定します。' : v.outcome.type === 'lost' ? '査定したが、契約に至りませんでした。査定した商品は、見送り品として記録されています。' : '訪問実績として扱い、鑑定士の業績には影響しません。')}${v.outcome.date || v.outcome.time ? `　希望日時 ${esc(v.outcome.date)} ${esc(v.outcome.time)}` : ''}${v.outcome.memo ? `<div class="text-sm whitespace-pre-wrap">${esc(v.outcome.memo)}</div>` : ''}</div>` : ''}
      ${evalCard(loadEvals().find((e) => e.visitId === v.visitId))}
      ${itemsTable(v, aps, cs, approvals)}` : '<p class="text-slate-400 p-10 text-center">左の一覧から訪問を選択してください</p>'}
    </main>
    <aside class="bg-slate-50 border-l p-4 overflow-y-auto">${detailPanel(v, aps, cs, approvals)}</aside>
  </div>`;
}

function render() {
  readSelected();
  const visits = visitsSorted();
  const aps = loadAppraisals();
  const cs = loadComments().filter((c) => c.visitId === visitId);
  const approvals = loadApprovals();
  if (!visits.some((v) => v.visitId === visitId)) { visitId = visits[0]?.visitId ?? null; sel = null; }
  const v = visits.find((x) => x.visitId === visitId);
  const totalPending = aps.filter((a) => a.status === '依頼中').length;
  const apPending = appraisalQueue(loadUnits(), loadMaster(), 'pending').length;
  const auPending = hqTurnCount(loadUnits()); // 真贋の相談（査定部の番）
  const hdPending = loadHolds().filter((h) => h.status === '査定待ち').length;
  const badges = { support: totalPending, appraisal: apPending, auth: auPending, hold: hdPending };
  document.title = `${totalPending + apPending + auPending + hdPending ? `(${totalPending + apPending + auPending + hdPending}) ` : ''}査定部`; // タブを見るだけで、対応待ちに気づけるように
  const supportBar = tab === 'support'
    ? `進行中 ${visits.filter((x) => !x.endedAt).length}件 ／ 未回答の依頼 <b class="text-lg">${totalPending}</b>件 <span class="ml-3 inline-block w-2 h-2 rounded-full bg-teal-400 animate-pulse"></span> LIVE <button class="ml-4 rounded bg-white/20 px-3 py-1 font-bold" data-compose-open>お知らせ送信</button> ` : '';
  $('#root').innerHTML = `<div class="flex flex-col h-screen">
  <header class="bg-slate-800 text-white px-4 py-2 flex justify-between items-center">
    <div class="flex items-center gap-2"><button class="relative w-11 h-11 -ml-2 rounded-xl text-2xl leading-none hover:bg-white/10 active:bg-white/20" data-menu-open aria-label="メニューを開く">☰${Object.values(badges).some(Boolean) ? '<span class="absolute top-1 right-1 w-3 h-3 rounded-full bg-amber-400"></span>' : ''}</button>
      <span class="font-bold text-xl">査定部</span><span class="text-slate-500">›</span><span class="font-bold">${tabLabel(tab)}</span></div>
    <div class="text-sm">${supportBar}<label class="ml-3 text-xs text-white/80">査定員 <select class="rounded bg-white/20 text-white px-1 py-0.5 font-bold" data-appraiser>${appraisers().map((a) => `<option class="text-slate-900" value="${esc(a.id)}" ${a.id === appraiser().id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label> <button class="demo-only ml-2" data-reset>データ初期化</button> ${themeToggleHtml()}</div>
  </header>
  ${tab === 'hold' ? `<div class="flex-1 min-h-0">${holdTab({ holds: loadHolds(), filter: hdFilter, sel: hdSel, note: hdNote })}</div>` : tab === 'auth' ? `<div class="flex-1 min-h-0">${authTab({ units: loadUnits(), aps, filter: auFilter, code: auCode, draft: auDraft })}</div>` : tab === 'appraisal' ? `<div class="flex-1 min-h-0">${appraisalTab({ units: loadUnits(), master: loadMaster(), filter: apFilter, q: apQuery, ap })}</div>` : supportBody(v, visits, aps, cs, approvals)}${menuOpen ? menuView({ tab, badges }) : ''}${composeModal()}${preview ? previewModalHtml(eventById(preview)) : ''}${salesRef ? salesRefModalHtml({ ...salesRef, rows: refRows(salesRef) }) : ''}</div>`;
  setScreenBadge(hqScreenId(tab === 'hold' ? (hdSel ? { id: hdSel } : null) : tab === 'auth' ? (auCode ? { code: auCode } : null) : tab === 'appraisal' ? (ap.code ? { code: ap.code } : null) : sel, tab)); // 画面の隅の、画面ID
  const auChat = $('#au-chat');
  if (auChat) auChat.scrollTop = auChat.scrollHeight; // 最新のやり取りが見えるように
  dirty = false;
}

// 承認／差戻し（鑑定士の申請は不要。商品が登録された時点から、いつでも実行できる）。
// 差戻しは理由必須で、鑑定士にはコメント（⚠）としても届く
function decideItem(itemId, ok) {
  const v = loadLive()[visitId];
  const item = v?.items.find((i) => i.id === itemId);
  if (!item || !(item.price > 0)) return false;
  const gate = canApprove(loadAppraisals(), visitId, itemId);
  if (!gate.ok) { alert(gate.reason); return false; }
  if (ok && !priceSet(v, item, loadAppraisals())) { alert('想定販売価格が未入力です。「商品の内容と、想定販売価格」で決めてから、承認してください。'); return false; }
  if (!ok && !draft.reason.trim()) { alert('差戻しの理由を入力してください'); return false; }
  const now = Date.now();
  upsertApproval({
    id: newApprovalId(), visitId, itemId, name: item.name, price: item.price, rank: item.rank, qty: item.qty,
    status: ok ? '承認' : '差戻し', requestedAt: now, decidedAt: now, comment: ok ? '' : draft.reason.trim(),
  });
  if (!ok) {
    upsertComment({
      id: newCommentId(), visitId, itemId, tag: '差戻し', text: draft.reason.trim(),
      price: null, rank: null, from: '査定部', createdAt: now, ack: false, ackAt: null,
    });
  }
  draft = { ...draft, reason: '' };
  return true;
}

function send(itemId) {
  const text = draft.text.trim();
  const price = Number(draft.price) || 0;
  const v = loadLive()[visitId];
  const item = itemId ? v.items.find((i) => i.id === itemId) : null;
  const expectedPrice = 0; // 想定販売価格は、返信ではなく「商品の内容と、想定販売価格」の欄で決める
  if (!text) return alert('コメントを入力してください'); // 提案額（買取金額）の欄は外した（2026-12-23）。買取金額は、想定販売価格の3掛けの案をもとに鑑定士が決める
  const rank = item?.rank ?? 'A';
  const now = Date.now();
  const t = itemId ? threadFor(loadAppraisals(), visitId, itemId) : null;
  if (t) {
    // 鑑定士からの査定依頼があれば、そのチャットに返信する
    upsertAppraisal(addMessage(t, { from: 'hq', tag: '', text, price: price || null, rank: price ? rank : null, expectedPrice: expectedPrice || null, at: now }));
  } else {
    upsertComment({
      id: newCommentId(), visitId, itemId: itemId || null, tag: '', text: text || '（買取金額の提案）',
      price: price || null, rank: price ? rank : null, expectedPrice: expectedPrice || null, from: '査定部', createdAt: now, ack: false, ackAt: null,
    });
  }
  draft = emptyDraft();
}


// ---- 査定（高額品の確認・確定）----------------------------------------------------------------
// 読み取った（選んだ）商品を開く。確認の欄には、登録内容を最初から入れる
function openAppraisal(raw) {
  const r = lookupForAppraisal(loadUnits(), loadMaster(), raw);
  if (r.type !== 'ok') { ap = { ...blankAp(), raw: String(raw ?? '').trim(), message: appraisalMessage(r) }; return; }
  const u = r.unit;
  ap = { raw: u.code, code: u.code, name: u.name, rank: u.rank, expectedPrice: u.expectedPrice ?? 0, message: null };
}

function confirmCurrent() {
  const { units, result } = confirmAppraisal(loadUnits(), loadMaster(), ap.code, { by: appraiser().name, at: Date.now(), edits: { name: ap.name, rank: ap.rank, expectedPrice: ap.expectedPrice } });
  if (result.type !== 'ok') { ap = { ...ap, message: appraisalMessage(result) }; return; }
  if (!saveUnits(units)) { ap = { ...ap, message: { ok: false, text: '保存できませんでした（容量超過）' } }; return; }
  ap = { ...ap, name: result.unit.name, rank: result.unit.rank, expectedPrice: result.unit.expectedPrice ?? 0, message: appraisalMessage(result) };
}

// カメラで読み取る（モック）。査定待ちの商品を、順に読み取る
function openCamera() {
  openMockCamera({
    screenId: '', title: '査定', subtitle: 'シールのQRコードを読み取ります（モック）',
    pickNext: () => appraisalQueue(loadUnits(), loadMaster(), 'pending').find((u) => u.code !== ap.code)?.code ?? appraisalQueue(loadUnits(), loadMaster(), 'pending')[0]?.code ?? '',
    onFound: (code) => { openAppraisal(code); render(); },
  });
}

// 過去の販売実績を開く。chat＝返信フォームの商品／ap＝査定で確認中の商品
function openSalesRef(from, itemId) {
  if (from === 'ap') {
    const u = loadUnits().find((x) => x.code === ap.code);
    if (u) salesRef = { for: 'ap', name: ap.name.trim() || u.name, category: u.category, rank: ap.rank, qty: 1 };
  } else {
    const item = loadLive()[visitId]?.items.find((i) => i.id === itemId);
    if (item) salesRef = { for: 'chat', name: item.name, category: item.category, rank: item.rank, qty: item.qty };
  }
  render();
}

// 参考にした額を、入力欄に入れる（査定は1点あたり、返信フォームは数量分の合計。モーダル側で数量をかけてある）
function useReferencePrice(n) {
  if (salesRef?.for === 'ap') ap = { ...ap, expectedPrice: n };
  else epDraft = String(n);
  salesRef = null;
  render();
}

function handleAppraisalClick(t) {
  if (t.dataset.apFilter) { apFilter = t.dataset.apFilter; return true; }
  if (t.dataset.apOpen) { openAppraisal(t.dataset.apOpen); return true; }
  if ('apScan' in t.dataset) { openAppraisal(ap.raw); return true; }
  if ('apCam' in t.dataset) { openCamera(); return false; }
  if ('apDemo' in t.dataset) { if (!saveUnits(demoAppraisalUnits(loadUnits(), USERS.map((u) => u.id)))) alert('保存できませんでした（容量超過）'); return true; }
  if ('apConfirm' in t.dataset) { confirmCurrent(); return true; }
  return false;
}

// 真贋の相談（倉庫 ⇄ 査定部。2026-12-03）
const saveOr = (r) => { if (!r.ok) { alert(AUTH_REASONS[r.reason]); return false; } if (!saveUnits(r.units)) { alert('保存できませんでした（容量超過）'); return false; } return true; };
function auSend() {
  if (!auDraft.msg.trim() || !auCode) return;
  if (saveOr(replyAuth(loadUnits(), auCode, { from: 'hq', by: appraiser().name, text: auDraft.msg }))) auDraft = { ...auDraft, msg: '' };
}
function handleAuthClick(t) {
  if (t.dataset.auFilter) { auFilter = t.dataset.auFilter; auCode = null; return true; }
  if (t.dataset.auPick) { auCode = t.dataset.auPick; auDraft = { msg: '', note: '' }; return true; }
  if ('auSend' in t.dataset) { auSend(); return true; }
  if (t.dataset.auDecide) {
    const result = t.dataset.auDecide;
    if (!confirm(result === 'fake' ? '偽物と判断します。この商品は、出品できなくなります。よろしいですか？' : '本物と判断します。倉庫で出品できるようになります。よろしいですか？')) return true;
    if (saveOr(decideAuth(loadUnits(), auCode, { result, note: auDraft.note, by: appraiser().name }))) auDraft = { msg: '', note: '' };
    return true;
  }
  if ('auDemo' in t.dataset) {
    const d = demoAuth(loadUnits());
    if (!saveUnits(d.units)) alert('保存できませんでした（容量超過）');
    d.appraisals.forEach(upsertAppraisal);
    return true;
  }
  return false;
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-preview-close]')) { preview = null; render(); return; }
  const pv = e.target.closest('[data-preview]');
  if (pv) { preview = pv.dataset.preview; render(); return; }
  if (e.target.closest('[data-compose-backdrop]') && e.target.matches('[data-compose-backdrop]')) { compose = null; render(); return; }
  if (e.target.closest('[data-ref-close]') || e.target.matches('[data-ref-backdrop]')) { salesRef = null; render(); return; }
  const refUse = e.target.closest('[data-ref-use]');
  if (refUse) { useReferencePrice(Number(refUse.dataset.refUse)); return; }
  const refOpen = e.target.closest('[data-ref-open]');
  if (refOpen) { openSalesRef(refOpen.dataset.refOpen, refOpen.dataset.refItem); return; }
  const t = e.target.closest('button, tr[data-item]');
  if (!t) return;
  if (t.dataset.epFill) { epDraft = t.dataset.epFill; render(); return; } // 参考値を、想定販売価格に入れる
  if (t.dataset.epSave) { // 想定販売価格を決めて、鑑定士に送る（買取金額案＝3掛けが、鑑定士のタブレットに出る）
    const n = Number(epDraft) || expPrice(loadLive()[visitId]?.items.find((i) => i.id === t.dataset.epSave) ?? {}) || 0;
    if (!(n > 0) || !Number.isInteger(n)) { alert('想定販売価格を、1円以上の整数で入力してください'); return; }
    setExpectedPrice({ visitId, itemId: t.dataset.epSave, expectedPrice: n, by: appraiser().name, at: Date.now() });
    epDraft = ''; render(); return;
  }
  if (t.dataset.fillPrice) { draft = { ...draft, price: t.dataset.fillPrice }; render(); return; } // 鑑定士の買取金額を、提案額に入れる
  if ('menuOpen' in t.dataset) { menuOpen = true; render(); return; }
  if ('menuClose' in t.dataset) { menuOpen = false; render(); return; }
  if (t.dataset.tab) { tab = t.dataset.tab; menuOpen = false; render(); return; }
  if (handleAppraisalClick(t)) { render(); return; }
  if (handleAuthClick(t)) { render(); return; }
  if (t.dataset.hdFilter) { hdFilter = t.dataset.hdFilter; hdSel = null; render(); return; }
  if (t.dataset.hdOpen) { hdSel = t.dataset.hdOpen; hdNote = ''; render(); return; }
  if (t.dataset.hdConfirm) { // 持ち帰り査定の金額を確定し、鑑定士に知らせる
    const h = loadHolds().find((x) => x.id === t.dataset.hdConfirm);
    if (!h || !appraisalReady(h)) return;
    if (!saveHolds(upsertHold(loadHolds(), appraiseHold(h, { by: appraiser().name, at: Date.now(), note: hdNote })))) { alert('保存できませんでした（容量超過）'); return; }
    hdNote = ''; render(); return;
  }
  if ('composeOpen' in t.dataset) { compose = { title: '', body: '', important: false, target: 'all' }; render(); return; }
  if ('composeClose' in t.dataset) { compose = null; render(); return; }
  if ('composeSend' in t.dataset) {
    if (!compose.title.trim() || !compose.body.trim()) return alert('タイトルと本文を入力してください');
    sendMessage({ id: `msg-${Date.now().toString(36)}`, title: compose.title.trim(), body: compose.body.trim(), important: compose.important, target: compose.target, sender: '査定部', sentAt: Date.now() });
    compose = null; render(); return;
  }
  if (t.dataset.visit) { visitId = t.dataset.visit; sel = null; draft = emptyDraft(); epDraft = ''; }
  else if (t.dataset.item) { sel = { type: 'item', id: t.dataset.item }; draft = emptyDraft(); epDraft = ''; }
  else if (t.dataset.req) { sel = { type: 'req', id: t.dataset.req }; draft = emptyDraft(); }
  else if ('cvisit' in t.dataset) { sel = null; draft = emptyDraft(); }
  else if ('send' in t.dataset) send(t.dataset.send);
  else if (t.dataset.closeThread) {
    const a = loadAppraisals().find((x) => x.id === t.dataset.closeThread);
    if (a) upsertAppraisal(closeThread(a, Date.now()));
  }
  else if (t.dataset.approve) decideItem(t.dataset.approve, true);
  else if (t.dataset.reject) { if (!decideItem(t.dataset.reject, false)) return; }
  else if ('approveAll' in t.dataset) {
    const v = loadLive()[visitId];
    const aps = loadAppraisals();
    pendingApprovals(v, loadApprovals()).filter((i) => canApprove(aps, visitId, i.id).ok && priceSet(v, i, aps)).forEach((i) => decideItem(i.id, true));
  }
  else if ('reset' in t.dataset) { if (!confirm(RESET_CONFIRM)) return; clearTransactions(); visitId = null; sel = null; }
  else return;
  render();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && salesRef) { salesRef = null; render(); return; }
  if (e.key === 'Escape' && preview) { preview = null; render(); return; }
  if (e.key === 'Enter' && !e.isComposing && 'auMsg' in (e.target.dataset ?? {})) { auSend(); render(); document.querySelector('[data-au-msg]')?.focus(); return; }
  if (e.key === 'Enter' && !e.isComposing && e.target.dataset?.ap === 'raw') { openAppraisal(e.target.value); render(); return; } // 日本語入力の確定のEnterでは進まない
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.dataset?.f === 'text') {
    e.preventDefault();
    document.querySelector('[data-send]')?.click();
  }
});
document.addEventListener('change', (e) => {
  if (e.target.dataset.ap === 'rank') { ap = { ...ap, rank: e.target.value }; render(); return; } // 訂正の有無の表示を更新
  if (e.target.matches('[data-hidedone]')) { hideDone = e.target.checked; setPref('rq-mock-hq-hidedone', hideDone ? '1' : '0'); render(); return; }
  if (e.target.matches('[data-appraiser]')) { appraiserId = e.target.value; setPref('rq-mock-hq-appraiser', appraiserId); visitId = null; sel = null; render(); return; }
  if (compose && e.target.matches('[data-m-important]')) compose = { ...compose, important: e.target.checked };
  if (compose && e.target.dataset.m === 'target') compose = { ...compose, target: e.target.value };
});
document.addEventListener('input', (e) => {
  if ('auMsg' in e.target.dataset) { auDraft = { ...auDraft, msg: e.target.value }; return; }
  if ('auNote' in e.target.dataset) { auDraft = { ...auDraft, note: e.target.value }; return; }
  if (e.target.dataset.hdEp || e.target.dataset.hdPrice) { // 持ち帰り査定の金額（入力のたびに保存。確定のボタンの可否だけ更新）
    const h = loadHolds().find((x) => x.id === hdSel);
    if (!h || h.status !== '査定待ち') return;
    const n = formatMoneyInput(e.target) || 0;
    const next = setHoldItem(h, e.target.dataset.hdEp ?? e.target.dataset.hdPrice, e.target.dataset.hdEp ? { expectedPrice: n } : { price: n });
    saveHolds(upsertHold(loadHolds(), next));
    const btn = document.querySelector('[data-hd-confirm]');
    if (btn) btn.disabled = !appraisalReady(next);
    return;
  }
  if ('hdNote' in e.target.dataset) { hdNote = e.target.value; return; }
  if ('ep' in e.target.dataset) { // 想定販売価格の入力。買取金額案（3掛け）の表示だけ更新する
    epDraft = String(formatMoneyInput(e.target) || '');
    const hint = document.querySelector('[data-ep-hint] b');
    if (hint) hint.textContent = Number(epDraft) ? yen(suggestedPrice(Number(epDraft))) : '－';
    return;
  }
  if (e.target.dataset.ap === 'expectedPrice') { ap = { ...ap, expectedPrice: formatMoneyInput(e.target) }; return; }
  if ('apQ' in e.target.dataset) { // 検索は入力のたびに絞り込む（入力位置は保つ）
    apQuery = e.target.value;
    render();
    const el = document.querySelector('[data-ap-q]');
    el?.focus();
    el?.setSelectionRange?.(el.value.length, el.value.length);
    return;
  }
  if (e.target.dataset.ap) { ap = { ...ap, [e.target.dataset.ap]: e.target.value }; return; }
  if (compose && e.target.dataset.m && e.target.dataset.m !== 'target') { compose = { ...compose, [e.target.dataset.m]: e.target.value }; return; }
  if (e.target.dataset.f === 'price' || e.target.dataset.f === 'expectedPrice') {
    // 金額は3桁区切りで表示し、内部では数字のみ保持する
    draft = { ...draft, [e.target.dataset.f]: String(formatMoneyInput(e.target) || '') };
  } else if (e.target.dataset.f) draft = { ...draft, [e.target.dataset.f]: e.target.value };
});

// 鑑定士側の更新を即時反映。入力中なら、入力欄から離れたときに反映する
window.addEventListener('storage', (e) => {
  if (![LIVE_KEY, AP_STORAGE_KEY, COMMENT_KEY, APPROVAL_KEY, EVAL_KEY, STOCK_KEY, EXPECTED_KEY, HOLD_KEY].includes(e.key)) return;
  if (isEditing()) dirty = true;
  else render();
});
const isEditing = () => Boolean(document.activeElement?.dataset?.auMsg !== undefined || document.activeElement?.dataset?.auNote !== undefined || document.activeElement?.dataset?.f || document.activeElement?.dataset?.m || document.activeElement?.dataset?.ap || document.activeElement?.dataset?.apQ !== undefined || document.activeElement?.dataset?.ep !== undefined || document.activeElement?.dataset?.hdEp !== undefined || document.activeElement?.dataset?.hdPrice !== undefined || document.activeElement?.dataset?.hdNote !== undefined);
document.addEventListener('focusout', () => { if (dirty) setTimeout(() => !isEditing() && render(), 0); });

setInterval(() => {
  document.querySelectorAll('[data-elapsed]').forEach((el) => {
    if (!el.dataset.end) el.textContent = fmtElapsed(Number(el.dataset.elapsed));
  });
}, 1000);

// 初めて開いたとき、査定待ちの商品が1点もなければ、ダミーを入れる（入れたあとは、確定して空になっても、入れ直さない）
const AP_SEEDED_KEY = 'rq-mock-hq-ap-seeded';
if (pref(AP_SEEDED_KEY, '') !== '1' && !appraisalQueue(loadUnits(), loadMaster(), 'all').length && saveUnits(demoAppraisalUnits(loadUnits(), USERS.map((u) => u.id)))) setPref(AP_SEEDED_KEY, '1');
initTheme();
initHelp();
render();
