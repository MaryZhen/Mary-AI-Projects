import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Drawer, Dropdown, Flex, Grid, Space, Tooltip, type MenuProps } from 'antd';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, type Config, errorText, post, type TrialSession, type User } from '../api';
import { ArrowLeftIcon, GlobeIcon, HistoryIcon, LogOutIcon, RotateCcwIcon, SaveIcon, UserPlusIcon } from './Icons';
import { useI18n } from '../i18n';
import { seedWorkspaceSample } from '../workspaceDraft';

// Add future workspace destinations here; desktop and drawer share this list.
const navigation = [
  { to: '/', zh: '创建简历', en: 'Create Resume', icon: 'M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6m-6 4h6' },
  { to: '/history', zh: '历史记录', en: 'History', icon: 'M3 12a9 9 0 1 0 3-6.7M3 3v5h5m4-1v5l3 2' },
];

export type ResultHeaderMeta = {
  status: 'generating' | 'succeeded' | 'failed';
  revision: number;
  createdAt: number;
  dirty: boolean;
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
  onBack: () => void;
};

type ShellContextValue = {
  registerSampleLoader: (handler: (() => Promise<void>) | null) => void;
  setResultHeader: (meta: ResultHeaderMeta | null) => void;
};

const ShellContext = createContext<ShellContextValue>({
  registerSampleLoader: () => {},
  setResultHeader: () => {},
});

export function useShellSampleLoader(handler: () => Promise<void>) {
  const { registerSampleLoader } = useContext(ShellContext);
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => {
    registerSampleLoader(() => handlerRef.current());
    return () => registerSampleLoader(null);
  }, [registerSampleLoader]);
}

export function useShellResultHeader(meta: ResultHeaderMeta | null) {
  const { setResultHeader } = useContext(ShellContext);
  useEffect(() => {
    setResultHeader(meta);
    return () => setResultHeader(null);
  }, [meta, setResultHeader]);
}

function Navigation({ collapsed = false }: { collapsed?: boolean }) {
  const { pathname } = useLocation();
  const { pick } = useI18n();
  return <nav className="sidebar-nav" aria-label={pick('工作区导航', 'Workspace navigation')}>
    {navigation.map((item) => {
      const label = pick(item.zh, item.en);
      const active = item.to === '/'
        ? pathname === '/' || pathname.startsWith('/results/')
        : pathname === item.to;
      const link = <Link key={item.to} to={item.to} className={`sidebar-link${active ? ' is-active' : ''}`}
        aria-current={active ? 'page' : undefined} aria-label={collapsed ? label : undefined}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={item.icon} />
        </svg>
        {!collapsed && <span>{label}</span>}
      </Link>;
      return collapsed
        ? <Tooltip key={item.to} placement="right" title={label}>{link}</Tooltip>
        : link;
    })}
  </nav>;
}

export default function AppShell({ user, onLogout, onSwitchAuth, children }: {
  user: User;
  onLogout: () => Promise<void>;
  onSwitchAuth: (mode: 'login' | 'register') => Promise<void>;
  children: ReactNode;
}) {
  const { lang, toggleLang, pick } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const isWorkspace = location.pathname === '/';
  const isResult = location.pathname.startsWith('/results/');
  const isFullViewport = isWorkspace || isResult;

  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(isResult);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [resultHeader, setResultHeaderState] = useState<ResultHeaderMeta | null>(null);
  const contentRef = useRef<HTMLElement>(null);
  const customSampleLoader = useRef<(() => Promise<void>) | null>(null);
  const cache = useQueryClient();
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const { data: config } = useQuery({ queryKey: ['config'], queryFn: () => api<Config>('/config') });

  useEffect(() => setMenuOpen(false), [location.key, screens.lg]);
  useEffect(() => { contentRef.current?.scrollTo({ top: 0 }); }, [location.pathname]);
  useEffect(() => { setSidebarCollapsed(isResult); }, [isResult]);

  const registerSampleLoader = useCallback((handler: (() => Promise<void>) | null) => {
    customSampleLoader.current = handler;
  }, []);
  const setResultHeader = useCallback((meta: ResultHeaderMeta | null) => {
    setResultHeaderState(meta);
  }, []);

  const shellContextValue = useMemo(
    () => ({ registerSampleLoader, setResultHeader }),
    [registerSampleLoader, setResultHeader],
  );

  const pageLabel = location.pathname.startsWith('/history')
    ? pick('历史记录', 'History')
    : isResult
      ? pick('定制结果', 'Tailored Result')
      : pick('创建简历', 'Create Resume');
  const currentStep = isResult ? 2 : 1;
  const remaining = user.trial_remaining ?? 0;
  const limit = user.trial_limit ?? config?.trial_limit ?? 2;

  async function handleResetSample() {
    if (sampleBusy) return;
    setSampleBusy(true);
    try {
      if (customSampleLoader.current) {
        await customSampleLoader.current();
      } else {
        const result = await post<TrialSession>(`/auth/trial?reset=true&lang=${lang}`, {});
        cache.setQueryData(['me'], result.user);
        seedWorkspaceSample(result.user.id, result.sample_resume, result.sample_job_description);
        message.success(pick('已恢复示例简历与目标岗位 JD', 'Sample resume & target JD restored'));
        navigate('/', { replace: true });
      }
    } catch (failure) {
      message.error(errorText(failure));
    } finally {
      setSampleBusy(false);
    }
  }

  const resultMoreItems: MenuProps['items'] = user.is_guest
    ? [
        { key: 'sample', icon: <RotateCcwIcon size={13} />, label: sampleBusy ? pick('正在恢复示例…', 'Restoring sample…') : pick('恢复示例数据', 'Reset Sample'), disabled: sampleBusy },
        { key: 'history', icon: <HistoryIcon size={13} />, label: pick('查看历史记录', 'View History') },
        { type: 'divider' },
        { key: 'exit-trial', icon: <LogOutIcon size={13} />, label: pick('退出体验', 'Exit Trial'), danger: true },
      ]
    : [
        { key: 'history', icon: <HistoryIcon size={13} />, label: pick('查看历史记录', 'View History') },
        { key: 'account', label: user.email, disabled: true },
        { type: 'divider' },
        { key: 'logout', icon: <LogOutIcon size={13} />, label: pick('退出登录', 'Sign Out'), danger: true },
      ];

  const handleResultMoreClick: MenuProps['onClick'] = ({ key }) => {
    if (key === 'sample') void handleResetSample();
    else if (key === 'history') {
      if (resultHeader?.dirty && !window.confirm(pick('编辑尚未保存，确认离开？', 'Unsaved edits will be lost. Leave anyway?'))) return;
      navigate('/history');
    } else if (key === 'exit-trial') void onSwitchAuth('login');
    else if (key === 'logout') void onLogout();
  };

  const resultStatusLabel = resultHeader
    ? resultHeader.status === 'succeeded'
      ? pick(`草稿已生成 · 版本 ${resultHeader.revision}`, `Draft Ready · v${resultHeader.revision}`)
      : resultHeader.status === 'failed'
        ? pick('本次生成失败', 'Generation Failed')
        : pick('生成尚未完成', 'In Progress')
    : '';
  const resultCreatedText = resultHeader ? new Date(resultHeader.createdAt * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN') : '';

  const langToggleBtn = (
    <Tooltip placement="bottom" title={pick('Switch to English', '切换为中文界面')}>
      <Button
        size="small"
        type="text"
        className="header-lang-btn"
        icon={<GlobeIcon size={13} />}
        aria-label={pick('Switch to English', '切换到中文')}
        onClick={toggleLang}
      >
        {lang === 'zh' ? 'EN' : '中文'}
      </Button>
    </Tooltip>
  );

  return <ShellContext.Provider value={shellContextValue}>
    <div className={`app-shell${sidebarCollapsed ? ' is-sidebar-collapsed' : ''}`}>
      <aside className={`desktop-sidebar${sidebarCollapsed ? ' is-collapsed' : ''}`} aria-label={pick('工作区侧边栏', 'Workspace sidebar')}>
        {sidebarCollapsed ? (
          <Tooltip placement="right" title="Job Resume AI">
            <Link to="/" className="brand sidebar-brand is-collapsed" aria-label="Job Resume AI">
              <span className="brand-icon">J</span>
            </Link>
          </Tooltip>
        ) : (
          <Link to="/" className="brand sidebar-brand"><span className="brand-icon">J</span>Job Resume <b>AI</b></Link>
        )}
        {!sidebarCollapsed && <p className="sidebar-caption">{user.is_guest ? pick('体验工作区', 'Trial Workspace') : pick('个人工作区', 'Personal Workspace')}</p>}
        <Navigation collapsed={sidebarCollapsed} />
        <div className="sidebar-bottom-bar">
          {!sidebarCollapsed && !isResult && <p className="sidebar-note">{pick('真实经历，有据可循。', 'Real experience, grounded in facts.')}</p>}
          <Tooltip placement="right" title={sidebarCollapsed ? pick('展开侧边栏', 'Expand sidebar') : pick('收起侧边栏', 'Collapse sidebar')}>
            <button
              type="button"
              className="sidebar-collapse-btn"
              aria-label={sidebarCollapsed ? pick('展开侧边栏', 'Expand sidebar') : pick('收起侧边栏', 'Collapse sidebar')}
              aria-expanded={!sidebarCollapsed}
              onClick={() => setSidebarCollapsed((value) => !value)}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {sidebarCollapsed
                  ? <path d="M9 6l6 6-6 6" />
                  : <path d="M15 6l-6 6 6 6" />}
              </svg>
              {!sidebarCollapsed && <span>{pick('收起侧栏', 'Collapse')}</span>}
            </button>
          </Tooltip>
        </div>
      </aside>

      <div className={`app-column${isFullViewport ? ' is-workspace-column' : ''}`}>
        <header className="header linear-header">
          <div className="header-toolbar">
            <Flex align="center" gap={10} className="header-left-group">
              <Button className="sidebar-toggle" aria-label={pick('打开导航菜单', 'Open navigation menu')} aria-expanded={menuOpen}
                aria-controls="mobile-navigation" onClick={() => setMenuOpen(true)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </Button>

              {isResult ? (
                <Button
                  size="small"
                  type="text"
                  className="header-back-btn"
                  icon={<ArrowLeftIcon size={14} />}
                  onClick={() => (resultHeader ? resultHeader.onBack() : navigate('/'))}
                >
                  {pick('返回', 'Back')}
                </Button>
              ) : (
                <span className="shell-page-label">{pageLabel}</span>
              )}

              {(isWorkspace || isResult) && (
                <div className="header-inline-steps" aria-label={pick('创建流程步骤', 'Workflow steps')}>
                  <span className={`header-step-pill${currentStep === 1 ? ' is-active' : ' is-done'}`}>
                    <span className="header-step-num">1</span>{pick('准备材料', 'Prepare')}
                  </span>
                  <span className="header-step-sep" aria-hidden="true">→</span>
                  <span className={`header-step-pill${currentStep === 2 ? ' is-active' : ''}`}>
                    <span className="header-step-num">2</span>{pick('AI 生成与编辑', 'AI Tailor & Edit')}
                  </span>
                </div>
              )}

              {isResult && resultHeader && (
                <Tooltip placement="bottom" title={pick(`生成时间：${resultCreatedText}`, `Generated at ${resultCreatedText}`)}>
                  <span className={`header-result-badge is-${resultHeader.status}`}>
                    <span className="result-badge-dot" aria-hidden="true" />
                    <span>{resultStatusLabel}</span>
                  </span>
                </Tooltip>
              )}
            </Flex>

            <Flex align="center" gap={8} className="header-right-group">
              {isResult ? (
                <Space size={8} align="center">
                  {user.is_guest ? (
                    <span className={`header-quota-tag${remaining <= 0 ? ' is-exhausted' : ''}`}>
                      <span className="status-dot" aria-hidden="true" />
                      {pick(`体验模式 · 剩 ${remaining}/${limit}`, `Trial · ${remaining}/${limit} left`)}
                    </span>
                  ) : config ? (
                    <span className="header-quota-tag">
                      <span className="status-dot is-formal" aria-hidden="true" />
                      {config.daily_limit === null
                        ? pick('本地不限次数', 'Unlimited (Local)')
                        : pick(`额度 ${config.daily_limit} 次/日`, `${config.daily_limit}/day quota`)}
                    </span>
                  ) : null}

                  {langToggleBtn}

                  <Dropdown
                    menu={{ items: resultMoreItems, onClick: handleResultMoreClick }}
                    trigger={['click']}
                    placement="bottomRight"
                  >
                    <Button size="small" type="text" className="header-more-btn" aria-label={pick('更多操作', 'More actions')}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <circle cx="5" cy="12" r="1.8" />
                        <circle cx="12" cy="12" r="1.8" />
                        <circle cx="19" cy="12" r="1.8" />
                      </svg>
                    </Button>
                  </Dropdown>

                  {resultHeader?.status === 'succeeded' && (
                    <Button
                      size="small"
                      type="primary"
                      icon={<SaveIcon size={13} />}
                      className={`header-save-btn${resultHeader.dirty ? ' is-dirty' : ''}`}
                      loading={resultHeader.saving}
                      disabled={!resultHeader.dirty || !resultHeader.canSave}
                      onClick={resultHeader.onSave}
                    >
                      {pick('保存版本', 'Save Version')}
                    </Button>
                  )}

                  {user.is_guest ? (
                    <Button size="small" icon={<UserPlusIcon size={13} />} className="header-register-btn" onClick={() => onSwitchAuth('register')}>
                      {pick('注册账号', 'Sign Up')}
                    </Button>
                  ) : (
                    <span className="account" title={user.email}>{user.email}</span>
                  )}
                </Space>
              ) : user.is_guest ? (
                <Space size={6} align="center">
                  <span className={`header-quota-tag${remaining <= 0 ? ' is-exhausted' : ''}`}>
                    <span className="status-dot" aria-hidden="true" />
                    {pick(`体验模式 · 剩 ${remaining}/${limit}`, `Trial · ${remaining}/${limit} left`)}
                  </span>
                  {langToggleBtn}
                  <Button size="small" type="text" icon={<RotateCcwIcon size={13} />} className="header-ghost-btn" loading={sampleBusy} onClick={handleResetSample}>
                    {pick('恢复示例数据', 'Reset Sample')}
                  </Button>
                  <Button size="small" type="text" icon={<LogOutIcon size={13} />} className="header-ghost-btn" onClick={() => onSwitchAuth('login')}>
                    {pick('退出体验', 'Exit Trial')}
                  </Button>
                  <Button size="small" icon={<UserPlusIcon size={13} />} className="header-register-btn" onClick={() => onSwitchAuth('register')}>
                    {pick('注册账号', 'Sign Up')}
                  </Button>
                </Space>
              ) : (
                <Space size={10} align="center">
                  {config && (
                    <span className="header-quota-tag">
                      <span className="status-dot is-formal" aria-hidden="true" />
                      {config.daily_limit === null
                        ? pick('本地不限次数', 'Unlimited (Local)')
                        : pick(`额度 ${config.daily_limit} 次/日`, `${config.daily_limit}/day quota`)}
                    </span>
                  )}
                  {langToggleBtn}
                  <span className="account" title={user.email}>{user.email}</span>
                  <Button size="small" type="text" icon={<LogOutIcon size={13} />} className="header-ghost-btn" onClick={onLogout}>{pick('退出', 'Sign Out')}</Button>
                </Space>
              )}
            </Flex>
          </div>
        </header>

        {isFullViewport ? (
          <div className="workspace-stage-host">{children}</div>
        ) : (
          <>
            <main className="app-main" ref={contentRef}>
              <div className="container content-inner">{children}</div>
            </main>
            <footer className="app-footer">{pick('保留真实经历，让表达更贴近目标岗位。AI草稿请核对后再使用。', 'Keep real achievements grounded and tailored to your target role. Always review AI drafts before sending.')}</footer>
          </>
        )}
      </div>

      <Drawer title={pick('工作区导航', 'Workspace Navigation')} placement="left" width={280} open={menuOpen}
        onClose={() => setMenuOpen(false)}>
        <div id="mobile-navigation"><Navigation /></div>
      </Drawer>
    </div>
  </ShellContext.Provider>;
}
