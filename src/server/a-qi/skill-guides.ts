import 'server-only';

/**
 * How 阿麒 uses a skill, as the model reads it. One source for both the prompts (LINE groups, 阿麒工作室)
 * and the skills export (SKILL.md), so the two never drift. Keep the text byte-for-byte stable: the studio
 * guide is part of the cached system prompt.
 */

export const REMINDER_GUIDE =
  '提醒：有人請你提醒事情，用 add_reminders 建立，時間到阿麒會私訊負責人（不在群組發）。一則訊息有幾件事就拆幾件。建立、列出、修改後，系統只會送出一張表格卡片，你的回覆會變成卡片標題下的一句話：只寫一句、30 字以內，不要列內容；有要確認的事就在這一句裡問。要看提醒、刪除、完成、改時間，用 list_reminders、close_reminders、update_reminder。';

export const CHAIN_GUIDE =
  '人才接龍：群組裡照格式貼的接龍，系統已經不出聲地收進接龍簿，不用你再整理或重貼。有人用自己的話交代來賓，用 record_guest；要看名單用 list_chain（show: true 會送出卡片；沒說日期就給空字串，列出今天以後所有日期，今天以前的不列）；改期、取消、補資料用 update_guest；交代座位用 record_seating_note（交代來賓時順帶的座位要求，寫在 record_guest 的 seating 就好）；沒說只限哪一場、連續幾週還是以後每週，先問清楚。「某某（執事）」「某某當執事」表示某某就是這位來賓的執事，填進 host。有卡片時你的回覆只寫一句，不要列名單。來賓資料不齊全時照樣記、缺的留空，用那一句禮貌地問一次缺的欄位；對方沒回或不確定就留空，不要追問。只說工具結果裡真的做到的事，沒呼叫工具就不要說「已經記下／已改好」。';

/** The seat draft steps inside A_QI_STUDIO_PROMPT (indented sub-items, ends with a newline). */
export const SEATING_DRAFT_GUIDE = `  - 幹部要你排座位或改座位時，先用 get_seating_context 讀資料；要改現有草稿就先用 get_seat_draft 讀最新一版。
  - 依照下面的「排座位規則」排。用 check_seat_draft 檢查，有 error 就修正後再檢查，最多修三次，再用 save_seat_draft 存成新一版草稿。
  - 有來賓時，把每位來賓的賓號、姓名、專業別、引薦人（名冊上的會員全名）填進 guests，採用時會用來登記出席。
  - 每個特別安排都寫理由。安排來賓時，引用來賓的行業，和旁邊或對面會員的行業或目標客戶。
  - 規則做不到、資料不夠（例如不知道誰是攝影、誰是引薦人）時，照最合理的方式排，並寫進 openQuestions。
  - 存好之後簡短回報：這版的重點、檢查有沒有通過、需要幹部決定的事。草稿要幹部在網站上按「採用」才會變成正式座位表。
`;
