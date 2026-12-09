// 115/12/10 BNI長冠軍分會座位表
// 領導團隊：主席 古又帆、副主席 黃子宜、活動 陳泓睿、財務秘書 田謦蓉、教育協調 程睿紳（同 12/03）
// 資訊組（12/09 11:44 資訊組公布，更正後的版本）：值日生 林子晏  音控 韓政諺  攝影 林道元（中間走道 二排7）
// 來賓 3 位（阿麒接龍簿，來賓接待組 12/09 16:34 那版；來賓正後方為對應執事）
//   賓1 陳躍中（木工，引薦 陳志誠，關係 4 / 意願 2，聽簡報、認識工程組）／ 執事 陳志誠
//   賓2 陳福生（油漆，引薦 陳志誠，關係 4 / 意願 2，聽簡報、認識工程組）／ 執事 邱柏瀚（jerry）
//   賓3 譚百合 Jasmin（阿根廷探戈老師，引薦 梁文齡，關係 3 / 意願 1，想認識圓頭音樂、塔羅柏詠、UV佳琪）／ 執事 黎士銓
//   艾麗蓉 Eliza 生病改約下一次（接龍打 ❌），不排
// 引薦人 陳志誠 坐二排2：賓1 正後方、賓2 正前方（同一排長椅）；梁文齡 坐三排1，賓3 正前方
// 林家均 固定一排靠前（靠門口那排，戴宇星 12/09 交代，擁有者 12/10 確認），坐賓1 對面
// 黃佳琪 這週由代理人出席
// 新夥伴（小樹 12/03 交代）：李茜芸 坐在副導師 黎士銓 旁邊（三排4）；陳建業 坐在導師 邱柏瀚 旁邊（二排5）
// 新會員 陳軾 坐在導師 王柏詠 正後方；陳平 坐在導師 蘇冠霖 正後方
// Mina 陳宜均固定 音控正後方（g-2-3）
// 代理人（網站登記）：黃佳琪（鴨鴨）、黃杰（李瑋豪）
// 英雄榜（12/04 公開討論區、資訊組公布）：家均 👉 宇星 👉 孟婷 👉 又帆 ／ 睿紳 👉 建豐 👉 泓睿
//
// 其他會員順序沿用 12/03（12/03 沒有 layout 檔，以正式站 12/03 座位表為準）
// 物理場地：欄0+1 = 第一排長桌（面對面），欄2+3 = 第二排長桌（面對面）

import { Roster, SeatingLayout } from '@/types/seating';

export const ROSTER_1210: Roster = {
  hostTeam: [
    { role: '活動協調', name: '陳泓睿' },
    { role: '財務秘書', name: '田謦蓉' },
    { role: '主席',    name: '古又帆' },
    { role: '副主席',  name: '黃子宜' },
    { role: '教育協調', name: '程睿紳' },
  ],

  sound: '韓政諺',
  duty:  '林子晏',

  guests: [
    { number: '賓1', guestName: '陳躍中', hostName: '陳志誠' },
    { number: '賓2', guestName: '陳福生', hostName: '邱柏瀚' },
    { number: '賓3', guestName: '譚百合', hostName: '黎士銓' },
  ],

  members: [
    '林家均', '王柏詠', '陳軾', '梁文齡',
    '李茜芸', '陳宜均', '郭子郁', '陳建業',
    '王致崴', '馬廷軒', '吳振綱', '張媁淇',
    '蘇子茵', '邱孟婷', '蘇冠霖', '戴宇星',
    '洪麗卿', '林道元', '陳平', '叢晧日',
    '林育群', '王建豐', '譚旭良', '戴嘉慧',
    '陳俊鳴', '黃嘉琪', '林塏秢', '黃柔涵',
  ],

  proxies: ['黃佳琪', '黃杰'],

  industryChains: [],

  heroes: ['林家均', '戴宇星', '邱孟婷', '古又帆', '程睿紳', '王建豐', '陳泓睿'],
};

export const LAYOUT_1210: SeatingLayout = {
  topRoles: [
    { id: 'top-活動協調', name: '陳泓睿', role: '活動協調', isGuest: false },
    { id: 'top-財務秘書', name: '田謦蓉', role: '財務秘書', isGuest: false },
    { id: 'top-主席',    name: '古又帆', role: '主席',     isGuest: false },
    { id: 'top-副主席',  name: '黃子宜', role: '副主席',   isGuest: false },
    { id: 'top-教育協調', name: '程睿紳', role: '教育協調', isGuest: false },
  ],

  mainGrid: [
    // 列 0：林家均(固定一排靠前，靠門口) / 賓1 / 梁文齡(引薦·賓3，賓3 正前方) / 林子晏(值日生)
    [
      { id: 'g-0-0', name: '林家均', isGuest: false },
      { id: 'g-0-1', name: '陳躍中', isGuest: true, guestNumber: '賓1' },
      { id: 'g-0-2', name: '梁文齡', isGuest: false },
      { id: 'g-0-3', name: '林子晏', isGuest: false, isDuty: true },
    ],
    // 列 1：王柏詠 / 陳志誠(執·賓1，引薦·賓1、賓2) / 賓3 / 韓政諺(音控)
    [
      { id: 'g-1-0', name: '王柏詠', isGuest: false },
      { id: 'g-1-1', name: '陳志誠', isGuest: false, isHost: true, hostFor: '賓1' },
      { id: 'g-1-2', name: '譚百合', isGuest: true, guestNumber: '賓3' },
      { id: 'g-1-3', name: '韓政諺', isGuest: false, isSound: true },
    ],
    // 列 2：陳軾(王柏詠正後方) / 賓2(緊鄰引薦人陳志誠) / 黎士銓(執·賓3) / 陳宜均(Mina 固定，音控正後方)
    [
      { id: 'g-2-0', name: '陳軾', isGuest: false },
      { id: 'g-2-1', name: '陳福生', isGuest: true, guestNumber: '賓2' },
      { id: 'g-2-2', name: '黎士銓', isGuest: false, isHost: true, hostFor: '賓3' },
      { id: 'g-2-3', name: '陳宜均', isGuest: false },
    ],
    // 列 3：郭子郁 / 邱柏瀚(執·賓2) / 李茜芸(新夥伴，黎士銓旁邊) / 王致崴
    [
      { id: 'g-3-0', name: '郭子郁', isGuest: false },
      { id: 'g-3-1', name: '邱柏瀚', isGuest: false, isHost: true, hostFor: '賓2' },
      { id: 'g-3-2', name: '李茜芸', isGuest: false },
      { id: 'g-3-3', name: '王致崴', isGuest: false },
    ],
    // 列 4：馬廷軒 / 陳建業(新會員，導師邱柏瀚旁邊) / 吳振綱 / 張媁淇
    [
      { id: 'g-4-0', name: '馬廷軒', isGuest: false },
      { id: 'g-4-1', name: '陳建業', isGuest: false },
      { id: 'g-4-2', name: '吳振綱', isGuest: false },
      { id: 'g-4-3', name: '張媁淇', isGuest: false },
    ],
    // 列 5：蘇子茵 / 邱孟婷 / 蘇冠霖 / 戴宇星
    [
      { id: 'g-5-0', name: '蘇子茵', isGuest: false },
      { id: 'g-5-1', name: '邱孟婷', isGuest: false },
      { id: 'g-5-2', name: '蘇冠霖', isGuest: false },
      { id: 'g-5-3', name: '戴宇星', isGuest: false },
    ],
    // 列 6：洪麗卿 / 林道元(攝影，中間走道靠後) / 陳平(蘇冠霖正後方) / 叢晧日
    [
      { id: 'g-6-0', name: '洪麗卿', isGuest: false },
      { id: 'g-6-1', name: '林道元', isGuest: false, isPhoto: true },
      { id: 'g-6-2', name: '陳平', isGuest: false },
      { id: 'g-6-3', name: '叢晧日', isGuest: false },
    ],
    // 列 7：林育群 / 王建豐 / 譚旭良 / 戴嘉慧
    [
      { id: 'g-7-0', name: '林育群', isGuest: false },
      { id: 'g-7-1', name: '王建豐', isGuest: false },
      { id: 'g-7-2', name: '譚旭良', isGuest: false },
      { id: 'g-7-3', name: '戴嘉慧', isGuest: false },
    ],
    // 列 8：陳俊鳴 / 黃嘉琪 / 林塏秢 / 黃柔涵
    [
      { id: 'g-8-0', name: '陳俊鳴', isGuest: false },
      { id: 'g-8-1', name: '黃嘉琪', isGuest: false },
      { id: 'g-8-2', name: '林塏秢', isGuest: false },
      { id: 'g-8-3', name: '黃柔涵', isGuest: false },
    ],
    // 列 9：(空) / 黃佳琪(代理 鴨鴨) / 黃杰(代理 李瑋豪) / (空)
    [
      null,
      { id: 'g-9-1', name: '黃佳琪', isGuest: false, role: '代理' },
      { id: 'g-9-2', name: '黃杰', isGuest: false, role: '代理' },
      null,
    ],
  ],

  sidebar: [],
};
