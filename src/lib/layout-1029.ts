// 115/10/29 BNI長冠軍分會座位表
// 領導團隊（同 10/22）：主席 黃子宜（古又帆出國代理）、副主席 叢晧日（叢導代理）、
//          教育協調 黎士銓、秘書 田謦蓉、活動 陳泓睿
// 資訊組：值日生 郭子郁  音控 韓政諺  攝影 林子晏
// 來賓 7 位（格局同 10/15：來賓正後方為對應執事）
//   賓1 譚旭良（企業金融，引薦 馬廷軒）／ 執事 蘇子茵
//   賓2 陳冠豪（LED燈具，引薦 馬廷軒）／ 執事 馬廷軒
//   賓3 林鉯恩（美睫業，引薦 黃子宜）／ 執事 邱柏瀚（原定 Mecco，Mecco 本週代理）
//   賓4 施愉馨（房地產改建，引薦 黃子宜）／ 執事 邱孟婷
//   賓5 蘇逸君（健康餐 雞探美丸，引薦 馬廷軒）／ 執事 王柏詠
//   賓6 許欣茹（合盛管顧，引薦 蝸牛外送平台）／ 執事 蘇冠霖（小樹）
//   賓7 劉怡心（生技醫藥，引薦 馬廷軒）／ 執事 林家均
// 新會員陳軾、陳平坐在導師（王柏詠、蘇冠霖）正後方
// Mina 陳宜均固定 4-3（音控正後方 g-2-3）
// 代理人（排最後）：網站登記 張媁淇（吳岳樵）、林塏秢（林博彥）、梁文齡（馮羿嘉）；
//                  另有 黃嘉琪、戴宇星、古又帆
// 英雄榜：家均 👉 泓睿 👉 黃杰 👉 孟婷 👉 子茵 👉 道元
//
// 其他會員順序沿用 10/22
// 物理場地：欄0+1 = 第一排長桌（面對面），欄2+3 = 第二排長桌（面對面）

import { Roster, SeatingLayout } from '@/types/seating';

export const ROSTER_1029: Roster = {
  hostTeam: [
    { role: '活動協調', name: '陳泓睿' },
    { role: '財務秘書', name: '田謦蓉' },
    { role: '主席',    name: '黃子宜' },
    { role: '副主席',  name: '叢晧日' },
    { role: '教育協調', name: '黎士銓' },
  ],

  sound: '韓政諺',
  duty:  '郭子郁',

  guests: [
    { number: '賓1', guestName: '譚旭良', hostName: '蘇子茵' },
    { number: '賓2', guestName: '陳冠豪', hostName: '馬廷軒' },
    { number: '賓3', guestName: '林鉯恩', hostName: '邱柏瀚' },
    { number: '賓4', guestName: '施愉馨', hostName: '邱孟婷' },
    { number: '賓5', guestName: '蘇逸君', hostName: '王柏詠' },
    { number: '賓6', guestName: '許欣茹', hostName: '蘇冠霖' },
    { number: '賓7', guestName: '劉怡心', hostName: '林家均' },
  ],

  members: [
    '陳宜均', '林子晏',
    '陳軾', '陳平', '吳振綱',
    '陳志誠', '程睿紳', '黃佳琪',
    '林育群', '洪麗卿', '戴嘉慧', '洪宗宏',
    '林道元', '王建豐', '黃柔涵', '陳俊鳴',
    '王致崴', '黃杰',
  ],

  proxies: ['張媁淇', '林塏秢', '梁文齡', '黃嘉琪', '戴宇星', '古又帆'],

  industryChains: [],

  heroes: ['林家均', '陳泓睿', '黃杰', '邱孟婷', '蘇子茵', '林道元'],
};

export const LAYOUT_1029: SeatingLayout = {
  topRoles: [
    { id: 'top-活動協調', name: '陳泓睿', role: '活動協調', isGuest: false },
    { id: 'top-財務秘書', name: '田謦蓉', role: '財務秘書', isGuest: false },
    { id: 'top-主席',    name: '黃子宜', role: '主席',     isGuest: false },
    { id: 'top-副主席',  name: '叢晧日', role: '副主席',   isGuest: false },
    { id: 'top-教育協調', name: '黎士銓', role: '教育協調', isGuest: false },
  ],

  mainGrid: [
    // 列 0：賓1 / 賓2 / 賓3 / 郭子郁(值日生)
    [
      { id: 'g-0-0', name: '譚旭良', isGuest: true, guestNumber: '賓1' },
      { id: 'g-0-1', name: '陳冠豪', isGuest: true, guestNumber: '賓2' },
      { id: 'g-0-2', name: '林鉯恩', isGuest: true, guestNumber: '賓3' },
      { id: 'g-0-3', name: '郭子郁', isGuest: false, isDuty: true },
    ],
    // 列 1：蘇子茵(執·賓1) / 馬廷軒(執·賓2) / 邱柏瀚(執·賓3) / 韓政諺(音控)
    [
      { id: 'g-1-0', name: '蘇子茵', isGuest: false, isHost: true, hostFor: '賓1' },
      { id: 'g-1-1', name: '馬廷軒', isGuest: false, isHost: true, hostFor: '賓2' },
      { id: 'g-1-2', name: '邱柏瀚', isGuest: false, isHost: true, hostFor: '賓3' },
      { id: 'g-1-3', name: '韓政諺', isGuest: false, isSound: true },
    ],
    // 列 2：賓4 / 賓5 / 賓6 / 陳宜均(Mina 固定，音控正後方)
    [
      { id: 'g-2-0', name: '施愉馨', isGuest: true, guestNumber: '賓4' },
      { id: 'g-2-1', name: '蘇逸君', isGuest: true, guestNumber: '賓5' },
      { id: 'g-2-2', name: '許欣茹', isGuest: true, guestNumber: '賓6' },
      { id: 'g-2-3', name: '陳宜均', isGuest: false },
    ],
    // 列 3：邱孟婷(執·賓4) / 王柏詠(執·賓5) / 蘇冠霖(執·賓6) / 林子晏(攝影)
    [
      { id: 'g-3-0', name: '邱孟婷', isGuest: false, isHost: true, hostFor: '賓4' },
      { id: 'g-3-1', name: '王柏詠', isGuest: false, isHost: true, hostFor: '賓5' },
      { id: 'g-3-2', name: '蘇冠霖', isGuest: false, isHost: true, hostFor: '賓6' },
      { id: 'g-3-3', name: '林子晏', isGuest: false, isPhoto: true },
    ],
    // 列 4：賓7 / 陳軾(王柏詠正後方) / 陳平(蘇冠霖正後方) / 吳振綱
    [
      { id: 'g-4-0', name: '劉怡心', isGuest: true, guestNumber: '賓7' },
      { id: 'g-4-1', name: '陳軾', isGuest: false },
      { id: 'g-4-2', name: '陳平', isGuest: false },
      { id: 'g-4-3', name: '吳振綱', isGuest: false },
    ],
    // 列 5：林家均(執·賓7) / 陳志誠 / 程睿紳 / 黃佳琪
    [
      { id: 'g-5-0', name: '林家均', isGuest: false, isHost: true, hostFor: '賓7' },
      { id: 'g-5-1', name: '陳志誠', isGuest: false },
      { id: 'g-5-2', name: '程睿紳', isGuest: false },
      { id: 'g-5-3', name: '黃佳琪', isGuest: false },
    ],
    // 列 6：林育群 / 洪麗卿 / 戴嘉慧 / 洪宗宏
    [
      { id: 'g-6-0', name: '林育群', isGuest: false },
      { id: 'g-6-1', name: '洪麗卿', isGuest: false },
      { id: 'g-6-2', name: '戴嘉慧', isGuest: false },
      { id: 'g-6-3', name: '洪宗宏', isGuest: false },
    ],
    // 列 7：林道元 / 王建豐 / 黃柔涵 / 陳俊鳴
    [
      { id: 'g-7-0', name: '林道元', isGuest: false },
      { id: 'g-7-1', name: '王建豐', isGuest: false },
      { id: 'g-7-2', name: '黃柔涵', isGuest: false },
      { id: 'g-7-3', name: '陳俊鳴', isGuest: false },
    ],
    // 列 8：王致崴 / 黃杰 / 張媁淇(代理) / 林塏秢(代理)
    [
      { id: 'g-8-0', name: '王致崴', isGuest: false },
      { id: 'g-8-1', name: '黃杰', isGuest: false },
      { id: 'g-8-2', name: '張媁淇', isGuest: false, role: '代理' },
      { id: 'g-8-3', name: '林塏秢', isGuest: false, role: '代理' },
    ],
    // 列 9：梁文齡(代理) / 黃嘉琪(代理) / 戴宇星(代理) / 古又帆(代理)
    [
      { id: 'g-9-0', name: '梁文齡', isGuest: false, role: '代理' },
      { id: 'g-9-1', name: '黃嘉琪', isGuest: false, role: '代理' },
      { id: 'g-9-2', name: '戴宇星', isGuest: false, role: '代理' },
      { id: 'g-9-3', name: '古又帆', isGuest: false, role: '代理' },
    ],
  ],

  sidebar: [],
};
