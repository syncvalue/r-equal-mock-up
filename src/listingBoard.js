// 出品の記録（たたき。画面は「出品する」prepTab.js・「出品状況」listingTab.js）。1つの商品を、複数の出品先に同時に出品できる形（ヤフオクとラクマの両方に出す、など）を試す。
// 出品先は2種類: Web（ヤフオク・ラクマ・メルカリ。同時にいくつでも。ヤフオク・ラクマは、APIで出品する。メルカリは、倉庫担当が管理画面で出品して、ここに記録する）／
// 商品を渡す（アプレ・スターバイヤーズ。指定の形式の出品リストと商品を一緒に渡す。商品が倉庫を出るので、1か所だけ）。
// 先に売れた出品先が優先。ほかの出品先は「取り下げ待ち」になり、取り下げが間に合わず後から売れたら、その購入者にキャンセルの連絡をする。
// たたき（検討用）なので、既存の出品・売上の記録（warehouse.js の records）とは連動しない。保存も別（LISTING_KEY）。
// 状態（board）は { listings: 出品の記録, batches: 商品を渡した記録（出品リスト）, drafts: 出品の準備（listingPrep.js）, seq: 採番 }。操作はすべて新しい board を返す。
import { suggestPrice } from './warehouse.js';
import { warehouseIdOf } from './warehouseMaster.js';
import { dateKey } from './workday.js';
import { mondayOf, addDays } from './salesCycle.js';
import { loadSites } from './listingSites.js';

export const LISTING_KEY = 'rq-mock-listings';

// 出品先は、マスタ（src/listingSites.js。マスタ管理の「出品先」。2026-12-02）。無効にした出品先も、過去の記録の表示のために含める
export let SITES = loadSites();
export const reloadSites = () => { SITES = loadSites(); }; // マスタが変わったら読み直す（画面の描画のたび）
export const activeSites = () => SITES.filter((s) => s.active !== false);
export const siteOf = (key) => SITES.find((s) => s.key === key);
const isSheet = (key) => siteOf(key)?.how === 'sheet';
// 出品のやり方。api: APIで出品した／manual: 管理画面で出品して記録した／sheet: 出品リストと商品を渡した
export const viaOf = (key) => (siteOf(key)?.api ? 'api' : isSheet(key) ? 'sheet' : 'manual');
export const VIA_LABEL = { api: 'API', manual: '手で記録', sheet: '出荷した' };

// 出品APIの代わり（モック）。出品番号を返す。APIで出品するのはヤフオクだけ（オークションID。英字1文字＋10桁。形式は仮）。ラクマ・メルカリは手で連携するので、出品番号は持たない
export function mockApiListingNo(site, seq, at) {
  const h = (seq * 2654435761 + Math.floor(at / 1000)) % 8999999999;
  if (siteOf(site)?.api) return `${'xwbtk'[seq % 5]}${String(1000000000 + h).slice(0, 10)}`; // APIで出品する出品先（マスタ）
  return undefined;
}

// 出品の記録の状態。active: 出品中（商品を渡す出品先では、渡して出品中）／sold: 売れた／withdraw: 取り下げ待ち（ほかで売れた）／withdrawn: 取り下げ済み／
// cancel: キャンセル連絡待ち（ほかで先に売れていた）／cancelled: キャンセル済み
export const LISTING_STATUS = { toRegister: '登録待ち（管理画面）', registered: '登録済み（非公開）', active: '出品中', sold: '売れた', withdraw: '取り下げ待ち', withdrawn: '取り下げ済み', cancel: 'キャンセル連絡待ち', cancelled: 'キャンセル済み', unsold: '落札なし' };
// unsold: ヤフオクのオークションが終わり、落札されなかった（APIで取得）／業者（アプレ・スターバイヤーズ）で売れ残り、倉庫に戻った。どちらも再出品できる（2026-12-02）

// 商品ごとの状態（一覧の絞り込み）
export const ITEM_STATES = {
  todo: '要対応', scheduled: '登録済み（非公開）', multi: '2か所以上に出品中', listed: '出品中', handed: '業者へ出荷済み', sold: '売れた', none: '未出品', cooling: '保管中（クーリングオフ）',
};
const RANK = { todo: 0, multi: 1, listed: 2, handed: 3, scheduled: 4, sold: 5, none: 6, cooling: 7 };

export const REASONS = {
  empty: 'シールNo.を読み取ってください', unknown: '見つからない商品です', inCart: 'すでに、かごに入っています', cooling: 'クーリングオフの保管中です（買取から10日間は出品できません）',
  notStock: '在庫ではありません（入庫前・移動中・返品対応中など）', registered: 'すでに出品先に登録済み（非公開）です', sold: 'すでに売れた商品です', handed: '業者（アプレ・スターバイヤーズ）へ出荷した商品です',
  listedOnWeb: 'Webで出品中です。業者へ出荷する前に、Webの出品を取り下げてください', noSite: '出品先を選んでください', mixSheet: 'アプレ・スターバイヤーズは商品を出荷するため、1か所だけ選べます（ほかと一緒には選べません）', noItems: '商品を、かごに入れてください',
  authOpen: '真贋を査定部に相談中です（査定部の判断が出るまで、出品できません）', fake: '査定部が偽物と判断した商品です（出品できません）',
};

export const emptyBoard = () => ({ listings: [], batches: [], drafts: [], seq: 0 });
export const loadBoard = () => {
  try {
    const v = JSON.parse(localStorage.getItem(LISTING_KEY));
    if (!v || !Array.isArray(v.listings)) return null;
    const listings = v.listings.map((l) => (l.site === 'rakuten' ? { ...l, site: 'rakuma' } : l)); // 楽天は、ラクマに変えた（2026-12-02）。以前の保存を読み替える
    return { ...v, listings, drafts: Array.isArray(v.drafts) ? v.drafts : [] };
  } catch {
    return null;
  }
};
export const saveBoard = (b) => {
  try {
    localStorage.setItem(LISTING_KEY, JSON.stringify(b));
    return true;
  } catch {
    return false;
  }
};

export const listingsOf = (board, code) => board.listings.filter((l) => l.code === code);
// 何回目の出品か（出品先ごと。2026-12-02）。同じ商品・同じ出品先の出品を、出品した順に数える（取り下げ・落札なしも数える）
const seqNo = (l) => Number(String(l.id).replace(/\D/g, '')) || 0;
export const roundOf = (board, l) => board.listings.filter((x) => x.code === l.code && x.site === l.site && (x.listedAt < l.listedAt || (x.listedAt === l.listedAt && seqNo(x) <= seqNo(l)))).length;
// 商品ごとの、出品先ごとの出品回数
export const roundsByCode = (board, code) => listingsOf(board, code).reduce((m, l) => ({ ...m, [l.site]: (m[l.site] ?? 0) + 1 }), {});
const open = (ls) => ls.filter((l) => l.status === 'active');

// 出品先の組み合わせの問題（なければ null）
export function sitesProblem(sites) {
  if (!sites.length || sites.some((s) => !siteOf(s))) return 'noSite';
  if (sites.some(isSheet) && sites.length > 1) return 'mixSheet';
  return null;
}
// 出品先のボタンを押したとき。商品を渡す出品先は1か所だけなので、選ぶと、ほかは外れる
export function toggleSite(sites, key) {
  if (sites.includes(key)) return sites.filter((s) => s !== key);
  if (isSheet(key)) return [key];
  return [...sites.filter((s) => !isSheet(s)), key];
}

// 商品ごとの状態
// 公開前（次の月曜の公開に向けて登録済み）の出品か。today は 'YYYY-MM-DD'
// 登録済み（非公開）: 出品先に非公開で登録した（2026-12-02）。オークションの開始は、出品先の管理画面で行い、そのあと「出品済みにする」で出品中になる。
// （以前の記録の、公開日が先の出品中も、公開前として扱う）
// 公開前: toRegister（APIのない出品先。管理画面への手での登録待ち）→ registered（登録済み・非公開）。2026-12-02
export const PRE_STATUSES = ['toRegister', 'registered'];
export const isScheduled = (l, today) => PRE_STATUSES.includes(l.status) || (l.status === 'active' && Boolean(l.startsOn) && l.startsOn > today);
// 公開した日時（予約なら公開日の0時、そうでなければ出品を記録した日時）
const startMs = (l) => (l.startsOn ? new Date(`${l.startsOn}T00:00:00`).getTime() : l.listedAt);

export function itemState(ls, row = null, today = dateKey(new Date())) {
  const pick = (key) => ({ key, label: ITEM_STATES[key] });
  if (ls.some((l) => ['withdraw', 'cancel'].includes(l.status))) return pick('todo');
  if (ls.some((l) => l.status === 'sold')) return pick('sold');
  if (ls.some((l) => PRE_STATUSES.includes(l.status)) && open(ls).every((l) => isScheduled(l, today))) return pick('scheduled');
  const o = open(ls).filter((l) => !isScheduled(l, today));
  if (o.some((l) => isSheet(l.site))) return pick('handed');
  if (o.length >= 2) return pick('multi');
  if (o.length === 1) return pick('listed');
  return pick(row?.cooling ? 'cooling' : 'none');
}

// 出品できない理由（できるなら null）
export function listReason(row, ls) {
  if (ls.some((l) => PRE_STATUSES.includes(l.status))) return 'registered';
  if (!row) return 'unknown';
  if (row.unit?.auth?.status === 'open') return 'authOpen'; // 真贋を査定部に相談中（2026-12-03。src/authCheck.js）
  if (row.unit?.auth?.status === 'fake') return 'fake';
  if (ls.some((l) => ['sold', 'cancel', 'cancelled'].includes(l.status))) return 'sold';
  if (open(ls).some((l) => isSheet(l.site))) return 'handed';
  if (row.stage === 'stock' && row.cooling) return 'cooling';
  if (!row.canList) return 'notStock';
  return null;
}
export const norm = (raw) => String(raw ?? '').trim().toUpperCase();
export const rowByCode = (rows, code) => rows.find((r) => r.unit.code.toUpperCase() === code);
export const priceOf = (unit, ls) => open(ls)[0]?.price ?? suggestPrice(unit);

// QR（手入力も）で読み取った商品を、かご（まとめて出品する商品）に入れる。cart は [{ code, price }]
export function addToCart(cart, rows, board, raw) {
  const code = norm(raw);
  if (!code) return { ok: false, cart, reason: 'empty' };
  const row = rowByCode(rows, code);
  if (!row) return { ok: false, cart, code, reason: 'unknown' };
  if (cart.some((c) => c.code === row.unit.code)) return { ok: false, cart, code, reason: 'inCart' };
  const ls = listingsOf(board, row.unit.code);
  const reason = listReason(row, ls);
  if (reason) return { ok: false, cart, code, reason };
  return { ok: true, cart: [...cart, { code: row.unit.code, price: priceOf(row.unit, ls) }], code: row.unit.code, unit: row.unit };
}
// 出品を待つ在庫: 出品できて、まだどこにも出していない商品
export const unlistedStock = (rows, board) => rows.filter((r) => !listReason(r, listingsOf(board, r.unit.code)) && !open(listingsOf(board, r.unit.code)).length);
// 出品の作業量（2026-12-02）: 今日出品できる在庫（一覧）と、クーリングオフが明けて、明日から出品できる数・明後日以降に出品できる数。
// 保管期間は、買取日を1日目として10日目まで（coolEnd）。出品できるのは、その翌日から
export function listingForecast(rows, board, today) {
  const waiting = rows.filter((r) => r.stage === 'stock' && r.cooling && !listingsOf(board, r.unit.code).some((l) => l.status === 'active'));
  return {
    today: unlistedStock(rows, board).sort((a, b) => a.unit.date.localeCompare(b.unit.date) || a.unit.code.localeCompare(b.unit.code)),
    tomorrow: waiting.filter((r) => r.coolEnd === today).length,
    later: waiting.filter((r) => r.coolEnd > today).length,
  };
}
// モックのカメラが次に読み取る商品: 出品を待つ在庫のうち、かごに入っていないもの
export const nextScannable = (cart, rows, board) => unlistedStock(rows, board).find((r) => !cart.some((c) => c.code === r.unit.code))?.unit.code ?? '';

// まとめて出品する。codes の各商品を、sites の各出品先に出す（その出品先で出品中なら、重ねない）。prices は { 商品No.: 価格 }（なければ目安）。
// 出せない商品は rejected に理由つきで返す。商品を渡す出品先なら、渡した記録（batch）を作る（出品リストのCSVのもと）
export function listBatch(board, rows, { codes, sites, prices = {}, at = Date.now(), by = '' }) {
  const problem = sitesProblem(sites);
  if (problem) return { ok: false, board, reason: problem, added: 0, rejected: [] };
  if (!codes.length) return { ok: false, board, reason: 'noItems', added: 0, rejected: [] };
  const sheet = isSheet(sites[0]);
  const batchId = sheet ? `LB${board.seq + 1}` : null;
  let seq = board.seq + (sheet ? 1 : 0);
  const added = [];
  const rejected = [];
  const accepted = [];
  codes.forEach((raw) => {
    const code = norm(raw);
    const row = rowByCode(rows, code);
    const ls = row ? listingsOf(board, row.unit.code) : [];
    const reason = listReason(row, ls) ?? (sheet && open(ls).length ? 'listedOnWeb' : null);
    if (reason) { rejected.push({ code, reason }); return; }
    const price = prices[row.unit.code] > 0 ? prices[row.unit.code] : priceOf(row.unit, ls);
    sites.filter((s) => !open(ls).some((l) => l.site === s)).forEach((site) => {
      seq += 1;
      const listingNo = mockApiListingNo(site, seq, at);
      added.push({ id: `LS${seq}`, code: row.unit.code, site, price, listedAt: at, by, status: 'active', via: viaOf(site), ...(listingNo ? { listingNo } : {}), ...(batchId ? { batchId } : {}) });
    });
    accepted.push(row.unit.code);
  });
  const batch = sheet && accepted.length ? { id: batchId, site: sites[0], codes: accepted, at, by } : null;
  const next = { ...board, listings: [...board.listings, ...added], batches: batch ? [...board.batches, batch] : board.batches, seq };
  return { ok: added.length > 0, board: next, added: added.length, rejected, batch, reason: added.length ? null : rejected[0]?.reason ?? null };
}

const patchListing = (board, id, p) => ({ ...board, listings: board.listings.map((l) => (l.id === id ? { ...l, ...p } : l)) });

// 売れた（落札された）。先に売れた方が優先: ほかの出品中のものは「取り下げ待ち」。すでにほかで売れていたら、これは「キャンセル連絡待ち」（double: true）
// price: 落札額・売れた金額（分かれば）／buyer: 落札者（APIで分かれば）／via: api（落札状況をAPIで取得）・manual（手で記録）
export function markSold(board, id, { at = Date.now(), by = '', price = null, buyer = '', payment = '', bidders = null, via = 'manual' } = {}) {
  const l = board.listings.find((x) => x.id === id);
  if (!l || !['active', 'withdraw'].includes(l.status)) return { ok: false, board };
  const p = { soldAt: at, soldBy: by, soldVia: via, ...(price > 0 ? { soldPrice: price } : {}), ...(buyer ? { buyer } : {}), ...(payment ? { payment } : {}), ...(Number.isInteger(bidders) ? { bidders } : {}) };
  const others = listingsOf(board, l.code).filter((x) => x.id !== id);
  if (others.some((x) => x.status === 'sold')) return { ok: true, double: true, board: patchListing(board, id, { status: 'cancel', ...p }) };
  const listings = board.listings.map((x) => (x.id === id ? { ...x, status: 'sold', ...p } : x.code === l.code && ['active', ...PRE_STATUSES].includes(x.status) ? { ...x, status: 'withdraw' } : x));
  return { ok: true, double: false, board: { ...board, listings } };
}

// 出品済みにする（2026-12-02）: 登録済み（非公開）の出品を、出品先の管理画面でオークションを開始したあとに、出品中にする。
// 公開した日を startsOn に、その週の日曜を終了日（endsOn）にする。登録済みのものだけ変える。戻り値は { board, count }
export function markStarted(board, ids, { at = Date.now(), by = '' } = {}) {
  const on = dateKey(new Date(at));
  let count = 0;
  const listings = board.listings.map((x) => {
    if (!ids.includes(x.id) || x.status !== 'registered') return x;
    count += 1;
    return { ...x, status: 'active', startsOn: on, endsOn: addDays(mondayOf(on), 6), startedAt: at, startedBy: by };
  });
  return { board: { ...board, listings }, count };
}
// APIのない出品先（ラクマ・メルカリ）: 管理画面に手で非公開登録した → 登録済み（非公開）。登録待ちのものだけ変える
export function markManualRegistered(board, id, { at = Date.now(), by = '' } = {}) {
  const l = board.listings.find((x) => x.id === id);
  return l?.status === 'toRegister' ? { ...board, listings: board.listings.map((x) => (x.id === id ? { ...x, status: 'registered', manualAt: at, manualBy: by } : x)) } : board;
}
// 登録待ち・登録済み（非公開）の出品を、商品ごとに（公開予定日の早い順）
export function registeredList(board, codes = null) {
  const reg = board.listings.filter((l) => PRE_STATUSES.includes(l.status) && (!codes || codes.has(l.code)));
  return [...new Set(reg.map((l) => l.code))].map((code) => ({ code, listings: reg.filter((l) => l.code === code), plannedOn: reg.find((l) => l.code === code).plannedOn ?? '' }))
    .sort((a, b) => a.plannedOn.localeCompare(b.plannedOn) || a.code.localeCompare(b.code));
}

// 売れ残り・落札なし（出品中のものだけ）。未出品に戻り、再出品できる
// bidders・topBid: 入札者数・最高入札額（入札はあったが、最低落札価格に届かず不成立のとき）
export function markUnsold(board, id, { at = Date.now(), by = '', bidders = null, topBid = null } = {}) {
  const l = board.listings.find((x) => x.id === id);
  return l?.status === 'active' ? patchListing(board, id, { status: 'unsold', closedAt: at, closedBy: by, ...(Number.isInteger(bidders) ? { bidders } : {}), ...(topBid > 0 ? { topBid } : {}) }) : board;
}

// 片付ける: 出品中・取り下げ待ち → 取り下げ済み／キャンセル連絡待ち → キャンセル済み。それ以外は変えない
export function closeListing(board, id, { at = Date.now(), by = '' } = {}) {
  const l = board.listings.find((x) => x.id === id);
  const next = { toRegister: 'withdrawn', registered: 'withdrawn', active: 'withdrawn', withdraw: 'withdrawn', cancel: 'cancelled' }[l?.status];
  return next ? patchListing(board, id, { status: next, closedAt: at, closedBy: by }) : board;
}

// 要対応（取り下げ待ち・キャンセル連絡待ち）。キャンセル連絡を先に
export const todos = (board) => board.listings.filter((l) => ['withdraw', 'cancel'].includes(l.status))
  .sort((a, b) => Number(b.status === 'cancel') - Number(a.status === 'cancel') || a.listedAt - b.listedAt);

// 出品先ごとの、出品中の数
export const openBySite = (board) => Object.fromEntries(SITES.map((s) => [s.key, board.listings.filter((l) => l.site === s.key && l.status === 'active').length]));

// 一覧の行。出品できる在庫（保管中も含む）と、出品の記録がある商品。cells は 出品先 → その出品先の最新の記録
export function boardRows(rows, board, now = Date.now()) {
  return rows.filter((r) => r.stage === 'stock' || listingsOf(board, r.unit.code).length).map((row) => {
    const ls = listingsOf(board, row.unit.code);
    const cells = {};
    ls.forEach((l) => { if (!cells[l.site] || l.listedAt >= cells[l.site].listedAt) cells[l.site] = l; });
    const today = dateKey(new Date(now));
    const o = open(ls).filter((l) => !isScheduled(l, today)); // 公開前は、出品からの日数に数えない
    const since = o.length ? Math.min(...o.map(startMs)) : null;
    return { unit: row.unit, row, listings: ls, cells, state: itemState(ls, row, today), since, days: since ? Math.floor((now - since) / 86400000) : null };
  }).sort((a, b) => RANK[a.state.key] - RANK[b.state.key] || (a.since ?? Infinity) - (b.since ?? Infinity) || a.unit.code.localeCompare(b.unit.code));
}

const LISTED = ['multi', 'listed', 'handed'];
export function boardCounts(list) {
  const n = (f) => list.filter(f).length;
  return {
    all: list.length, none: n((r) => r.state.key === 'none'), listed: n((r) => LISTED.includes(r.state.key)), multi: n((r) => r.state.key === 'multi'), handed: n((r) => r.state.key === 'handed'),
    scheduled: n((r) => r.state.key === 'scheduled'), sold: n((r) => r.state.key === 'sold'), todo: n((r) => r.state.key === 'todo'), cooling: n((r) => r.state.key === 'cooling'),
  };
}
// 絞り込み。filter: all／none／listed（出品中すべて。公開待ちは含まない）／scheduled／multi／handed／sold／todo／cooling。site: その出品先に記録がある商品。q: 商品名・シールNo.・カテゴリ・出品番号
// by: その人が出品作業をした商品／days: 出品からの日数がこれ以上（長く売れていない商品）／category: カテゴリ
export function filterBoard(list, { filter = 'all', site = '', q = '', by = '', days = 0, category = '' } = {}) {
  const key = String(q).replace(/\s+/g, '').toLowerCase();
  return list.filter((r) => (filter === 'all' || (filter === 'listed' ? LISTED.includes(r.state.key) : r.state.key === filter))
    && (!site || r.cells[site])
    && (!by || r.listings.some((l) => l.by === by))
    && (!(days > 0) || (r.days != null && r.days >= days))
    && (!category || r.unit.category === category)
    && (!key || [r.unit.name, r.unit.code, r.unit.category, ...r.listings.map((l) => l.listingNo)].some((t) => String(t ?? '').replace(/\s+/g, '').toLowerCase().includes(key))));
}
// 絞り込みの選択肢: 出品作業をした人・カテゴリ（一覧に出てくるもの）
export const boardOptions = (list) => ({
  by: [...new Set(list.flatMap((r) => r.listings.map((l) => l.by)).filter(Boolean))].sort(),
  category: [...new Set(list.map((r) => r.unit.category).filter(Boolean))].sort(),
});

// 出品作業の記録: 誰が・いつ・どの出品先に・何点出品したか（同じ時刻・同じ人の出品を1回の作業にまとめる）。新しい順
export function workLog(board) {
  const map = new Map();
  board.listings.forEach((l) => {
    const k = `${l.listedAt}|${l.by}`;
    const w = map.get(k) ?? { at: l.listedAt, by: l.by, sites: [], codes: new Set() };
    if (!w.sites.includes(l.site)) w.sites.push(l.site);
    w.codes.add(l.code);
    map.set(k, w);
  });
  return [...map.values()].map(({ codes, ...w }) => ({ ...w, sites: SITES.map((s) => s.key).filter((k) => w.sites.includes(k)), count: codes.size, codes: [...codes] }))
    .sort((a, b) => b.at - a.at);
}

// ---- 出品リスト（アプレ・スターバイヤーズ）---------------------------------------------------
// それぞれが指定する形式のCSV。列は仮（実物のフォーマットを入手したら差し替える）
const SHEET_COLUMNS = {
  apre: ['管理番号', 'ブランド', '商品名', 'カテゴリ', 'ランク', '最低落札価格', '備考'],
  starbuyers: ['No.', '管理番号', 'ジャンル', 'ブランド', '商品名', '状態', '希望価格', '備考'],
};
export function sheetCsv(batch, units, board) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = batch.codes.map((code, i) => {
    const u = units.find((x) => x.code === code) ?? { code, name: '', category: '', rank: '' };
    const price = board.listings.find((l) => l.batchId === batch.id && l.code === code)?.price ?? '';
    const brand = String(u.name).split(/\s+/)[0];
    return batch.site === 'apre' ? [code, brand, u.name, u.category, u.rank, price, ''] : [i + 1, code, u.category, brand, u.name, u.rank, price, ''];
  });
  return `﻿${[SHEET_COLUMNS[batch.site] ?? SHEET_COLUMNS.starbuyers, ...rows].map((r) => r.map(q).join(',')).join('\r\n')}\r\n`;
}
export const sheetFileName = (batch) => `出品リスト_${siteOf(batch.site)?.label ?? batch.site}_${new Date(batch.at).toISOString().slice(0, 10)}.csv`;

// ---- 見本 ---------------------------------------------------------------------------
// 既存の記録（出品中・委託中・売却済み）から、たたき用の出品の記録を作る。どの倉庫にも、複数出品・取り下げ待ち・キャンセル連絡待ちの例が出るようにする
const FROM_CHANNEL = { mercari: 'mercari', yahoo: 'yahoo', rakuma: 'rakuma' };
const HOUR = 3600000;
export function demoBoard(rows, master, now = Date.now()) {
  const listings = [];
  const batches = [];
  let seq = 0;
  const push = (l) => {
    seq += 1;
    const staff = master.staff?.filter((s) => s.warehouseId === warehouseIdOf(rows.find((r) => r.unit.code === l.code).unit, master)) ?? [];
    const by = staff.length ? staff[seq % staff.length].name : '小川 直樹'; // 出品した倉庫担当（その倉庫の人から）
    const listingNo = mockApiListingNo(l.site, seq, l.listedAt);
    listings.push({ id: `LS${seq}`, by, via: viaOf(l.site), ...(listingNo ? { listingNo } : {}), ...l });
    return l;
  };
  const soldIdx = {};
  const handIdx = {};
  [...rows].sort((a, b) => a.unit.code.localeCompare(b.unit.code)).forEach((r) => {
    const { unit, rec } = r;
    if (!rec) return;
    const wh = warehouseIdOf(unit, master);
    const base = { code: unit.code, price: rec.listPrice, listedAt: rec.listedAt };
    if (r.stage === 'listed') {
      const site = FROM_CHANNEL[rec.channel];
      if (!site) return;
      // ヤフオクとラクマの両方に出している。ヤフオクは、出品した週の月曜に公開・日曜に終了（終わったオークションの落札状況を、APIで取得して試せる）
      const week = () => ({ startsOn: mondayOf(dateKey(new Date(rec.listedAt))), endsOn: addDays(mondayOf(dateKey(new Date(rec.listedAt))), 6) }); // どの出品先もオークション
      push({ ...base, site, status: 'active', ...week(site) });
      const other = site === 'yahoo' ? 'rakuma' : 'yahoo';
      push({ ...base, site: other, status: 'active', listedAt: rec.listedAt + HOUR, ...week(other) });
    } else if (r.stage === 'consigned') {
      const site = (handIdx[wh] = (handIdx[wh] ?? 0) + 1) % 2 ? 'apre' : 'starbuyers';
      let batch = batches.find((b) => b.site === site && b.wh === wh);
      if (!batch) { seq += 1; batch = { id: `LB${seq}`, site, codes: [], at: rec.listedAt, by: '小川 直樹', wh }; batches.push(batch); }
      batch.codes.push(unit.code);
      push({ ...base, site, status: 'active', batchId: batch.id });
    } else if (r.stage === 'sold') {
      const site = FROM_CHANNEL[rec.channel];
      if (!site) return;
      const i = (soldIdx[wh] = (soldIdx[wh] ?? -1) + 1);
      push({ ...base, site, status: 'sold', soldAt: rec.soldAt, soldPrice: rec.soldPrice });
      const other = { ...base, site: site === 'yahoo' ? 'rakuma' : 'yahoo' };
      if (i === 0) push({ ...other, status: 'withdraw' }); // ほかで売れたので、取り下げ待ち
      if (i === 1) push({ ...other, status: 'cancel', soldAt: Math.min(now, rec.soldAt + 2 * HOUR) }); // 取り下げが間に合わず、後から落札された
      if (i === 2) push({ ...other, status: 'withdrawn', closedAt: Math.min(now, rec.soldAt + HOUR) });
    }
  });
  // 出品中の見本を増やす（2026-12-02）: まだ出品していない在庫を、倉庫ごとに3点に2点、出品中にする（1点は、出品する画面で試せるよう残す）。
  // 先週の月曜に公開・日曜に終了したオークション（落札状況を取得して試せる）と、今週公開中のものを、交互に
  const today = dateKey(new Date(now));
  const thisMon = mondayOf(today);
  const stockIdx = {};
  [...rows].filter((r) => r.stage === 'stock' && r.canList && !listings.some((l) => l.code === r.unit.code)).sort((a, b) => a.unit.code.localeCompare(b.unit.code)).forEach((r) => {
    const wh = warehouseIdOf(r.unit, master);
    const i = (stockIdx[wh] = (stockIdx[wh] ?? -1) + 1);
    if (i % 3 === 2) return;
    const mon = i % 3 === 0 ? addDays(thisMon, -7) : thisMon;
    const at = new Date(`${addDays(mon, -3)}T15:00:00`).getTime(); // 公開の前の週に登録した
    const base = { code: r.unit.code, price: Math.max(1000, Math.round((suggestPrice(r.unit) * 0.6) / 1000) * 1000), minPrice: suggestPrice(r.unit), listedAt: at, startsOn: mon, endsOn: addDays(mon, 6), status: 'active' }; // 開始価格は低めに、最低落札価格は目安
    if (i % 4 === 1) push({ ...base, site: 'yahoo', listedAt: at - 14 * 86400000, startsOn: addDays(mon, -14), endsOn: addDays(mon, -8), status: 'unsold', bidders: 0, closedAt: at - 8 * 86400000 }); // 前に出して、落札なし（今回が2回目）
    push({ ...base, site: 'yahoo' });
    if (i % 2 === 0) push({ ...base, site: i % 4 === 0 ? 'rakuma' : 'mercari', listedAt: at + HOUR });
  });
  return { listings, batches: batches.map(({ wh, ...b }) => b), drafts: [], seq };
}
