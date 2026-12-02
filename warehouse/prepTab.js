// 出品する: 出品の作業だけの画面。
// Webに出品する: QRで商品を特定 → タイトル・説明文・出品用の写真・価格・出品先をそろえる → そろったら、ヤフオクへAPIで出品（メルカリは記録）。
// 業者へ出荷: QRで続けて読み取り、アプレ・スターバイヤーズの出品リスト（CSV）を出力して、出荷した記録をつける（業者への出荷は、ヤフオクでいう出品作業にあたる。2026-12-02）。
// 出品したあと（どこに出ているか・売れた後の対応・作業の記録）は、「出品状況」（listingTab.js）。ロジックは src/listingPrep.js・src/listingBoard.js。
import { SITES, activeSites, siteOf, listingsOf, unlistedStock, roundsByCode, listingForecast, registeredList } from '../src/listingBoard.js';
import { dateOf } from '../src/warehouse.js';
import { SEAL_COLORS, sealColorOf } from '../src/stock.js';
import { CHECKS, MAX_PHOTOS, webSites, draftOf, draftProblems, textOf, demoScanCodes, registeredContent } from '../src/listingPrep.js';
import { moneyInputHtml } from '../src/moneyInput.js';
import { photoOf } from '../src/image.js';
import { yen, esc } from '../src/format.js';
import { helpIcon } from '../src/help.js';
import { icon } from '../src/icons.js';
import { mdTime } from './ui.js';
import { cycleFor, weekLabel } from '../src/salesCycle.js';

const lastMsg = (last) => (last ? `<div class="text-sm rounded px-2 py-1 font-bold ${last.ok ? 'bg-teal-50 text-teal-800' : 'bg-rose-50 text-rose-700'}">${last.ok ? '✓' : '⚠'} ${esc(last.text)}</div>` : '');
// 読み取り欄
const scanBox = (ps, placeholder) => `<div class="flex gap-2"><button class="b b-pri flex items-center gap-1 shrink-0" data-pp-cam>${icon('search', 18)} QRで読む</button>
  <input class="inp flex-1" data-pp-scan-input placeholder="${esc(placeholder)}" /></div>${lastMsg(ps.last)}`;

const modeSwitch = (mode) => `<div class="inline-flex rounded-xl border bg-white p-1 gap-1">
  ${[['web', 'Webに出品する', 'ヤフオク（API）・ラクマ・メルカリ'], ['sheet', '業者へ出荷', 'アプレ・スターバイヤーズ']].map(([k, l, s]) => `<button class="rounded-lg px-4 py-2 text-left ${mode === k ? 'bg-teal-700 text-white' : 'hover:bg-slate-100'}" data-pp-mode="${k}"><span class="block font-bold">${l}</span><span class="text-xs ${mode === k ? 'text-teal-100' : 'text-slate-500'}">${s}</span></button>`).join('')}
</div>`;

// ---- Webに出品する ------------------------------------------------------------------
function editor(d, u, board, cyc) {
  const rounds = roundsByCode(board, d.code); // 出品先ごとの、これまでの出品回数
  const miss = draftProblems(d);
  const listed = listingsOf(board, d.code).filter((l) => l.status === 'active').map((l) => siteOf(l.site).label);
  const api = d.sites.filter((k) => siteOf(k).api).map((k) => siteOf(k).label).join('・');
  const manual = d.sites.filter((k) => !siteOf(k).api).map((k) => siteOf(k).label).join('・');
  const step = (n, title, ok, body) => `<div class="space-y-2"><div class="flex items-center gap-2"><span class="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${ok ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-600'}">${ok ? '✓' : n}</span><span class="font-bold">${title}</span></div><div class="pl-8">${body}</div></div>`;
  return `<section class="rounded-xl border bg-white p-5 space-y-5">
    <div class="flex items-start gap-3">
      <img src="${photoOf(u)}" alt="" class="w-16 h-16 rounded object-cover border" />
      <div class="flex-1 min-w-0"><div class="font-bold text-lg">${esc(u.name)}</div>
        <div class="text-sm text-slate-500"><span class="font-mono">${esc(u.code)}</span>　${esc(u.category)}　${esc(u.rank ?? '')}ランク　原価 ${yen(u.price)}</div>
        ${listed.length ? `<div class="text-xs text-teal-700">すでに出品中: ${esc(listed.join('・'))}（ほかの出品先に足せます）</div>` : ''}
        <div class="text-xs text-slate-400">下書き（自動保存）: 始めた ${esc(mdTime(d.createdAt))} ${esc(d.by)}${d.updatedAt && d.updatedAt !== d.createdAt ? `／最終保存 ${esc(mdTime(d.updatedAt))}` : ''}</div></div>
      <div class="flex flex-col items-end gap-1"><button class="rounded border border-amber-500 text-amber-800 text-xs font-bold px-2 py-1" data-au-open="${esc(d.code)}" title="偽物かもしれないと思ったら、出品せずに査定部に相談する">偽物かも？ 査定部に相談</button>
      <button class="text-xs underline text-slate-500" data-pp-discard="${esc(d.code)}">準備をやめる</button></div>
    </div>
    ${step(1, '出品先', !miss.includes('sites'), `
      <div class="flex flex-wrap gap-1">${webSites().map((s) => `<button class="b b-sec !min-h-[40px] !py-1 !px-3 ${d.sites.includes(s.key) ? 'on' : ''}" data-pp-site="${s.key}">${d.sites.includes(s.key) ? '✓ ' : ''}${esc(s.label)}<span class="text-[10px] font-normal ml-1">${s.api ? 'API' : '手でコピペ'}・${(rounds[s.key] ?? 0) + 1}回目</span></button>`).join('')}</div>`)}
    ${step(2, 'タイトル・説明文（出品先ごと）', !miss.includes('title') && !miss.includes('description'), d.sites.length ? `
      <div class="grid gap-3" style="grid-template-columns: repeat(${d.sites.length}, minmax(0, 1fr))">${d.sites.map((k) => {
        const t = textOf(d, k);
        const st = siteOf(k);
        return `<div class="rounded-lg border p-2 space-y-2 min-w-0"><div class="flex items-center justify-between gap-1"><span class="font-bold">${esc(st.label)}</span><span class="text-[10px] rounded px-1 ${st.api ? 'bg-indigo-100 text-indigo-800' : 'bg-amber-100 text-amber-800'}">${st.api ? 'APIで登録' : '管理画面にコピペ'}</span></div>
          <label class="block text-xs font-bold">タイトル <span class="font-normal text-slate-500">${t.title.length}文字</span><input class="inp mt-1 font-normal !py-1" data-pp-text="${k}|title" value="${esc(t.title)}" /></label>
          <label class="block text-xs font-bold">説明文<textarea class="inp mt-1 font-normal text-sm" rows="8" data-pp-text="${k}|description">${esc(t.description)}</textarea></label>
          ${st.api ? '' : `<div class="flex gap-1"><button class="b b-sec !min-h-[30px] !py-0.5 !px-2 text-xs" data-pp-copy="${k}|title">タイトルをコピー</button><button class="b b-sec !min-h-[30px] !py-0.5 !px-2 text-xs" data-pp-copy="${k}|description">説明文をコピー</button></div>`}</div>`;
      }).join('')}</div>
      <button class="text-xs underline text-slate-500" data-pp-template="${esc(d.code)}">すべての出品先を、ひな形に戻す</button>` : '<div class="text-sm text-slate-400">先に、出品先を選んでください。</div>')}
    ${step(3, `出品用の写真（${d.photos.length}/${MAX_PHOTOS}枚）`, d.photos.length > 0, `
      <div class="flex flex-wrap gap-2">
        ${d.photos.map((src, i) => `<div class="relative"><img src="${src}" alt="写真${i + 1}" class="w-24 h-24 rounded object-cover border" />${i === 0 ? '<span class="absolute top-0 left-0 rounded-br bg-teal-700 text-white text-[10px] px-1">メイン</span>' : ''}
          <button class="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-white border text-slate-600 hover:text-rose-600" data-pp-photo-remove="${i}" aria-label="写真を外す">×</button></div>`).join('')}
        ${d.photos.length < MAX_PHOTOS ? `<label class="w-24 h-24 rounded border-2 border-dashed flex flex-col items-center justify-center text-sm text-slate-600 cursor-pointer hover:bg-slate-50">📷<span class="text-xs font-bold">撮影・選択</span>
          <input type="file" accept="image/*" capture="environment" multiple class="hidden" data-pp-photo-file="${esc(d.code)}" /></label>
          <button class="w-24 h-24 rounded border-2 border-dashed text-xs text-slate-500 hover:bg-slate-50" data-pp-photo-sample="${esc(d.code)}">見本の写真を足す<br />（モック）</button>` : ''}
      </div>
      <div class="text-xs text-slate-500 mt-1">1枚目が、出品先のメインの写真になります。</div>`)}
    ${step(4, '開始価格・最低落札価格', !miss.includes('price'), `
      <div class="flex flex-wrap gap-3"><label class="block text-sm font-bold w-48">開始価格${moneyInputHtml({ attrs: `data-pp-price="${esc(d.code)}"`, value: d.price, cls: 'inp mt-1 font-normal' })}</label>
      <label class="block text-sm font-bold w-56">最低落札価格<span class="font-normal text-xs text-slate-500">（目安: 原価の1.3倍）</span>${moneyInputHtml({ attrs: `data-pp-min="${esc(d.code)}"`, value: d.minPrice ?? 0, cls: 'inp mt-1 font-normal' })}</label></div>`)}
    <div class="rounded-lg bg-slate-50 p-3 space-y-2">
      <div class="flex flex-wrap gap-2 text-sm">${Object.entries(CHECKS).map(([k, l]) => `<span class="${miss.includes(k) ? 'text-amber-700' : 'text-teal-700'} font-bold">${miss.includes(k) ? '□' : '✓'} ${l}</span>`).join('')}</div>
      <button class="b b-pri w-full text-lg" data-pp-list="${esc(d.code)}" ${miss.length ? 'disabled' : ''}>${miss.length ? `あと${miss.length}つ（${esc(miss.map((k) => CHECKS[k]).join('・'))}）` : `${weekLabel(cyc.publish)}の公開に向けて登録する（非公開）（${esc(d.sites.map((k) => siteOf(k).label).join('・'))}）`}</button>
      ${api ? `<div class="text-xs text-slate-500">${esc(api)}: APIで、非公開のまま登録します（出品番号が返ります）。</div>` : ''}
      ${manual ? `<div class="text-xs text-slate-500">${esc(manual)}: APIがないので、システムからは登録されません。押したあと、登録した内容（コピペ用）が開くので、管理画面にコピペして非公開で登録し、「○○の管理画面に登録した」を押してください（あとからも、左の「内容を見る」で見られます）。</div>` : ''}
      <div class="text-xs text-slate-500">${weekLabel(cyc.publish)}に、各出品先の管理画面でオークションを開始したら、左の「登録済み・非公開」で「出品済みにする」を押します。登録した人（あなた）・日時が記録されます。</div>
    </div>
  </section>`;
}

// 次の月曜に公開する商品（登録済み）
// 登録済み（非公開）の商品。出品先の管理画面でオークションを開始したら「出品済みにする」（商品ごと・まとめて）
function scheduledList(board, units, cyc) {
  const list = registeredList(board, new Set(units.keys()));
  return `<section class="rounded-xl border bg-white p-4 space-y-2">
    <div class="flex flex-wrap items-center gap-2"><h2 class="font-bold flex-1">登録済み・非公開（${list.length}点）${list.some((x) => x.listings.some((l) => l.status === 'toRegister')) ? `<span class="ml-1 text-xs font-normal text-amber-700">管理画面への登録待ちあり</span>` : ''}${helpIcon('出品先に、非公開で登録した（または、管理画面への登録待ちの）商品です（まだオークションは始まっていません）。\nラクマ・メルカリは「内容を見る」で管理画面にコピペし、登録したら「○○の管理画面に登録した」を押します。\n公開日（月曜）に、各出品先の管理画面でオークションを開始したら、「出品済みにする」を押します。出品中になり、その週の日曜に終わります。')}</h2>
      ${list.length ? `<button class="b b-pri !min-h-[34px] !py-1 text-sm" data-pp-go-live-all>すべて出品済みにする（${list.length}点）</button>` : ''}</div>
    ${list.length ? `<div class="divide-y text-sm">${list.map((x) => `<div class="py-1.5 flex items-center justify-between gap-2"><span class="min-w-0"><span class="block truncate">${esc(units.get(x.code).name)}</span><span class="block text-xs text-slate-500">${x.plannedOn ? `${weekLabel(x.plannedOn)}公開予定／` : ''}${x.listings.map((l) => (l.status === 'toRegister' ? `<b class="text-amber-700">${esc(siteOf(l.site).label)}：登録待ち</b>` : `${esc(siteOf(l.site).label)}：登録済み`)).join('・')}／${esc(x.listings[0].by)}</span></span>
      <span class="flex gap-1 shrink-0"><button class="b b-sec !min-h-[32px] !py-0.5 !px-2 text-xs" data-pp-view="${esc(x.code)}">内容を見る</button><button class="b b-sec !min-h-[32px] !py-0.5 !px-2 text-xs" data-pp-go-live="${esc(x.code)}">出品済みにする</button></span></div>`).join('')}</div>` : '<div class="text-sm text-slate-400">まだありません。</div>'}
  </section>`;
}

// シールの色（2026-12-02。色で、おおよその出品先が決まる）。行の左に大きく出し、色で絞り込める
const SEAL_CLS = { purple: 'bg-purple-600', red: 'bg-red-600', yellow: 'bg-yellow-400', green: 'bg-green-600', blue: 'bg-blue-600' };
const sealDot = (u) => { const c = sealColorOf(u.sealColor); return `<span class="shrink-0 w-12 text-center"><span class="inline-block w-5 h-5 rounded-full border ${SEAL_CLS[u.sealColor] ?? 'bg-slate-300'}"></span><span class="block text-[10px] font-bold">${esc(c?.label ?? '未選択')}</span></span>`; };
function sealChips(list, seal) {
  const n = (k) => list.filter((r) => r.unit.sealColor === k).length;
  const chip = (k, label, count) => `<button class="rounded-full border px-2 py-0.5 text-xs font-normal ${seal === k ? 'bg-teal-700 text-white border-teal-700' : 'hover:bg-slate-50'}" data-pp-seal="${k}">${label} ${count}</button>`;
  return `<div class="flex flex-wrap gap-1">${chip('', 'すべて', list.length)}${SEAL_COLORS.filter((c) => n(c.key)).map((c) => chip(c.key, `<span class="inline-block w-2.5 h-2.5 rounded-full ${SEAL_CLS[c.key]}"></span> ${esc(c.label)}`, n(c.key))).join('')}</div>`;
}

// 今日の作業量（今日出品できる／明日から出品できる／明後日以降）と、今日出品できる商品の一覧。QRで読むか行を押すと、その行が光り、右で入力する（入力は自動で下書き保存）
function todayList(f, board, open, seal = '') {
  const card = (label, n, sub, strong) => `<div class="rounded-xl border px-4 py-2 flex-1 min-w-[9rem] ${strong ? 'bg-teal-700 text-white border-teal-700' : 'bg-white'}"><div class="text-xs ${strong ? 'text-teal-100' : 'text-slate-500'}">${label}</div><div class="text-2xl font-bold">${n}<span class="text-sm font-normal"> 点</span></div><div class="text-[11px] ${strong ? 'text-teal-100' : 'text-slate-500'}">${sub}</div></div>`;
  const rowState = (code) => {
    const d = draftOf(board, code);
    if (!d) return '<span class="text-xs text-slate-400">未着手</span>';
    const miss = draftProblems(d);
    return miss.length ? `<span class="text-xs font-bold text-amber-700" title="${esc(miss.map((k) => CHECKS[k]).join('・'))}">下書き・あと${miss.length}つ</span>` : '<span class="text-xs font-bold text-teal-700">✓ 準備OK</span>';
  };
  return `<div class="flex flex-wrap gap-2">${card('今日 出品できる', f.today.length, 'クーリングオフが明けた在庫', true)}${card('明日から 出品できる', f.tomorrow, 'クーリングオフが今日で終わる')}${card('明後日以降', f.later, 'クーリングオフの保管中')}</div>
  <section class="rounded-xl border bg-white p-3 space-y-2">
    <h2 class="font-bold">今日 出品できる商品（${f.today.length}点）${helpIcon('入庫済みで、クーリングオフの保管期間（買取から10日間）が明けて、まだ出品していない商品です。\nシールのQRを読み取るか、行を押すと、その行が光り、右で入力できます。入力は自動で下書き保存されます。')}</h2>
    ${sealChips(f.today, seal)}
    ${f.today.length ? `<div class="divide-y max-h-[28rem] overflow-y-auto">${f.today.filter((r) => !seal || r.unit.sealColor === seal).map((r) => `<button class="w-full text-left flex items-center gap-2 px-2 py-2 ${open === r.unit.code ? 'bg-teal-100 ring-2 ring-teal-600 rounded' : 'hover:bg-slate-50'}" data-pp-open-row="${esc(r.unit.code)}">
      ${sealDot(r.unit)}<span class="flex-1 min-w-0"><span class="block font-bold text-sm truncate">${esc(r.unit.name)}</span><span class="block text-xs text-slate-500"><span class="font-mono">${esc(r.unit.code)}</span>　原価 ${yen(r.unit.price)}　買取 ${esc(r.unit.date.slice(5).replace('-', '/'))}</span></span>${rowState(r.unit.code)}</button>`).join('')}</div>` : '<div class="text-sm text-slate-400">今日 出品できる商品はありません。</div>'}
  </section>`;
}

// 登録した内容（2026-12-02）。ラクマ・メルカリなど、APIのない出品先の管理画面に、手でコピペするために見る。写真は1枚ずつ保存できる
function contentView(c, u, board) {
  const ls = listingsOf(board, c.code).filter((l) => ['toRegister', 'registered', 'active'].includes(l.status));
  const sites = ls.map((l) => l.site).filter((k, i, a) => a.indexOf(k) === i);
  return `<section class="rounded-xl border bg-white p-5 space-y-4">
    <div class="flex items-start gap-3"><div class="flex-1 min-w-0"><div class="text-xs text-slate-500">登録した内容（コピペ用）</div><div class="font-bold text-lg">${esc(u?.name ?? c.code)}</div>
      <div class="text-sm text-slate-500"><span class="font-mono">${esc(c.code)}</span>　開始価格 ${yen(c.price)}　最低落札価格 ${c.minPrice ? yen(c.minPrice) : '−'}　登録 ${esc(mdTime(c.registeredAt))} ${esc(c.registeredBy ?? '')}</div></div>
      <button class="text-xs underline text-slate-500" data-pp-view-close>閉じる</button></div>
    <div class="grid gap-3" style="grid-template-columns: repeat(${Math.max(1, sites.length)}, minmax(0, 1fr))">${sites.map((k) => {
      const t = textOf(c, k);
      const st = siteOf(k);
      const l = ls.find((x) => x.site === k);
      return `<div class="rounded-lg border p-2 space-y-2 min-w-0"><div class="flex items-center justify-between gap-1"><span class="font-bold">${esc(st?.label ?? k)}</span><span class="text-[10px] rounded px-1 ${l?.status === 'toRegister' ? 'bg-amber-100 text-amber-800' : 'bg-teal-100 text-teal-800'}">${l?.status === 'toRegister' ? '管理画面への登録待ち' : st?.api ? 'APIで登録済み' : '登録済み'}</span></div>
        ${l?.listingNo ? `<div class="text-xs font-mono">${esc(st.noLabel)} ${esc(l.listingNo)}</div>` : ''}
        <div class="text-xs font-bold">タイトル</div><input class="inp !py-1 text-sm" readonly value="${esc(t.title)}" onclick="this.select()" />
        <div class="text-xs font-bold">説明文</div><textarea class="inp text-sm" rows="8" readonly onclick="this.select()">${esc(t.description)}</textarea>
        <div class="flex gap-1"><button class="b b-sec !min-h-[30px] !py-0.5 !px-2 text-xs" data-pp-copy="${k}|title">タイトルをコピー</button><button class="b b-sec !min-h-[30px] !py-0.5 !px-2 text-xs" data-pp-copy="${k}|description">説明文をコピー</button></div>
        ${l?.status === 'toRegister' ? `<button class="b b-pri w-full !min-h-[34px] !py-1 text-sm" data-pp-manual-done="${esc(l.id)}">${esc(st?.label ?? k)}の管理画面に登録した</button>` : ''}</div>`;
    }).join('')}</div>
    <div class="space-y-1"><div class="text-sm font-bold">出品用の写真（${c.photos.length}枚。押すと保存）</div>
      <div class="flex flex-wrap gap-2">${c.photos.map((src, i) => `<a href="${src}" download="${esc(c.code)}_${i + 1}" class="block"><img src="${src}" alt="写真${i + 1}" class="w-24 h-24 rounded object-cover border" /><span class="block text-[10px] text-center text-slate-500">${i === 0 ? 'メイン・' : ''}${i + 1}枚目</span></a>`).join('')}</div></div>
  </section>`;
}

function webMode(rows, board, ps, cyc, pending = []) {
  const units = new Map(rows.map((r) => [r.unit.code, r.unit]));
  const d = ps.open && draftOf(board, ps.open);
  const u = d && units.get(d.code);
  const f = listingForecast(rows, board, dateOf(Date.now()));
  return `<div class="grid lg:grid-cols-[26rem_1fr] gap-4 items-start">
    <div class="space-y-3">
      <section class="rounded-xl border bg-white p-3 space-y-2">${scanBox(ps, 'シールNo.（読取機・手入力してEnter）', f.today.length)}
        <div class="flex flex-wrap items-center gap-1 text-xs"><span class="text-slate-500">デモ：読み取りを試す${helpIcon('デモ用です。押すと、その種類の商品のシールのQRを読み取ったのと同じ動きになります（番号は、いまのデータから選びます）。')}</span>${demoScanCodes(rows, board, pending).map((x) => `<button class="rounded border px-2 py-0.5 ${x.kind === 'ok' ? 'border-teal-600 text-teal-700' : 'text-slate-600'} hover:bg-slate-50" data-pp-demo-scan="${esc(x.code)}" title="${esc(x.code)}">${esc(x.label)}</button>`).join('')}</div></section>
      ${todayList(f, board, ps.open, ps.seal ?? '')}
      ${scheduledList(board, units, cyc)}
    </div>
    ${ps.view && registeredContent(board, ps.view) ? contentView(registeredContent(board, ps.view), units.get(ps.view), board) : d && u ? editor(d, u, board, cyc) : `<section class="rounded-xl border-2 border-dashed bg-white p-10 text-center text-slate-500 space-y-3">
      <div class="text-4xl">📷</div><div class="font-bold text-lg text-slate-700">出品する商品の、シールのQRを読み取るか、左の一覧から選んでください</div>
      <div class="text-sm">ここで、タイトル・説明文・出品用の写真・価格・出品先をそろえます（入力は自動で下書き保存）。<br />そろったら、次の月曜（${weekLabel(cyc.publish)}）の公開に向けて、ヤフオクにAPIで（ラクマ・メルカリは管理画面で）登録します。</div>
      <button class="b b-pri" data-pp-cam>QRで読む</button></section>`}
  </div>`;
}

// ---- 業者へ出荷（アプレ・スターバイヤーズ）-----------------------------------------------
function sheetMode(rows, board, ps) {
  const byCode = new Map(rows.map((r) => [r.unit.code, r]));
  const n = ps.cart.length;
  const site = ps.sites[0] ? siteOf(ps.sites[0]) : null;
  return `<section class="rounded-xl border bg-white p-4 space-y-4 max-w-3xl">
    <h2 class="font-bold text-lg">業者へ出荷${helpIcon('アプレ・スターバイヤーズは、指定の形式の出品リストと、商品を一緒に出荷すると出品になります（ヤフオクでいう出品作業）。\n商品が倉庫を出るので、Webとは同時に出せません（Webで出品中の商品は、取り下げてから出荷します）。')}</h2>
    <div class="space-y-2"><div class="text-sm font-bold">① 出荷する商品を、続けて読み取る</div>${scanBox(ps, 'シールNo.（読取機・手入力してEnter）', unlistedStock(rows, board).length)}
      <div class="rounded-lg border divide-y max-h-80 overflow-y-auto">
        ${n ? ps.cart.map((c) => {
          const r = byCode.get(c.code);
          return `<div class="flex items-center gap-2 p-2"><div class="flex-1 min-w-0"><div class="font-bold text-sm truncate">${esc(r?.unit.name ?? c.code)}</div><div class="text-xs text-slate-500"><span class="font-mono">${esc(c.code)}</span>　原価 ${yen(r?.unit.price)}</div></div>
            <div class="w-36"><span class="text-[11px] text-slate-500">希望価格</span>${moneyInputHtml({ attrs: `data-pp-cart-price="${esc(c.code)}"`, value: c.price, cls: 'inp !py-1 text-right' })}</div>
            <button class="text-slate-400 hover:text-rose-600 px-2 text-lg" data-pp-remove="${esc(c.code)}" aria-label="外す">×</button></div>`;
        }).join('') : '<div class="p-3 text-sm text-slate-400">まだ読み取っていません。</div>'}
      </div>
      ${n ? `<div class="flex justify-between text-xs text-slate-500"><span>${n}点</span><button class="underline" data-pp-clear>すべて外す</button></div>` : ''}</div>
    <div class="space-y-1"><div class="text-sm font-bold">② 出荷先</div>
      <div class="flex gap-1">${activeSites().filter((s) => s.how === 'sheet').map((s) => `<button class="b b-sec !min-h-[40px] !py-1 !px-3 ${ps.sites.includes(s.key) ? 'on' : ''}" data-pp-sheet-site="${s.key}">${esc(s.label)}</button>`).join('')}</div></div>
    <div class="space-y-1"><div class="text-sm font-bold">③ 出品リストを出力して、出荷した記録をつける</div>
      <button class="b b-pri w-full" data-pp-sheet-list ${n && site ? '' : 'disabled'}>${site ? `出品リスト（CSV）を出力して、${esc(site.label)}へ出荷した記録をつける（${n}点）` : '出荷先を選んでください'}</button>
      <div class="text-xs text-slate-500">出力した出品リストを印刷し、商品と一緒に出荷してください（列は仮。指定の形式に合わせます）。</div></div>
  </section>`;
}

// rows: 自分の倉庫の buildRows／board: 出品の記録と準備／ps: { mode: web・sheet, open: 開いている準備の商品No., cart, sites, last }
export function prepTab(rows, board, ps, now = Date.now(), pending = []) {
  const cyc = cycleFor(now);
  return `<div class="text-xs rounded border border-indigo-200 bg-indigo-50 text-indigo-900 p-2">出品したあとの確認は「出品状況」、売れた商品の発送は「発送」へ。ヤフオク・ラクマのAPIはモックです（仮の出品番号を作ります）。</div>
  <div class="flex flex-wrap items-center gap-x-6 gap-y-2">${modeSwitch(ps.mode)}
    <div class="rounded-xl border bg-white px-4 py-2"><div class="text-xs text-slate-500">次の公開（オークション開始）</div><div class="font-bold text-lg">${weekLabel(cyc.publish)} <span class="text-sm font-normal text-slate-500">→ 終了 ${weekLabel(cyc.end)} → 発送 ${weekLabel(cyc.ship)}</span>${helpIcon('週のサイクル: 月曜に公開（オークション開始）→ 日曜に終了 → 次の月曜に発送。\n今週登録した商品は、次の月曜にまとめて公開されます。')}</div></div></div>
  ${ps.mode === 'sheet' ? sheetMode(rows, board, ps) : webMode(rows, board, ps, cyc, pending)}`;
}
