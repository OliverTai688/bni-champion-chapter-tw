import { NavLink } from '@/components/tbx/client';

const TABS = [
  { href: '/console/a-qi', label: '交流區', exact: true },
  { href: '/console/a-qi/events', label: '例會準備' },
  { href: '/console/a-qi/groups', label: '群組' },
  { href: '/console/a-qi/deck', label: '例會簡報' },
  { href: '/console/a-qi/memory', label: '記憶' },
  { href: '/console/a-qi/skills', label: '技能' },
  { href: '/console/a-qi/status', label: 'AI 狀態' },
];

/** Tabs across 阿麒工作室. */
export function AQiTabs() {
  return (
    <nav aria-label="阿麒工作室" className="tb-tabs">
      {TABS.map((tab) => (
        <NavLink key={tab.href} href={tab.href} exact={tab.exact} className="tb-tab">
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
