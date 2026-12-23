// 持ち帰り査定（査定保留）。現場の鑑定士も、リモートの査定部も、実物を見ないと正確な金額が出せない商品を、
// その場では保留にして、お客様からお預かりして持ち帰る。査定部が実物を見て金額を確定し、鑑定士がお客様に伝えて、
// 「成約（あらためて契約・お支払い）」か「不成約（商品をお返しする）」かを記録する。
// 状態: 査定待ち（預かった）→ 査定済み（査定部が金額を確定）→ 成約／不成約（お客様の回答）
import { suggestedPrice } from './purchaseRate.js';

export const HOLD_KEY = 'rq-mock-holds';
export const HOLD_OUTCOME_KEY = 'hold'; // 訪問の結果（持ち帰り査定だけで終えた訪問）
export const HOLD_OUTCOME = { key: HOLD_OUTCOME_KEY, icon: '', label: '持ち帰り査定', hint: '実物を見ないと査定できないため、お預かりして持ち帰った' };
export const HOLD_STATUSES = ['査定待ち', '査定済み', '成約', '不成約'];

export const loadHolds = () => {
  try {
    const list = JSON.parse(localStorage.getItem(HOLD_KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};
export const saveHolds = (list) => {
  try {
    localStorage.setItem(HOLD_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
};
export const upsertHold = (list, h) => (list.some((x) => x.id === h.id) ? list.map((x) => (x.id === h.id ? h : x)) : [h, ...list]);

const pickItem = (i) => ({
  id: i.id, name: i.name, category: i.category ?? '', rank: i.rank, qty: i.qty ?? 1, photos: i.photos ?? [],
  accessories: i.accessories ?? [], remarks: i.remarks ?? [], remarkNote: i.remarkNote ?? '',
  fieldPrice: i.price ?? 0, // 鑑定士が現場で入れていた金額（目安）
  expectedPrice: 0, price: 0, sell: true,
});

// 訪問の終了時に、持ち帰り査定の商品を1件の記録にする（訪問ごとに1件。商品がなければ null）
export function makeHold({ visitId, userId, staff, customer, items, at }) {
  if (!items.length) return null;
  return {
    id: `HD-${visitId}`, visitId, userId, staff, at, status: '査定待ち',
    customer: { name: customer.name, phone: customer.phone ?? '', address: customer.address ?? '' },
    items: items.map(pickItem), appraisal: null, result: null,
  };
}

// 査定部: 商品ごとの想定販売価格・買取金額（数量分の合計）。買取金額は、入れなければ3掛け
export const setHoldItem = (h, itemId, patch) => ({ ...h, items: h.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) });
export const holdItemPrice = (i) => (i.price > 0 ? i.price : suggestedPrice(i.expectedPrice));
export const appraisalReady = (h) => h.status === '査定待ち' && h.items.every((i) => i.expectedPrice > 0 && Number.isInteger(i.expectedPrice) && holdItemPrice(i) > 0);
export function appraiseHold(h, { by, at, note = '' }) {
  if (!appraisalReady(h)) return h;
  return { ...h, status: '査定済み', items: h.items.map((i) => ({ ...i, price: holdItemPrice(i) })), appraisal: { by, at, note: note.trim() } };
}

// 鑑定士: お客様の回答。売る商品が1点でもあれば成約、なければ不成約（理由が必須）
export const holdSoldTotal = (h) => h.items.filter((i) => i.sell).reduce((n, i) => n + (i.price || 0), 0);
export const decisionReady = (h, reason) => h.status === '査定済み' && (h.items.some((i) => i.sell) || Boolean(reason));
export function decideHold(h, { by, at, reason = '', memo = '' }) {
  if (!decisionReady(h, reason)) return h;
  const won = h.items.some((i) => i.sell);
  return { ...h, status: won ? '成約' : '不成約', result: { by, at, total: won ? holdSoldTotal(h) : 0, reason: won ? '' : reason, memo: memo.trim() } };
}

export const holdsOf = (list, userId) => list.filter((h) => h.userId === userId).sort((a, b) => b.at - a.at);
// 鑑定士の対応待ち（査定済みで、お客様の回答をまだ記録していない）
export const awaitingDecision = (list, userId) => holdsOf(list, userId).filter((h) => h.status === '査定済み');
