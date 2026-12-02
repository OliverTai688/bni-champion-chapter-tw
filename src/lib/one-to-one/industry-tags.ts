// Standard tags for matching partner profiles (ARC-010 §5.1).
// Each profile stores tags from these lists; free text stays in the profile fields.
// Keep the lists short and edit them by hand: a new tag needs every profile that should carry it re-tagged.

export const INDUSTRY_TAGS = [
  // 財會法務
  '會計師',
  '記帳士',
  '地政士',
  '律師',
  '專利商標',
  '勞資顧問',
  // 不動產與空間
  '不動產仲介',
  '建設代銷',
  '室內設計',
  '裝修工程',
  '系統櫥櫃',
  '建材',
  '水電空調',
  '藝術塗料',
  '園藝景觀',
  '家具家飾',
  '清潔消毒',
  // 金融保險
  '壽險',
  '產險',
  '理財規劃',
  '銀行融資',
  '國際金融',
  '移民置產',
  // 品牌行銷
  '品牌顧問',
  '行銷顧問',
  '網站行銷',
  '社群經營',
  '短影音',
  '商業攝影',
  '影像製作',
  '平面設計',
  '包裝設計',
  '印刷',
  '廣告招牌',
  '活動公關',
  '娛樂經紀',
  // 教育
  '企業培訓',
  '親子教育',
  '才藝教學',
  // 科技
  'AI 科技',
  '資訊系統',
  '餐飲 POS',
  '節能電力',
  // 健康美麗
  '醫療診所',
  '營養保健',
  '醫美保養',
  '美容美髮',
  '彩妝造型',
  '身心療癒',
  '整脊復健',
  '運動健身',
  // 生活與其他
  '餐飲',
  '食品',
  '汽車服務',
  '旅遊',
  '婚禮',
  '殯葬',
  '手工藝',
  '精品零售',
  '商務中心',
  '人力資源',
  '物流',
  '進出口貿易',
  '製造',
] as const;

export const CUSTOMER_TAGS = [
  '中小企業',
  '新創',
  '上市櫃公司',
  '外商',
  '餐飲業',
  '美業',
  '醫療診所',
  '建設公司',
  '室內設計公司',
  '零售店家',
  '電商',
  '製造業',
  '科技業',
  '社團協會',
  '學校',
  '政府機關',
  '屋主',
  '新屋主',
  '高資產家庭',
  '家庭',
  '家長',
  '女性',
  '專業人士',
  '退休族',
] as const;

export type IndustryTag = (typeof INDUSTRY_TAGS)[number];
export type CustomerTag = (typeof CUSTOMER_TAGS)[number];

const industrySet = new Set<string>(INDUSTRY_TAGS);
const customerSet = new Set<string>(CUSTOMER_TAGS);

export function isIndustryTag(value: string): value is IndustryTag {
  return industrySet.has(value);
}

export function isCustomerTag(value: string): value is CustomerTag {
  return customerSet.has(value);
}
