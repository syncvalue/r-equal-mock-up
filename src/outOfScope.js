// 見積もり範囲外の機能の、非表示の切り替え（2026-12-15）。
// 要件としては残す（docs/FUTURE_REQUIREMENTS.md の R-11）。画面のコードとデータも残し、ここの印を外せば、また表示される。
export const OUT_OF_SCOPE = Object.freeze({
  authConsult: '真贋の相談（倉庫→査定部）',
  receipt: '入金管理（経理部。落札済みの商品の入金の確認）',
  listingSites: '出品先マスタ',
  analytics: 'データ分析（準備中の画面）',
});
export const isHidden = (key) => Object.hasOwn(OUT_OF_SCOPE, key);
