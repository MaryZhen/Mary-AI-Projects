import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Drawer, Grid, Space } from 'antd';
import { Link, useLocation } from 'react-router-dom';

// Add future workspace destinations here; desktop and drawer share this list.
const navigation = [
  { to: '/', label: '创建简历', icon: 'M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6m-6 4h6' },
  { to: '/history', label: '历史记录', icon: 'M3 12a9 9 0 1 0 3-6.7M3 3v5h5m4-1v5l3 2' },
];

function Navigation() {
  const { pathname } = useLocation();
  return <nav className="sidebar-nav" aria-label="工作区导航">
    {navigation.map((item) => {
      const active = item.to === '/'
        ? pathname === '/' || pathname.startsWith('/results/')
        : pathname === item.to;
      return <Link key={item.to} to={item.to} className={`sidebar-link${active ? ' is-active' : ''}`}
        aria-current={active ? 'page' : undefined}>
        <svg width="20" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={item.icon} />
        </svg>
        <span>{item.label}</span>
      </Link>;
    })}
  </nav>;
}

export default function AppShell({ email, onLogout, children }: {
  email: string;
  onLogout: () => Promise<void>;
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const contentRef = useRef<HTMLElement>(null);
  const location = useLocation();
  const screens = Grid.useBreakpoint();

  useEffect(() => setMenuOpen(false), [location.key, screens.lg]);
  useEffect(() => { contentRef.current?.scrollTo({ top: 0 }); }, [location.pathname]);

  const pageLabel = location.pathname.startsWith('/history') ? '历史记录'
    : location.pathname.startsWith('/results/') ? '定制结果' : '创建简历';

  return <div className="app-shell">
    <aside className="desktop-sidebar" aria-label="工作区侧边栏">
      <Link to="/" className="brand sidebar-brand"><span className="brand-icon">J</span>Job Resume <b>AI</b></Link>
      <p className="sidebar-caption">个人工作区</p>
      <Navigation />
      <p className="sidebar-note">真实经历，有据可循。</p>
    </aside>
    <div className="app-column">
      <header className="header">
        <div className="header-toolbar">
        <Space>
          <Button className="sidebar-toggle" aria-label="打开导航菜单" aria-expanded={menuOpen}
            aria-controls="mobile-navigation" onClick={() => setMenuOpen(true)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </Button>
          <span className="shell-page-label">{pageLabel}</span>
        </Space>
        <Space><span className="account" title={email}>{email}</span><Button type="text" onClick={onLogout}>退出</Button></Space>
        </div>
      </header>
      <main className="app-main" ref={contentRef}>
        <div className="container content-inner">{children}</div>
      </main>
      <footer className="app-footer">保留真实经历，让表达更贴近目标岗位。AI草稿请核对后再使用。</footer>
    </div>
    <Drawer title="工作区导航" placement="left" width={280} open={menuOpen}
      onClose={() => setMenuOpen(false)}>
      <div id="mobile-navigation"><Navigation /></div>
    </Drawer>
  </div>;
}
