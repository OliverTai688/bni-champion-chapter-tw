import { IndustryChain, IndustryChainGroup } from '@/types/seating';

// 來源：BNI長冠軍分會產業服務鍊 1150714（2026-07-14），經長冠軍產業鏈儀表板整理（資料截至 2026-10-05，2026-12-05 換版）。
// 第一位是鏈長（出缺時從缺）。網站匯入新版儀表板後，一對一配對會改讀資料庫裡的最新版（src/server/chains/store.ts）。
export const DEFAULT_INDUSTRY_CHAINS: IndustryChain[] = [
  // A 組 企業服務（12）
  {
    id: 'A1',
    group: 'A',
    name: '品牌主服務鍊',
    members: ['陳俊鳴', '林家均', '陳宜均', '張媁淇', '古又帆', '黃杰', '洪麗卿', '林子晏', '譚旭良'],
    targetCustomers: '各品牌公司負責人（企業發展）',
    gap: 'OEM／ODM 代工廠、國際物流與報關行、高階獵才顧問、國外旅遊業',
    finalized: true,
    note: '品牌公司負責人進來後，品牌、商標、網站、會計、法律可以接力服務',
  },
  {
    id: 'A2',
    group: 'A',
    name: '媒體影像服務鍊',
    members: ['張媁淇', '叢晧日', '黃柔涵'],
    targetCustomers: '各品牌公司行銷窗口',
    gap: '活動公關公司、廣告代理商、媒體代理商、網紅媒合平台／經紀公司、活動執行公司',
    finalized: true,
    note: '品牌行銷窗口要拍片、找藝人、做造型時一起接案',
  },
  {
    id: 'A3',
    group: 'A',
    name: '職人服務鍊',
    members: ['陳宜均', '黃柔涵'],
    targetCustomers: '師字輩及專業人士（醫師、廚師、主管、主播）',
    gap: '造型師（分會內：黃柔涵）、髮藝造型（分會內：黃柔涵）、講師專家經紀、自媒體代操、自媒體訓練師、空間場地出租（分會內：洪麗卿）、商務中心（分會內：洪麗卿）',
    finalized: false,
    note: '目前是陳宜均、黃柔涵 2 人，分組表沒有指定組長；客戶是醫師、廚師、主管、主播等師字輩',
  },
  {
    id: 'A4',
    group: 'A',
    name: '社團及協會服務鍊',
    members: ['叢晧日', '黃佳琪'],
    targetCustomers: '各大社團及協會',
    gap: '西服、人像攝影、禮贈品公司（分會內可部分承接：黃嘉琪，燕窩禮贈）、紀念品與獎牌供應商、空間場地出租（分會內：洪麗卿）、國外旅遊業',
    finalized: false,
    note: '原組長劉庭羽 2026-10 離會，目前是叢晧日、黃佳琪；人像攝影仍是缺口',
  },
  // B 組 餐飲居家（12）
  {
    id: 'B1',
    group: 'B',
    name: '餐飲業服務鍊',
    members: ['黎士銓', '邱柏瀚', '黃子宜', '王柏詠', '郭子郁'],
    targetCustomers: '各大餐飲業',
    gap: '餐飲顧問、食材供應商、消防公司、廚房設備商、廢棄廚餘清理、人力資源公司、團服訂製',
    finalized: true,
    note: '餐廳開店時，POS、印刷、招牌、包裝、勞資一次需要好幾位組員',
  },
  {
    id: 'B2',
    group: 'B',
    name: '室內裝修設計業服務鍊',
    members: ['黃子宜', '田謦蓉', '王建豐', '陳平', '韓政諺'],
    targetCustomers: '室內裝修設計公司（商空優先）',
    gap: '清潔、拆除清運、實木地板、水電工程、木作、泥作、空調、系統櫃、油漆（分會內可部分承接：田謦蓉，環保藝術塗料；一般油漆工班仍缺）',
    finalized: true,
    note: '原組長洪宗宏 2026-10 離會，窗簾目前沒有人接。2026-11-27 陳平（商空設計，設計發包端）、韓政諺（傢俱代理，軟裝端）歸入 B2，裝修案前後段開始有人接',
  },
  {
    id: 'B3',
    group: 'B',
    name: '廠辦服務鍊',
    members: ['馬廷軒', '黃子宜', '王致崴', '戴嘉慧'],
    targetCustomers: '工廠及辦公大樓（廠務、高階主管、總務）',
    gap: '消防申報、機電保養、CCTV、外牆清洗、景觀養護（分會內：王致崴）',
    finalized: true,
    note: '廠辦更新設備時，節電、招牌、景觀、產險可以一起進場',
  },
  {
    id: 'B4',
    group: 'B',
    name: '等定案',
    members: [],
    targetCustomers: '',
    gap: '請各組提出',
    finalized: false,
    note: '分組表標示「等定案」，主題與成員都還沒決定',
  },
  // C 組 學校家庭（8）
  {
    id: 'C1',
    group: 'C',
    name: '大專學校服務鍊',
    members: ['蘇子茵', '戴宇星', '陳志誠', '林子晏'],
    targetCustomers: '各大學或高中（總務、教務、博士）',
    gap: '國內旅遊業、出版社、團服訂製、文具批發、辦公收納商、活動公關公司',
    finalized: false,
    note: '組員都可能接觸學校，但接觸的窗口和需求不同，看不到彼此的商機。例如蘇子茵到大學開課，接觸的是課程窗口，很難得知學校有裝修需求，也就不容易引薦給陳志誠；林子晏接觸國小、高中家長會，戴宇星接觸高中輔導室、大學心輔中心，情況類似',
  },
  {
    id: 'C2',
    group: 'C',
    name: '補習班業服務鍊',
    members: ['林道元', '蘇子茵', '黃佳琪'],
    targetCustomers: '各大補習班',
    gap: '出版社、簽到系統商、師資培訓、文具商、辦公收納商',
    finalized: false,
    note: '林道元、蘇子茵、黃佳琪都有接觸補習班，可以互相介紹課程；不過三人都是提供才藝課程或材料，有可能分到補習班同一筆預算',
  },
  {
    id: 'C3',
    group: 'C',
    name: '家庭主婦服務鍊',
    members: ['吳振綱', '梁文齡', '林道元'],
    targetCustomers: '媽媽或女性高階主管',
    gap: '家事服務、留學機構、音樂家教（分會內：林道元）、繪畫老師、居家清潔、酒商、寵物旅館、寵物用品、健身教練、瑜珈老師、舞蹈教室、英文補習班',
    finalized: false,
    note: '吳振綱、林道元的客戶以媽媽為主；梁文齡的代表客戶是中小企業主、業務人員與醫師，和這條鏈的客群不太一樣',
  },
  {
    id: 'C4',
    group: 'C',
    name: '身心靈服務鍊',
    members: ['梁文齡'],
    targetCustomers: '中小企業主、各類業務人員、醫師、工作室',
    gap: '占卜師、水晶、命理師、風水師、芳療師、塔羅老師',
    finalized: false,
    note: '原組長葉心琳 2026-10 離會，目前只有梁文齡；目標客戶是企業主、業務、醫師，和 A 組、D1 的客群比較接近',
  },
  // D 組 金融不動產（12）
  {
    id: 'D1',
    group: 'D',
    name: '高資產服務鍊',
    members: ['陳泓睿', '蘇冠霖', '古又帆', '程睿紳', '邱孟婷', '林育群', '黃嘉琪', '黃杰', '洪麗卿', '陳軾', '譚旭良'],
    targetCustomers: '年薪 3000 萬以上',
    gap: '藝術品商、骨董商、遊艇商、高級鐘錶、理財顧問（分會內：林育群）、客製旅遊業、家事律師（分會內：黃杰）、公證人',
    finalized: true,
    note: '靠資產事件運轉：房仲 → 地政士 → 會計師／律師 → 保險／財顧，組員想要的引薦互相指向彼此',
  },
  {
    id: 'D2',
    group: 'D',
    name: '醫美及診所服務鍊',
    members: ['古又帆', '林塏秢', '黃嘉琪'],
    targetCustomers: '醫生群（牙醫、各醫院、診所）',
    gap: '保養品商、醫療耗材供應商、醫美儀器代理商、禮贈品公司、醫療行銷、月子中心',
    finalized: false,
    note: '組長古又帆有醫美、牙醫診所客戶，鏈上目前 3 人。另外也有診所客戶的程睿紳（牙醫、診所院長，在 D1／D4）、戴嘉慧（醫美診所的醫師責任險，在 B3）、陳俊鳴（醫療行銷，在 A1）分在其他子鏈',
  },
  {
    id: 'D3',
    group: 'D',
    name: '金融業服務鍊',
    members: ['蘇冠霖', '邱孟婷'],
    targetCustomers: '各大銀行、證券',
    gap: '數據分析與 AI 公司、資訊安全供應商、保全公司、人力資源公司、禮贈品公司',
    finalized: false,
    note: '蘇冠霖的客戶以車主為主，邱孟婷以天母一帶屋主與買方為主；和行庫往來較多的是陳泓睿（抵押權登記），目前在 D1',
  },
  {
    id: 'D4',
    group: 'D',
    name: '保險業服務鍊',
    members: ['程睿紳'],
    targetCustomers: '各大保險業務員',
    gap: '精算與顧問公司、健檢公司、人力資源公司、禮贈品公司、團服訂製',
    finalized: false,
    note: '目前只有程睿紳，他本身也是保險業，比較像同業夥伴；以保險業務員為主要客戶的林育群在 D1',
  },
];

export const INDUSTRY_GROUP_COLORS: Record<IndustryChainGroup, {
  badge: string;
  ring: string;
  text: string;
  panel: string;
}> = {
  A: {
    badge: 'bg-rose-500 text-white',
    ring: 'ring-rose-400/40',
    text: 'text-rose-600 dark:text-rose-300',
    panel: 'bg-rose-500/5 border-rose-500/20',
  },
  B: {
    badge: 'bg-amber-500 text-white',
    ring: 'ring-amber-400/40',
    text: 'text-amber-600 dark:text-amber-300',
    panel: 'bg-amber-500/5 border-amber-500/20',
  },
  C: {
    badge: 'bg-emerald-500 text-white',
    ring: 'ring-emerald-400/40',
    text: 'text-emerald-600 dark:text-emerald-300',
    panel: 'bg-emerald-500/5 border-emerald-500/20',
  },
  D: {
    badge: 'bg-sky-500 text-white',
    ring: 'ring-sky-400/40',
    text: 'text-sky-600 dark:text-sky-300',
    panel: 'bg-sky-500/5 border-sky-500/20',
  },
};

// 由產業鏈陣列建出 "姓名 → 產業鏈代號清單" 的索引，方便在座位卡片上掛標籤。
export function buildPersonChainIndex(chains: IndustryChain[]): Map<string, string[]> {
  const idx = new Map<string, string[]>();
  for (const chain of chains) {
    for (const name of chain.members) {
      const key = name.trim();
      if (!key) continue;
      const arr = idx.get(key) ?? [];
      arr.push(chain.id);
      idx.set(key, arr);
    }
  }
  return idx;
}
