// 倉庫・物流デスク画面（ダミー・PC想定）。商品の管理、出品する・出品状況・発送、売上管理、クーリングオフによる返品の対応。
// 販売（出品）のタブ（tab: 'list'）は、いったん不要で、メニューから外した（2026-12-02）。
import { setScreenBadge, whScreenId } from '../src/screenIds.js';
import { STOCK_KEY, WAREHOUSE_KEY, RETURN_KEY, TRANSFER_KEY } from '../src/store.js';
import {
  MASTER_KEY, loadMaster, destinationProblem, receiveProblem, warehouseById, warehouseIdOf,
} from '../src/warehouseMaster.js';
import {
  loadState, saveState, buildRows, relabelUnit, replacedCode, listItem, reprice, delist, recall, sell, answerInquiry, isOpenReturn, shipReturnChecked, REFUND_REASONS, addReturnMessage, returnAlerts, suggestPrice, scopeState, dateOf,
} from '../src/warehouse.js';
import { loadUnits, saveUnits, receive, receiveCodes, shelfFor, resultMessage, setUnitPhoto, clearUnitPhoto } from '../src/stock.js';
import { sealColorOfCode } from '../src/stock.js';
import { shrinkImage, productPhoto, dummyPhoto } from '../src/image.js';
import { seedSample } from '../src/warehouseSample.js';
import { login, loadSession, saveSession, clearSession } from '../src/warehouseStaff.js';
import { initTheme, themeToggleHtml } from '../src/theme.js';
import { initHelp, helpIcon } from '../src/help.js';
import { formatMoneyInput } from '../src/moneyInput.js';
import { esc } from '../src/format.js';
import { stockTab } from './stockTab.js';
import { listTab } from './listTab.js';
import { listingTab, reasonText } from './listingTab.js';
import { prepTab } from './prepTab.js';
import { shipTab } from './shipTab.js';
import { endedAuctions, endedOpen, mockYahooResults, applyAuctionResults, recordSold, recordUnsold, SOLD_REASONS } from '../src/auctionResults.js';
import { cycleFor } from '../src/salesCycle.js';
import {
  LISTING_KEY, norm, reloadSites, loadBoard, saveBoard, demoBoard, addToCart, nextScannable, listBatch, markSold, markUnsold, markStarted, markManualRegistered, registeredList, closeListing, todos, sheetCsv, sheetFileName, siteOf,
} from '../src/listingBoard.js';
import {
  startDraft, updateDraft, addDraftPhoto, removeDraftPhoto, discardDraft, listDraft, draftOf, titleTemplate, descriptionTemplate, textOf, registeredContent,
} from '../src/listingPrep.js';
import { salesTab } from './salesTab.js';
import { returnTab } from './returnTab.js';
import { receiveTab } from './receiveTab.js';
import { menuView, tabLabel } from './menu.js';
import { transferTab } from './transferTab.js';
import {
  receiveTransfer, cancelTransfer, incoming, sendableCheck, createPack, addToPack, removeFromPack, updatePack, markPrinted, shipPack, discardPack, drafts,
} from '../src/warehouseTransfer.js';
import { addToConsignPack, createConsignPack, setPackPrice, shipConsignPack } from '../src/warehouseConsign.js';
import { addToSalePack, createSalePack, shipSalePack, setBuyer, awaitingShipment } from '../src/warehouseSale.js';
import { packingListHtml, shippingLabelHtml, shippingCsv, csvFileName, addressProblems, carrierOf } from '../src/shipping.js';
import { openPrintWindow, downloadText } from './output.js';
import { loginView } from './loginView.js';
import { openMockCamera } from './camera.js';
import { openPackOf } from './packUi.js';
import { authModalHtml } from './authModal.js';
import { requestAuth, replyAuth, whTurnCount, AUTH_REASONS } from '../src/authCheck.js';

const $ = (s) => document.querySelector(s);
const blankList = () => ({ code: '', channel: 'mercari', price: 0, vendor: '' });
const blankSell = () => ({ code: '', price: 0, shipping: 0, buyer: '' });
const REASON_TEXT = { notListable: '出品できない商品です（クーリングオフ期間中・返品対応中など）', badInput: '販売先と、1円以上の価格を入力してください', notListed: '出品中の商品ではありません', alreadySold: 'すでに売却済みです', notShipped: '返送済みにしてから完了してください' };

let tab = 'stock';
let menuOpen = false; // 左側のメニューの開閉
let staff = loadSession(); // ログイン中の倉庫担当（操作した人として記録する。所属する倉庫が、入庫先・表示の初期値になる）
let loginError = '';
const blankPk = () => ({ id: '', toId: '', q: '', last: null, tracking: '', bName: '', bZip: '', bAddress: '', bPhone: '' }); // 送るパックの作業（開いているパック）
const ui = { rl: { code: '', newCode: '', color: '' }, pk: blankPk(), tr: { checks: [], locs: {} }, salesScope: '', scope: staff?.warehouseId ?? 'all', scan: { raw: '' }, rc: { location: '', last: null, checks: [] }, filter: 'all', view: 'list', page: 1, pageSize: 20, q: '', period: 'day', lf: blankList(), sf: blankSell(), rt: { q: '', filter: 'all', open: '', draft: {} }, au: { open: '', text: '' } }; // au: 真贋の相談（開いている商品・入力中の文）
ui.lb = { filter: 'all', site: '', q: '', by: '', days: 0, category: '' }; // 出品状況: 一覧の絞り込み
ui.sh = { last: null, site: '', soldOpen: '', onlyOpen: false }; // 落札・販売状況管理: 出品先の絞り込み、落札済みの入力を開いている記録、未落札だけ表示
ui.whSel = staff?.warehouseId ?? ''; // 出品する・出品状況・発送で見る倉庫
ui.pp = { mode: 'web', open: '', cart: [], sites: [], last: null }; // 出品する: Webに出品する／業者へ出荷、開いている準備、業者へ出荷する商品
let dirty = false; // 入力中に届いた更新を、入力完了後に反映するためのフラグ

let master = loadMaster();
const myWarehouse = () => warehouseById(master, staff.warehouseId);

// 倉庫で絞り込んだ状態（scope）を、各タブに渡す。入庫タブは、全倉庫の入庫待ちを扱う。QR読取は、他の倉庫の商品も探す
const tabBody = (full, now) => {
  const state = scopeState(full, ui.scope, master);
  const data = { ...state, rows: buildRows(state, now), master, allRows: buildRows(full, now), full, me: staff };
  // 出品・売却・返品は、自分の倉庫の商品だけ扱える（他の倉庫の商品は、先に移動する）
  const own = scopeState(full, staff.warehouseId, master);
  const ownNotice = `<div class="text-xs rounded bg-slate-50 border border-slate-200 p-2">扱える商品: あなたの倉庫（${esc(myWarehouse().name)}）の分だけ${helpIcon('この画面で扱えるのは、あなたの倉庫の商品だけです。他の倉庫の商品は、先に「倉庫間移動」で、自分の倉庫に移してください。')}</div>`;
  if (tab === 'receive') return receiveTab(full, ui, myWarehouse(), master);
  if (tab === 'transfer') return transferTab(full, master, ui, staff, now);
  if (tab === 'list') return ownNotice + listTab({ ...own, rows: buildRows(own, now) }, ui, now, { full, master, me: staff });
  // 出品する・出品状況・発送は、倉庫ごと（2026-12-02）。倉庫を選んで見られる。操作できるのは、自分の倉庫だけ（商品が手元にある倉庫が、出品・発送する）
  if (['listing', 'prep', 'ship'].includes(tab)) {
    const sel = warehouseById(master, ui.whSel) ? ui.whSel : staff.warehouseId;
    const rowsSel = buildRows(scopeState(full, sel, master), now);
    const body = tab === 'listing' ? listingTab(rowsSel, board(), ui.lb, now) : tab === 'prep' ? prepTab(rowsSel, board(), ui.pp, now, full.units.filter((u) => u.status !== 'stored')) : shipTab(rowsSel, board(), ui.sh, now);
    return whSelBar(sel) + body;
  }
  if (tab === 'sales') return salesTab(full, master, ui, staff, now);
  if (tab === 'return') return `<div class="text-xs rounded bg-slate-50 border border-slate-200 p-2">扱える依頼: あなたの倉庫（${esc(myWarehouse().name)}）の商品の分だけ${helpIcon('ここで扱えるのは、あなたの倉庫の商品の依頼だけです。依頼は、コールセンターの「クーリングオフ」タブで受電して作ります。')}</div>${returnTab(own, ui, now, { full, master })}`;
  return stockTab(data, ui);
};

// 出品する・出品状況・発送の、倉庫の切り替え。自分の倉庫以外は、見るだけ
const whSelBar = (sel) => `<div class="flex flex-wrap items-center gap-2"><label class="text-sm font-bold">倉庫 <select class="inp !w-auto !py-1 font-normal" data-wh-sel>${master.warehouses.map((w) => `<option value="${esc(w.id)}" ${w.id === sel ? 'selected' : ''}>${esc(w.name)}${w.id === staff.warehouseId ? '（自分の倉庫）' : ''}</option>`).join('')}</select></label>
  ${sel === staff.warehouseId ? '<span class="text-xs text-slate-500">出品・発送は、商品がある倉庫が行います。ヤフオクのストアは、どの倉庫も同じです</span>' : `<span class="text-xs font-bold rounded bg-amber-100 text-amber-900 px-2 py-1">他の倉庫（${esc(warehouseById(master, sel)?.name ?? '')}）を見ています。見るだけで、出品・発送の操作はできません</span>`}</div>`;
// 他の倉庫を見ているときに、止める操作（出品する・出品状況・発送の、記録を変える操作）。見るための操作（絞り込み・タブの切り替え）は止めない
const VIEW_ONLY_OK = new Set(['lbFilter', 'lbClear', 'lbCam', 'shSite', 'ppMode', 'ppOpen', 'ppSeal', 'ppView', 'ppViewClose', 'ppCopy', 'shSoldCancel']);
const viewingOther = () => ['listing', 'prep', 'ship'].includes(tab) && ui.whSel && ui.whSel !== staff.warehouseId;
const scopeSelect = () => `<label class="text-xs">対象の倉庫 <select class="rounded px-2 py-1 text-sm text-slate-900" data-scope><option value="all" ${ui.scope === 'all' ? 'selected' : ''}>全倉庫</option>
  ${master.warehouses.map((w) => `<option value="${esc(w.id)}" ${ui.scope === w.id ? 'selected' : ''}>${esc(w.name)}${w.id === staff.warehouseId ? '（自分の倉庫）' : ''}${w.active ? '' : '（無効）'}</option>`).join('')}</select></label>`;

function render() {
  reloadSites(); // 出品先のマスタ（マスタ管理で変わることがある）
  master = loadMaster();
  staff = staff ? loadSession(master) : null; // マスタで無効になった倉庫担当は、ログアウトになる
  if (!staff) { $('#root').innerHTML = loginView(loginError, master); setScreenBadge(whScreenId({ staff })); return; }
  if (ui.scope !== 'all' && !warehouseById(master, ui.scope)) ui.scope = 'all';
  const wh = myWarehouse();
  if (!wh.locations.includes(ui.rc.location)) ui.rc = { ...ui.rc, location: wh.locations[0] };
  const now = Date.now();
  const full = loadState();
  const state = scopeState(full, ui.scope, master);
  const rows = buildRows(state, now);
  // メニューの項目に出す件数（入庫待ち・受け取り待ち・返品対応中）
  const badges = { receive: full.units.filter((u) => u.status !== 'stored').length, transfer: incoming(full, staff.warehouseId).length, return: scopeState(full, staff.warehouseId, master).returns.filter((r) => returnAlerts(r).length).length, listing: ownTodos(full) + whTurnCount(full.units, new Set(scopeState(full, staff.warehouseId, master).units.map((u) => u.code))), ship: endedOpen(board(), buildRows(scopeState(full, staff.warehouseId, master)), dateOf(Date.now())).length }; // 出品の要対応も、自分の倉庫の分 // 返品は、自分の倉庫の未対応の件数
  const menuBadge = badges.receive + badges.transfer > 0;
  // タブレットの幅でも崩れないよう、見出しは折り返し、本文が残りの高さを使う
  $('#root').innerHTML = `<div class="flex flex-col h-screen">
  <header class="bg-slate-900 text-white px-4 md:px-6 py-2 flex flex-wrap gap-2 justify-between items-center">
    <div class="flex items-center gap-2"><button class="relative w-11 h-11 -ml-2 rounded-xl text-2xl leading-none hover:bg-white/10 active:bg-white/20" data-menu-open aria-label="メニューを開く">☰${menuBadge ? '<span class="absolute top-1 right-1 w-3 h-3 rounded-full bg-amber-400"></span>' : ''}</button>
      <span class="font-bold text-xl">倉庫・物流</span><span class="text-slate-300">›</span><span class="font-bold">${esc(tabLabel(tab))}</span></div>
    <div class="text-sm flex flex-wrap items-center gap-x-3 gap-y-1">${tab === 'stock' ? scopeSelect() : ''}<span>入庫待ち <b class="text-lg">${full.units.filter((u) => u.status !== 'stored').length}</b>点 ／ 出品中 <b class="text-lg">${rows.filter((r) => r.stage === 'listed').length}</b>点 ／ 返品対応中 <b class="text-lg">${state.returns.filter(isOpenReturn).length}</b>件 ／ 受け取り待ち <b class="text-lg">${incoming(full, staff.warehouseId).length}</b>件</span><span>${esc(staff.name)}（${esc(wh.name)}）</span> <button class="text-xs underline text-white/70" data-sample>サンプルデータを入れ直す</button> ${themeToggleHtml()}</div>
  </header>
  <main class="p-4 space-y-4 overflow-y-auto flex-1 min-h-0">${tabBody(full, now)}</main>${menuOpen ? menuView({ tab, badges, staff, warehouseName: wh.name }) : ''}${ui.au.open && unitOf(ui.au.open) ? authModalHtml(unitOf(ui.au.open), ui.au.text) : ''}</div>`;
  const packOpen = tab === 'transfer' ? Boolean(openPackOf(full, ui.pk, 'transfer')) : tab === 'list' && (Boolean(openPackOf(full, ui.pk, 'consign')) || Boolean(openPackOf(full, ui.pk, 'sale')));
  setScreenBadge(whScreenId({ staff, tab, packOpen, scan: Boolean(ui.scan.raw), lot: ui.view === 'lot', prepSheet: ui.pp.mode === 'sheet' })); // 画面の隅の、画面ID
  const auChat = $('#au-chat');
  if (auChat) auChat.scrollTop = auChat.scrollHeight;
  const chat = $('#ret-chat');
  if (chat) chat.scrollTop = chat.scrollHeight; // 最新のやり取りが見えるように
}

// ---- 操作 -----------------------------------------------------------------------
const commit = (state) => { if (!saveState(state)) alert('保存できませんでした（容量超過）'); };
const moneyOf = (el) => Number((el?.value ?? '').replace(/\D/g, '')) || 0;
const inputBy = (attr, value) => [...document.querySelectorAll(`[${attr}]`)].find((el) => el.getAttribute(attr) === value);
const unitOf = (code) => loadState().units.find((u) => u.code === code);

// 他の倉庫の商品は扱えない（出品・売却・価格変更・返品など）。扱えるときは true
const NOT_OWN = '他の倉庫の商品は扱えません。先に「倉庫間移動」で、自分の倉庫に移してください。';
function ownsAll(codes) {
  const ok = codes.every((c) => { const u = unitOf(c); return u && warehouseIdOf(u, master) === staff.warehouseId; });
  if (!ok) alert(NOT_OWN);
  return ok;
}

function addListing() {
  if (!ownsAll([ui.lf.code])) return;
  const r = listItem(loadState(), ui.lf.code, { channel: ui.lf.channel, price: ui.lf.price, vendor: ui.lf.vendor, by: staff.name });
  if (!r.ok) return alert(REASON_TEXT[r.reason]);
  commit(r.state);
  ui.lf = { ...blankList(), channel: ui.lf.channel, vendor: ui.lf.vendor };
}
function registerSale(code) {
  if (!ownsAll([code])) return;
  const r = sell(loadState(), code, { price: ui.sf.price, shipping: ui.sf.shipping, buyer: ui.sf.buyer.trim(), by: staff.name });
  if (!r.ok) return alert(REASON_TEXT[r.reason]);
  commit(r.state);
  ui.sf = blankSell();
}
// 返品の依頼は、問い合わせを受けた倉庫（入庫前の商品の依頼も含む）の倉庫担当だけが対応できる
function ownsReturn(id) {
  const r = loadState().returns.find((x) => x.id === id);
  if (!r) return false;
  if (r.warehouseId ? r.warehouseId === staff.warehouseId : r.codes.every((c) => { const u = unitOf(c); return u && warehouseIdOf(u, master) === staff.warehouseId; })) return true;
  alert('他の倉庫の依頼は扱えません。');
  return false;
}
// 倉庫が問い合わせに回答する（対応できない場合は、理由が必要。メッセージ欄の内容を回答のメモにする）
function answer(id, ok) {
  if (!ownsReturn(id)) return false;
  const state = loadState();
  const note = inputBy('data-ret-msg', id)?.value ?? ui.rt.draft[id]; // やり取りの入力欄を、回答のメモとして使う（入力欄は1つ）
  const next = answerInquiry(state, id, { ok, note, by: staff.name });
  if (next === state) { alert('対応できない場合は、理由をメッセージ欄に入力してください'); return false; }
  commit(next);
  ui.rt = { ...ui.rt, draft: { ...ui.rt.draft, [id]: '' } };
}
// 商品の写真の登録・削除（在庫の操作ではないので、どの倉庫の商品でも登録できる）
function savePhotos(list) {
  if (!saveUnits(list)) alert('保存できませんでした（容量超過）。写真を減らしてください');
  render();
}
const registerPhoto = (code, photo) => savePhotos(setUnitPhoto(loadUnits(), code, photo, { by: staff.name }));
// 依頼のやり取り: 倉庫からメッセージを送る
function auSend(code) {
  const text = ($('[data-au-msg]')?.value ?? ui.au.text).trim();
  if (!text) return false;
  const r = replyAuth(loadUnits(), code, { from: 'wh', by: staff.name, text });
  if (!r.ok) return alert(AUTH_REASONS[r.reason]);
  if (!saveUnits(r.units)) return alert('保存できませんでした（容量超過）');
  ui.au = { ...ui.au, text: '' };
}
function sendMessage(id) {
  if (!ownsReturn(id)) return false;
  const text = (inputBy('data-ret-msg', id)?.value ?? ui.rt.draft[id] ?? '').trim();
  if (!text) return false;
  commit(addReturnMessage(loadState(), id, { side: 'warehouse', text, by: staff.name }));
  ui.rt = { ...ui.rt, draft: { ...ui.rt.draft, [id]: '' } };
}
// 入庫（誰の商品でも入庫できる）。シールを読み取った場合は、読取で照合したものとして記録する
const DEST_TEXT = { toHonsha: 'は、本社には入庫できません。倉庫で入庫し、高額品は「倉庫間移動」で本社へ移します' };
function storeCode(raw) {
  const unit = loadUnits().find((u) => u.code === String(raw ?? '').trim().toUpperCase());
  const problem = unit && unit.status !== 'stored' ? receiveProblem(master, staff.warehouseId) : '';
  if (problem) { ui.rc = { ...ui.rc, last: { ok: false, text: `${unit.code} ${DEST_TEXT[problem]}` } }; return; }
  const { list, result } = receive(loadUnits(), null, raw, { location: shelfFor(ui.rc.location), by: staff.name, method: 'scan', warehouseId: staff.warehouseId });
  if (result.type === 'ok' && !saveUnits(list)) return alert('保存できませんでした（容量超過）');
  ui.rc = { ...ui.rc, last: resultMessage(result) };
}
// 明細と実物を見比べて☑した商品を入庫する（☑の記録は、入庫した商品に残る）
function storeChecked(codes) {
  const mine = new Map(loadUnits().map((u) => [u.code, u]));
  const targets = codes.filter((c) => ui.rc.checks.includes(c) && mine.has(c) && !receiveProblem(master, staff.warehouseId));
  const { list, count } = receiveCodes(loadUnits(), targets, { location: shelfFor(ui.rc.location), by: staff.name, method: 'manual', warehouseId: staff.warehouseId });
  if (!count) return alert('明細と実物を見比べて、☑を付けた商品がありません');
  if (!saveUnits(list)) return alert('保存できませんでした（容量超過）');
  ui.rc = { ...ui.rc, checks: ui.rc.checks.filter((c) => !codes.includes(c)), last: { ok: true, text: `${count}点を入庫しました（${myWarehouse().name}・照合: ${staff.name}）` } };
}
const visitCodes = (visitId) => loadUnits().filter((u) => u.visitId === visitId && u.status !== 'stored' && !receiveProblem(master, staff.warehouseId)).map((u) => u.code); // 自分の倉庫で入庫できる商品だけ
function toggleAll(visitId) {
  const codes = visitCodes(visitId);
  const all = codes.every((c) => ui.rc.checks.includes(c));
  ui.rc = { ...ui.rc, checks: all ? ui.rc.checks.filter((c) => !codes.includes(c)) : [...new Set([...ui.rc.checks, ...codes])] };
}
// QRシールを読み取って、商品の詳細・履歴を表示する（商品管理タブ）
function scanCode(raw) {
  const rep = replacedCode(loadUnits(), raw); // 貼り替え済みの古いシールなら、新しいシールの商品を表示する
  ui.scan = rep ? { raw: rep.to, notice: `${rep.from} は、貼り替え済みの古いシールです。新しいシールNo.（${rep.to}）の商品を表示しています。` } : { raw: String(raw ?? '').trim() };
  ui.rl = { code: '', newCode: '', color: '' };
  tab = 'stock';
  ui.filter = 'all';
  ui.q = ''; ui.page = 1;
}
// ---- カメラでの読み取り（モック。実際のカメラは使わない）-----------------------------------
// search: 1回読み取ったら閉じて、商品の詳細を表示する／receive: 開いたまま、続けて入庫する（自分の倉庫で入庫できる商品がなくなるまで）
let closeCamera = null;
function openCamera(mode, arg = '') {
  closeCamera?.();
  if (mode === 'search') {
    const units = loadUnits();
    closeCamera = openMockCamera({
      screenId: 'WH-M03', title: '商品を探す', subtitle: 'シールのQRコードを読み取ります',
      pickNext: () => units[Math.floor(Math.random() * units.length)]?.code ?? '', // モック: 登録済みの商品から1点
      onFound: (code) => { scanCode(code); render(); },
    });
    return;
  }
  if (mode === 'pack') {
    closeCamera = openMockCamera({
      screenId: 'WH-M05', title: '読み取って、パックに入れる', subtitle: `送り元: ${myWarehouse().name}`, continuous: true,
      // モック: 自分の倉庫の在庫から、まだパックに入れていない商品を順に読み取る
      pickNext: () => {
        const state = loadState();
        const pack = packOf(state, ui.pk.id);
        if (pack.kind === 'sale') return awaitingShipment(state, master, staff.warehouseId).map((r) => r.unit.code).find((c) => !pack.codes.includes(c)) ?? ''; // 発送待ちの商品を順に
        return state.units.map((u) => u.code).find((c) => !pack.codes.includes(c) && sendableCheck(state, master, { fromId: staff.warehouseId, toId: pack.toId, code: c }).ok) ?? '';
      },
      onFound: (code) => { packAdd(code); render(); },
      getMessage: () => ui.pk.last,
    });
    return;
  }
  if (mode === 'listing') { // 出品状況: 手元の商品のQRを読み取って、その商品の出品の状態を出す
    closeCamera = openMockCamera({
      screenId: 'WH-M07', title: '出品状況を見る商品を読み取る', subtitle: `${myWarehouse().name}の在庫`,
      pickNext: () => { const ls = board().listings.filter((l) => ownRows().some((r) => r.unit.code === l.code)); return ls[Math.floor(Math.random() * ls.length)]?.code ?? ownRows()[0]?.unit.code ?? ''; }, // モック: 出品の記録がある商品から1点
      onFound: (code) => { lbScan(code); render(); },
    });
    return;
  }
  if (mode === 'prep') { // 出品する: Webは1点読み取って準備を開く／業者へ出荷は、続けて読み取る
    const sheet = ui.pp.mode === 'sheet';
    closeCamera = openMockCamera({
      screenId: 'WH-M06', title: sheet ? '読み取って、業者へ出荷する商品に入れる' : '出品する商品を読み取る', subtitle: `${myWarehouse().name}の在庫`, continuous: sheet,
      pickNext: () => { // モック: まだ出品していない在庫を、順に読み取る。なければ、画面にも理由を出す
        const code = nextScannable(sheet ? ui.pp.cart : [], ownRows(), board());
        if (!code) { ui.pp = { ...ui.pp, last: { ok: false, text: '読み取れる在庫がありません（出品を待つ在庫が0点です）' } }; render(); }
        return code;
      },
      onFound: (code) => { ppScan(code); render(); },
      getMessage: () => ui.pp.last,
    });
    return;
  }
  closeCamera = openMockCamera({
    screenId: 'WH-M04', title: '読み取って入庫', subtitle: `入庫先: ${myWarehouse().name}／クーリングオフ保管棚`, continuous: true,
    pickNext: () => loadUnits().find((u) => u.status !== 'stored' && !receiveProblem(master, staff.warehouseId))?.code ?? '', // モック: 入庫待ちの商品を、順に読み取る
    onFound: (code) => { storeCode(code); render(); },
    getMessage: () => ui.rc.last,
  });
}

// ---- シールの貼り替え（色の間違いなど。シールNo.も新しくなる）-----------------------------
const RELABEL_TEXT = {
  unknown: '商品が見つかりません', badCode: '新しいシールNo.を入力してください', sameCode: '新しいシールNo.が、いまと同じです', dupCode: 'そのシールNo.は、すでに使われています（貼り替え済みの古いNo.も使えません）',
  badColor: '新しいシールの色を選んでください', notRelabelable: '出品中・委託中・売却済み・返品対応中・輸送中の商品は、貼り替えられません',
};
function doRelabel(code) {
  const state = loadState();
  const unit = state.units.find((u) => u.code === code);
  if (unit?.status === 'stored' && !ownsAll([code])) return;
  const color = ui.rl.color || sealColorOfCode(ui.rl.newCode) || '';
  const r = relabelUnit(state, code, { newCode: ui.rl.newCode, color, by: staff.name });
  if (!r.ok) return alert(RELABEL_TEXT[r.reason]);
  if (!saveUnits(r.state.units)) return alert('保存できませんでした（容量超過）');
  commit(r.state);
  const next = r.state.units.find((u) => u.sealColor === color && u.relabels?.at(-1)?.from === code);
  const problem = next.status === 'stored' ? destinationProblem(master, next, next.warehouseId ?? staff.warehouseId) : '';
  ui.rc = { ...ui.rc, checks: ui.rc.checks.filter((c) => c !== code) };
  ui.rl = { code: '', newCode: '', color: '' };
  if (ui.scan.raw === code) ui.scan = { raw: next.code };
  alert(`シールを貼り替えました。新しいシールNo.: ${next.code}${problem ? `\n\nシールの色が変わり、${problem === 'highToHonsha' ? '高額品になった' : '高額品でなくなった'}ため、${problem === 'highToHonsha' ? '本社' : '倉庫'}に移す必要があります。「倉庫間移動」で移してください。` : ''}`);
}

// ---- 倉庫間の移動 -----------------------------------------------------------------
const TRANSFER_TEXT = {
  sameWarehouse: '送り先は、別の倉庫を選んでください', badDestination: '送り先の倉庫が正しくありません', noItems: '送れる商品がありません（在庫のものだけ送れます）',
  notInTransit: 'すでに受け取り済み、または取り消し済みです', notDestination: 'あなたの倉庫あてではないため、受け取れません', badLocation: '保管場所を選んでください', notSender: '送った倉庫でなければ、取り消せません',
};
const SEND_REJECT = { unknown: '登録のない商品', notStock: '在庫ではない商品（出品中・委託中・返品対応中・輸送中など）', otherWarehouse: '他の倉庫の商品' };
const PACK_TEXT = {
  notDraft: 'このパックは、すでに発送済み・破棄済みです', unknown: '登録のないシールです', notStock: '在庫ではないため、入れられません（入庫前・出品中・委託中・返品対応中・輸送中など）',
  otherWarehouse: '他の倉庫の商品です（あなたの倉庫の商品だけ送れます）', inOtherPack: '別のパックに入っています', wrongDestination: '送り先の規則に合いません（高額品は本社へ、それ以外は本社以外の倉庫へ）',
  noBuyer: '購入者名を入力してください', badZip: '郵便番号は、123-4567 の形式で入力してください', notSold: '売れた商品ではありません（在庫・委託中など）', alreadyShipped: 'すでに発送済みです',
  noPrice: '希望価格が未設定の商品があります', badVendor: '委託先（業者）が正しくありません（無効になっているか、登録がありません）', badWarehouse: '送り元の倉庫が正しくありません', wrongKind: 'このパックは、ここでは発送できません',
  noItems: '商品が入っていません', noCarrier: '配送業者を選んでください', sameWarehouse: '送り先は、別の倉庫を選んでください', badDestination: '送り先の倉庫が正しくありません',
};
const packOf = (state, id) => (state.transfers ?? []).find((t) => t.id === id && t.status === 'draft');
// パックの種類ごとの、商品の入れ方（委託は希望価格の目安が入り、販売は売れた商品の売価が入る）
const adderOf = (pack) => (pack?.kind === 'consign' ? addToConsignPack : pack?.kind === 'sale' ? addToSalePack : addToPack);
const say = (ok, text) => { ui.pk = { ...ui.pk, last: { ok, text } }; };

// ① 商品を探して、パックに入れる（検索の一覧・QR読取（スキャナ・手入力・カメラ））
function packAdd(raw) {
  const adder = adderOf(packOf(loadState(), ui.pk.id));
  const r = adder(loadState(), master, ui.pk.id, raw);
  if (!r.ok) return say(false, `${r.code || '（空）'}：${r.reason === 'replaced' ? `貼り替え済みの古いシールです。新しいシール（${r.newCode}）を読み取ってください` : PACK_TEXT[r.reason]}`);
  if (r.already) return say(true, `${r.code} は、すでにパックに入っています`);
  commit(r.state);
  const u = loadState().units.find((x) => x.code === r.code);
  return say(true, `${u?.name ?? ''}（${r.code}）を、パックに入れました`);
}
// 同じ契約（同じ訪問）で買い取った商品を、まとめて入れる
function packAddLot(visitId) {
  const state = loadState();
  const codes = state.units.filter((u) => u.visitId === visitId).map((u) => u.code);
  const { state: next, added } = codes.reduce((acc, code) => {
    const r = adderOf(packOf(acc.state, ui.pk.id))(acc.state, master, ui.pk.id, code);
    return r.ok && !r.already ? { state: r.state, added: acc.added + 1 } : acc;
  }, { state, added: 0 });
  if (added) commit(next);
  say(added > 0, added ? `同じ契約の ${added} 点を、パックに入れました` : '同じ契約で、入れられる商品はありません');
}
function packSet(patch) {
  const state = loadState();
  const next = updatePack(state, ui.pk.id, patch);
  if (next === state) return alert('その値は設定できません（個口数は1以上の整数にしてください）');
  commit(next);
}
// ③④ 明細・発送伝票・CSVを出力する（出力した日時を、パックに残す）
function packPrint(kind) {
  const state = loadState();
  const pack = packOf(state, ui.pk.id);
  if (kind === 'label') {
    const problems = addressProblems(pack, master);
    if (problems.length) return alert(`発送伝票に必要な情報が足りません。\n・${problems.join('\n・')}\n「マスタ管理」の倉庫で登録してください。`);
  }
  const html = kind === 'list' ? packingListHtml(pack, state.units, master) : shippingLabelHtml(pack, state.units, master);
  if (!openPrintWindow(html)) return alert('印刷用のウィンドウを開けませんでした（ポップアップがブロックされています）');
  commit(markPrinted(state, pack.id, kind));
}
function packCsv(carrierKey, packs) {
  const state = loadState();
  const problems = packs.flatMap((p) => addressProblems(p, master));
  if (problems.length) return alert(`CSVに必要な情報が足りません。\n・${[...new Set(problems)].join('\n・')}\n「マスタ管理」の倉庫で登録してください。`);
  downloadText(csvFileName(carrierKey), shippingCsv(carrierKey, packs, state.units, master));
  commit(packs.reduce((acc, p) => markPrinted(acc, p.id, 'label'), state)); // CSVを取り込んで、配送業者の送り状を出力する＝発送伝票の出力
}
function packShip() {
  const state = loadState();
  const pack = packOf(state, ui.pk.id);
  if ((!pack.listPrintedAt || !pack.labelPrintedAt) && !confirm('明細または発送伝票が、まだ出力されていません。このまま発送しますか？')) return;
  const consign = pack.kind === 'consign';
  const r = consign ? shipConsignPack(state, master, pack.id, { tracking: ui.pk.tracking, by: staff.name })
    : pack.kind === 'sale' ? shipSalePack(state, pack.id, { tracking: ui.pk.tracking, by: staff.name })
      : shipPack(state, pack.id, { tracking: ui.pk.tracking, by: staff.name, master });
  if (!r.ok) return alert(`${PACK_TEXT[r.reason]}${r.rejected?.length ? `\n${r.rejected.map((x) => `${x.code}: ${PACK_TEXT[x.reason]}`).join('\n')}` : ''}`);
  commit(r.state);
  ui.pk = blankPk();
  alert(consign ? `委託しました。${pack.vendorName}に委託中の商品として、「委託中」に載ります。`
    : pack.kind === 'sale' ? `発送しました。${pack.buyer.name} 様へ。発送待ちから、発送済みになります。` : `発送しました。${pack.toName}で「受け取り待ち」になります。`);
}
function packNew(kind, firstCode = '') {
  const buyer = { name: ui.pk.bName, zip: ui.pk.bZip, address: ui.pk.bAddress, phone: ui.pk.bPhone };
  const r = kind === 'sale'
    ? createSalePack(loadState(), master, { fromId: staff.warehouseId, buyer, by: staff.name })
    : kind === 'consign'
    ? createConsignPack(loadState(), master, { fromId: staff.warehouseId, vendorId: ui.pk.toId, by: staff.name })
    : createPack(loadState(), master, { fromId: staff.warehouseId, toId: ui.pk.toId, by: staff.name });
  if (!r.ok) return alert(PACK_TEXT[r.reason]);
  commit(r.state);
  ui.pk = { ...ui.pk, id: r.pack.id, q: '', last: null, tracking: '' };
  if (firstCode) packAdd(firstCode); // 発送待ちの商品から、そのまま入れる
}
// 発送待ちの商品から、発送のパックを作る（購入者の欄が空なら、売却のときの購入者名を使う）
function packNewForSale(code) {
  const rec = loadState().records[code];
  if (!ui.pk.bName.trim() && rec?.buyer) ui.pk = { ...ui.pk, bName: rec.buyer };
  packNew('sale', code);
}

function receiveItems(id) {
  const t = loadState().transfers.find((x) => x.id === id);
  const location = ui.tr.locs[id] ?? myWarehouse().locations[0];
  const r = receiveTransfer(loadState(), master, id, { receiverWarehouseId: staff.warehouseId, location, by: staff.name });
  if (!r.ok) return alert(TRANSFER_TEXT[r.reason]);
  if (!saveUnits(r.state.units)) return alert('保存できませんでした（容量超過）');
  commit(r.state);
  ui.tr = { ...ui.tr, checks: ui.tr.checks.filter((c) => !t.codes.includes(c)) };
}
function cancelItems(id) {
  if (!confirm('この移動を取り消して、商品を自分の倉庫の在庫に戻します。よろしいですか？')) return;
  const r = cancelTransfer(loadState(), id, { byWarehouseId: staff.warehouseId });
  if (!r.ok) return alert(TRANSFER_TEXT[r.reason]);
  commit(r.state);
}

function doLogin() {
  const r = login($('[data-login-id]')?.value, $('[data-login-pw]')?.value, loadMaster());
  loginError = r.ok ? '' : r.error;
  if (r.ok) { staff = r.staff; saveSession(r.staff.id); ui.scope = r.staff.warehouseId; } // ログインすると、所属する倉庫が対象になる
}

// ---- 出品する・出品状況。記録は src/listingBoard.js・src/listingPrep.js。既存の出品・売上の記録とは連動しない ----------------------
// 初めて開いたときは、既存の記録（出品中・委託中・売却済み）から見本を作る
function board() {
  const b = loadBoard();
  if (b) return b;
  const demo = demoBoard(buildRows(loadState()), master, Date.now());
  saveBoard(demo);
  return demo;
}
const ownRows = () => buildRows(scopeState(loadState(), staff.warehouseId, master));
function ownTodos(full) {
  const mine = new Set(scopeState(full, staff.warehouseId, master).units.map((u) => u.code));
  return todos(board()).filter((l) => mine.has(l.code)).length;
}
// 出品する: 読み取った商品。Webに出品するなら準備を始めて開く、業者へ出荷なら一覧に入れる
// 出品状況: 読み取った商品だけを一覧に出す（ほかの絞り込みは外す）
function lbScan(raw) {
  const code = norm(raw);
  if (!code) return;
  ui.lb = { filter: 'all', site: '', by: '', days: 0, category: '', q: code, scanned: code };
}
function ppScan(raw) {
  const fail = (r) => ({ ok: false, text: `${r.code ? `${r.code}: ` : ''}${r.message ?? reasonText(r.reason)}` });
  if (ui.pp.mode === 'sheet') {
    const r = addToCart(ui.pp.cart, ownRows(), board(), raw);
    ui.pp = { ...ui.pp, cart: r.cart, last: r.ok ? { ok: true, text: `${r.unit.name}（${r.code}）を入れました` } : fail(r) };
    return;
  }
  const r = startDraft(board(), ownRows(), raw, { by: staff.name, pending: loadUnits().filter((u) => u.status !== 'stored') });
  if (!r.ok) { ui.pp = { ...ui.pp, last: fail(r) }; return; }
  saveBoard(r.board);
  ui.pp = { ...ui.pp, open: r.code, view: '', last: { ok: true, text: `${r.unit.name}（${r.code}）${r.existing ? 'の準備を開きました（準備中）' : 'の準備を始めました'}` } };
}
const ppEdit = (f) => saveBoard(f(board()));
// 出品済みにする: 登録済み（非公開）の出品を、出品先の管理画面でオークションを開始したあとに、出品中にする
function ppStartCodes(codes) {
  const ids = board().listings.filter((l) => codes.includes(l.code) && l.status === 'registered').map((l) => l.id);
  const waiting = board().listings.filter((l) => codes.includes(l.code) && l.status === 'toRegister').length;
  if (!ids.length) return alert('登録済み（非公開）の出品がありません。先に、管理画面に登録してください。');
  if (!confirm(`${codes.length}点の商品は、各出品先の管理画面で、オークションを開始しましたか？（出品中になり、今週の日曜に終わります）${waiting ? `\n※ 管理画面への登録待ちの出品が${waiting}件あります（それは出品済みにしません）` : ''}`)) return;
  const r = markStarted(board(), ids, { by: staff.name });
  saveBoard(r.board);
  ui.pp = { ...ui.pp, last: { ok: true, text: `${codes.length}点（${r.count}件）を出品済みにしました` } };
}
// 発送 ① 落札済み・販売済みにする（手で）。落札額と落札日時を入れる（行の下に入力欄を開く）
function shSold(id) {
  const price = moneyOf(inputBy('data-sh-sold-price', id));
  const at = new Date(inputBy('data-sh-sold-at', id)?.value ?? '').getTime();
  const bidsRaw = inputBy('data-sh-sold-bids', id)?.value ?? '';
  const r = recordSold(board(), id, { price, soldAt: at, payment: inputBy('data-sh-sold-pay', id)?.value ?? '', bidders: bidsRaw === '' ? null : Number(bidsRaw), by: staff.name });
  if (!r.ok) return alert(SOLD_REASONS[r.reason]);
  ui.sh = { ...ui.sh, soldOpen: '' };
  saveBoard(r.board);
  ui.sh = { ...ui.sh, last: r.double ? { ok: false, text: 'ほかの出品先で、先に売れています。購入者にキャンセルの連絡をしてください（出品状況の要対応）' } : { ok: true, text: '落札済みにしました（発送は、出品先の管理画面で）' } };
}
// 発送 ① ヤフオクの落札状況をAPIで取得（モック）。終わったオークションだけ
function shFetch() {
  // ヤフオクのストアは、どの倉庫も同じ。取得は、ストア全体（全倉庫）の終わったオークションをまとめて取り込む。発送は、それぞれの倉庫が行う
  const ended = endedAuctions(board(), buildRows(loadState()), dateOf(Date.now()));
  const mine = new Set(ownRows().map((x) => x.unit.code));
  const r = applyAuctionResults(board(), mockYahooResults(ended), { by: staff.name });
  saveBoard(r.board);
  const own = ended.filter((l) => mine.has(l.code)).length;
  ui.sh = { ...ui.sh, last: { ok: true, text: `ヤフオクの落札状況を取得しました（ストア全体 ${ended.length}件・うち、この倉庫 ${own}件）: 落札 ${r.sold}点（発送は管理画面で）／落札なし ${r.unsold}点（再出品できます）` } };
}
function ppList(code) {
  const r = listDraft(board(), ownRows(), code, { by: staff.name, publish: cycleFor().publish }); // 次の月曜の公開に向けて登録
  if (!r.ok) return alert(r.reason === 'notReady' ? 'まだ、そろっていないものがあります。' : reasonText(r.reason));
  saveBoard(r.board);
  const names = r.sites.map((k) => siteOf(k).label).join('・');
  const manual = r.sites.filter((k) => !siteOf(k)?.api).map((k) => siteOf(k)?.label).join('・');
  const api = r.sites.filter((k) => siteOf(k)?.api).map((k) => siteOf(k)?.label).join('・');
  ui.pp = { ...ui.pp, open: '', view: manual ? code : '', last: { ok: true, text: `${code}（${cycleFor().publish.slice(5).replace('-', '/')}(月)公開予定）: ${api ? `${api}にAPIで非公開登録しました。` : ''}${manual ? `${manual}は、まだ登録されていません。右の内容を管理画面にコピペして非公開で登録し、「管理画面に登録した」を押してください。` : ''}` } };
}
function ppSheetList() {
  const { cart, sites } = ui.pp;
  const r = listBatch(board(), ownRows(), { codes: cart.map((c) => c.code), sites, prices: Object.fromEntries(cart.map((c) => [c.code, c.price])), by: staff.name });
  const ng = r.rejected.map((x) => `${x.code}: ${reasonText(x.reason)}`).join('\n');
  if (!r.ok) return alert(`出荷した記録をつけられませんでした。\n${ng || reasonText(r.reason)}`);
  saveBoard(r.board);
  downloadText(sheetFileName(r.batch), sheetCsv(r.batch, loadUnits(), r.board)); // アプレ・スターバイヤーズに渡す出品リスト
  ui.pp = { ...ui.pp, cart: [], last: { ok: true, text: `${r.batch.codes.length}点を、${siteOf(sites[0]).label}へ出荷した記録をつけました（出品リストを出力）` } };
  if (ng) alert(`次の商品は、入れられませんでした。\n${ng}`);
}
const ppPhotoSample = (code) => {
  const d = draftOf(board(), code);
  const u = unitOf(code);
  if (!d || !u) return;
  const label = ['正面', '背面', '側面', 'ロゴ', '内側', '付属品', '傷・汚れ', '底面', 'シリアル', '全体'][d.photos.length] ?? '写真';
  ppEdit((b) => addDraftPhoto(b, code, dummyPhoto(label)));
};
function lbSold(id) {
  const r = markSold(board(), id, { by: staff.name });
  if (!r.ok) return;
  saveBoard(r.board);
  if (r.double) alert('ほかの出品先で、先に売れています。\nこの出品先の購入者に、キャンセルの連絡をしてください（要対応に出ます）。');
}
const lbClose = (id) => saveBoard(closeListing(board(), id, { by: staff.name }));

const ACTIONS = {
  tab: (v) => { tab = v; menuOpen = false; ui.page = 1; },
  menuOpen: () => { menuOpen = true; },
  menuClose: () => { menuOpen = false; },
  filter: (v) => { ui.filter = v; ui.page = 1; },
  view: (v) => { ui.view = v; ui.page = 1; },
  page: (v) => { ui.page = Number(v); },
  camSearch: () => { openCamera('search'); return false; },
  camReceive: () => { openCamera('receive'); return false; },
  trReceive: receiveItems,
  trCancel: cancelItems,
  salesScope: (v) => { ui.salesScope = v; },
  rlOpen: (v) => { ui.rl = { code: v, newCode: '', color: '' }; },
  rlCancel: () => { ui.rl = { code: '', newCode: '', color: '' }; },
  rlColor: (v) => { ui.rl = { ...ui.rl, color: v }; },
  rlDo: doRelabel,
  pkNew: (v) => packNew(v),
  pkNewSale: packNewForSale,
  pkOpen: (v) => { ui.pk = { ...blankPk(), id: v, toId: ui.pk.toId, tracking: packOf(loadState(), v)?.tracking ?? '' }; },
  pkClose: () => { ui.pk = { ...blankPk(), toId: ui.pk.toId }; },
  pkDiscard: (v) => { if (confirm('この梱包中のパックを破棄します（商品は在庫に戻ります）。よろしいですか？')) { const r = discardPack(loadState(), v); if (r.ok) commit(r.state); if (ui.pk.id === v) ui.pk = blankPk(); } },
  pkScan: () => packAdd($('[data-pk-scan-input]')?.value),
  pkAdd: packAdd,
  pkAddLot: packAddLot,
  pkRemove: (v) => commit(removeFromPack(loadState(), ui.pk.id, v)),
  pkCarrier: (v) => packSet({ carrier: v }),
  pkPrintList: () => packPrint('list'),
  pkPrintLabel: () => packPrint('label'),
  pkCsv: (v) => packCsv(v, [packOf(loadState(), ui.pk.id)]),
  pkCsvAll: (v) => { const [kind, carrier] = v.split(':'); packCsv(carrier, drafts(loadState(), staff.warehouseId, kind).filter((p) => p.carrier === carrier)); },
  pkShip: packShip,
  camPack: () => { openCamera('pack'); return false; },
  ppCam: () => { openCamera('prep'); return false; },
  lbCam: () => { openCamera('listing'); return false; },
  shSold: (v) => { ui.sh = { ...ui.sh, soldOpen: v, last: null }; },
  shSoldOk: shSold,
  shSoldCancel: () => { ui.sh = { ...ui.sh, soldOpen: '' }; },
  shUnsoldOpen: (v) => { ui.sh = { ...ui.sh, soldOpen: `u:${v}`, last: null }; },
  shUnsoldOk: (v) => {
    const r = recordUnsold(board(), v, { bidders: Number(inputBy('data-sh-unsold-bids', v)?.value ?? 0), topBid: moneyOf(inputBy('data-sh-unsold-top', v)), by: staff.name });
    if (!r.ok) return alert(SOLD_REASONS[r.reason]);
    saveBoard(r.board);
    ui.sh = { ...ui.sh, soldOpen: '', last: { ok: true, text: '落札なし・不成立を記録しました（再出品できます）' } };
  },
  shUnsold: (v) => { if (confirm('この商品は売れ残って、業者から倉庫に戻ってきましたか？（未出品に戻り、再出品できます）')) { saveBoard(markUnsold(board(), v, { by: staff.name })); ui.sh = { ...ui.sh, last: { ok: true, text: '売れ残りにしました（再出品できます）' } }; } },
  shFetch,
  shSite: (v) => { ui.sh = { ...ui.sh, site: v, last: null }; },
  ppMode: (v) => { ui.pp = { ...ui.pp, mode: v, last: null }; },
  ppOpen: (v) => { ui.pp = { ...ui.pp, open: v, last: null }; },
  ppGoLive: (v) => ppStartCodes([v]),
  ppGoLiveAll: () => ppStartCodes(registeredList(board(), new Set(ownRows().map((r) => r.unit.code))).map((x) => x.code)),
  ppOpenRow: (v) => ppScan(v),
  ppManualDone: (v) => { const l = board().listings.find((x) => x.id === v); if (!l || !confirm(`${siteOf(l.site)?.label}の管理画面に、非公開で登録しましたか？`)) return; saveBoard(markManualRegistered(board(), v, { by: staff.name })); ui.pp = { ...ui.pp, last: { ok: true, text: `${siteOf(l.site)?.label}に登録済み（非公開）にしました` } }; },
  ppView: (v) => { ui.pp = { ...ui.pp, view: v, open: '' }; }, // 登録した内容を見る（コピペ用）
  ppViewClose: () => { ui.pp = { ...ui.pp, view: '' }; },
  ppSeal: (v) => { ui.pp = { ...ui.pp, seal: v }; }, // 今日出品できる商品を、シールの色で絞り込む
  ppDemoScan: (v) => ppScan(v), // デモ: その種類の商品のQRを読み取ったのと同じ
  ppCopy: (v) => { // 管理画面にコピペするため、出品先のタイトル・説明文を、クリップボードにコピーする
    const [site, key] = v.split('|');
    const d = (ui.pp.view && registeredContent(board(), ui.pp.view)) || draftOf(board(), ui.pp.open);
    if (!d) return false;
    navigator.clipboard?.writeText(textOf(d, site)[key]).then(() => { ui.pp = { ...ui.pp, last: { ok: true, text: `${siteOf(site).label}の${key === 'title' ? 'タイトル' : '説明文'}をコピーしました` } }; render(); }).catch(() => alert('コピーできませんでした'));
    return false;
  }, // 今日出品できる一覧の行を押す: QRで読んだのと同じ（下書きを始めて、右で入力）
  ppStart: (v) => { tab = 'prep'; ui.pp = { ...ui.pp, mode: 'web' }; ppScan(v); }, // 出品状況の「出品する →」から
  ppDiscard: (v) => { if (confirm('この商品の出品の準備をやめます（入力したタイトル・説明文・写真は消えます）。よろしいですか？')) { ppEdit((b) => discardDraft(b, v)); ui.pp = { ...ui.pp, open: '' }; } },
  ppTemplate: (v) => { const u = unitOf(v); if (u && confirm('タイトル・説明文を、ひな形に戻します。よろしいですか？')) ppEdit((b) => updateDraft(b, v, { title: titleTemplate(u), description: descriptionTemplate(u) }, Date.now())); },
  ppSite: (v) => ppEdit((b) => updateDraft(b, ui.pp.open, { site: v }, Date.now())),
  ppPhotoRemove: (v) => ppEdit((b) => removeDraftPhoto(b, ui.pp.open, Number(v), Date.now())),
  ppPhotoSample,
  ppList,
  ppRemove: (v) => { ui.pp = { ...ui.pp, cart: ui.pp.cart.filter((c) => c.code !== v), last: null }; },
  ppClear: () => { ui.pp = { ...ui.pp, cart: [], last: null }; },
  ppSheetSite: (v) => { ui.pp = { ...ui.pp, sites: [v] }; },
  ppSheetList,
  lbSold,
  lbClose,
  lbFilter: (v) => { ui.lb = { ...ui.lb, filter: v }; },
  lbClear: () => { ui.lb = { ...ui.lb, q: '', site: '', by: '', days: 0, category: '', scanned: '' }; },
  qrClose: () => { ui.scan = { raw: '' }; },
  rcLoc: (v) => { ui.rc = { ...ui.rc, location: v }; },
  rcSubmit: () => storeCode($('[data-rc-code]')?.value),
  rcUnit: (v) => storeChecked([v]),
  rcVisit: (v) => storeChecked(visitCodes(v)),
  rcAll: toggleAll,
  logout: () => { clearSession(); staff = null; loginError = ''; menuOpen = false; },
  login: doLogin,
  period: (v) => { ui.period = v; },
  goList: (v) => { tab = 'prep'; ui.pp = { ...ui.pp, mode: 'web' }; ppScan(v); }, // 商品管理の「出品する」: 出品するで、準備を始める（販売（出品）のタブは、いったん不要。2026-12-02）
  lfChannel: (v) => { ui.lf = { ...ui.lf, channel: v }; },
  listAdd: addListing,
  reprice: (v) => ownsAll([v]) && commit(reprice(loadState(), v, moneyOf(inputBy('data-reprice-input', v)))),
  sellOpen: (v) => { ui.sf = { ...blankSell(), code: v, price: loadState().records[v]?.listPrice ?? 0 }; },
  sellCancel: () => { ui.sf = blankSell(); },
  sellDone: registerSale,
  delist: (v) => { if (ownsAll([v]) && confirm('この商品の出品を取り下げて、在庫に戻します。よろしいですか？')) commit(delist(loadState(), v)); },
  recall: (v) => { if (ownsAll([v]) && confirm('この商品は売れ残り、委託先から倉庫に戻ってきましたか？ 倉庫の在庫に戻します。')) commit(recall(loadState(), v)); },
  photoSample: (v) => { const u = unitOf(v); if (u) registerPhoto(v, productPhoto(u.name, u.category)); return false; },
  photoClear: (v) => { if (confirm('登録した写真を削除します（表示は、仮の絵に戻ります）。よろしいですか？')) savePhotos(clearUnitPhoto(loadUnits(), v)); return false; },
  retOpen: (v) => { ui.rt = { ...ui.rt, open: v }; },
  // 真贋の相談（査定部とのやり取り。2026-12-03）
  auOpen: (v) => { ui.au = { open: v, text: '' }; },
  auClose: () => { ui.au = { open: '', text: '' }; },
  auRequest: (v) => {
    const r = requestAuth(loadUnits(), v, { text: $('[data-au-text]')?.value ?? ui.au.text, by: staff.name });
    if (!r.ok) return alert(AUTH_REASONS[r.reason]);
    if (!saveUnits(r.units)) return alert('保存できませんでした（容量超過）');
    ui.au = { ...ui.au, text: '' };
  },
  auSend: (v) => auSend(v),
  retClose: () => { ui.rt = { ...ui.rt, open: '' }; },
  retFilter: (v) => { ui.rt = { ...ui.rt, filter: v }; },
  retSend: sendMessage,
  inqOk: (v) => answer(v, true),
  inqNg: (v) => answer(v, false),
  ship: (v) => {
    if (!ownsReturn(v)) return;
    const state = loadState();
    const early = inputBy('data-early', v)?.value ?? '';
    const ret = state.returns.find((r) => r.id === v);
    if (ret && !ret.paidAt && early.trim() && !confirm('まだ入金が確認できていません。入金の前に、商品をお客様に返却します。よろしいですか？（入金が確かめられるまで、経理部・コールセンターの画面に「未入金」として出続けます）')) return false;
    const r = shipReturnChecked(state, v, { tracking: inputBy('data-track', v)?.value, early, by: staff.name });
    if (!r.ok) return alert(REFUND_REASONS[r.reason]);
    commit(r.state);
  },
  sample: () => {
    if (!confirm('倉庫の商品・出品・売上・返品のデータを、サンプルデータに置き換えます（鑑定士が登録した入庫待ちの商品は残ります）。よろしいですか？')) return false;
    seedSample(Date.now(), true);
    localStorage.removeItem(LISTING_KEY); // 出品の記録の見本も、作り直す（出品の準備も消える）
    ui.pp = { ...ui.pp, open: '', cart: [], last: null };
    ui.sf = blankSell();
    ui.lf = blankList();
    return true;
  },
};

document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  const key = Object.keys(ACTIONS).find((k) => k in t.dataset); // data-go-list → dataset.goList のように、ACTIONS のキーになる
  if (!key) return;
  if (/^(lb|pp|sh)[A-Z]/.test(key) && !VIEW_ONLY_OK.has(key) && viewingOther()) return void alert('他の倉庫の商品は扱えません（見るだけです）。出品・発送は、商品がある倉庫が行います。');
  if (ACTIONS[key](t.dataset[key]) === false) return;
  render();
});

const FORMS = { rl: () => ui.rl, pk: () => ui.pk, lf: () => ui.lf, sf: () => ui.sf };
const MONEY = new Set(['lf.price', 'sf.price', 'sf.shipping']);
function onField(e, isInput) {
  const f = e.target.dataset.f ?? '';
  const [form, key] = f.split('.');
  if (!FORMS[form]) return false;
  const isMoney = MONEY.has(f);
  if (isInput !== (isMoney || e.target.tagName === 'INPUT')) return true; // input欄は入力中に、選択欄は選択時に反映
  ui[form] = { ...FORMS[form](), [key]: isMoney ? formatMoneyInput(e.target) : e.target.type === 'checkbox' ? e.target.checked : e.target.value };
  return true;
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing && e.target.matches?.('[data-lb-q]')) { lbScan(e.target.value); render(); $('[data-lb-q]')?.select(); return; } // 読取機は、読み取るとEnterを送る
  if (e.key === 'Enter' && !e.isComposing && e.target.matches?.('[data-pp-scan-input]')) { // 出品する商品の読み取り（読取機は、読み取るとEnterを送る）
    if (viewingOther()) return void alert('他の倉庫の商品は扱えません（見るだけです）。');
    ppScan(e.target.value);
    render();
    $('[data-pp-scan-input]')?.focus(); // 続けて読み取れるように
    return;
  }
  if (e.key === 'Escape' && ui.au.open) { ui.au = { open: '', text: '' }; render(); return; }
  if (e.key === 'Enter' && !e.isComposing && e.target.matches?.('[data-au-msg]')) { if (auSend(e.target.dataset.auMsg) !== false) render(); $('[data-au-msg]')?.focus(); return; }
  if (e.key === 'Escape' && ui.rt.open) { ui.rt = { ...ui.rt, open: '' }; render(); return; }
  if (e.key === 'Enter' && !e.isComposing && e.target.matches?.('[data-ret-msg]')) { // 日本語入力の確定のEnterでは送らない
    if (sendMessage(e.target.dataset.retMsg) !== false) render();
    $('[data-ret-msg]')?.focus();
    return;
  }
  if (e.key === 'Enter' && e.target.matches?.('[data-login-id], [data-login-pw]')) { doLogin(); render(); return; }
  if (e.key === 'Enter' && e.target.matches?.('[data-pk-scan-input]')) {
    packAdd(e.target.value);
    render();
    $('[data-pk-scan-input]')?.focus(); // 続けて読み取れるように
    return;
  }
  // 検索欄でEnter: シールNo.（QR読取・手入力）なら、その商品の詳細を表示する。それ以外は、入力のまま一覧を絞り込む
  if (e.key === 'Enter' && e.target.matches?.('[data-q]')) {
    const raw = e.target.value.trim();
    if (!raw || !(loadUnits().some((u) => u.code === raw.toUpperCase()) || replacedCode(loadUnits(), raw) || /^RQ-/i.test(raw))) return;
    scanCode(raw);
    render();
    $('[data-q]')?.focus(); // 続けて読み取れるように
    return;
  }
  if (e.key !== 'Enter' || !e.target.matches?.('[data-rc-code]')) return;
  storeCode(e.target.value);
  render();
  $('[data-rc-code]')?.focus(); // 続けて読み取れるように
});
document.addEventListener('input', (e) => {
  if (e.target.matches?.('[data-pp-cart-price]')) { // 業者へ出荷する商品の希望価格（再描画しない）
    const price = Number(formatMoneyInput(e.target)) || 0;
    ui.pp = { ...ui.pp, cart: ui.pp.cart.map((c) => (c.code === e.target.dataset.ppCartPrice ? { ...c, price } : c)) };
    return;
  }
  if (e.target.matches?.('[data-pp-min]')) { if (viewingOther()) return; // 最低落札価格（再描画しない。保存だけ）
    const minPrice = Number(formatMoneyInput(e.target)) || 0;
    ppEdit((b) => updateDraft(b, e.target.dataset.ppMin, { minPrice }, Date.now()));
    return;
  }
  if (e.target.matches?.('[data-pp-price]')) { if (viewingOther()) return; // 出品の準備の価格（再描画しない。保存だけ）
    const price = Number(formatMoneyInput(e.target)) || 0;
    ppEdit((b) => updateDraft(b, e.target.dataset.ppPrice, { price }, Date.now()));
    return;
  }
  if (e.target.matches?.('[data-pp-text]')) { if (viewingOther()) return; // 出品先ごとのタイトル・説明文（再描画しない。保存だけ）
    const [site, key] = e.target.dataset.ppText.split('|');
    ppEdit((b) => updateDraft(b, ui.pp.open, { text: { site, [key]: e.target.value } }, Date.now()));
    return;
  }
  if (e.target.matches?.('[data-pp-field]')) { if (viewingOther()) return; // タイトル・説明文（再描画しない。保存だけ）
    ppEdit((b) => updateDraft(b, ui.pp.open, { [e.target.dataset.ppField]: e.target.value }, Date.now()));
    return;
  }
  if (e.target.matches?.('[data-lb-q]')) {
    ui.lb = { ...ui.lb, q: e.target.value, scanned: '' };
    render();
    const el = $('[data-lb-q]');
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    return;
  }
  if (e.target.matches?.('[data-au-text], [data-au-msg]')) { ui.au = { ...ui.au, text: e.target.value }; return; } // 真贋の相談の、送信前の文
  if (e.target.matches?.('[data-ret-msg]')) { ui.rt = { ...ui.rt, draft: { ...ui.rt.draft, [e.target.dataset.retMsg]: e.target.value } }; return; } // 送信前のメッセージは、再描画しても残す
  if (e.target.matches?.('[data-ret-q]')) {
    ui.rt = { ...ui.rt, q: e.target.value };
    render();
    const el = $('[data-ret-q]');
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    return;
  }
  if (e.target.matches?.('[data-pk-tracking]')) { ui.pk = { ...ui.pk, tracking: e.target.value }; return; }
  if (e.target.matches?.('[data-pk-price-input]')) return void formatMoneyInput(e.target);
  if (e.target.matches?.('[data-pk-q]')) {
    ui.pk = { ...ui.pk, q: e.target.value };
    render();
    const el = $('[data-pk-q]');
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    return;
  }
  if (e.target.matches('[data-reprice-input]')) return void formatMoneyInput(e.target);
  if (e.target.matches('[data-q]')) {
    ui.q = e.target.value;
    ui.page = 1;
    render();
    const q = $('[data-q]');
    q.focus();
    q.setSelectionRange(q.value.length, q.value.length);
    return;
  }
  onField(e, true);
  if (e.target.dataset.f === 'rl.newCode') { // 新しいシールのQRから色が分かれば、色の選択と記録ボタンに反映する（入力欄は再描画しない）
    const color = ui.rl.color || sealColorOfCode(ui.rl.newCode) || '';
    document.querySelectorAll('[data-rl-color]').forEach((b) => b.classList.toggle('on', b.dataset.rlColor === color));
    const go = document.querySelector('[data-rl-do]');
    if (go) go.disabled = !(ui.rl.newCode.trim() && color);
  }
});
document.addEventListener('change', (e) => {
  if (e.target.matches?.('[data-wh-sel]')) { ui.whSel = e.target.value; render(); return; }
  if (e.target.matches?.('[data-sh-only-open]')) { ui.sh = { ...ui.sh, onlyOpen: e.target.checked }; render(); return; }
  if (e.target.matches?.('[data-lb-site-filter]')) { ui.lb = { ...ui.lb, site: e.target.value }; render(); return; }
  if (e.target.matches?.('[data-lb-by]')) { ui.lb = { ...ui.lb, by: e.target.value }; render(); return; }
  if (e.target.matches?.('[data-lb-days]')) { ui.lb = { ...ui.lb, days: Number(e.target.value) || 0 }; render(); return; }
  if (e.target.matches?.('[data-lb-category]')) { ui.lb = { ...ui.lb, category: e.target.value }; render(); return; }
  if (e.target.matches?.('[data-pp-field], [data-pp-text], [data-pp-price], [data-pp-min]')) { render(); return; } // 入力が終わったら、そろったかの表示を直す
  if (e.target.matches?.('[data-pp-photo-file]')) { // 出品用の写真を撮影・選択して足す（複数可）
    const code = e.target.dataset.ppPhotoFile;
    Promise.all([...(e.target.files ?? [])].map((f) => shrinkImage(f))).then((imgs) => { imgs.forEach((img) => ppEdit((b) => addDraftPhoto(b, code, img, Date.now()))); render(); }).catch(() => alert('画像を読み込めませんでした'));
    return;
  }
  if (e.target.matches?.('[data-photo-file]')) { // 商品の写真を撮影・選択して登録する
    const file = e.target.files?.[0];
    const code = e.target.dataset.photoFile;
    if (file) shrinkImage(file).then((img) => registerPhoto(code, img)).catch(() => alert('画像を読み込めませんでした'));
    return;
  }
  if (e.target.matches?.('[data-page-size]')) { ui.pageSize = Number(e.target.value); ui.page = 1; render(); return; }
  if (e.target.matches?.('[data-pk-price-input]')) return void formatMoneyInput(e.target);
  if (e.target.matches?.('[data-pk-q]')) {
    ui.pk = { ...ui.pk, q: e.target.value };
    render();
    const el = $('[data-pk-q]');
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    return;
  }
  if (e.target.matches('[data-reprice-input]')) return void formatMoneyInput(e.target);
  if (e.target.matches('[data-q]')) {
    ui.q = e.target.value;
    ui.page = 1;
    render();
    const q = $('[data-q]');
    q.focus();
    q.setSelectionRange(q.value.length, q.value.length);
    return;
  }
  onField(e, true);
});
document.addEventListener('change', (e) => {
  if (e.target.matches?.('[data-photo-file]')) { // 商品の写真を撮影・選択して登録する
    const file = e.target.files?.[0];
    const code = e.target.dataset.photoFile;
    if (file) shrinkImage(file).then((img) => registerPhoto(code, img)).catch(() => alert('画像を読み込めませんでした'));
    return;
  }
  if (e.target.matches?.('[data-page-size]')) { ui.pageSize = Number(e.target.value); ui.page = 1; render(); return; }
  if (e.target.matches?.('[data-hv-color]')) {
    const cur = ui.hv ?? master.highValue.colors;
    const c = e.target.dataset.hvColor;
    ui.hv = e.target.checked ? [...new Set([...cur, c])] : cur.filter((x) => x !== c);
    return;
  }
  if (e.target.matches?.('[data-pk-price-input]')) { // 希望価格（委託のパック）。入力欄から出たときに保存する
    const state = loadState();
    const next = setPackPrice(state, ui.pk.id, e.target.dataset.pkPriceInput, e.target.value);
    if (next === state) alert('希望価格は、1円以上の数字で入力してください');
    else commit(next);
    render();
    return;
  }
  if (e.target.matches?.('[data-pack-buyer]')) { // 梱包中のパックの、購入者の情報
    const state = loadState();
    const next = setBuyer(state, ui.pk.id, { [e.target.dataset.packBuyer]: e.target.value });
    if (next === state && e.target.dataset.packBuyer !== 'phone' && e.target.dataset.packBuyer !== 'address') alert('購入者名は空にできません。郵便番号は 123-4567 の形式で入力してください');
    else commit(next);
    render();
    return;
  }
  if (e.target.matches?.('[data-pack-field]')) {
    const field = e.target.dataset.packField;
    packSet({ [field]: e.target.value });
    render();
    return;
  }
  if (e.target.matches?.('[data-tr-check]')) {
    const code = e.target.dataset.trCheck;
    ui.tr = { ...ui.tr, checks: e.target.checked ? [...ui.tr.checks, code] : ui.tr.checks.filter((c) => c !== code) };
    render();
    return;
  }
  if (e.target.matches?.('[data-tr-loc]')) { ui.tr = { ...ui.tr, locs: { ...ui.tr.locs, [e.target.dataset.trLoc]: e.target.value } }; return; }
  if (e.target.matches?.('[data-scope]')) { ui.scope = e.target.value; ui.page = 1; render(); return; }
  if (e.target.matches?.('[data-rc-check]')) {
    const code = e.target.dataset.rcCheck;
    ui.rc = { ...ui.rc, checks: e.target.checked ? [...ui.rc.checks, code] : ui.rc.checks.filter((c) => c !== code) };
    render();
    return;
  }
  if (!onField(e, false)) return;
  if (e.target.dataset.f === 'lf.code') ui.lf = { ...ui.lf, price: ui.lf.code ? suggestPrice(unitOf(ui.lf.code)) : 0 };
  if (['lf.code', 'pk.toId'].includes(e.target.dataset.f)) render(); // 金額・商品の一覧が変わるもの
});

// 鑑定士のタブレット（入庫）や、別タブでの更新を反映。入力中なら、入力欄から離れたときに反映する
const isEditing = () => Boolean(document.activeElement?.matches?.('input, select, textarea'));
window.addEventListener('storage', (e) => {
  if (![STOCK_KEY, WAREHOUSE_KEY, RETURN_KEY, TRANSFER_KEY, MASTER_KEY, LISTING_KEY, 'rq-mock-sales-sites'].includes(e.key)) return;
  if (isEditing()) dirty = true;
  else render();
});
document.addEventListener('focusout', () => { if (dirty) setTimeout(() => !isEditing() && ((dirty = false), render()), 0); });

seedSample(); // 初めて開いたとき（記録が空のとき）だけ、サンプルデータを入れる
initTheme();
initHelp();
render();
