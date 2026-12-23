// 商品マスタ選択パネル（ヒアリング／探す／バーコード）。膨大なマスタから、最短で目的の商品にたどり着くためのUI。
import { PRODUCTS, CATEGORIES } from './data.js';
import { esc } from './format.js';
import { barcodeDigits, countBy, expectedProducts, highlight, productsByBarcode, searchProducts, tokensOf } from './search.js';
import { eventById, hearingOf } from './schedule.js';

const PAGE = 40;

const tab = (s, key, label) =>
  `<button class="flex-1 py-2 rounded-lg font-bold ${s.mtab === key ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-700'}" data-action="mtab" data-value="${key}">${label}</button>`;

const chip = (active, label, count, action, value) =>
  `<button class="chip !min-h-[40px] !py-1 !px-3 text-sm whitespace-nowrap ${active ? 'active' : ''}" data-action="${action}" data-value="${esc(value)}">${esc(label)}${count != null ? `<span class="opacity-70 ml-1">${count}</span>` : ''}</button>`;

// 商品の下の行。旧基幹システムのマスタの商品は、商品コードと単価を出す
const legacySub = (p) => `${esc(p.brand)} ・ コード ${p.code}${p.unitPrice ? ` ・ ${p.unitPrice.toLocaleString()}円/${p.unit}` : ''}`;
const statSub = (p) => (p.code ? legacySub(p) : `${esc(p.brand)} ・ 買取実績 ${p.history.count}件`);

function row(s, p, q, sub) {
  const n = s.items.find((i) => i.id === p.id)?.qty;
  return `
  <button class="w-full text-left flex justify-between items-center gap-2 px-3 py-2 rounded-xl border-2 ${n ? 'border-teal-300 bg-teal-50' : 'border-slate-200'} active:bg-teal-50 min-h-[56px]" data-action="add-item" data-id="${p.id}">
    <span class="min-w-0"><span class="block font-bold leading-tight">${highlight(p.name, q)}</span>
      <span class="text-xs text-slate-500">${sub ?? (p.code ? legacySub(p) : `${esc(p.brand)} ・ ${esc(p.category)}`)}</span></span>
    ${n ? `<span class="text-xs font-bold text-teal-700 whitespace-nowrap">追加済 ×${n}</span>` : ''}
    <span class="text-teal-700 font-bold text-2xl">＋</span>
  </button>`;
}

const tile = (label, count, action, value, cls = '') =>
  `<button class="rounded-xl border-2 border-slate-200 bg-white active:bg-teal-50 p-3 text-left min-h-[64px] ${cls}" data-action="${action}" data-value="${esc(value)}">
    <span class="block font-bold leading-tight">${esc(label)}</span><span class="text-xs text-slate-500">${count}件</span></button>`;

function listBody(s) {
  const q = s.search;
  const hasQ = tokensOf(q).length > 0;
  const brand = s.mbrand === '*' ? '' : s.mbrand;
  const results = searchProducts({ q, cat: s.mcat, brand });
  let facets = '';
  if (hasQ) {
    const cats = countBy(searchProducts({ q }), 'category');
    const brands = countBy(searchProducts({ q, cat: s.mcat }), 'brand').slice(0, 10);
    facets = `<div class="flex gap-1.5 overflow-x-auto pb-1 shrink-0">${cats.map(([c, n]) => chip(s.mcat === c, c, n, 'mcat', c)).join('')}</div>
      ${brands.length > 1 ? `<div class="flex gap-1.5 overflow-x-auto pb-1 shrink-0">${brands.map(([b, n]) => chip(s.mbrand === b, b, n, 'mbrand', b)).join('')}</div>` : ''}`;
  }
  const shown = results.slice(0, s.mlimit);
  const more = results.length - shown.length;
  return `${facets}
    <div class="text-xs text-slate-500 shrink-0">該当 ${results.length}件${results.length > PAGE ? '（人気順）' : ''}</div>
    <div class="space-y-1.5 overflow-y-auto min-h-0 flex-1" data-scroll="products">
      ${shown.map((p) => row(s, p, q)).join('') || '<p class="text-slate-500 p-4">該当する商品がありません。表記を変えるか、絞り込みを解除してください。</p>'}
      ${more > 0 ? `<button class="btn btn-secondary w-full !min-h-[48px]" data-action="more">さらに表示（残り${more}件）</button>` : ''}
    </div>`;
}

function browseBody(s) {
  const hasQ = tokensOf(s.search).length > 0;
  // パンくず（絞り込み中の条件）
  const crumbs = [
    (s.mcat || hasQ) && `<button class="text-teal-700 font-bold underline" data-action="mclear">すべて</button>`,
    s.mcat && `<span>›</span><button class="font-bold ${s.mbrand ? 'text-teal-700 underline' : ''}" data-action="mbrand" data-value="">${esc(s.mcat)}</button>`,
    s.mbrand && `<span>›</span><span class="font-bold">${s.mbrand === '*' ? 'すべて' : esc(s.mbrand)}</span>`,
  ].filter(Boolean);
  const bar = crumbs.length ? `<div class="flex items-center gap-2 text-sm shrink-0 flex-wrap">${crumbs.join('')}</div>` : '';

  // カテゴリの中にブランドが1つしかないとき（基幹マスタはサブカテゴリ＝ブランド）は、すぐ商品の一覧を出す
  const oneBrand = s.mcat && new Set(PRODUCTS.filter((p) => p.category === s.mcat).map((p) => p.brand)).size <= 1;
  if (hasQ || (s.mcat && (s.mbrand || oneBrand))) return bar + listBody(s);

  if (!s.mcat) {
    const counts = Object.fromEntries(countBy(PRODUCTS, 'category'));
    return `${bar}<div class="grid grid-cols-2 gap-2 overflow-y-auto min-h-0 flex-1 content-start" data-scroll="products">
      ${CATEGORIES.map((c) => tile(c, counts[c] ?? 0, 'mcat', c, 'min-h-[84px] text-lg')).join('')}</div>`;
  }
  const inCat = PRODUCTS.filter((p) => p.category === s.mcat);
  return `${bar}<div class="grid grid-cols-2 gap-2 overflow-y-auto min-h-0 flex-1 content-start" data-scroll="products">
    ${tile(`${s.mcat}すべて`, inCat.length, 'mbrand', '*', 'col-span-2 bg-teal-50 border-teal-300')}
    ${countBy(inCat, 'brand').map(([b, n]) => tile(b, n, 'mbrand', b)).join('')}</div>`;
}

function simpleList(s, list, sub, empty) {
  return `<div class="space-y-1.5 overflow-y-auto min-h-0 flex-1" data-scroll="products">
    ${list.map((p) => row(s, p, '', sub(p))).join('') || `<p class="text-slate-400 text-center py-8">${empty}</p>`}</div>`;
}

// 受電時のヒアリングの「売りたいもの」から予想した買取商品。最近選んだ商品の一覧（旧「最近」タブ）は、ほぼ使わないため、これに置き換えた
function expectedBody(s) {
  const ev = eventById(s.visitEventId);
  const wants = ev ? hearingOf(ev).wants : '';
  if (!wants) return '<p class="text-slate-400 text-center py-8">受電時のヒアリングに「売りたいもの」の記録がありません</p>';
  const groups = expectedProducts(wants);
  return `<div class="rounded-lg bg-amber-50 px-3 py-2 text-sm shrink-0"><span class="text-xs text-slate-500">受電時のヒアリング（売りたいもの）</span><div class="font-bold">${esc(wants)}</div></div>
    <div class="space-y-3 overflow-y-auto min-h-0 flex-1" data-scroll="products">
      ${groups.map((g) => `<div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2"><h3 class="font-bold text-sm text-slate-700">${esc(g.label)}</h3>
          ${g.total > g.products.length ? `<button class="text-sm font-bold text-teal-700 underline whitespace-nowrap" data-action="mjump" data-cat="${esc(g.cat)}" data-brand="${esc(g.brand)}">すべて見る（${g.total}件）</button>` : ''}</div>
        ${g.products.map((p) => row(s, p, '', statSub(p))).join('')}</div>`).join('')
      || '<p class="text-slate-400 text-center py-8">ヒアリングの内容から、商品を予想できませんでした。「探す」から選んでください</p>'}
    </div>`;
}

// バーコードを読み取って（手入力も）、商品を絞り込む。人気（買取実績の多い順）のタブは、基幹マスタに実績がないため外して、これに置き換えた
export const barcodeResultView = (s) => {
  const d = barcodeDigits(s.mbarcode);
  if (!d) return '<p class="text-slate-400 text-center py-8">商品やパッケージのバーコードを読み取ってください</p>';
  const list = productsByBarcode(d);
  return `<div class="text-xs text-slate-500">読み取ったバーコード <b class="text-slate-900">${esc(d)}</b> ／ 該当 ${list.length}件</div>
    ${list.map((p) => row(s, p, '')).join('') || '<p class="text-slate-500 text-center py-8">該当する商品マスタがありません。「探す」から選んでください</p>'}`;
};

function barcodeBody(s) {
  return `<div class="flex gap-2 shrink-0">
      <button class="btn btn-primary flex-1 !min-h-[48px]" data-action="mbarcode-scan">バーコードを読み取る</button>
      <input class="field !py-2 w-48" id="mbarcode" inputmode="numeric" autocomplete="off" placeholder="数字を手入力" value="${esc(s.mbarcode)}" />
    </div>
    <div id="mbarcode-result" class="space-y-1.5 overflow-y-auto min-h-0 flex-1" data-scroll="products">${barcodeResultView(s)}</div>`;
}

export function masterBodyView(s) {
  const tabs = `<div class="flex gap-2 shrink-0">${tab(s, 'expected', 'ヒアリング')}${tab(s, 'browse', '探す')}${tab(s, 'barcode', 'バーコード')}</div>`;
  let body;
  if (s.mtab === 'barcode') {
    body = barcodeBody(s);
  } else if (s.mtab === 'expected') {
    body = expectedBody(s);
  } else {
    body = browseBody(s);
  }
  return tabs + body;
}
