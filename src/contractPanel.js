// 契約書の作成・本人確認（本システムの中で行う。電子サインは本システムに組み込む予定）。
// 鑑定士タブレットの送信・終了の画面（TAB-28）で使う。①本人確認書類の登録 ②契約書のプレビュー・印刷。
// 契約の記録は loadContracts／upsertContract（src/store.js）。契約書の様式は contractFormHtml（gmosign/contractForm.js を流用）。
import { ID_TYPES } from './data.js';
import { kycPhotos } from './kyc.js';
import { helpIcon } from './help.js';
import { fmtDateTime, esc } from './format.js';

export const KYC_SIDES = ['表面', '裏面'];
export const CONTRACT_COPIES = ['会社控え', 'お客様控え'];
export const blankKycDraft = () => ({ type: ID_TYPES[0], photos: ['', ''] });

export const DUMMY_ID_PHOTO = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" rx="14" fill="#e2e8f0"/><circle cx="70" cy="80" r="32" fill="#94a3b8"/><rect x="120" y="55" width="160" height="14" fill="#94a3b8"/><rect x="120" y="85" width="120" height="14" fill="#94a3b8"/><text x="20" y="175" font-size="20" fill="#475569">DUMMY ID</text></svg>');

const kycForm = (draft) => `
  <select class="field !py-2" data-kyc-type>${ID_TYPES.map((t) => `<option${t === draft.type ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>
  <div class="grid grid-cols-2 gap-2">${KYC_SIDES.map((side, i) => `
    <div class="space-y-1 text-center"><div class="text-sm font-bold">${side}${i ? '（任意）' : '（必須）'}</div>
      ${draft.photos[i]
        ? `<img src="${draft.photos[i]}" alt="${side}" class="h-20 mx-auto rounded border" /><button class="text-xs text-slate-700 underline" data-action="kyc-clear" data-i="${i}">撮り直す</button>`
        : `<label class="btn btn-secondary cursor-pointer block !min-h-[44px] !py-1">撮影・選択<input type="file" accept="image/*" capture="environment" class="hidden" data-kyc-file="${i}" /></label>`}</div>`).join('')}</div>
  <div class="flex gap-2"><button class="btn btn-primary flex-1 !min-h-[44px] !py-1" data-action="kyc-save" ${draft.photos[0] ? '' : 'disabled'}>登録する</button>
    <button class="demo-only" data-action="kyc-dummy">ダミー画像（2枚）で登録</button></div>`;

// c: 契約の記録。draft: 登録前の本人確認書類の入力
export function contractPanelHtml(c, draft) {
  if (!c) return '<p class="text-slate-500">契約が見つかりません。</p>';
  const printed = c.status === '印刷済み';
  return `
  <div class="space-y-2 text-left">
    <h3 class="font-bold">① 本人確認書類の登録</h3>
    ${c.kyc
      ? `<p class="text-teal-700 font-bold text-sm">✓ 登録済み：${esc(c.kyc.type)}（${kycPhotos(c.kyc).length}枚）</p>
         <div class="flex gap-2">${kycPhotos(c.kyc).map((p, i) => `<img src="${p}" alt="本人確認書類（${KYC_SIDES[i]}）" class="h-16 rounded border" />`).join('')}</div>`
      : kycForm(draft)}
    <h3 class="font-bold pt-1">② 契約書の印刷${helpIcon('印刷した契約書に、お客様がボールペンで「チェック項目への記入」と「署名」をします。')}</h3>
    ${!c.kyc
      ? '<p class="text-slate-400 text-sm">本人確認書類を登録すると、印刷できます。</p>'
      : `${printed ? `<p class="text-teal-700 font-bold text-sm">✓ 印刷済み（${fmtDateTime(c.printedAt)}）</p>` : ''}
         <div class="flex gap-2"><button class="btn btn-secondary flex-1 !min-h-[44px] !py-1" data-action="contract-preview">プレビュー</button>
         <button class="btn btn-primary flex-1 !min-h-[44px] !py-1" data-action="contract-print">${printed ? '再印刷' : '印刷（会社控え・お客様控え）'}</button></div>`}
  </div>`;
}
