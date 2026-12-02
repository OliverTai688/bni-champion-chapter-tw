import { NavLink } from '@/components/tbx/client';

const TABS = [
  { href: '/console/one-to-ones', label: '工作台', exact: true },
  { href: '/console/one-to-ones/matrix', label: '配對矩陣' },
  { href: '/console/one-to-ones/members', label: '夥伴' },
];

export default function OneToOneLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      <nav className="tb-tabs" aria-label="一對一工作台">
        {TABS.map((tab) => (
          <NavLink key={tab.href} href={tab.href} exact={tab.exact} className="tb-tab">
            {tab.label}
          </NavLink>
        ))}
      </nav>
      {children}
    </div>
  );
}
