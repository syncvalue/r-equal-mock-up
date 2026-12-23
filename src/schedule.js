import { reservationEvents, loadMovedIds } from './reservations.js';

// 訪問予定（静的なダミーデータ）。日付は「今日からの日数」で持ち、常に今日を起点に3日分を表示する。
export const OFFICE = { name: '営業所', address: '大阪府大阪市天王寺区上汐5丁目1-1', lat: 34.6623, lng: 135.5174 };

const c = (name, kana, phone, zip, address, occupation, birth) => ({ name, kana, phone, zip, address, occupation, birth });

// 訪問先は、実在する施設の住所・座標（Googleマップで検索できる場所）。お客様の氏名・電話は架空。
export const EVENTS = [
  { id: 'ev-0-1', userId: 'u01', day: 0, start: '10:00', end: '11:30', receptionNo: 'CC-20261020-0042', receivedAt: '2026/10/20 09:42', operator: '佐藤', apType: '新',
    items: '貴金属・切手', memo: '1階エントランスでお待ちください。', lat: 34.6462, lng: 135.5138,
    gender: 'm', customer: c('山田 太郎', 'ヤマダ タロウ', '090-1234-5678', '545-6016', '大阪府大阪市阿倍野区阿倍野筋1-1-43（あべのハルカス）', '会社員', '1975-04-12') },
  { id: 'ev-0-2', userId: 'u01', day: 0, start: '13:00', end: '14:00', receptionNo: 'CC-20261020-0047', receivedAt: '2026/10/20 11:05', operator: '佐藤', apType: '再',
    items: '貴金属（ネックレス・指輪）', memo: '前回ご利用のお客様。', lat: 34.6525, lng: 135.5063,
    gender: 'f', customer: c('中村 花子', 'ナカムラ ハナコ', '080-2345-6789', '556-0002', '大阪府大阪市浪速区恵美須東1-18-6（通天閣）', '自営', '1962-09-03') },
  { id: 'ev-0-3', userId: 'u01', day: 0, start: '15:30', end: '17:00', receptionNo: 'CC-20261020-0051', receivedAt: '2026/10/20 13:20', operator: '渡辺', apType: '新',
    items: '衣類・ネクタイ・靴', memo: 'ご夫婦で同席予定。', lat: 34.6873, lng: 135.5262,
    gender: 'm', customer: c('小林 悟', 'コバヤシ サトル', '070-3456-7890', '540-0002', '大阪府大阪市中央区大阪城1-1（大阪城天守閣）', '会社員', '1980-01-27') },
  { id: 'ev-1-1', userId: 'u01', day: 1, start: '10:30', end: '12:00', receptionNo: 'CC-20261020-0058', receivedAt: '2026/10/20 15:02', operator: '佐藤', apType: '新',
    items: '商品券・テレカ', memo: '', lat: 34.7055, lng: 135.49,
    gender: 'f', customer: c('加藤 恵', 'カトウ メグミ', '090-4567-8901', '531-6023', '大阪府大阪市北区大淀中1-1-88（梅田スカイビル）', 'パート', '1971-06-18') },
  { id: 'ev-1-2', userId: 'u01', day: 1, start: '14:00', end: '15:00', receptionNo: 'CC-20261020-0061', receivedAt: '2026/10/20 16:30', operator: '渡辺', apType: '再',
    items: '金の地金', memo: 'K24のインゴットを数本。事前に重さの連絡あり。', lat: 34.8083, lng: 135.5321,
    gender: 'm', customer: c('吉田 修', 'ヨシダ オサム', '080-5678-9012', '565-0826', '大阪府吹田市千里万博公園1-1（万博記念公園）', '自営', '1958-11-09') },
  { id: 'ev-1-3', userId: 'u01', day: 1, start: '16:00', end: '17:30', receptionNo: 'CC-20261020-0064', receivedAt: '2026/10/20 17:10', operator: '佐藤', apType: '新',
    items: '貴金属', memo: '', lat: 34.7855, lng: 135.4382,
    gender: 'f', customer: c('松本 里美', 'マツモト サトミ', '070-6789-0123', '560-0036', '大阪府豊中市蛍池西町3-555（大阪国際空港）', '無職', '1949-03-22') },
  { id: 'ev-2-1', userId: 'u01', day: 2, start: '11:00', end: '12:00', receptionNo: 'CC-20261021-0003', receivedAt: '2026/10/21 09:15', operator: '佐藤', apType: '新',
    items: '記念硬貨・収入印紙', memo: '', lat: 34.6545, lng: 135.429,
    gender: 'm', customer: c('井上 誠', 'イノウエ マコト', '090-7890-1234', '552-0022', '大阪府大阪市港区海岸通1-1-10（海遊館）', '会社員', '1990-08-14') },
  { id: 'ev-2-2', userId: 'u01', day: 2, start: '13:30', end: '15:00', receptionNo: 'CC-20261021-0006', receivedAt: '2026/10/21 10:40', operator: '渡辺', apType: '再',
    items: '金券・ジュエリー', memo: '', lat: 34.6654, lng: 135.4323,
    gender: 'f', customer: c('木村 陽子', 'キムラ ヨウコ', '080-8901-2345', '554-0031', '大阪府大阪市此花区桜島2-1-33（ユニバーサル・スタジオ・ジャパン）', '自営', '1968-12-05') },
];

// 他の鑑定士の本日の予定（査定部の訪問一覧で見るためのダミー）。demoStatus は訪問状況の見本（done=完了／visiting=訪問中／notyet=まだ）で、
// 鑑定士ごとに「午前に完了 → 午後はまだ」と自然に並ぶようにしている。1件目を完了にし、鈴木 一郎の最初の予定（10:00）より前に収めている
// ダミーのお客様の性別（配車確定の帯に出す）
const GENDER = { '林 千里': 'f', '青木 隆': 'm', '岡田 美穂': 'f', '石井 由紀': 'f', '村上 彩': 'f', '清水 拓也': 'm', '佐野 健': 'm', '中川 美和': 'f', '田村 恵': 'f' };
const d0 = (id, userId, start, end, n, operator, apType, items, lat, lng, customer, demoStatus) => ({
  id, userId, dummy: true, demoStatus, day: 0, start, end, receptionNo: `CC-20261020-${String(n).padStart(4, '0')}`, receivedAt: '2026/10/20 10:00', operator, apType, items, memo: '', lat, lng, customer, gender: GENDER[customer.name],
});
EVENTS.push(
  d0('ev-0-d2', 'u02', '14:00', '15:00', 72, '渡辺', '新', '商品券', 34.6925, 135.4912, c('林 千里', 'ハヤシ チサト', '080-1111-2202', '530-0005', '大阪府大阪市北区中之島4-2-1（大阪市立科学館）', 'パート', '1966-07-30'), 'notyet'),
  d0('ev-0-d3', 'u03', '09:00', '09:45', 73, '佐藤', '新', 'ジュエリー', 34.7055, 135.4934, c('青木 隆', 'アオキ タカシ', '070-1111-2203', '530-0011', '大阪府大阪市北区大深町4-1（グランフロント大阪）', '自営', '1972-10-05'), 'done'),
  d0('ev-0-d4', 'u03', '15:00', '16:00', 74, '渡辺', '新', '衣類', 34.6648, 135.5018, c('岡田 美穂', 'オカダ ミホ', '090-1111-2204', '542-8510', '大阪府大阪市中央区難波5-1-5（なんばパークス）', '会社員', '1985-12-19'), 'notyet'),
  d0('ev-0-d6', 'u06', '13:30', '14:30', 76, '渡辺', '再', '貴金属（K18）', 34.6913, 135.183, c('石井 由紀', 'イシイ ユキ', '070-1111-2206', '650-8570', '兵庫県神戸市中央区加納町6-5-1（神戸市役所）', '会社員', '1974-03-08'), 'notyet'),
  d0('ev-0-d7', 'u07', '09:30', '10:30', 77, '佐藤', '新', 'ネクタイ・靴', 34.7392, 135.3607, c('村上 彩', 'ムラカミ アヤ', '090-1111-2207', '663-8204', '兵庫県西宮市高松町14-2（阪急西宮ガーデンズ）', 'パート', '1969-09-14'), 'visiting'),
  d0('ev-0-d8', 'u07', '16:00', '17:00', 78, '渡辺', '新', '切手・ハガキ', 34.7211, 135.3613, c('清水 拓也', 'シミズ タクヤ', '080-1111-2208', '663-8152', '兵庫県西宮市甲子園町1-82（阪神甲子園球場）', '会社員', '1992-06-02'), 'notyet'),
);

// 静的なダミーの予定に、コールセンターが確定した予約を加えたもの
const allEvents = () => { const moved = new Set(loadMovedIds()); return [...EVENTS.filter((e) => !moved.has(e.id)), ...reservationEvents()]; }; // 配車係が動かした予定は、元の位置から外す
export const eventsOfDay = (day, userId = null) => allEvents().filter((e) => e.day === day && (!userId || e.userId === userId)).sort((a, b) => a.start.localeCompare(b.start));
export const eventById = (id) => allEvents().find((e) => e.id === id);
export const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
export const dayDate = (day, now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + day);

// 前日の予定（実績）。予定表の左側に表示する。past は訪問の結果（買取明細・不在などの結果・評価）
const p1 = (id, start, end, n, items, lat, lng, customer, past) => ({
  id, userId: 'u01', day: -1, start, end, receptionNo: `CC-20261019-${String(n).padStart(4, '0')}`, receivedAt: '2026/10/19 09:00', operator: '佐藤', apType: '新', items, memo: '', lat, lng, customer, past, gender: GENDER[customer.name],
});
EVENTS.push(
  p1('ev-m1-1', '10:00', '11:30', 31, '金券', 34.6873, 135.5262, c('佐野 健', 'サノ ケン', '090-2222-3101', '540-0002', '大阪府大阪市中央区大阪城1-1（大阪城天守閣）', '会社員', '1977-03-05'), {
    items: [{ name: 'ルイ・ヴィトン ネヴァーフル MM', rank: 'A', qty: 1, price: 145000, sell: true }, { name: 'ルイ・ヴィトン ポシェット', rank: 'B', qty: 1, price: 40000, sell: true }], propose: 'yes',
    eval: { overall: 4, memo: '次回は記念硬貨も見たいとのこと。' } }),
  p1('ev-m1-2', '13:30', '14:30', 32, '貴金属', 34.6545, 135.429, c('中川 美和', 'ナカガワ ミワ', '080-2222-3102', '552-0022', '大阪府大阪市港区海岸通1-1-10（海遊館）', 'パート', '1968-08-21'), {
    items: [], outcome: { type: 'absent', memo: 'チャイム・電話ともに応答なし。不在票を投函。' } }),
  p1('ev-m1-3', '16:00', '17:00', 33, 'プラチナ', 34.7055, 135.49, c('田村 恵', 'タムラ メグミ', '070-2222-3103', '531-6023', '大阪府大阪市北区大淀中1-1-88（梅田スカイビル）', '自営', '1960-12-02'), {
    items: [{ name: 'オメガ シーマスタ', rank: 'B', qty: 1, price: 420000, sell: true }, { name: 'セイコー プレザージュ', rank: 'C', qty: 1, price: 30000, sell: false }], propose: 'no' }), // 評価は未登録（予定表で、未登録の見た目を確認できるように）
);

// 受電時のヒアリング内容（コールセンターのオペレーターが、お客様から電話口で聞き取った内容）。鑑定士が訪問前に確認する。
// trigger=来電のきっかけ／attendee=当日の立会い／wants=売りたいもの／large=大型品・その他／notes=訪問時の注意
const HEARING = {
  'ev-0-1': { trigger: 'チラシ（10/12 新聞折込）を見て', attendee: 'ご本人', wants: '貴金属 3点（K18 のネックレス・Pt900 の指輪）、切手シート 2冊',
    large: 'ベビーカー・ゴルフクラブも売れるか質問あり。「状態を見て買取可能」とご案内済み', notes: '1階エントランスで待ち合わせ。電話は午前中がつながりやすい' },
  'ev-0-2': { trigger: '前回ご利用（7月）。ご自身からのご連絡', attendee: 'ご本人。娘様も同席予定', wants: '貴金属・ジュエリー（お母様の形見のネックレス、指輪 5点ほど）',
    large: 'なし', notes: '前回ご利用のお客様。ご納得いただけない場合は、無理に勧めないこと' },
  'ev-0-3': { trigger: 'ネット検索（買取比較サイト）', attendee: 'ご夫婦で同席。奥様は金額に厳しめ', wants: 'ご主人の衣類（スーツ 5着・ネクタイ 10本）、靴 3足',
    large: '冷蔵庫・洗濯機は買取対象外とご説明済み（ご了承）', notes: '駐車はコインパーキング。ご夫婦で同席予定' },
  'ev-1-1': { trigger: '知人の紹介（山田様）', attendee: 'ご本人', wants: '商品券（百貨店の券を数枚）、テレカ 20枚ほど',
    large: 'なし', notes: '紹介元の山田様にも、お礼のご連絡をすること' },
  'ev-1-2': { trigger: '前回ご利用（8月）', attendee: 'ご本人', wants: '金の地金（K24 のインゴットを数本。事前に重さの連絡あり）',
    large: '地金の購入時の書類（保証書）の有無を確認してほしい', notes: '前回、価格交渉が強かった。相場を調べてから訪問すること' },
  'ev-1-3': { trigger: 'テレビCMを見て', attendee: 'ご主人（奥様は不在がち）', wants: '貴金属（金のネックレス・インゴット風のもの）',
    large: '金の延べ棒は、純度の確認が必要とご案内済み', notes: '空港近くのため、駐車場所を事前に電話で確認すること' },
};

const H_TRIGGER = ['チラシ（新聞折込）を見て', 'ネット検索（買取比較サイト）', '知人の紹介', 'テレビCMを見て', '前回ご利用のため、ご自身から'];
const H_ATTENDEE = ['ご本人', 'ご本人', 'ご主人（奥様は不在がち）', '奥様', 'ご本人。ご家族（息子様）も同席予定'];
const H_LARGE = ['なし', 'なし', '大きな物（家具・自転車など）も売れるか質問あり。「状態を見て判断」とご案内済み', '大型家電は買取対象外とご説明済み（ご了承）'];
const hashOf = (id) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

export function hearingOf(e) {
  if (e.hearing) return e.hearing; // コールセンターの受付で入力された内容
  if (HEARING[e.id]) return HEARING[e.id];
  const h = hashOf(e.id);
  return {
    trigger: H_TRIGGER[h % H_TRIGGER.length], attendee: H_ATTENDEE[(h >> 3) % H_ATTENDEE.length], wants: `${e.items}（点数は、訪問時に確認）`,
    large: H_LARGE[(h >> 5) % H_LARGE.length], notes: e.memo || '特になし',
  };
}
