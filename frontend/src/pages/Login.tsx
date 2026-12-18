import type { ReactNode } from 'react';
import { ConfigProvider, Tooltip, theme } from 'antd';
import enUS from 'antd/locale/en_US';
import zhCN from 'antd/locale/zh_CN';
import { GlobeIcon, SparklesIcon } from '../components/Icons';
import { useI18n } from '../i18n';
import '../styles/login.css';

export type AuthViewMode = 'login' | 'register' | 'forgot' | 'reset';

export default function LoginPage({
  mode,
  registrationEnabled,
  onToggle,
  trialEnabled = true,
  trialLimit = 2,
  trialPending = false,
  disabled = false,
  onTrial,
  children,
}: {
  mode: AuthViewMode;
  registrationEnabled: boolean;
  onToggle: () => void;
  trialEnabled?: boolean;
  trialLimit?: number;
  trialPending?: boolean;
  disabled?: boolean;
  onTrial?: () => void;
  children: ReactNode;
}) {
  const { lang, toggleLang, pick } = useI18n();
  const trialHint = pick(
    `一键体验，预置示例简历与岗位JD，体验限${trialLimit}次模型生成`,
    `Instant sandbox with sample resume & JD (${trialLimit} AI generations included)`,
  );

  const heading = mode === 'login'
    ? pick('登录 Job Resume AI', 'Sign in to Job Resume AI')
    : mode === 'register'
      ? pick('创建账号', 'Create Account')
      : mode === 'forgot'
        ? pick('通过邮箱找回密码', 'Reset Your Password')
        : pick('设置新密码', 'Set a New Password');

  const tagline = mode === 'forgot'
    ? pick(
        <>输入注册邮箱，<span>获取 20 分钟有效的重置链接</span></>,
        <>Enter your registered email to receive <span>a 20-min reset link</span></>,
      )
    : mode === 'reset'
      ? pick(
          <>重置完成后，<span>所有旧设备登录会话将自动失效</span></>,
          <>All existing sessions will be revoked <span>once updated</span></>,
        )
      : pick(
          <>让每一段真实经历，<span>更贴合你的目标岗位</span></>,
          <>Tailor every real achievement to <span>your target role</span></>,
        );

  const showFooterToggle = mode === 'forgot' || mode === 'reset' || registrationEnabled;
  const footerToggleText = mode === 'login'
    ? pick('还没有账号？去注册', "Don't have an account? Sign up")
    : mode === 'register'
      ? pick('已有账号？去登录', 'Already have an account? Sign in')
      : pick('← 返回登录', '← Back to Sign in');

  return <ConfigProvider locale={lang === 'en' ? enUS : zhCN} theme={{
    inherit: false,
    algorithm: theme.darkAlgorithm,
    token: {
      colorPrimary: '#6366F1',
      colorBgBase: '#08090A',
      colorBgContainer: '#0D101A',
      colorBgSpotlight: '#1A2035',
      colorBorder: 'rgba(148, 163, 184, 0.22)',
      colorTextBase: '#F3F4F6',
      colorTextPlaceholder: '#64748B',
      borderRadius: 10,
      fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif',
    },
  }}>
    <div className="auth-page">
      <div className="auth-aurora" aria-hidden="true">
        <span className="auth-orb auth-orb-indigo" />
        <span className="auth-orb auth-orb-cyan" />
        <span className="auth-orb auth-orb-violet" />
      </div>

      <header className="auth-header">
        <div className="auth-brand">
          <span className="auth-brand-mark" aria-hidden="true">J</span>
          <span className="auth-brand-name">Job Resume <b>AI</b></span>
        </div>
        <div className="auth-header-actions">
          <Tooltip placement="bottom" title={pick('Switch to English', '切换为中文界面')}>
            <button
              type="button"
              className="auth-header-lang"
              aria-label={pick('Switch to English', '切换到中文')}
              onClick={toggleLang}
            >
              <GlobeIcon size={14} />
              <span>{lang === 'zh' ? 'EN' : '中文'}</span>
            </button>
          </Tooltip>
          {trialEnabled && onTrial && (
            <Tooltip placement="bottomRight" mouseEnterDelay={0.08} title={trialHint}>
              <button
                type="button"
                className="auth-header-trial"
                disabled={disabled || trialPending}
                onClick={onTrial}
              >
                <SparklesIcon size={14} className="auth-header-trial-icon" />
                <span>{trialPending ? pick('正在进入…', 'Entering…') : pick('免注册体验', 'Free Trial')}</span>
              </button>
            </Tooltip>
          )}
        </div>
      </header>

      <main className="auth-main">
        <section className="auth-card-wrap">
          <div className="auth-glass-card">
            <div className="auth-card-topline" aria-hidden="true" />
            <div className="auth-card-head">
              <h1 className="auth-card-title">{heading}</h1>
              <p className={`auth-card-tagline${lang === 'en' ? ' is-en' : ''}`}>
                {tagline}
              </p>
            </div>
            {children}
            {showFooterToggle && <div className="auth-footer-hint">
              <button type="button" onClick={onToggle}>
                {footerToggleText}
              </button>
            </div>}
          </div>
        </section>
      </main>

      <footer className="auth-bottom">
        <span>© {new Date().getFullYear()} Job Resume AI</span>
        <span>{pick('请勿上传身份证号等与求职无关的敏感资料。', 'Do not upload sensitive IDs or unrelated personal documents.')}</span>
      </footer>
    </div>
  </ConfigProvider>;
}
