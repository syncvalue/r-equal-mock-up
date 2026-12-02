// 真贋の相談（2026-12-03）: 出品の作業中に「偽物では？」と気づいたら、倉庫担当が査定部に相談する。
// 査定部は、買取のときの査定依頼のやり取り（鑑定士 ⇄ 査定部）をさかのぼって見ながら、倉庫とやり取りし、最後に「本物（出品してよい）」か「偽物（出品しない）」を決める。
// 相談中・偽物の商品は、出品できない（listingBoard.js の listReason）。記録は、商品（STOCK_KEY の unit.auth）に持つ。
// unit.auth = { status: open／genuine／fake, messages: [{ from: wh（倉庫）／hq（査定部）, by, text, at }], openedAt, openedBy, decidedAt, decidedBy, note }
// 現行システムの販売状況のステータスでは、相談中 ≒「本社商品部に相談中」、偽物 ≒「基準外・フェイク【支店で処理】」にあたる（推測。docs/features/warehouse-listing/spec.md 5.6.2）

export const AUTH_STATUS = { open: '真贋を相談中', genuine: '本物（出品してよい）', fake: '偽物（出品しない）' };
export const AUTH_REASONS = { unknown: '見つからない商品です', empty: '気になった点を入力してください', already: 'すでに査定部に相談中です', notOpen: '相談中ではありません', noResult: '本物か偽物かを選んでください', noNote: '偽物と判断した理由を入力してください' };

export const authStatus = (unit) => unit?.auth?.status ?? 'none';
// 誰の番か: 相談中で、倉庫が最後に話した → 査定部（hq）。査定部が最後に話した → 倉庫（wh）。判断済みは、誰も持たない
export const authTurn = (unit) => {
  if (authStatus(unit) !== 'open') return null;
  const last = unit.auth.messages.at(-1);
  return last?.from === 'hq' ? 'wh' : 'hq';
};

const patch = (units, code, fn) => units.map((u) => (u.code === code ? fn(u) : u));
const fail = (units, reason) => ({ ok: false, units, reason });

// 倉庫担当が、査定部に相談する（判断済みのものも、もう一度相談できる。前のやり取りは残す）
export function requestAuth(units, code, { text, by = '', at = Date.now() }) {
  const u = units.find((x) => x.code === code);
  if (!u) return fail(units, 'unknown');
  if (!String(text ?? '').trim()) return fail(units, 'empty');
  if (authStatus(u) === 'open') return fail(units, 'already');
  const prev = u.auth?.messages ?? [];
  const reopen = prev.length ? [{ from: 'system', by, text: 'もう一度、相談しました', at }] : [];
  return { ok: true, units: patch(units, code, (x) => ({ ...x, auth: { status: 'open', messages: [...prev, ...reopen, { from: 'wh', by, text: text.trim(), at }], openedAt: at, openedBy: by } })) };
}

// やり取り（倉庫・査定部とも、相談中だけ）
export function replyAuth(units, code, { from, by = '', text, at = Date.now() }) {
  const u = units.find((x) => x.code === code);
  if (!u) return fail(units, 'unknown');
  if (authStatus(u) !== 'open') return fail(units, 'notOpen');
  if (!String(text ?? '').trim()) return fail(units, 'empty');
  return { ok: true, units: patch(units, code, (x) => ({ ...x, auth: { ...x.auth, messages: [...x.auth.messages, { from, by, text: text.trim(), at }] } })) };
}

// 査定部が、最終的に判断する。result: genuine（本物・出品してよい）／fake（偽物・出品しない。理由が必要）
export function decideAuth(units, code, { result, note = '', by = '', at = Date.now() }) {
  const u = units.find((x) => x.code === code);
  if (!u) return fail(units, 'unknown');
  if (authStatus(u) !== 'open') return fail(units, 'notOpen');
  if (!['genuine', 'fake'].includes(result)) return fail(units, 'noResult');
  if (result === 'fake' && !note.trim()) return fail(units, 'noNote');
  const msg = { from: 'system', by, text: `査定部が「${AUTH_STATUS[result]}」と判断しました${note.trim() ? `：${note.trim()}` : ''}`, at };
  return { ok: true, units: patch(units, code, (x) => ({ ...x, auth: { ...x.auth, status: result, decidedAt: at, decidedBy: by, note: note.trim(), messages: [...x.auth.messages, msg] } })) };
}

// 査定部の一覧。filter: open（相談中）／done（判断済み）／all。査定部の番を先に、相談の古い順
export function authQueue(units, filter = 'open') {
  const has = units.filter((u) => u.auth);
  const list = filter === 'open' ? has.filter((u) => u.auth.status === 'open') : filter === 'done' ? has.filter((u) => u.auth.status !== 'open') : has;
  return [...list].sort((a, b) => Number(authTurn(b) === 'hq') - Number(authTurn(a) === 'hq') || (filter === 'done' ? (b.auth.decidedAt ?? 0) - (a.auth.decidedAt ?? 0) : a.auth.openedAt - b.auth.openedAt));
}
export const hqTurnCount = (units) => units.filter((u) => authTurn(u) === 'hq').length;
export const whTurnCount = (units, codes = null) => units.filter((u) => authTurn(u) === 'wh' && (!codes || codes.has(u.code))).length;

// デモ: 在庫の商品2点に、倉庫からの相談を入れる（1点は、買取のときの査定依頼のやり取りつき）。戻り値は { units, appraisals: 足す査定依頼のやり取り }
export function demoAuth(units, now = Date.now(), by = '小川 直樹') {
  const picks = units.filter((u) => u.status === 'stored' && !u.auth && u.visitId && u.itemId).slice(0, 2);
  const texts = ['ロゴの刻印が浅く、縫い目も不揃いに見えます。偽物ではないでしょうか。出品してよいか確認をお願いします。', 'シリアルの刻印の書体が、ほかの同じ商品と違う気がします。念のため確認してください。'];
  let next = units;
  picks.forEach((u, i) => { next = requestAuth(next, u.code, { text: texts[i], by, at: now - (i + 1) * 3600000 }).units; });
  const u = picks[0];
  const appraisals = u ? [{
    id: `AP-DEMO-AUTH-${u.code}`, createdAt: u.at ?? now - 20 * 86400000, visitId: u.visitId, itemId: u.itemId, name: u.name, sender: '鑑定士', customerName: u.customerName ?? '', status: '完結', closedAt: (u.at ?? now) + 1800000, reply: null, adopted: false,
    messages: [
      { id: 'd0', from: 'sales', text: '刻印がやや薄い気がします。真贋の判断をお願いします（写真は後ほど）。', photos: [], at: (u.at ?? now - 20 * 86400000) },
      { id: 'd1', from: 'hq', text: '写真の範囲では、正規品の特徴と合っています。買取して問題ありません。', photos: [], price: null, rank: null, tag: '', at: (u.at ?? now - 20 * 86400000) + 900000 },
    ],
  }] : [];
  return { units: next, appraisals };
}
