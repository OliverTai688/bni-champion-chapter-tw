import type { ReactNode } from 'react';
import { AQiTabs } from '@/components/tbx/a-qi-tabs';

export default function AQiLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <AQiTabs />
      {children}
    </div>
  );
}
