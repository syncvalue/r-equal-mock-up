// 商品マスタの検索。ひらがな／カタカナ・全角／半角・大文字／小文字・区切り記号の違いを吸収する。
import { PRODUCTS } from './data.js';

const toHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const toHalf = (s) => s.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
// 長さを変えない正規化（ハイライト用）
const fold = (s) => toHira(toHalf(s)).toLowerCase();
// 区切り記号を除いた正規化（照合用）
const norm = (s) => fold(s.normalize('NFKC')).replace(/[\s・･\-ー_.,/＆&()（）]/g, '');

const INDEX = PRODUCTS.map((p) => ({
  p,
  name: norm(p.name),
  hay: norm([p.name, p.brand, p.model, p.variant, ...p.aliases].join(' ')),
}));

export const tokensOf = (q) => q.trim().split(/\s+/).map(norm).filter(Boolean);

// 絞り込み条件: { q, cat, brand }
export function searchProducts({ q = '', cat = '', brand = '' } = {}) {
  const tokens = tokensOf(q);
  const hits = INDEX.filter(
    ({ p, hay }) => (!cat || p.category === cat) && (!brand || p.brand === brand) && tokens.every((t) => hay.includes(t)),
  );
  // 名称の先頭一致・名称内一致を優先し、同点は買取実績の多い順
  const score = ({ name }) => tokens.reduce((n, t) => n + (name.startsWith(t) ? 3 : name.includes(t) ? 1 : 0), 0);
  return hits
    .map((h) => ({ p: h.p, s: score(h) }))
    .sort((a, b) => b.s - a.s || b.p.history.count - a.p.history.count)
    .map((h) => h.p);
}

export function countBy(list, key) {
  const m = new Map();
  list.forEach((p) => m.set(p[key], (m.get(p[key]) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

// バーコード（読み取った数字）から商品を引く。商品コード・商品のバーコード（JANなど）と完全に一致するものだけ。マスタになければ何も出さない
export const barcodeDigits = (v) => String(v ?? '').normalize('NFKC').replace(/\D/g, '');
export function productsByBarcode(value) {
  const d = barcodeDigits(value);
  if (!d) return [];
  return PRODUCTS.filter((p) => String(p.code) === d || (p.barcodes ?? []).includes(d));
}

// 一致箇所をハイライト（<mark>）したHTMLを返す
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escChar = (c) => ESC[c] ?? c;
export function highlight(text, q) {
  const tokens = q.trim().split(/\s+/).map(fold).filter(Boolean);
  const f = fold(text);
  const mask = new Array(text.length).fill(false);
  tokens.forEach((t) => {
    let i = f.indexOf(t);
    while (i !== -1) {
      for (let k = i; k < i + t.length; k += 1) mask[k] = true;
      i = f.indexOf(t, i + t.length);
    }
  });
  let out = '';
  let open = false;
  [...text].forEach((c, i) => {
    if (mask[i] && !open) out += '<mark class="bg-amber-200 rounded px-0.5">';
    if (!mask[i] && open) out += '</mark>';
    open = mask[i];
    out += escChar(c);
  });
  return open ? `${out}</mark>` : out;
}

const KEY = 'rq-mock-recent-products';
export const loadRecent = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? [];
  } catch {
    return [];
  }
};
export const pushRecent = (id) => {
  const next = [id, ...loadRecent().filter((x) => x !== id)].slice(0, 12);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 無視（モック）
  }
  return next;
};

// ---- 予想される買取商品（受電時のヒアリングの「売りたいもの」から） ----------------
// コールセンターが電話で聞いた「売りたいもの」の文から、カテゴリ・ブランド・モデルの語を拾い、候補をまとめて返す。
const CAT_WORDS = {
  貴金属: ['貴金属', 'ジュエリー', '宝飾', '指輪', 'リング', 'ネックレス', 'ブレスレット', 'ピアス', 'イヤリング', '金の', '18金', '純金', '地金', 'インゴット', '金歯', 'プラチナ'],
  '切手・ハガキ・換金硬貨・収入印紙(本社送り)': ['切手', 'ハガキ', 'はがき', '硬貨', 'コイン', '印紙'],
  '金券・商品券・テレカ(本社送り)': ['金券', '商品券', 'ギフト券', 'テレカ', 'テレホンカード'],
  '衣類(ネクタイ・靴含む)': ['衣類', '洋服', '服', 'ネクタイ', '靴'],
};
// 言い換え（文にあれば、こちらの語もあるものとして拾う）
const SYNONYMS = [['指輪', 'リング']];
const hit = (text, words) => words.some((w) => { const n = norm(w); return n.length >= 2 && text.includes(n); });

// 戻り値: [{ label, cat, brand ('*'=カテゴリすべて), products }]（ブランド・モデルで当たったもの → カテゴリだけ当たったもの の順）
export function expectedProducts(wants, { per = 6 } = {}) {
  if (!wants) return [];
  let text = norm(wants);
  SYNONYMS.forEach(([a, b]) => { if (text.includes(norm(a))) text += norm(b); });
  const cats = Object.keys(CAT_WORDS).filter((c) => hit(text, CAT_WORDS[c]));
  const groups = new Map();
  PRODUCTS.forEach((p) => {
    const brandHit = hit(text, [p.brand, ...p.brandAliases]);
    const modelHit = hit(text, [p.model, ...p.modelAliases]);
    if (!brandHit && !modelHit) return;
    const key = `${p.category}\u0000${p.brand}`;
    const g = groups.get(key) ?? { cat: p.category, brand: p.brand, brandHit, items: [] };
    g.items.push({ p, modelHit });
    groups.set(key, g);
  });
  // カテゴリを言っているなら、そのカテゴリのブランドに絞る（「ヴィトンのバッグ」なら、ヴィトンの財布は出さない）
  // モデルだけ当たったもので、カテゴリも言っているものは、下のカテゴリのまとまりで先頭に出す（同じカテゴリを2度出さない）
  const modelIds = new Set([...groups.values()].flatMap((g) => g.items.filter((i) => i.modelHit).map((i) => i.p.id)));
  const byBrand = [...groups.values()].filter((g) => (g.brandHit ? !cats.length || cats.includes(g.cat) : !cats.includes(g.cat)));
  const out = byBrand.map((g) => {
    const items = g.brandHit ? g.items : g.items.filter((i) => i.modelHit);
    const list = items.sort((a, b) => b.modelHit - a.modelHit || b.p.history.count - a.p.history.count).map((i) => i.p);
    return { label: g.brand === g.cat ? g.cat : `${g.brand} ／ ${g.cat}`, cat: g.cat, brand: g.brandHit ? g.brand : '', total: list.length, products: list.slice(0, per) };
  });
  const covered = new Set(out.filter((g) => g.brand).map((g) => g.cat));
  cats.filter((c) => !covered.has(c)).forEach((c) => {
    const list = PRODUCTS.filter((p) => p.category === c).sort((a, b) => modelIds.has(b.id) - modelIds.has(a.id) || b.history.count - a.history.count);
    out.push({ label: c, cat: c, brand: '*', total: list.length, products: list.slice(0, per) });
  });
  return out;
}
