// 買取アプリ ⇄ GMOサイン(ダミー) 間の受け渡し。別タブでも共有できるよう localStorage を使う。
import { RESERVATION_KEY, MOVED_KEY } from './reservations.js';
import { DECLINED_KEY } from './declined.js';

const KEY = 'rq-mock-contracts';

export const loadContracts = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? [];
  } catch {
    return [];
  }
};

const save = (list) => localStorage.setItem(KEY, JSON.stringify(list));

export const upsertContract = (record) => {
  const list = loadContracts();
  save(list.some((c) => c.id === record.id) ? list.map((c) => (c.id === record.id ? record : c)) : [record, ...list]);
};

export const newContractId = () => {
  const now = new Date();
  return `GS${now.toISOString().slice(0, 10).replaceAll('-', '')}-${String(now.getTime()).slice(-5)}`;
};

export const GMO_URL = '/gmosign/index.html';

// 本社査定依頼（鑑定士 → 査定部 → 回答）
const AP_KEY = 'rq-mock-appraisals';
export const AP_STORAGE_KEY = AP_KEY;

export const loadAppraisals = () => {
  try {
    return JSON.parse(localStorage.getItem(AP_KEY)) ?? [];
  } catch {
    return [];
  }
};

export const upsertAppraisal = (record) => {
  const list = loadAppraisals();
  const next = list.some((a) => a.id === record.id) ? list.map((a) => (a.id === record.id ? record : a)) : [record, ...list];
  localStorage.setItem(AP_KEY, JSON.stringify(next));
};

export const newAppraisalId = () => `AP-${Date.now().toString(36).toUpperCase()}`;

export const HQ_URL = '/honsha/index.html';

// 訪問ごとの進行状況（査定部のリアルタイム画面用）。訪問ID → スナップショット
export const LIVE_KEY = 'rq-mock-live';

export const loadLive = () => {
  try {
    return JSON.parse(localStorage.getItem(LIVE_KEY)) ?? {};
  } catch {
    return {};
  }
};

export const publishLive = (snapshot) => {
  try {
    localStorage.setItem(LIVE_KEY, JSON.stringify({ ...loadLive(), [snapshot.visitId]: snapshot }));
  } catch {
    // 容量超過などは無視（モック）
  }
};

export const clearEndedLive = () => {
  const next = Object.fromEntries(Object.entries(loadLive()).filter(([, v]) => !v.endedAt));
  localStorage.setItem(LIVE_KEY, JSON.stringify(next));
};

// 査定部 → 鑑定士へのコメント（査定額への意見など）。鑑定士側で確認チェックができる
export const COMMENT_KEY = 'rq-mock-comments';

export const loadComments = () => {
  try {
    return JSON.parse(localStorage.getItem(COMMENT_KEY)) ?? [];
  } catch {
    return [];
  }
};

export const upsertComment = (record) => {
  const list = loadComments();
  const next = list.some((c) => c.id === record.id) ? list.map((c) => (c.id === record.id ? record : c)) : [record, ...list];
  localStorage.setItem(COMMENT_KEY, JSON.stringify(next));
};

// 査定部が入れた想定販売価格（商品ごとの最新）。鑑定士の反映を待たずに、鑑定士のタブレットに出る（買取金額案＝3掛け）
export const EXPECTED_KEY = 'rq-mock-expected-prices';
export const loadExpectedPrices = () => {
  try {
    const list = JSON.parse(localStorage.getItem(EXPECTED_KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};
export const setExpectedPrice = ({ visitId, itemId, expectedPrice, by, at }) => {
  const rest = loadExpectedPrices().filter((x) => !(x.visitId === visitId && x.itemId === itemId));
  localStorage.setItem(EXPECTED_KEY, JSON.stringify([{ visitId, itemId, expectedPrice, by, at }, ...rest]));
};

// 商品ごとのやり取りで、鑑定士が送った発言の from（それ以外は査定部の発言）
export const SALES_FROM = '鑑定士';

export const newCommentId = () => `CM-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

export const COMMENT_TAGS = ['安すぎる', '高すぎる', '要再確認', 'その他'];

// 始業・終業の記録（鑑定士×日付）と、本社からの入金
export const WORKDAY_KEY = 'rq-mock-workdays';
export const DEPOSIT_KEY = 'rq-mock-deposits';
// 経理部から、お客様への入金（銀行振込）の記録
export const CUSTOMER_PAY_KEY = 'rq-mock-customer-payments';
// 経理部: 入出金の帳簿、固定費の登録、経費精算（一次チェック）の結果
export const LEDGER_KEY = 'rq-mock-ledger';
export const FIXED_KEY = 'rq-mock-fixed-costs';
export const DAILY_CHECK_KEY = 'rq-mock-daily-checks';
export const ADVANCE_REQ_KEY = 'rq-mock-advance-requests'; // 鑑定士から経理部への、補充金の依頼
export const CHAT_KEY = 'rq-mock-expense-chats'; // 経費精算: 経理部と鑑定士のやり取り（チャット）
export const ITEM_CHECK_KEY = 'rq-mock-item-checks'; // 経費精算: 経費・お客様への支払・現金の1件ずつの確認

// ログイン（モック）の状態
export const SESSION_KEY = 'rq-mock-session';

// 買取商品の入庫（実物1点ごとの入庫状況）
export const STOCK_KEY = 'rq-mock-stock';
// 倉庫・物流: 商品ごとの出品・売却の記録と、クーリングオフによる返品の記録
export const WAREHOUSE_KEY = 'rq-mock-warehouse';
export const RETURN_KEY = 'rq-mock-returns';
// 倉庫間の商品の移動（送付 → 輸送中 → 受取）
export const TRANSFER_KEY = 'rq-mock-transfers';

// 店舗: 来店の記録、買取の作業中の内容（途中で閉じても続けられる）、店舗スタッフのログイン状態
export const STORE_VISITS_KEY = 'rq-mock-store-visits';
export const STORE_DRAFT_KEY = 'rq-mock-store-drafts';
export const STORE_SESSION_KEY = 'rq-mock-store-session';
export const MARKETING_SESSION_KEY = 'rq-mock-marketing-session';
export const ACCOUNTING_SESSION_KEY = 'rq-mock-accounting-session'; // 経理部のログイン（2026-12-03）
// 店舗のお客様画面（デュアルモニタの2枚目）に、いま出している内容。店舗スタッフが「お客様画面へ反映」を押したときに書く
export const STORE_CUSTOMER_VIEW_KEY = 'rq-mock-store-customer-view';

export { RESERVATION_KEY };

// デモ用: マスタ以外のトランザクションデータ（契約・査定依頼・コメント・訪問状況）をすべて消す
export const clearTransactions = () => {
  [KEY, AP_KEY, COMMENT_KEY, EXPECTED_KEY, 'rq-mock-holds', LIVE_KEY, APPROVAL_KEY, EVAL_KEY, MSG_KEY, READ_KEY, WORKDAY_KEY, DEPOSIT_KEY, CUSTOMER_PAY_KEY, LEDGER_KEY, FIXED_KEY, DAILY_CHECK_KEY, ITEM_CHECK_KEY, CHAT_KEY, ADVANCE_REQ_KEY, STOCK_KEY, WAREHOUSE_KEY, RETURN_KEY, TRANSFER_KEY, RESERVATION_KEY, MOVED_KEY, DECLINED_KEY, STORE_VISITS_KEY, STORE_DRAFT_KEY, STORE_CUSTOMER_VIEW_KEY, 'rq-mock-listings'].forEach((k) => localStorage.removeItem(k)); // rq-mock-listings: 出品管理の記録（listingBoard.js）
  sessionStorage.removeItem('gmo-auth');
  sessionStorage.removeItem(SESSION_KEY); // ログイン状態も破棄する
  sessionStorage.removeItem('rq-mock-wh-session'); // 倉庫担当のログイン状態も
  sessionStorage.removeItem(MARKETING_SESSION_KEY);
  sessionStorage.removeItem(ACCOUNTING_SESSION_KEY);
  sessionStorage.removeItem(STORE_SESSION_KEY); // 店舗スタッフのログイン状態も
};

export const RESET_CONFIRM = '契約・査定依頼・コメント・訪問状況・始業終業・経費・持ち帰り・コールセンターの受付・店舗の来店のデータをすべて初期化します。よろしいですか？（商品マスタは消えません）';

// 買取承認（査定部が、商品が登録された時点から随時 承認／差戻し）。承認時点の金額・ランク・数量のスナップショットを持つ
export const APPROVAL_KEY = 'rq-mock-approvals';

export const loadApprovals = () => {
  try {
    return JSON.parse(localStorage.getItem(APPROVAL_KEY)) ?? [];
  } catch {
    return [];
  }
};

export const upsertApproval = (record) => {
  const list = loadApprovals();
  const next = list.some((a) => a.id === record.id) ? list.map((a) => (a.id === record.id ? record : a)) : [record, ...list];
  localStorage.setItem(APPROVAL_KEY, JSON.stringify(next));
};

export const newApprovalId = () => `AV-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

// 訪問・商品ごとの最新の承認レコード
export const latestApproval = (list, visitId, itemId) =>
  list.filter((a) => a.visitId === visitId && a.itemId === itemId).sort((a, b) => b.requestedAt - a.requestedAt)[0] ?? null;

// 承認時の内容と、現在の明細が一致しているか（変更されていたら承認は無効）
export const sameSnapshot = (rec, item) => Boolean(rec && item && rec.price === item.price && rec.rank === item.rank && rec.qty === item.qty);

// 承認の状態: none（未承認）／ok／ng（差戻し）／stale（承認・差戻し後に内容が変更された）
export const approvalState = (rec, item) => {
  if (!rec) return 'none';
  if (!sameSnapshot(rec, item)) return 'stale';
  return { 承認: 'ok', 差戻し: 'ng' }[rec.status] ?? 'none';
};

// 鑑定士が記録する、お客様の評価（次の営業活動に生かすための生情報）
export const EVAL_KEY = 'rq-mock-customer-evals';

export const loadEvals = () => {
  try {
    return JSON.parse(localStorage.getItem(EVAL_KEY)) ?? [];
  } catch {
    return [];
  }
};

export const upsertEval = (record) => {
  const list = loadEvals();
  localStorage.setItem(EVAL_KEY, JSON.stringify(list.some((e) => e.visitId === record.visitId) ? list.map((e) => (e.visitId === record.visitId ? record : e)) : [record, ...list]));
};

// 本社からのメッセージ（お知らせ）。本社画面から送信し、鑑定士のダッシュボードに表示する
export const MSG_KEY = 'rq-mock-messages';
const READ_KEY = 'rq-mock-messages-read';

export const loadMessages = () => {
  try {
    return JSON.parse(localStorage.getItem(MSG_KEY)) ?? [];
  } catch {
    return [];
  }
};
export const sendMessage = (m) => localStorage.setItem(MSG_KEY, JSON.stringify([m, ...loadMessages()]));

// 既読は、鑑定士ごとに保存する
export const loadReadIds = (userId) => {
  try {
    return (JSON.parse(localStorage.getItem(READ_KEY)) ?? {})[userId] ?? [];
  } catch {
    return [];
  }
};
export const markRead = (userId, ids) => {
  try {
    const all = JSON.parse(localStorage.getItem(READ_KEY)) ?? {};
    all[userId] = [...new Set([...(all[userId] ?? []), ...ids])];
    localStorage.setItem(READ_KEY, JSON.stringify(all));
  } catch {
    // 保存できなくても動作は継続（モック）
  }
};
