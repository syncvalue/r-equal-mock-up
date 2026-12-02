// 出品する（たたき）: 出品の準備（下書き）。QRで商品を特定し、タイトル・説明文・出品用の写真・価格・出品先をそろえてから、APIで出品する。
// 準備は board.drafts に持つ（商品1点に1つ）。出品したら、出品の記録（board.listings）に移り、準備は消える。
// 出品先は Web（ヤフオクはAPI、メルカリは管理画面で出品して記録）だけ。業者へ出荷（アプレ・スターバイヤーズ）は、別の流れ（listBatch と出品リスト）。
// 操作はすべて新しい board を返す。
import { SITES, siteOf, listingsOf, listReason, priceOf, rowByCode, norm, listBatch } from './listingBoard.js';
import { addDays, weekLabel } from './salesCycle.js';
import { dateKey } from './workday.js';

export const MAX_PHOTOS = 10;
// Webに出品する出品先（マスタの、有効なもの）
export const webSites = () => SITES.filter((s) => s.how === 'web' && s.active !== false);
// そろえるもの（足りないものを、この順で出す）
export const CHECKS = { title: 'タイトル', description: '説明文', photos: '出品用の写真', price: '開始価格', sites: '出品先' };

// 下書き（registeredAt のないもの）。登録したあとも、内容は残す（registeredContent。ラクマなどの管理画面に手でコピペするため。2026-12-02）
export const draftsOf = (board) => (board.drafts ?? []).filter((d) => !d.registeredAt);
export const draftOf = (board, code) => draftsOf(board).find((d) => d.code === code);
export const registeredContent = (board, code) => [...(board.drafts ?? [])].reverse().find((d) => d.code === code && d.registeredAt) ?? null;
const patchDraft = (board, code, p, at) => ({ ...board, drafts: (board.drafts ?? []).map((d) => (d.code === code && !d.registeredAt ? { ...d, ...p, ...(at ? { updatedAt: at } : {}) } : d)) });

// タイトル・説明文のひな形（商品の情報から）。倉庫担当が直す前提
export const titleTemplate = (unit) => `${unit.name}${unit.rank ? ` ${unit.rank}ランク` : ''}`;
export const descriptionTemplate = (unit) => [
  `商品名: ${unit.name}`, `カテゴリ: ${unit.category}`, `状態: ${unit.rank ?? ''}ランク`, '付属品: ', '',
  '中古品のため、使用感がある場合があります。写真で状態をご確認ください。',
].join('\n');

// QR（読取機・手入力も）で商品を特定し、準備を始める。すでに準備中なら、それを開く（existing: true）。reason は listingBoard.js の REASONS
export function startDraft(board, rows, raw, { at = Date.now(), by = '', pending = [] } = {}) {
  const code = norm(raw);
  if (!code) return { ok: false, board, reason: 'empty' };
  const row = rowByCode(rows, code);
  if (!row) return pending.some((u) => u.code.toUpperCase() === code) ? { ok: false, board, code, reason: 'pending', message: 'まだ出品できません。まだ入庫していません（入庫待ち）' } : { ok: false, board, code, reason: 'unknown' };
  if (draftOf(board, row.unit.code)) return { ok: true, board, code: row.unit.code, unit: row.unit, existing: true };
  const ls = listingsOf(board, row.unit.code);
  // 出品中（公開待ちを含む）の商品は、出品できない（2026-12-02。ほかの出品先に足すことも、ここではしない）
  const active = ls.filter((l) => ['active', 'toRegister', 'registered'].includes(l.status));
  const names = (list) => SITES.filter((s) => list.some((l) => l.site === s.key)).map((s) => s.label).join('・');
  if (active.length) {
    const reg = active.filter((l) => ['toRegister', 'registered'].includes(l.status));
    return { ok: false, board, code, reason: 'listed', message: reg.length ? `すでに出品先に登録済みです（非公開。${reg[0].plannedOn ? `${weekLabel(reg[0].plannedOn)}に公開予定。` : ''}${names(reg)}）` : `すでに出品中です（${names(active)}）` };
  }
  const reason = listReason(row, ls);
  if (reason === 'cooling') return { ok: false, board, code, reason, message: `まだ出品できません。クーリングオフ期間中です（${weekLabel(addDays(row.coolEnd, 1))}から出品できます）` };
  if (reason === 'notStock') return { ok: false, board, code, reason, message: 'まだ出品できません。入庫していないか、移動中・返品対応中などです' };
  if (reason) return { ok: false, board, code, reason };
  const draft = {
    code: row.unit.code, title: titleTemplate(row.unit), description: descriptionTemplate(row.unit), photos: [], price: priceOf(row.unit, ls), minPrice: priceOf(row.unit, ls), // price: 開始価格／minPrice: 最低落札価格（ヤフオク・ラクマ・メルカリ。2026-12-02）
    sites: ['yahoo', 'rakuma'], createdAt: at, by, updatedAt: at,
  };
  return { ok: true, board: { ...board, drafts: [draft, ...(board.drafts ?? [])] }, code: row.unit.code, unit: row.unit, existing: false };
}

// タイトル・説明文は、出品先ごと（2026-12-02。APIのないサイトには、手でコピペする）。texts: { 出品先: { title, description } }。ない出品先は、共通（title・description。ひな形）から
export const textOf = (d, site) => ({ title: d.texts?.[site]?.title ?? d.title, description: d.texts?.[site]?.description ?? d.description });

// 準備を直す。patch: { title, description（出品先を指定しなければ、すべての出品先）, text: { site, title?, description? }（その出品先だけ）, price, minPrice, site（押した出品先。選ぶ・外す）}。Web以外の出品先は選べない
export function updateDraft(board, code, patch, at = null) {
  const d = draftOf(board, code);
  if (!d) return board;
  const p = {};
  if ('title' in patch || 'description' in patch) { // すべての出品先に
    if ('title' in patch) p.title = String(patch.title ?? '');
    if ('description' in patch) p.description = String(patch.description ?? '');
    p.texts = Object.fromEntries(Object.entries(d.texts ?? {}).map(([k, v]) => [k, { ...v, ...('title' in patch ? { title: p.title } : {}), ...('description' in patch ? { description: p.description } : {}) }]));
  }
  if (patch.text?.site && siteOf(patch.text.site)?.how === 'web') {
    const t = patch.text;
    const cur = textOf(d, t.site);
    p.texts = { ...(p.texts ?? d.texts ?? {}), [t.site]: { title: 'title' in t ? String(t.title ?? '') : cur.title, description: 'description' in t ? String(t.description ?? '') : cur.description } };
  }
  if ('price' in patch) p.price = Number(patch.price) || 0;
  if ('minPrice' in patch) p.minPrice = Number(patch.minPrice) || 0;
  if ('site' in patch && siteOf(patch.site)?.how === 'web') p.sites = d.sites.includes(patch.site) ? d.sites.filter((s) => s !== patch.site) : webSites().map((s) => s.key).filter((k) => k === patch.site || d.sites.includes(k));
  return patchDraft(board, code, p, at);
}

export function addDraftPhoto(board, code, src, at = null) {
  const d = draftOf(board, code);
  if (!d || !src || d.photos.length >= MAX_PHOTOS) return board;
  return patchDraft(board, code, { photos: [...d.photos, src] }, at);
}
export function removeDraftPhoto(board, code, index, at = null) {
  const d = draftOf(board, code);
  return d ? patchDraft(board, code, { photos: d.photos.filter((_, i) => i !== index) }, at) : board;
}
export const discardDraft = (board, code) => ({ ...board, drafts: (board.drafts ?? []).filter((d) => d.code !== code || d.registeredAt) });

// そろっていないもの（CHECKS のキー）
export function draftProblems(d) {
  const out = [];
  const texts = (d.sites.length ? d.sites : [null]).map((s) => (s ? textOf(d, s) : d));
  if (texts.some((t) => !t.title.trim())) out.push('title');
  if (texts.some((t) => !t.description.trim())) out.push('description');
  if (!d.photos.length) out.push('photos');
  if (!(d.price > 0)) out.push('price');
  if (!d.sites.length) out.push('sites');
  return out;
}

// 出品する。ヤフオクはAPI（出品番号が返る）、メルカリは記録だけ。タイトル・写真の枚数を、出品の記録に残す。reason: noDraft／notReady（problems つき）／listBatch の理由。
// 出品先に、非公開で登録する（登録済み）。publish は公開の予定日（次の月曜）
export function listDraft(board, rows, code, { at = Date.now(), by = '', publish = '' } = {}) {
  const d = draftOf(board, code);
  if (!d) return { ok: false, board, reason: 'noDraft' };
  const problems = draftProblems(d);
  if (problems.length) return { ok: false, board, reason: 'notReady', problems };
  const r = listBatch(board, rows, { codes: [code], sites: d.sites, prices: { [code]: d.price }, at, by });
  if (!r.ok) return { ok: false, board, reason: r.rejected[0]?.reason ?? r.reason };
  const before = new Set(board.listings.map((l) => l.id));
  // 出品先には、非公開で登録する（status: registered。2026-12-02）。オークションの開始は、出品先の管理画面で行い、そのあと「出品済みにする」（markStarted）で出品中になる。publish は公開の予定日（次の月曜）
  // APIのある出品先は、APIで非公開に登録済み。APIのない出品先は、管理画面への手での登録待ち（toRegister）。システムが勝手に登録することはない（2026-12-02）
  const sched = (site) => ({ status: siteOf(site)?.api ? 'registered' : 'toRegister', ...(publish ? { plannedOn: publish } : {}) });
  const listings = r.board.listings.map((l) => (before.has(l.id) ? l : { ...l, title: textOf(d, l.site).title.trim(), description: textOf(d, l.site).description.trim(), photoCount: d.photos.length, ...(d.minPrice > 0 ? { minPrice: d.minPrice } : {}), ...sched(l.site) }));
  const keep = (r.board.drafts ?? []).filter((x) => !(x.code === code && x.registeredAt)).map((x) => (x.code === code && !x.registeredAt ? { ...x, registeredAt: at, registeredBy: by } : x)); // 登録した内容として残す（前回の登録内容は、置き換える）
  return { ok: true, board: { ...r.board, listings, drafts: keep }, added: r.added, sites: d.sites };
}

// デモ用（2026-12-02）: 読み取りを試す商品を、種類ごとに1つずつ選ぶ。番号を覚えなくても、出品できない商品の読み取りを試せるように。
// rows: 自分の倉庫の buildRows／pending: 入庫前（入庫待ち）の商品。kind: ok／listed／registered／cooling／notStock／pending（売れたものは、出品できない理由の見本として紛らわしいので出さない。2026-12-02）
export function demoScanCodes(rows, board, pending = []) {
  const kinds = [['ok', '出品できる'], ['listed', '出品中'], ['registered', '登録済み（非公開）'], ['cooling', 'クーリングオフ期間中'], ['notStock', '返品対応中・移動中など'], ['pending', '入庫前']];
  const kindOf = (r) => {
    const ls = listingsOf(board, r.unit.code);
    if (ls.some((l) => ['toRegister', 'registered'].includes(l.status))) return 'registered';
    if (ls.some((l) => l.status === 'active')) return 'listed';
    return listReason(r, ls) ?? 'ok';
  };
  const found = {};
  [...rows].sort((a, b) => a.unit.code.localeCompare(b.unit.code)).forEach((r) => { const k = kindOf(r); if (!found[k]) found[k] = r.unit.code; });
  if (pending.length) found.pending = pending[0].code;
  return kinds.filter(([k]) => found[k]).map(([kind, label]) => ({ kind, label, code: found[kind] }));
}
