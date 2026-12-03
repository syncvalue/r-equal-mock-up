// コールセンター 受付・配車画面（ダミー・PC想定）。受電内容を聞き取り、訪問先のエリアの鑑定士から、
// 希望日時に空いていて、女性のお客様の担当が偏らない人を選んで、訪問を仮確定する。担当の確定は配車係が行い（配車確定タブ）、確定した予約が鑑定士アプリの予定に出る。
import { EVENTS, toMin } from '../src/schedule.js';
import { USERS } from '../src/dashboard.js';
import { loadEmployees, operatorNames } from '../src/employees.js';
import { AREAS, canPlace, hiddenBlocks, busyBlocks, routeStops, areaById, areaOfAddress, locateAddress, salesDetail, rankCandidates, findWeekSlots, fairerAlternative } from '../src/dispatch.js';
import { RESERVATION_KEY, addReservation, loadReservations, updateReservation, removeReservations, holdReservation, loadMovedIds, addMovedId, isTentative, isCancelled, cancelReservation, amendReservation, needsReview, acknowledgeReservation, openReservationsFor, nextReceptionNo, minToHHMM, ymdOf } from '../src/reservations.js';
import { RESET_CONFIRM, clearTransactions } from '../src/store.js';
import { initTheme, themeToggleHtml } from '../src/theme.js';
import { initHelp } from '../src/help.js';
import { esc } from '../src/format.js';
import { todayFlyersHtml } from './todayFlyers.js';
import { loadFlyers, weekdayTrend, areaTrend } from '../src/flyers.js';
import { CANCEL_REASONS, blankMain, flyerOf, isFlyerIndex, normalizeFlyerId, triggerText, contactText } from './master.js';
import { dispatchHtml, formHtml, hintHtml, openResHtml, visitHistoryHtml, callLogHtml, editBannerHtml, cancelModalHtml, mapUrl, genderLabel, dateLabel, transcriptHtml, demoWindowHtml, checklistHtml, badgeHtml, flyerResultHtml, zipCandidatesHtml, mapPaneHtml } from './view.js';
import { dispatcherHtml, staffModalHtml, customerModalHtml, BOARD_ROW } from './dispatcherView.js';
import { blankForm as makeBlankForm } from './form.js';
import { sampleReservations } from './samples.js';
import { callHistory } from '../src/callHistory.js';
import { saveCustomerEval } from '../src/customerEval.js';
import { customerProfile, historyCustomers, historyOf, declinedList, seedCustomerIds } from '../src/customerHistory.js';
import { pastVisitRows } from './phoneTimeline.js';
import { buildIdIndex, idOfPhones, issueCustomerId } from './customerId.js';
import { buildRecordFields, formFromRecord, diffRecords } from './record.js';
import { reservationFromBlock } from './adopt.js';
import { setScreenBadge, ccScreenId } from '../src/screenIds.js';
import { autoAddress, fetchZip, zipLookedUp, normalizeZip } from '../src/zipAddress.js';
import { mountPinMap, searchAddress } from './mapPane.js';
import { routeModalHtml } from './routeModal.js';
import { mountRouteMap, routeNote } from './routeMap.js';
import { pinLabel, roundPin } from './pin.js';
import { missingFields, companionText, wantsText, hearingChecklist, entryStage, fullName, fullKana, profileText } from './intake.js';
import { DEMO_SCRIPT, extractFromUtterance, changedFields } from './transcript.js';
import { cooloffPage, filtersHtml, resultsHtml, formHtml as cooloffFormHtml, progressHtml, zoomHtml, REJECT_TEXT } from './cooloffView.js';
import { RETURN_KEY, STOCK_KEY, WAREHOUSE_KEY, STORE_VISITS_KEY } from '../src/store.js';
import { createStoreTab } from './storeTab.js';
import { tabLabel, menuView } from './menu.js';
import { calendarHtml } from './calendarView.js';
import { addConfirmCall, closeConfirm, confirmPending } from '../src/confirmCall.js';
import { loadState as loadWarehouse, saveState as saveWarehouse, requestReturn, addReturnMessage, notifyShipped, shippedUnpaid, cooloffContracts, purchaseDays } from '../src/warehouse.js';
import { loadMaster } from '../src/warehouseMaster.js';
import { loadCurrentTrips, tripAreas, tripAwayOf } from '../src/trips.js';
// 出張中で、そのエリアの訪問を受けられない鑑定士（受けられない理由の出張。なければ null）
const awayTrip = (userId, date, areaId) => tripAwayOf(loadCurrentTrips(), userId, date, areaId);
import { seedSample as seedWarehouseSample } from '../src/warehouseSample.js';

const $ = (s) => document.querySelector(s);
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 保存できなくても動作は継続（モック） */ } };
const addDays = (n) => { const d = new Date(); return ymdOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
// 日付が表示中の1週間に入っていればそのまま、外れていればその日を先頭にする（今日より前にはしない）
const weekStartFor = (date) => {
  const [y, m, d] = weekStart.split('-').map(Number);
  const end = ymdOf(new Date(y, m - 1, d + 6));
  const today = ymdOf(new Date());
  return date >= weekStart && date <= end ? weekStart : date < today ? today : date;
};
const shiftYmd = (date, n) => { const [y, m, d] = date.split('-').map(Number); return ymdOf(new Date(y, m - 1, d + n)); }; // 訪問カレンダー用（過去にも動ける）
const shiftDay = (date, n) => { const [y, m, d] = date.split('-').map(Number); const next = ymdOf(new Date(y, m - 1, d + n)); const today = ymdOf(new Date()); return next < today ? today : next; };
const shiftWeek = (n) => { const [y, m, d] = weekStart.split('-').map(Number); const next = ymdOf(new Date(y, m - 1, d + n)); const today = ymdOf(new Date()); return next < today ? today : next; };
const digits = (s) => String(s ?? '').replace(/\D/g, '');

const blankForm = () => makeBlankForm();

let tab = 'new';
let cvArea = 'osaka'; // 訪問カレンダーのエリア
let cvMode = 'week'; // week=週の表（日 × 時間・濃さ）／day=その日だけ（鑑定士ごとの列）
let cvWeekStart = ymdOf(new Date()); // 週の表の先頭の日
let cvDate = ymdOf(new Date()); // 日別で見ている日
let cvStaff = []; // 鑑定士で絞り込み（空なら全員）
let cvStaffOpen = false;
let cvPendOnly = false; // 日別の右の一覧を、前日確認がまだの訪問だけに絞る
let cvSort = 'visit'; // 右の一覧の並び順: visit=訪問の時刻 / contact=前日確認の連絡時間の早い順
let calSel = null; // 前日確認を記録している訪問
let callDraft = { result: 'reached', memo: '' }; // 記録の入力途中
let menuOpen = false; // 左側のメニューの開閉
const operators = () => operatorNames(loadEmployees()); // オペレーターは、社員管理から読み込む（有効な人だけ）
let operator = operators().includes(pref('rq-mock-cc-operator', '')) ? pref('rq-mock-cc-operator', '') : operators()[0] ?? '';
let form = blankForm();
let done = null; // 仮確定した直後の予約。画面は替えず、受付の画面のまま、完了の帯を出す（通話中に、聞き足して直せるように）
let quoted = false; // 過去のお客様情報を引用済みか
let showOthers = false;
let mapAddress = ''; // 空でなければ、右の画面を地図に切り替えている（その住所）
let pinMap = null; // ピンを置く地図
let calStaff = []; // 鑑定士を絞り込む（空なら全員）。「この案件はAさんかBさんが適任」のときに、その人たちだけを表示する
let staffOpen = false;
let calOnlyFree = false; // 日別表示で、希望の時間に空いている鑑定士だけを出す
let calMode = 'week'; // 空きカレンダーの表示: week=週 / day=日別（鑑定士ごとの列）
let weekStart = addDays(0); // 空きカレンダーの先頭の日（1週間ずつ動かす）
let callLogOpen = false; // 受電履歴を開いているか
let editBy = null; // 変更を始めた人（オペレーター／配車係）
let forceNew = false; // 予約のある電話番号でも、新しい受付を入力するとき
let bodyStage = 'wait'; // 電話番号の欄より下に、いま出している段階
let editId = null; // 受付済みの予約の日時を変更しているとき、その予約
let custInfoRid = null; // 配車係が、お客様の詳細をモーダルで見ている予約
let routeMapId = null; // 走行距離を押して、訪問ルートの地図を見ている鑑定士
let routeCtl = null;
let staffInfoId = null; // 顔写真を押して、詳細をモーダルで見ている鑑定士
let cancelId = null; // 取消の確認を出している予約
let cancelReason = CANCEL_REASONS[0];
let boardArea = 'osaka';
let boardSel = null; // カレンダーで選んでいる予約
let dispDate = addDays(2); // 配車係が確定する日（主に翌々日の予定を、毎日確定する）
let toast = '';
let coQ = ''; // クーリングオフ: 商品を探す検索語
let coDates = []; // 買取日で絞る（複数可）
let coCat = ''; // 商品の種類で絞る
let coChatOpen = []; // やり取りを開いている依頼
let coDraft = {}; // 送信前のメッセージ（依頼ごと）
let coZoom = ''; // 写真を拡大している商品（シールNo.）
let coSel = { visitId: '', codes: [] }; // 依頼にする商品（1つの契約から）
let coForm = { phone: '', reason: 'family', memo: '' };
let lines = []; // 文字起こし（{ who, text, got: 入力欄にセットした項目 }）
let playing = false;
let finished = false;
let scriptPos = 0; // 台本の進み位置（手で入力した発話は数えない）
let timer = null;
let demoOpen = false; // 通話デモのウィンドウ
let demoPos = { x: Math.max(8, window.innerWidth - 26 * 16 - 16), y: 64 };

// 顧客ID: 過去のお客様と、これまでの受付から作る一覧。電話番号から引く／IDから引く／新しいIDを発行する
const idIndex = () => buildIdIndex({ seeds: seedCustomerIds(), reservations: loadReservations() });
// 電話番号から、顧客IDを入れ直す（知らない番号なら空。確定のときに発行する）
function syncCustomerId() {
  if (editId) return; // 受け付け済みの予約を直しているあいだは、お客様のIDを変えない
  const id = idOfPhones(idIndex(), [form.phone, form.phone2]) ?? '';
  if (id === form.customerId) return;
  form = { ...form, customerId: id };
  const el = document.querySelector('[data-customer-id]');
  if (el) el.value = id;
}
// 確定のとき: 電話番号で知っているお客様ならそのID、直している受付ならその受付のID、どちらでもなければ、システムが次の番号を採番する
const resolveCustomerId = () => { const index = idIndex(); return idOfPhones(index, [form.phone, form.phone2]) ?? (form.customerId || issueCustomerId(index)); };

// 電話番号が一致する、過去のお客様（既存の訪問予定・コールセンターの予約から探す）
function findPast(f) {
  const mine = [f.phone, f.phone2].map(digits).filter((d) => d.length >= 10);
  if (!mine.length) return null;
  const fromEvents = EVENTS.map((e) => e.customer);
  const fromRes = loadReservations().map((r) => r.customer);
  return [...fromRes, ...fromEvents, ...historyCustomers()].find((c) => [c.phone, c.phone2].some((p) => mine.includes(digits(p)))) ?? null;
}

function compute() {
  const reservations = loadReservations().filter((r) => r.id !== editId); // 変更中の予約は、自分の枠を空けて考える
  // 住所からの判定は提案。オペレーターがGoogleマップで確認して選んだエリア（confirmed）が、その住所のものであれば、それを使う
  const extraAreas = tripAreas(loadCurrentTrips(), form.date); // 希望日に出張がある都道府県は、出張エリアになる
  const proposal = areaOfAddress(form.address, extraAreas);
  const confirmed = form.areaId && form.areaAddr === form.address.trim() ? areaById(form.areaId, extraAreas) : null;
  const area = confirmed ?? proposal;
  const here = form.pin ?? (area?.lat != null ? locateAddress(form.address, area) : null); // 今回のお客様の住所の位置（概算）。前の訪問からの距離に使う
  const full0 = rankCandidates({ gender: form.gender, areaId: area?.id ?? null, date: form.date, start: form.start, dur: form.dur, reservations, here, extraAreas });
  const nominee = editId ? loadReservations().find((r) => r.id === editId && r.nominated)?.userId ?? null : null; // 鑑定士指名の予約の変更は、同じ鑑定士のまま（時間だけ変えられる）
  const full = nominee ? { inArea: full0.inArea.filter((c) => c.user.id === nominee), others: full0.others.filter((c) => c.user.id === nominee) } : full0;
  // 鑑定士の絞り込み。絞ったときは、表示している鑑定士の中で、おすすめ（担当が最も少ない人）を決め直す
  const staffSel = calStaff.filter((id) => full.inArea.some((c) => c.user.id === id));
  const shownIn = full.inArea.filter((c) => !staffSel.length || staffSel.includes(c.user.id)).map((c) => ({ ...c, recommended: false }));
  const firstFree = shownIn.find((c) => c.free);
  if (firstFree) firstFree.recommended = true;
  const ranking = { inArea: shownIn, others: full.others };
  const all = [...ranking.inArea, ...ranking.others];
  const manual = all.find((c) => c.user.id === form.userId && c.free);
  const selected = manual ?? null; // 担当は、オペレーターが選んだ人だけ。おすすめの人を、勝手に担当にはしない（「誰でもいい」で、おすすめの人に流れないように）
  const today = ymdOf(new Date());
  const calendar = ranking.inArea.length
    ? { week: findWeekSlots({ userIds: ranking.inArea.map((c) => c.user.id), startDate: weekStart, dur: form.dur, reservations, isAway: (id, date) => Boolean(awayTrip(id, date, area?.id ?? null)) }), form, today, names: Object.fromEntries(USERS.map((u) => [u.id, u.name])), canPrev: weekStart > today, mode: calMode, hasHere: Boolean(here), onlyFree: calOnlyFree }
    : null;
  const missing = missingFields(form, { areaConfirmed: Boolean(confirmed), selected, today: ymdOf(new Date()) });
  return {
    detail: calMode === 'day' && selected ? salesDetail({ userId: selected.user.id, date: form.date, start: form.start, dur: form.dur, reservations, here }) : null,
    editing: editId ? loadReservations().find((r) => r.id === editId) ?? null : null, editBy,
    staff: [...full.inArea].sort((a, b) => a.user.id.localeCompare(b.user.id)), staffSel, staffOpen,
    done, area, proposal, confirmed, extraAreas, hasAddress: Boolean(form.address.trim()), ranking, calendar, form, selectedId: selected?.user.id ?? null, showOthers: showOthers || area?.outside,
    alt: fairerAlternative(form.gender, selected, ranking.inArea), missing, selected, reservations,
  };
}

// 受付済みの予約の日時・担当を変更する。お客様の情報はそのまま、右のカレンダーで新しい日時と担当を選ぶ
function startEdit(id) {
  const r = loadReservations().find((x) => x.id === id);
  if (!r || isCancelled(r)) return;
  stopDemo();
  done = null; // 直前の「仮確定しました」の画面が残っていると、右のカレンダーが出ず、入力欄も薄いままになる
  editId = id;
  editBy = tab === 'dispatch' ? '配車係' : operator;
  form = formFromRecord(r, blankForm()); // 受付時の入力を、そのまま戻す（全項目を変更できる）
  quoted = false;
  weekStart = weekStartFor(r.date);
  tab = 'new';
  render();
}

// 変更を保存する。仮確定の変更は仮確定のまま（誰にも知らせない）。確定済みの変更は仮確定に戻り、配車係に分かる
function saveEdit() {
  const x = compute();
  const before = loadReservations().find((r) => r.id === editId);
  if (!before || x.missing.length || !x.selected) return;
  form = { ...form, customerId: resolveCustomerId() };
  const area = x.confirmed;
  const fields = { ...buildRecordFields(form, { area, pos: form.pin ?? locateAddress(form.address, area) }), userId: x.selected.user.id };
  const nameOf = (id) => USERS.find((u) => u.id === id)?.name ?? id;
  const wasConfirmed = !isTentative(before) && editBy !== '配車係'; // 配車係の変更は、状態を変えない
  amendReservation(editId, fields, editBy, diffRecords(before, { ...before, ...fields }, nameOf), { byDispatcher: editBy === '配車係' }); // 配車係の変更は、状態を変えない（確定済みは確定のまま）
  if (done) { // 通話中の仮確定の直後。画面は替えず、保存したことだけ知らせる
    done = loadReservations().find((r) => r.id === editId) ?? done;
    flash('変更を保存しました（仮確定のままです）');
    return;
  }
  dispDate = form.date;
  editId = null;
  form = blankForm();
  weekStart = addDays(0);
  tab = 'dispatch';
  flash(wasConfirmed ? '変更しました。確定済みだったため、仮確定に戻り、配車係に知らせました' : editBy === '配車係' ? `変更しました（${isTentative(before) ? '仮確定' : '確定'}のままです）` : '変更しました（仮確定のままです）');
}

function confirmReservation() {
  const x = compute();
  if (x.missing.length || !x.selected) return;
  form = { ...form, customerId: resolveCustomerId() };
  const reservations = x.reservations;
  const past = findPast(form);
  const area = x.confirmed;
  const center = form.pin ?? locateAddress(form.address, area) ?? area; // 予定の地図表示は、ピンの位置。なければ住所の概算位置で代用（モック）
  const record = {
    id: `RS-${Date.now().toString(36).toUpperCase()}`, receptionNo: nextReceptionNo(reservations), receivedAt: new Date().toLocaleString('ja-JP', { dateStyle: 'short', timeStyle: 'short' }),
    receivedTs: Date.now(), status: 'tentative', operator, userId: x.selected.user.id, apType: past ? '再' : '新',
    ...buildRecordFields(form, { area, pos: center }),
  };
  addReservation(record);
  stopDemo();
  done = record;
  editId = record.id; // 仮確定のあとも、同じ画面で聞き足せる（保存は、その予約の変更として扱う。仮確定のまま）
  editBy = operator;
  render();
}

// ---- 通話の文字起こし（デモ） ---------------------------------------------------------------
const FLASH = { mainItems: '[data-main].sel', companion: '[data-yn^="companion|"].on', parking: '[data-yn^="parking|"].on', nameplate: '[data-yn^="nameplate|"].on', flyerId: '[data-f="flyerId"]', gender: '[data-gender].on', chirashi: '[data-chirashi].on', cats: '[data-cat].on', start: '[data-f="start"]', dur: '[data-dur].on' };
function flashFields(keys) {
  keys.forEach((k) => document.querySelectorAll(FLASH[k] ?? `[data-f="${k}"]`).forEach((el) => {
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    if (k === 'phone' || k === 'name') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }));
}

// 発話を1つ追加し、お客様の発話なら項目を拾って入力欄にセットする
function addUtterance(who, text) {
  let got = [];
  if (who === 'cu') {
    const patch = extractFromUtterance(text, form, new Date(), form.dur);
    got = changedFields(patch, form);
    if (got.length) {
      form = { ...form, ...patch };
      if (patch.phone || patch.phone2) quoted = false;
      if (patch.flyerId) form = withFlyer(form, patch.flyerId);
      if (patch.date) weekStart = weekStartFor(patch.date);
      if (patch.date || patch.start !== undefined) form = { ...form, whenAsked: true };
    }
  }
  lines = [...lines, { who, text, got }];
  if (got.length) refresh();
  renderTranscript();
  flashFields(got);
}

// 台本の {area}{sales}{when} を、いまの入力内容の名前に置き換える
function fillScript(text) {
  const x = compute();
  return text.replace('{area}', x.area?.name ?? 'ご担当エリア').replace('{when}', `${dateLabel(form.date)} ${minToHHMM(form.start)}`);
}
const addSystem = (text) => { lines = [...lines, { who: 'sys', text, got: [] }]; renderTranscript(); };

// マップで位置を確認した → 住所の判定のエリアで、営業エリアを確定する
function confirmArea() {
  const p = compute().proposal;
  if (!p?.id) { addSystem('住所からエリアを判定できませんでした。エリアを選んでください'); return; }
  form = { ...form, areaId: p.id, areaAddr: form.address.trim() };
  renderDispatch();
  document.querySelectorAll('[data-area].on').forEach((el) => { el.classList.add('flash'); });
}

// 電話を切る。確定はしない（カレンダーの枠と担当を最終的に選ぶのは、オペレーター）。会話から決まった候補は、あらかじめ選んである
function hangUp() {
  playing = false; finished = true;
  const missing = compute().missing;
  addSystem(missing.length ? `通話終了。未入力：${missing.join('、')}` : '通話終了。カレンダーの枠と担当（仮）を確認して、「仮確定する」を押してください');
}

function stopDemo() { clearTimeout(timer); playing = false; }
// 台本を1つ進める。自動再生は次までの待ち時間（ミリ秒）を返し、終わりなら null。manual=「次の発話」ボタン（電話を切る発話は、待たずに通話を終える）
function advance(manual) {
  if (scriptPos >= DEMO_SCRIPT.length || done || finished) return null;
  const step = DEMO_SCRIPT[scriptPos];
  scriptPos += 1;
  addUtterance(step.who, fillScript(step.text));
  if (step.action === 'confirmArea') confirmArea();
  if (step.action === 'hangup') {
    if (manual) hangUp(); else timer = setTimeout(hangUp, 1500);
    return null;
  }
  return 1800 + step.text.length * 25;
}
function playNext() {
  const wait = advance(false);
  if (wait !== null) timer = setTimeout(playNext, wait);
}
// 最後まで一気に進める（待たずに、残りの発話をすべて流す）
function finishDemo() {
  stopDemo();
  while (!finished && !done && scriptPos < DEMO_SCRIPT.length) advance(true);
  renderTranscript();
}
// 1発話ずつ手で進める（自動再生中なら、止めてから進める）
function stepDemo() {
  stopDemo();
  advance(true);
  renderTranscript();
}
function startDemo() {
  if (done) return;
  if (finished) { lines = []; finished = false; scriptPos = 0; }
  playing = true; renderTranscript();
  timer = setTimeout(playNext, 400);
}
function resetDemo() { stopDemo(); lines = []; finished = false; scriptPos = 0; form = blankForm(); weekStart = addDays(0); quoted = false; refresh(); renderTranscript(); }

function renderTranscript() {
  const el = $('#transcript');
  if (!el) return;
  const typed = $('[data-utter]')?.value ?? '';
  el.innerHTML = transcriptHtml({ lines, playing, finished, pos: scriptPos, total: DEMO_SCRIPT.length });
  const input = $('[data-utter]');
  if (input) input.value = typed;
  const chat = $('#chat');
  if (chat) chat.scrollTop = chat.scrollHeight;
}

// ---- 描画 -------------------------------------------------------------------------
function renderDispatch() {
  const el = $('#dispatch');
  if (!el) return;
  showScreenId();
  if (mapAddress) { if (!el.querySelector('#pin-map')) openPinMap(el); renderHint(); updateChecklist(); return; } // 地図のあいだは、入力のたびに描き直さない
  closePinMap();
  el.innerHTML = dispatchHtml(compute());
  renderHint();
  updateChecklist();
}
// ---- 訪問先の地図とピン ----
function openPinMap(el) {
  closePinMap();
  el.innerHTML = mapPaneHtml(mapAddress);
  const area = compute().confirmed ?? AREAS[0];
  const center = locateAddress(form.address, area) ?? area;
  const box = $('#pin-map');
  mountPinMap(box, { pin: form.pin, center, onPin: setPin }).then((ctl) => {
    if (!box.isConnected) { ctl.destroy(); return; } // 待っている間に、カレンダーへ戻された
    pinMap = ctl;
    if (!form.pin) searchPin(); // ピンがなければ、住所の場所へ地図を動かす
  }).catch((err) => { const msg = $('#map-msg'); if (msg) msg.textContent = err.message; console.error(err); });
}
function closePinMap() { if (pinMap) { pinMap.destroy(); pinMap = null; } }
function setPin(pin, auto = false) { // auto: 住所の検索結果に、仮に置いたピン（人が動かすまでは、住所に合わせて動く）
  form = { ...form, pin, pinAuto: auto };
  const el = $('#pin-label');
  if (el) { el.textContent = pinLabel(pin) + (auto ? '（住所からの仮の位置）' : ''); el.className = 'text-xs text-teal-700 font-bold'; }
}
let searchSeq = 0; // 入力が続いたとき、いちばん新しい検索だけを使う
async function searchPin() {
  const msg = $('#map-msg');
  const seq = ++searchSeq;
  if (msg) msg.textContent = '探しています…';
  try {
    const hit = await searchAddress(mapAddress);
    if (seq !== searchSeq) return;
    if (hit) {
      pinMap?.moveTo(hit, 17);
      if (pinMap && (!form.pin || form.pinAuto)) { pinMap.placePin(hit); setPin(roundPin(hit), true); } // ピンがまだないか、仮のままなら、検索した位置に置く
      if (msg) msg.textContent = '';
    }
    else if (msg) msg.textContent = '見つかりません。地図を動かして探してください';
  } catch (err) { if (seq === searchSeq && msg) msg.textContent = '検索できませんでした。地図を動かして探してください'; console.error(err); }
}
// 地図を出している間に、住所を打ち足したら、少し待ってから、地図をその場所へ動かす（置いたピンは動かさない）
let mapFollowTimer = null;
function followAddress() {
  clearTimeout(mapFollowTimer);
  mapFollowTimer = setTimeout(() => {
    const a = form.address.trim();
    if (!mapAddress || !a || a === mapAddress) return;
    mapAddress = a;
    const head = $('#dispatch [data-map-address]'); if (head) head.textContent = a;
    searchPin();
  }, 800);
}
function renderHint() {
  const el = $('#hint');
  const past = findPast(form);
  const phones = [form.phone, form.phone2, past?.phone, past?.phone2];
  const calls = callHistory(phones, loadReservations());
  const today = ymdOf(new Date());
  const open = openReservationsFor(loadReservations(), [form.phone, form.phone2], today);
  const rows = pastVisitRows({ phones, reservations: loadReservations(), today, nameOf: (id) => USERS.find((u) => u.id === id)?.name ?? '',
    visits: [...new Set(phones.filter(Boolean))].flatMap((p) => historyOf({ phone: p }).visits), declined: declinedList(phones.filter(Boolean)).map((i) => ({ at: i.at, items: [i] })) });
  const fresh = !past && !editId && !open.length && !rows.length && /^0\d{9,10}$/.test(digits(form.phone));
  const parts = hintHtml(past, quoted) + openResHtml(open) + visitHistoryHtml(rows) + callLogHtml(calls, callLogOpen);
  if (el) el.innerHTML = fresh ? '<div class="text-xs font-bold text-teal-700">この番号の受付・買取はありません</div>' : parts ? `<div class="divide-y rounded-lg border border-slate-300 bg-white text-xs">${parts}</div>` : '';
  syncBody();
}

// 左に入力欄（①お客様 → ②日時 → ③ヒアリングを縦一列）、右に配車。それぞれ、はみ出す場合だけ縦にスクロールする
// 受電の「今日配布のチラシ」。開いているときは、明日の予定と、過去の反響の傾向（曜日・エリア）も出す
const flyerPanelHtml = () => {
  const flyers = loadFlyers(ymdOf(new Date()));
  const trend = flyerPanelOpen ? { weekday: weekdayTrend(loadReservations()), area: areaTrend(flyers, loadReservations()) } : null;
  return todayFlyersHtml({ flyers, today: ymdOf(new Date()), open: flyerPanelOpen, trend });
};
let flyerPanelOpen = pref('rq-mock-cc-flyer-panel', '0') === '1'; // 今日配布のチラシの開閉（初期は閉じる。開いたら、次の受電でも開いたままにする）
function renderNew() {
  return `
  <div class="grid gap-3 p-3 h-[calc(100vh-52px)] grid-rows-[minmax(0,1fr)] grid-cols-[minmax(24rem,28rem)_1fr]">
    <div class="flex flex-col gap-2 overflow-y-auto pr-1 min-h-0">
      <div id="flyer-today">${flyerPanelHtml()}</div>
      <div id="form" class="flex flex-col gap-2">${formMarkup()}</div>
    </div>
    <div class="overflow-y-auto" id="dispatch"></div>
  </div>`;
}

// 配車係が確定する日の候補（今日から5日分。翌々日に印）。日付ごとの、仮確定の件数を添える
function dispatchChips() {
  const list = loadReservations();
  return [0, 1, 2, 3, 4].map((n) => { const date = addDays(n); return { date, label: ['今日', '明日', '翌々日', '3日後', '4日後'][n], tentative: list.filter((r) => r.date === date && isTentative(r)).length, review: list.filter((r) => r.date === date && needsReview(r)).length }; });
}
// メニューの件数の印（仮確定・確定済みから戻った変更・倉庫の回答待ち）。☰ には、どれかあれば点を出す
const menuBadges = () => {
  const list = loadReservations();
  const n = list.filter(isTentative).length;
  const rv = list.filter(needsReview).length;
  const rets = loadWarehouse().returns;
  const co = rets.filter((r) => r.status === 'inquiring').length;
  const coNotify = rets.filter((r) => r.status === 'shipped' && !r.notifiedAt).length; // 発送の連絡（電話）待ち
  const coUnpaid = rets.filter(shippedUnpaid).length; // 入金前に返却して、まだ入金がない
  const call = confirmPending(list, ymdOf(new Date())).length; // 今日、前日確認の連絡をする訪問のうち、まだつながっていないもの
  return {
    calendar: call ? [{ cls: 'bg-rose-600', text: `前日確認 未${call}` }] : [],
    dispatch: [...(n ? [{ cls: 'bg-amber-500', text: `仮確定 ${n}` }] : []), ...(rv ? [{ cls: 'bg-rose-600', text: `変更 ${rv}` }] : [])],
    cooloff: [...(co ? [{ cls: 'bg-rose-600', text: `回答待ち ${co}` }] : []), ...(coNotify ? [{ cls: 'bg-amber-500', text: `発送連絡 ${coNotify}` }] : []), ...(coUnpaid ? [{ cls: 'bg-rose-600', text: `返却済み未入金 ${coUnpaid}` }] : [])],
  };
};
const menuAlert = () => Object.values(menuBadges()).some((b) => b.length);

// 配車係が動かして取り込んだ元の予定は、元の位置に出さない
const syncHidden = () => { hiddenBlocks.clear(); loadMovedIds().forEach((id) => hiddenBlocks.add(id)); };

const showScreenId = () => setScreenBadge(ccScreenId({ tab, bodyStage, editId, done, mapAddress, cvMode })); // 画面の隅の、画面ID

// 訪問ルートの地図（モーダル）。描き直すたびに、作り直す（Googleマップは読み込みを待つので、待っている間に閉じられたら捨てる）
function mountRoute() {
  if (routeCtl) { routeCtl.destroy(); routeCtl = null; }
  const box = routeMapId && tab === 'dispatch' ? $('#route-map') : null;
  if (!box) return;
  mountRouteMap(box, routeStops(busyBlocks(routeMapId, dispDate, loadReservations(), new Date())).stops).then((ctl) => {
    if (!box.isConnected) { ctl.destroy(); return; }
    routeCtl = ctl;
    const note = $('#route-note');
    if (note) note.textContent = routeNote(ctl.kind);
  }).catch((err) => { const note = $('#route-note'); if (note) note.textContent = `地図を表示できませんでした（${err.message}）`; console.error(err); });
}

// 配車確定の表が、画面に収まらないとき、右に隠れている鑑定士の人数を、右端に出す
function updateBoardHint() {
  const sc = document.querySelector('[data-boardscroll]');
  const hint = document.querySelector('[data-boardhint]');
  if (!sc || !hint) return;
  const col = sc.querySelector('[data-bcol]')?.offsetWidth || 0;
  const rest = sc.scrollWidth - sc.clientWidth - sc.scrollLeft;
  const n = col ? Math.ceil(rest / col - 0.1) : 0;
  hint.hidden = n < 1;
  if (n >= 1) hint.querySelector('[data-hintn]').textContent = String(n);
}
document.addEventListener('scroll', (e) => { if (e.target?.matches?.('[data-boardscroll]')) updateBoardHint(); }, true);
window.addEventListener('resize', updateBoardHint);

function render() {
  syncHidden();
  const ops = operators();
  if (!ops.includes(operator)) operator = ops[0] ?? operator; // オペレーターが、社員管理で無効になっていたら、先頭の人に
  $('#root').innerHTML = `
  <header class="bg-teal-800 text-white px-6 h-[52px] flex justify-between items-center">
    <div class="flex items-center gap-2"><button class="relative w-11 h-11 -ml-2 rounded-xl text-2xl leading-none hover:bg-white/10 active:bg-white/20" data-menu-open aria-label="メニューを開く">☰${menuAlert() ? '<span class="absolute top-1 right-1 w-3 h-3 rounded-full bg-amber-400"></span>' : ''}</button>
      <span class="font-bold text-xl">コールセンター</span><span class="text-teal-700">›</span><span class="font-bold">${tabLabel(tab)}</span></div>
    <div class="text-sm flex items-center gap-3">
      <label class="text-xs text-white/80">オペレーター <select class="rounded bg-white/20 text-white px-1 py-0.5 font-bold" data-operator>${ops.map((o) => `<option class="text-slate-900" ${o === operator ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
      ${tab === 'new' && !editId ? `<button class="demo-only" data-demo="toggle">音声入力${demoOpen ? 'を閉じる' : ''}</button>` : ''}
      <a class="demo-only" href="/tablet/" target="_blank" rel="noopener">鑑定士アプリ</a>
      <button class="demo-only" data-reset>データ初期化</button>${themeToggleHtml()}</div>
  </header>
  ${menuOpen ? menuView({ tab, badges: menuBadges() }) : ''}
  ${tab === 'new' ? renderNew() : tab === 'calendar' ? calendarHtml({ areaId: cvArea, mode: cvMode, weekStart: cvWeekStart, date: cvDate, reservations: loadReservations(), today: ymdOf(new Date()), calSel, draft: callDraft, now: new Date(), staffSel: cvStaff, staffOpen: cvStaffOpen, pendOnly: cvPendOnly, sortBy: cvSort }) : tab === 'cooloff' ? cooloffPage({ q: coQ, ...cooloffParts() }) : tab === 'store' ? storeTab.html() : dispatcherHtml({ date: dispDate, reservations: loadReservations(), now: new Date(), chips: dispatchChips(), area: boardArea, selId: boardSel })}
  ${tab === 'new' && demoOpen && !editId ? demoWindowHtml(demoPos) : ''}
  ${custInfoRid && tab === 'dispatch' ? customerModalHtml({ rid: custInfoRid, reservations: loadReservations(), now: new Date() }) : ''}
  ${staffInfoId && tab === 'dispatch' ? staffModalHtml({ userId: staffInfoId, date: dispDate, reservations: loadReservations(), now: new Date() }) : ''}
  ${routeMapId && tab === 'dispatch' ? routeModalHtml({ userId: routeMapId, date: dispDate, reservations: loadReservations(), now: new Date() }) : ''}
  ${cancelId ? cancelModalHtml(loadReservations().find((r) => r.id === cancelId), cancelReason) : ''}
  ${toast ? `<div class="fixed bottom-4 left-1/2 -translate-x-1/2 bg-slate-800 text-white rounded-lg px-4 py-2 shadow-lg">${esc(toast)}</div>` : ''}`;
  if (tab === 'new') { renderDispatch(); renderTranscript(); }
  mountRoute();
  showScreenId();
  updateBoardHint();
  if (tab === 'calendar' && calSel) document.querySelector(`[data-calrow="${calSel}"]`)?.scrollIntoView({ block: 'start' }); // 日別: 選んだ訪問の詳細まで、右の一覧をスクロールする
}

// ---- クーリングオフ（受電 → 商品の状態を確認 → 依頼を作る → 倉庫が回答・返送 → 完了までの進捗）-------------------------
const coCriteria = () => ({ q: coQ, dates: coDates, category: coCat });
function cooloffParts() {
  const state = loadWarehouse();
  const criteria = coCriteria();
  const contracts = cooloffContracts(state, criteria);
  const categories = [...new Set(state.units.map((u) => u.category))].sort();
  const zoomC = contracts.find((c) => c.rows.some((r) => r.unit.code === coZoom));
  return {
    filtersInner: filtersHtml({ days: purchaseDays(state, Date.now(), 14), categories, criteria }),
    resultsInner: resultsHtml(contracts, criteria, coSel), formInner: cooloffFormHtml(contracts, coSel, coForm), progressInner: progressHtml(state.returns, state.units, { open: coChatOpen, draft: coDraft }),
    zoomInner: zoomHtml(zoomC, zoomC?.rows.find((r) => r.unit.code === coZoom)),
  };
}
const renderCooloffParts = () => {
  const p = cooloffParts();
  [['#co-filters', p.filtersInner], ['#co-results', p.resultsInner], ['#co-form', p.formInner], ['#co-progress', p.progressInner], ['#co-zoom', p.zoomInner]].forEach(([sel, html]) => { const el = $(sel); if (el) el.innerHTML = html; });
};
function sendCooloffMessage(id) {
  const text = (document.querySelector(`[data-co-msg="${id}"]`)?.value ?? coDraft[id] ?? '').trim();
  if (!text) return;
  if (!saveWarehouse(addReturnMessage(loadWarehouse(), id, { side: 'callcenter', text, by: operator }))) return alert('保存できませんでした（容量超過）');
  coDraft = { ...coDraft, [id]: '' };
  renderCooloffParts();
  const box = document.querySelector(`[data-co-msg="${id}"]`);
  box?.focus();
  box?.closest('div.pt-1')?.querySelector('.overflow-y-auto')?.scrollTo(0, 1e6);
}
function createCooloff() {
  const state = loadWarehouse();
  const contract = cooloffContracts(state, coCriteria()).find((c) => c.visitId === coSel.visitId);
  if (!contract || !coSel.codes.length) return;
  const r = requestReturn(state, { customerName: contract.customerName, phone: coForm.phone.trim() || contract.phones[0] || '', codes: coSel.codes, reason: coForm.reason, memo: coForm.memo.trim(), by: operator, master: loadMaster() });
  if (!r.ok) return alert(`依頼を作れませんでした。\n${r.rejected.map((x) => `${x.code}: ${REJECT_TEXT[x.reason]}`).join('\n')}`);
  if (!saveWarehouse(r.state)) return alert('保存できませんでした（容量超過）');
  const asked = r.rets.filter((x) => x.status === 'inquiring').length;
  coSel = { visitId: '', codes: [] };
  coForm = { ...coForm, memo: '' };
  flash(asked ? '依頼を作り、倉庫に問い合わせました' : '対応不可として記録しました');
}

const flash = (msg) => { toast = msg; render(); setTimeout(() => { toast = ''; render(); }, 2500); };
const storeTab = createStoreTab({ operator: () => operator, rerender: render, flash }); // 店舗への来店予約（訪問買取の仮確定・配車とは別の流れ）

// ---- イベント ------------------------------------------------------------------------
const LIVE = new Set(['address', 'date', 'start', 'dur', 'phone', 'phone2', 'wants']);
const NUMERIC = new Set(['start', 'dur']);
function fillAddressFromZip(prevZip) {
  const auto = autoAddress(form.zip, form.address, prevZip);
  if (!auto) return false;
  form = { ...form, address: auto };
  const el = document.querySelector('[data-f="address"]');
  if (el) el.value = auto;
  return true;
}
function onField(e) {
  const k = e.target.dataset.f;
  if (!k) return;
  const prevZip = form.zip;
  let autoFilled = false;
  form = { ...form, [k]: NUMERIC.has(k) ? Number(e.target.value) : e.target.value };
  if (k === 'zip') { // 郵便番号がそろったら、住所の欄に町域まで入れる（番地は続けて入力）
    autoFilled = fillAddressFromZip(prevZip);
    if (!zipLookedUp(form.zip) && normalizeZip(form.zip).length === 7) { // 表にない番号は、検索サービスで調べて、あとから入れる
      const asked = form.zip;
      fetchZip(asked).then(() => { if (form.zip !== asked) return; const filled = fillAddressFromZip(prevZip); renderZipCandidates(); if (filled) renderDispatch(); else updateChecklist(); });
    }
  }
  if (k === 'date' || k === 'start') form = { ...form, whenAsked: true };
  if (k === 'contactFrom' || k === 'contactTo') { form = syncContact(form, k); updateChecklist(); refresh(); return; }
  if (k === 'phone' || k === 'phone2') { quoted = false; forceNew = false; syncCustomerId(); }
  if (k === 'phone2' && e.target.value && form.phone2None) { form = { ...form, phone2None: false }; document.querySelector('[data-phone2none]')?.classList.remove('on'); } // 番号を入れたら、「なし」は外す
  if (k === 'age' && e.target.value) { form = { ...form, ageEst: '' }; const sel = document.querySelector('[data-f="ageEst"]'); if (sel) sel.value = ''; } // 年齢を聞けたら、推測の年代は外す
  if (k === 'ageEst' && e.target.value) { form = { ...form, age: '' }; refresh(); return; } // 年代を選んだら、年齢の欄は空にする
  if (k === 'flyerId') { form = withFlyer(form, e.target.value); renderFlyerResult(); renderDispatch(); return; }
  if (k === 'date' && e.target.value) weekStart = weekStartFor(e.target.value);
  if (k === 'zip' || k === 'address') renderZipCandidates();
  if (k === 'address' && mapAddress) followAddress();
  if (LIVE.has(k) || autoFilled) renderDispatch(); else updateChecklist();
}
const renderZipCandidates = () => { const el = $('#zip-cands'); if (el) el.innerHTML = zipCandidatesHtml(form); }; // 入力欄は作り直さない
document.addEventListener('input', (e) => {
  if (storeTab.input(e)) return;
  if (e.target.matches('[data-callmemo]')) { callDraft = { ...callDraft, memo: e.target.value }; return; } // 入力欄は作り直さない
  if (e.target.matches('[data-co-msg]')) { coDraft = { ...coDraft, [e.target.dataset.coMsg]: e.target.value }; return; }
  if (e.target.matches('[data-co-q]')) { coQ = e.target.value; renderCooloffParts(); return; } // 検索欄は作り直さない（入力中の文字を壊さない）
  if (e.target.matches('[data-co-field]')) { coForm = { ...coForm, [e.target.dataset.coField]: e.target.value }; return; }
  onField(e);
});
document.addEventListener('change', (e) => {
  if (storeTab.input(e)) return;
  if (e.target.matches('[data-co-code]')) { // 別の契約の商品を選んだら、選び直す
    const { coCode: code, coVisit: visitId } = e.target.dataset;
    const base = coSel.visitId === visitId ? coSel.codes : [];
    coSel = { visitId, codes: e.target.checked ? [...base, code] : base.filter((c) => c !== code) };
    renderCooloffParts();
    return;
  }
  if (e.target.matches('[data-co-field]')) { coForm = { ...coForm, [e.target.dataset.coField]: e.target.value }; return; }
  if (e.target.matches('[data-main]')) { form = { ...form, mainItems: { ...form.mainItems, [e.target.dataset.main]: Number(e.target.value) } }; e.target.classList.toggle('sel', Number(e.target.value) > 0); updateChecklist(); return; }
  if (e.target.matches('[data-operator]')) { operator = e.target.value; setPref('rq-mock-cc-operator', operator); return; }
  if (e.target.matches('[data-cancelreason]')) { cancelReason = e.target.value; return; }
  if (e.target.matches('[data-ddate-input]')) { dispDate = e.target.value || dispDate; render(); return; }
  onField(e);
});

document.addEventListener('submit', (e) => {
  if (!e.target.matches('[data-utter-form]')) return;
  e.preventDefault();
  const input = e.target.querySelector('[data-utter]');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  addUtterance('cu', text);
});

// 前日確認の連絡時間: 「指定なし」を選んだら、両方を指定なしにする。時刻を選んだら、もう一方の指定なしは外す
function syncContact(f, k) {
  const other = k === 'contactFrom' ? 'contactTo' : 'contactFrom';
  if (f[k] === 'none') return { ...f, [other]: 'none' };
  return f[other] === 'none' ? { ...f, [other]: '' } : f;
}

// チラシのIDが入力されたら、きっかけを自動で決める（IDがチラシに当たらなければ、チラシのきっかけは外す）
function withFlyer(f, id) {
  const hit = flyerOf(id);
  return { ...f, flyerId: id, chirashi: hit ? hit.chirashi : isFlyerIndex(f.chirashi) ? null : f.chirashi };
}
const renderFlyerResult = () => { const el = $('#flyer-result'); if (el) el.innerHTML = flyerResultHtml(form.flyerId); };

function toggleDemo() { demoOpen = !demoOpen; if (!demoOpen) stopDemo(); render(); }

// 通話デモのウィンドウは、タイトル部分をつかんで動かせる（入力欄や候補を隠さないように）
let drag = null;
document.addEventListener('pointerdown', (e) => {
  const h = e.target.closest('[data-drag]');
  if (!h || e.target.closest('button')) return;
  const win = $('#demo-win');
  drag = { dx: e.clientX - win.offsetLeft, dy: e.clientY - win.offsetTop, win };
  h.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  demoPos = { x: Math.min(Math.max(0, e.clientX - drag.dx), window.innerWidth - 80), y: Math.min(Math.max(0, e.clientY - drag.dy), window.innerHeight - 40) };
  drag.win.style.left = `${demoPos.x}px`; drag.win.style.top = `${demoPos.y}px`;
});
document.addEventListener('pointerup', () => { drag = null; });

// 受電の入口: 電話番号から、新規の入力か、受け付け済みの予約の変更・取消かを分ける
const stageNow = () => entryStage({ phone: form.phone, open: openReservationsFor(loadReservations(), [form.phone, form.phone2], ymdOf(new Date())), forceNew, editing: Boolean(editId) });
const formMarkup = () => {
  bodyStage = stageNow();
  return (editId && !done ? editBannerHtml(loadReservations().find((r) => r.id === editId), editBy) : '') + formHtml(form, ymdOf(new Date()), hearingChecklist(form), { stage: bodyStage });
};
const refresh = () => { $('#form').innerHTML = formMarkup(); renderDispatch(); };
// 電話番号を入力中は、欄を作り直さず、その下だけを、段階が変わったときに入れ替える
function syncBody() {
  const el = $('#form-body');
  const next = stageNow();
  if (!el || next === bodyStage) return;
  bodyStage = next;
  showScreenId();
  el.innerHTML = formHtml(form, ymdOf(new Date()), hearingChecklist(form), { stage: next, part: 'body' });
}

// 聞き取り状況（✔聞いた／未）を、入力に合わせて更新する。入力欄は作り直さない（入力中の文字を壊さない）
function updateChecklist() {
  const list = hearingChecklist(form);
  const panel = $('#checklist');
  if (panel) panel.innerHTML = checklistHtml(list);
  list.forEach((x) => document.querySelectorAll(`[data-badge="${x.key}"]`).forEach((el) => { el.innerHTML = badgeHtml(x.asked, x.estimated); }));
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('button, [data-pick], [data-bsel], [data-staffclose], [data-custclose], [data-routeclose]');
  if (!t) return;
  const d = t.dataset;
  if (d.demo) { ({ start: startDemo, stop: () => { stopDemo(); renderTranscript(); }, reset: resetDemo, step: stepDemo, finish: finishDemo, toggle: toggleDemo, close: toggleDemo })[d.demo](); return; }
  if (d.tab) { stopDemo(); tab = d.tab; menuOpen = false; render(); }
  else if ('flyerPanel' in d) { flyerPanelOpen = !flyerPanelOpen; setPref('rq-mock-cc-flyer-panel', flyerPanelOpen ? '1' : '0'); const el = $('#flyer-today'); if (el) el.innerHTML = flyerPanelHtml(); }
  else if ('menuOpen' in d) { menuOpen = true; render(); }
  else if ('menuClose' in d) { menuOpen = false; render(); }
  else if (storeTab.click(d, t)) { /* 来店予約（店舗） */ }
  else if ('zipaddr' in d) { // 住所の候補を入れる。番地は、続けて入力できるよう、住所欄の末尾にカーソルを置く
    form = { ...form, address: d.zipaddr };
    refresh();
    const el = document.querySelector('[data-f="address"]');
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }
  else if ('coCreate' in d) createCooloff();
  else if (d.coChat) { coChatOpen = coChatOpen.includes(d.coChat) ? coChatOpen.filter((x) => x !== d.coChat) : [...coChatOpen, d.coChat]; renderCooloffParts(); }
  else if (d.coSend) sendCooloffMessage(d.coSend);
  else if (d.coNotify) {
    if (!confirm('お客様に、商品を発送したこと（追跡番号）を、電話で伝えましたか？')) return;
    const r = notifyShipped(loadWarehouse(), d.coNotify, { by: operator });
    if (r.ok && !saveWarehouse(r.state)) alert('保存できませんでした（容量超過）');
    render();
  }
  else if (d.coDay) { coDates = coDates.includes(d.coDay) ? coDates.filter((x) => x !== d.coDay) : [...coDates, d.coDay]; renderCooloffParts(); }
  else if ('coCat' in d) { coCat = d.coCat; renderCooloffParts(); }
  else if ('coClear' in d) { coQ = ''; coDates = []; coCat = ''; coSel = { visitId: '', codes: [] }; render(); }
  else if (d.coZoom) { coZoom = d.coZoom; renderCooloffParts(); }
  else if ('coZoomclose' in d) { coZoom = ''; renderCooloffParts(); }
  else if (d.area) { form = { ...form, areaId: d.area, areaAddr: form.address.trim() }; renderDispatch(); }
  else if (d.gender) { form = { ...form, gender: d.gender }; refresh(); }
  else if ('phone2none' in d) { form = { ...form, phone2None: !form.phone2None, phone2: form.phone2None ? form.phone2 : '' }; refresh(); }
  else if ('genderest' in d) { form = { ...form, genderEst: !form.genderEst }; refresh(); }
  else if (d.chirashi) { form = { ...form, chirashi: Number(d.chirashi), flyerId: '' }; refresh(); }
  else if (d.cat) { form = { ...form, cats: form.cats.includes(d.cat) ? form.cats.filter((c) => c !== d.cat) : [...form.cats, d.cat] }; refresh(); }
  else if ('nom' in d) { form = { ...form, nominated: !form.nominated }; render(); }
  else if (d.yn) { const [k, v] = d.yn.split('|'); const on = form[k] !== v; form = { ...form, [k]: on ? v : '', ...(k === 'companion' && !(on && v === 'あり') ? { companionNote: '' } : {}) }; refresh(); }
  else if (d.dur) { form = { ...form, dur: Number(d.dur) }; refresh(); }
  else if (d.cell) { const [date, start] = d.cell.split('|'); form = { ...form, date, start: Number(start), whenAsked: true }; refresh(); }
  else if (d.none) { form = { ...form, [d.none]: d.none === 'notes' ? '特になし' : 'なし' }; refresh(); }
  else if (d.goto) {
    const el = document.querySelector(`[data-badge="${d.goto}"]`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.closest('div, label')?.querySelector('input, select, textarea, button')?.focus({ preventScroll: true });
  }
  else if (d.gotoday) { form = { ...form, date: d.gotoday, whenAsked: true }; calMode = 'day'; weekStart = weekStartFor(d.gotoday); refresh(); }
  else if ('staffpanel' in d) { staffOpen = !staffOpen; renderDispatch(); }
  else if ('staffclear' in d) { calStaff = []; renderDispatch(); }
  else if (d.staff) { calStaff = calStaff.includes(d.staff) ? calStaff.filter((id) => id !== d.staff) : [...calStaff, d.staff]; renderDispatch(); }
  else if ('onlyfree' in d) { calOnlyFree = !calOnlyFree; renderDispatch(); }
  else if (d.calmode) { calMode = d.calmode; renderDispatch(); }
  else if (d.day) { form = { ...form, date: shiftDay(form.date, Number(d.day)), whenAsked: true }; weekStart = weekStartFor(form.date); refresh(); }
  else if (d.dcell) { const [userId, start] = d.dcell.split('|'); form = { ...form, userId, start: Number(start), whenAsked: true }; refresh(); }
  else if (d.week) { weekStart = shiftWeek(Number(d.week)); renderDispatch(); }
  else if (d.pick) { form = { ...form, userId: d.pick }; renderDispatch(); }
  else if ('toggleOthers' in d) { showOthers = !showOthers; renderDispatch(); }
  else if ('mapview' in d) { const a = form.address.trim(); if (!a) { flash('住所を入力してください'); } else { mapAddress = a; closePinMap(); $('#dispatch').innerHTML = ''; renderDispatch(); } }
  else if ('mapsearch' in d) searchPin();
  else if ('mapclose' in d) { mapAddress = ''; renderDispatch(); }
  else if ('map' in d) { const a = done?.customer.address ?? form.address.trim(); if (a) window.open(mapUrl(a), '_blank', 'noopener'); else flash('住所を入力してください'); }
  else if ('quote' in d) {
    const c = findPast(form);
    if (c) {
      form = { ...form, name: c.name ?? '', kana: c.kana ?? '', phone2: form.phone2 || c.phone2 || '', zip: c.zip, address: c.address };
      quoted = true; refresh();
    }
  }
  else if (d.demophone) { form = { ...form, phone: d.demophone }; quoted = false; forceNew = false; refresh(); }
  else if ('newform' in d) { forceNew = true; syncBody(); }
  else if ('confirm' in d) confirmReservation();
  else if ('new' in d) { editId = null; forceNew = false; stopDemo(); lines = []; finished = false; scriptPos = 0; form = blankForm(); weekStart = addDays(0); done = null; quoted = false; showOthers = false; render(); }
  else if ('calllog' in d) { callLogOpen = !callLogOpen; renderHint(); }
  else if (d.chg) startEdit(d.chg);
  else if (d.calarea) { cvArea = d.calarea; cvStaff = []; calSel = null; render(); } // エリアを変えたら、鑑定士の絞り込みは外す
  else if ('calpend' in d) { cvPendOnly = !cvPendOnly; render(); }
  else if (d.calsort) { cvSort = d.calsort === 'contact' ? 'contact' : 'visit'; render(); }
  else if ('calstaffpanel' in d) { cvStaffOpen = !cvStaffOpen; render(); }
  else if ('calstaffclear' in d) { cvStaff = []; render(); }
  else if (d.calstaff) { cvStaff = cvStaff.includes(d.calstaff) ? cvStaff.filter((id) => id !== d.calstaff) : [...cvStaff, d.calstaff]; calSel = null; render(); }
  else if (d.calblock) { calSel = calSel === d.calblock ? null : adoptCalBlock(d.calblock, d.caluser, d.caldate); callDraft = { result: 'reached', memo: '' }; render(); } // 週の表の訪問を押す: 右に詳細（日別には切り替えない）
  else if ('calblockclose' in d) { calSel = null; render(); }
  else if (d.calday) { cvDate = d.calday; cvMode = 'day'; calSel = null; render(); }
  else if ('calweek' in d) { cvMode = 'week'; cvWeekStart = shiftYmd(cvDate, 0); calSel = null; render(); }
  else if (d.calshift) { if (cvMode === 'week') cvWeekStart = shiftYmd(cvWeekStart, Number(d.calshift)); else cvDate = shiftYmd(cvDate, Number(d.calshift)); calSel = null; render(); }
  else if ('caltoday' in d) { cvDate = ymdOf(new Date()); cvWeekStart = cvDate; calSel = null; render(); }
  else if (d.callopen) { calSel = calSel === d.callopen ? null : d.callopen; callDraft = { result: 'reached', memo: '' }; render(); }
  else if (d.callresult) { callDraft = { ...callDraft, result: d.callresult }; render(); }
  else if (d.callsave) { // 前日確認の連絡の記録を足す（つながった・つながらなかった・お客様から告げられたこと）
    const r = loadReservations().find((x) => x.id === d.callsave);
    const res = r ? addConfirmCall(r, { ...callDraft, by: operator, at: new Date() }) : { ok: false, reason: '受付が見つかりません' };
    if (!res.ok) { flash(res.reason); return; }
    updateReservation(r.id, res.fields);
    callDraft = { result: 'reached', memo: '' };
    flash(`${r.customer.name} 様の前日確認を記録しました`);
  }
  else if (d.callclose) { // 何回かけてもつながらない: 不通のまま、前日確認を終える
    const r = loadReservations().find((x) => x.id === d.callclose);
    const res = r ? closeConfirm(r, { by: operator, at: new Date() }) : { ok: false, reason: '受付が見つかりません' };
    if (!res.ok) { flash(res.reason); return; }
    updateReservation(r.id, res.fields);
    flash(`${r.customer.name} 様の前日確認を、不通のまま終了しました`);
  }
  else if ('editcancel' in d) { editId = null; forceNew = false; form = blankForm(); weekStart = addDays(0); render(); }
  else if ('saveedit' in d) saveEdit();
  else if (d.cancelres) { cancelId = d.cancelres; cancelReason = CANCEL_REASONS[0]; render(); }
  else if ('cancelclose' in d) { cancelId = null; render(); }
  else if ('cancelgo' in d) {
    const r = loadReservations().find((x) => x.id === cancelId);
    if (r) cancelReservation(r.id, cancelReason, tab === 'dispatch' ? '配車係' : operator);
    cancelId = null;
    if (editId === (r?.id ?? null)) { editId = null; done = null; form = blankForm(); }
    if (r) flash(`${r.customer.name} 様の受付を取り消しました`); else render();
  }
  else if ('custevalSave' in d) { // 配車係が、お客様の評価を登録する（訪問ごとの評価とは別）
    const box = document.querySelector('[data-custeval]');
    const val = (k) => box?.querySelector(`[data-ce="${k}"]`)?.value ?? '';
    if (box) {
      saveCustomerEval(box.dataset.custeval, {
        rank: val('rank'), trouble: { level: val('level'), tags: val('tags').split(/[、,，\n]+/).map((x) => x.trim()).filter(Boolean), memo: '' }, memo: val('memo').trim(),
      }, { by: '配車係', source: 'manual' });
      flash('お客様の評価を登録しました');
    }
  }
  else if (d.custinfo) { custInfoRid = d.custinfo; render(); }
  else if ('custclose' in d) { custInfoRid = null; render(); }
  else if (d.routemap) { routeMapId = d.routemap; render(); }
  else if ('routeclose' in d) { routeMapId = null; render(); }
  else if (d.staffinfo) { staffInfoId = d.staffinfo; render(); }
  else if ('staffclose' in d) { staffInfoId = null; render(); }
  else if (d.barea) { boardArea = d.barea; render(); }
  else if (d.bsel) { selectBlock(d.bsel, t); render(); }
  else if (d.ack) { acknowledgeReservation(d.ack); render(); }
  else if (d.showday) { dispDate = d.showday; render(); }
  else if (d.ddate) { dispDate = d.ddate; render(); }
  else if (d.dshift) { const [y, m, dd] = dispDate.split('-').map(Number); dispDate = ymdOf(new Date(y, m - 1, dd + Number(d.dshift))); render(); } // 配車確定の日を、1日ずつ前後に動かす（選んだ日から。5つの日付ボタンの外でも動かせる）
  else if (d.fix) { updateReservation(d.fix, { status: 'confirmed', needsReview: false, holdNote: null, confirmedAt: new Date().toLocaleString('ja-JP', { dateStyle: 'short', timeStyle: 'short' }), confirmedBy: '配車係' }); render(); }
  else if (d.unfix) { // 配車係が、お客様に連絡して回答次第で決めたいときに、意図的に仮確定へ戻す
    const note = prompt('仮確定に戻します。理由のメモ（例：お客様に連絡して、回答待ち）', 'お客様に連絡して、回答待ち');
    if (note !== null) { holdReservation(d.unfix, note.trim()); render(); }
  }
  else if ('fixall' in d) {
    const targets = loadReservations().filter((r) => r.date === dispDate && isTentative(r));
    if (targets.length && confirm(`${dateLabel(dispDate)}の仮確定 ${targets.length}件を、すべて確定します。確定した訪問は、鑑定士のタブレットの予定に出ます。`)) {
      const at = new Date().toLocaleString('ja-JP', { dateStyle: 'short', timeStyle: 'short' });
      targets.forEach((r) => updateReservation(r.id, { status: 'confirmed', needsReview: false, holdNote: null, confirmedAt: at, confirmedBy: '配車係' }));
      render();
    }
  }
  else if ('reset' in d) { if (confirm(RESET_CONFIRM)) { clearTransactions(); try { localStorage.removeItem(SAMPLE_KEY); } catch { /* 消せなくても動作は継続 */ } seedSamples(); stopDemo(); lines = []; finished = false; scriptPos = 0; form = blankForm(); weekStart = addDays(0); done = null; render(); } }
});

// カレンダーの帯を選ぶ。鑑定士の元からの予定（予約の記録がないもの）は、選んだ時点で予約として取り込み、ほかの予約と同じように、詳細・変更・取消ができるようにする
function selectBlock(idOrGid, el) {
  if (loadReservations().some((r) => r.id === idOrGid)) { boardSel = boardSel === idOrGid ? null : idOrGid; return; }
  const userId = el.closest('[data-bcol]')?.dataset.bcol;
  const block = userId ? busyBlocks(userId, dispDate, loadReservations()).find((b) => b.gid === idOrGid) : null;
  if (!block) return;
  const rec = reservationFromBlock(block, { userId, date: dispDate, seq: loadMovedIds().length + 1 });
  addReservation(rec);
  addMovedId(block.gid);
  syncHidden();
  boardSel = rec.id;
}

// 訪問カレンダーで、鑑定士の元からの予定（予約の記録がないもの）を押したとき、予約として取り込み、受付と同じく前日確認・変更・取消ができるようにする。取り込んだ予約の id を返す
function adoptCalBlock(idOrGid, userId, date) {
  if (loadReservations().some((r) => r.id === idOrGid)) return idOrGid;
  const block = userId && date ? busyBlocks(userId, date, loadReservations()).find((b) => b.gid === idOrGid) : null;
  if (!block) return null;
  const rec = reservationFromBlock(block, { userId, date, seq: loadMovedIds().length + 1 });
  addReservation(rec);
  addMovedId(block.gid);
  syncHidden();
  return rec.id;
}

// ---- 配車係のカレンダー: 予約の帯をドラッグして、別の鑑定士・時間に動かす（パズルのように調整する） ------------------------------------
let dragging = null; // { id, rec, mins, grab, all }
const colAt = (target) => target.closest?.('[data-bcol]');
// 置こうとしている位置（列の中の縦の位置 → 30分刻みの開始時刻）
function dropTarget(e, col) {
  const rect = col.getBoundingClientRect();
  const y = e.clientY - rect.top - dragging.grab;
  const start = 9 * 60 + Math.round(y / BOARD_ROW) * 30;
  return { userId: col.dataset.bcol, start: Math.min(Math.max(start, 9 * 60), 19 * 60 - dragging.mins), verdict: null };
}
function showGhost(col, t) {
  document.querySelectorAll('#drop-ghost').forEach((el) => el.remove());
  if (!col) return;
  const v = canPlace(dragging.rec, t.userId, t.start, dragging.all, new Date(), awayTrip);
  const g = document.createElement('div');
  g.id = 'drop-ghost';
  g.className = `pointer-events-none absolute inset-x-0 z-30 rounded border-2 text-center text-[10px] font-bold ${v.ok ? 'border-teal-600 bg-teal-400/30 text-teal-700' : 'border-rose-500 bg-rose-400/30 text-rose-700'}`;
  g.style.top = `${((t.start - 9 * 60) / 30) * BOARD_ROW}px`;
  g.style.height = `${(dragging.mins / 30) * BOARD_ROW - 1}px`;
  g.textContent = v.ok ? `${minToHHMM(t.start)}〜` : v.reason;
  col.appendChild(g);
}
document.addEventListener('dragstart', (e) => {
  const gray = e.target.closest?.('[data-gid]'); // 鑑定士の元からの予定
  if (gray) {
    const col = gray.closest('[data-bcol]');
    const gid = gray.dataset.gid;
    const block = busyBlocks(col.dataset.bcol, dispDate, loadReservations()).find((b) => b.gid === gid);
    if (!block) return;
    const rec = { id: `AD-${gid}`, gid, userId: col.dataset.bcol, date: dispDate, start: minToHHMM(block.start), end: minToHHMM(block.end) };
    dragging = { id: rec.id, rec, block, mins: block.end - block.start, grab: e.clientY - gray.getBoundingClientRect().top, all: loadReservations() };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', gid);
    return;
  }
  const el = e.target.closest?.('[data-rid]');
  if (!el) return;
  const all = loadReservations();
  const rec = all.find((r) => r.id === el.dataset.rid);
  if (!rec) return;
  dragging = { id: rec.id, rec, mins: Number(el.dataset.mins), grab: e.clientY - el.getBoundingClientRect().top, all };
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', rec.id);
});
document.addEventListener('dragover', (e) => {
  const col = dragging && colAt(e.target);
  if (!col) return;
  e.preventDefault();
  showGhost(col, dropTarget(e, col));
});
document.addEventListener('dragend', () => { dragging = null; showGhost(null); });
document.addEventListener('drop', (e) => {
  const col = dragging && colAt(e.target);
  if (!col) return;
  e.preventDefault();
  const t = dropTarget(e, col);
  const v = canPlace(dragging.rec, t.userId, t.start, dragging.all, new Date(), awayTrip);
  const { rec: before, block } = dragging;
  dragging = null;
  showGhost(null);
  if (!v.ok) { flash(`そこには置けません（${v.reason}）`); return; }
  if (t.userId === before.userId && minToHHMM(v.start) === before.start) return; // 動いていない
  const nameOf = (id) => USERS.find((u) => u.id === id)?.name ?? id;
  const fields = { userId: t.userId, start: minToHHMM(v.start), end: minToHHMM(v.end) };
  let rec = before;
  if (block) { // 鑑定士の元からの予定を、予約として取り込む。元の位置からは外す
    rec = reservationFromBlock(block, { userId: before.userId, date: before.date, seq: loadMovedIds().length + 1 });
    addReservation(rec);
    addMovedId(block.gid);
    syncHidden();
  }
  amendReservation(rec.id, fields, '配車係', diffRecords(rec, { ...rec, ...fields }, nameOf), { byDispatcher: true }); // 配車係の移動は、状態を変えない（確定済みは確定のまま）
  boardSel = rec.id;
  const who = rec.customer?.name ?? '予定';
  flash(`${who} 様を、${nameOf(t.userId)} ${fields.start}〜 に動かしました`);
});


document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.matches?.('[data-co-msg]')) { sendCooloffMessage(e.target.dataset.coMsg); return; } if (e.key === 'Escape' && coZoom) { coZoom = ''; renderCooloffParts(); return; } if (e.key === 'Escape' && (staffInfoId || custInfoRid)) { staffInfoId = null; custInfoRid = null; render(); } });

// 他のタブ（鑑定士アプリ・本社）での変更を反映する。入力中は入力欄の内容を壊さないよう、配車の候補だけを更新する
window.addEventListener('storage', (e) => {
  if ([RETURN_KEY, STOCK_KEY, WAREHOUSE_KEY].includes(e.key)) { if (tab === 'cooloff' && !document.activeElement?.matches?.('[data-co-msg]')) renderCooloffParts(); return; } // 倉庫の回答・返送を反映
  if (e.key === STORE_VISITS_KEY) { if (tab === 'store' && !document.activeElement?.matches?.('input,select')) render(); return; } // 店舗での来店・取消を反映
  if (e.key !== RESERVATION_KEY) return;
  if (tab === 'new') renderDispatch(); else if (!document.activeElement?.matches?.('[data-callmemo]')) render(); // 記録の入力中は、作り直さない
});

// 最初に開いたときと、データ初期化のあとに、サンプルの受付を入れる（配車確定の画面などを、すぐ見られるように）
const SAMPLE_KEY = 'rq-mock-cc-samples-v6'; // v6: 出張メンバーを、鑑定士アプリの見本の予定と食い違わない人に変えた（出張中は本来のエリアの訪問を受けない）。v5: すべての札が付く見本を追加。v4: 鑑定士指名・貴金属の見本を追加。v3: 一度確定して仮確定に戻った見本を追加。v2: 休みの時間に予定が入らないように作り直した（古いサンプルは入れ替える）
function seedSamples() {
  if (pref(SAMPLE_KEY, '')) return;
  setPref(SAMPLE_KEY, '1');
  removeReservations((r) => /^SMP-/.test(r.id)); // 古いサンプルを外してから、入れ直す
  sampleReservations().forEach(addReservation);
}

// 画面一覧（トップ /）から、その画面を直接開くためのリンク: ?tab=new|dispatch|cooloff|store ／ ?demo=1（音声入力デモ）／ ?area=osaka|hyogo|kanto|tokai|all ／ ?day=0〜4（配車確定の日。今日からの日数）
function applyDeepLink() {
  try {
    const q = new URLSearchParams(location.search);
    if (['calendar', 'dispatch', 'cooloff', 'store'].includes(q.get('tab'))) tab = q.get('tab');
    if (q.get('demo') === '1' && tab === 'new') demoOpen = true;
    if (['all', ...AREAS.map((a) => a.id)].includes(q.get('area'))) boardArea = q.get('area');
    const day = Number(q.get('day'));
    if (q.has('day') && Number.isInteger(day) && day >= 0 && day <= 30) dispDate = addDays(day);
  } catch { /* リンクの指定が読めなくても、通常どおり開く */ }
}

initTheme();
initHelp();
seedSamples();
seedWarehouseSample(); // クーリングオフで商品を探せるよう、倉庫のサンプル（まだなければ）を入れる
applyDeepLink();
render();
