// 経理部のログイン画面（経理担当ごとにログインする。2026-12-03）
import { esc } from '../src/format.js';
import { helpIcon } from '../src/help.js';

export const loginView = (error = '', staffList = []) => `
  <div class="min-h-screen flex items-center justify-center p-4">
    <div class="w-full max-w-sm rounded-2xl border bg-white p-6 space-y-4 shadow">
      <h1 class="font-bold text-xl">経理部 ${helpIcon('経理担当ごとにログインします。入金の確認・経費精算のチェックなどは、ログインした人の名前で記録されます。経理担当は、マスタ管理の「社員」で登録します。')}</h1>
      ${error ? `<div class="rounded bg-rose-50 border border-rose-300 p-2 text-sm font-bold text-rose-700" role="alert">${esc(error)}</div>` : ''}
      <label class="text-sm font-bold block">ログインID<input class="inp mt-1 font-normal" data-login-id placeholder="例: ac01" autocomplete="username" autocapitalize="none" /></label>
      <label class="text-sm font-bold block">パスワード<input class="inp mt-1 font-normal" type="password" data-login-pw autocomplete="current-password" /></label>
      <button class="b b-pri w-full" data-login>ログイン</button>
      <details class="rounded border border-dashed border-slate-300 p-2 text-xs text-slate-400"><summary class="demo-only cursor-pointer">アカウント</summary>
        <div class="mt-1 space-y-0.5">${staffList.map((s) => `<div><b class="font-mono">${esc(s.loginId)}</b> ${esc(s.name)}</div>`).join('')}</div></details>
    </div>
  </div>`;
