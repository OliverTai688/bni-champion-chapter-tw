import Link from 'next/link';
import { Upload } from 'lucide-react';
import { ActionForm, SubmitButton } from '@/components/tbx/client';
import { ProfileOnlyNotice } from '@/components/tbx/one-to-one/ui';
import { Card, Empty, PageHeader } from '@/components/tbx/ui';
import { formatDateTime } from '@/lib/tbx/labels';
import { listChainVersions } from '@/server/chains/store';
import { getProfileAccess } from '@/server/one-to-one/access';
import { importChainDashboardAction } from './actions';

export const dynamic = 'force-dynamic';

export default async function ChainImportPage() {
  if (!(await getProfileAccess())) return <ProfileOnlyNotice />;
  const versions = await listChainVersions();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow={
          <Link href="/console/network" className="no-underline">
            人脈與產業鏈
          </Link>
        }
        title="匯入產業鏈儀表板"
        description="上傳「長冠軍產業鏈儀表板」的 HTML。網站只讀裡面的資料（產業鏈、會員名片、關係、案例、照片），不執行檔案裡的程式。每次匯入存成新的一版，最新一版會用在產業鏈頁、一對一配對和阿麒。"
      />
      <Card title="上傳">
        <ActionForm action={importChainDashboardAction} className="flex flex-col gap-4">
          <label className="tb-label" htmlFor="chain-file">
            產業鏈儀表板（.html）
            <input
              id="chain-file"
              name="file"
              type="file"
              accept=".html,.htm,text/html"
              required
              className="tb-input h-auto cursor-pointer py-2 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-tb-surf2 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-tb-text"
            />
          </label>
          <p className="text-xs text-tb-muted">檔案裡的「訪談紀錄」和「成長協調待辦」存在儀表板自己的資料庫，不在 HTML 裡，所以不會匯入。</p>
          <div>
            <SubmitButton pendingText="匯入中（照片上傳約需半分鐘）…">
              <Upload className="h-4 w-4" aria-hidden="true" />
              匯入
            </SubmitButton>
          </div>
        </ActionForm>
      </Card>
      <Card title="已匯入的版本" bodyClassName="p-0">
        {versions.length === 0 ? (
          <div className="p-4">
            <Empty title="還沒有匯入過" />
          </div>
        ) : (
          <div className="tb-table-wrap">
            <table className="tb-table">
              <thead>
                <tr>
                  <th scope="col">版本</th>
                  <th scope="col">檔名</th>
                  <th scope="col">匯入</th>
                  <th scope="col">名冊對不到</th>
                </tr>
              </thead>
              <tbody>
                {versions.map((row) => (
                  <tr key={row.id}>
                    <td>
                      第 {row.version} 版 {row.isCurrent ? <span className="tb-chip tb-chip-present">使用中</span> : null}
                    </td>
                    <td>{row.source}</td>
                    <td>
                      {formatDateTime(row.createdAt)} {row.importedBy}
                    </td>
                    <td className="text-xs">{row.unmatched.join('、') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
