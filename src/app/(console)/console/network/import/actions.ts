'use server';

import { revalidatePath } from 'next/cache';
import { importChainDashboard } from '@/server/chains/store';
import { requireProfileAccess } from '@/server/one-to-one/access';
import { fail, ok, type ActionState } from '@/server/tbx/action';

/** The dashboard export is about 1 MB with photos; next.config.ts raises the Server Action body limit for it. */
const MAX_FILE_BYTES = 3_500_000;

/**
 * Imports the 長冠軍產業鏈儀表板 HTML (ARC-013). The file holds partner relationships, so the same gate as
 * the one-to-one workbench. The HTML is read as text only; its scripts never run.
 */
export async function importChainDashboardAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const access = await requireProfileAccess();
    const file = formData.get('file');
    if (!file || typeof file === 'string' || file.size === 0) throw new Error('請先選擇產業鏈儀表板的 HTML 檔。');
    if (file.size > MAX_FILE_BYTES) throw new Error('檔案超過 3.5 MB，請確認選到的是產業鏈儀表板。');
    const result = await importChainDashboard({ html: await file.text(), fileName: file.name || 'dashboard.html', importedBy: access.name });
    revalidatePath('/console/network', 'layout');
    revalidatePath('/me/chains');
    const unmatched = result.unmatched.length > 0 ? `名冊對不到：${result.unmatched.join('、')}。` : '';
    return ok(`已匯入第 ${result.snapshot.version} 版：${result.data.groups.length} 大組、${result.data.subs.length} 條子鏈、${result.data.cards.length} 位會員、${result.photos} 張照片。${unmatched}`);
  } catch (error) {
    return fail(error, '匯入失敗，請確認檔案後再試一次。');
  }
}
