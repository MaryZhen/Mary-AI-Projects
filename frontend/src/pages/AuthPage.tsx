import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Form, Input } from 'antd';
import { api, type Config, errorText, post, type TrialSession, type User } from '../api';
import { ArrowRightIcon, KeyIcon, LockIcon, MailIcon } from '../components/Icons';
import { useI18n } from '../i18n';
import { seedWorkspaceSample } from '../workspaceDraft';
import LoginPage, { type AuthViewMode } from './Login';

function readResetTokenFromUrl(): string {
  try {
    return new URLSearchParams(window.location.search).get('resetToken')?.trim() || '';
  } catch {
    return '';
  }
}

export default function AuthPage({
  onSuccess,
  initialMode = 'login',
}: {
  onSuccess: (user?: User) => void;
  initialMode?: 'login' | 'register';
}) {
  const { lang, pick } = useI18n();
  const [resetToken, setResetToken] = useState<string>(() => readResetTokenFromUrl());
  const [mode, setMode] = useState<AuthViewMode>(() => (readResetTokenFromUrl() ? 'reset' : initialMode));
  const [pending, setPending] = useState(false);
  const [trialPending, setTrialPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { data: config } = useQuery({ queryKey: ['config'], queryFn: () => api<Config>('/config') });

  useEffect(() => {
    if (!resetToken) setMode(initialMode);
  }, [initialMode, resetToken]);

  async function submitAuth(values: { email: string; password: string; invite_code?: string }) {
    setPending(true); setError(''); setNotice('');
    try {
      const user = await post<User>(`/auth/${mode}`, values);
      onSuccess(user);
    } catch (failure) { setError(errorText(failure)); }
    finally { setPending(false); }
  }

  async function submitForgot(values: { email: string }) {
    setPending(true); setError(''); setNotice('');
    try {
      await post<{ detail: string }>('/auth/forgot-password', { email: values.email, lang });
      const devHint = config?.email_reset_configured === false
        ? pick('（本地未配置发信服务，重置链接已输出到后端控制台日志。）', ' (Dev mode: reset link logged in backend terminal.)')
        : '';
      setNotice(
        pick(
          '如果该邮箱已注册，重置密码链接已发送至您的邮箱，请在 20 分钟内完成重置。',
          'If that email is registered, a password reset link has been sent (valid for 20 minutes).',
        ) + devHint,
      );
    } catch (failure) { setError(errorText(failure)); }
    finally { setPending(false); }
  }

  async function submitReset(values: { password: string }) {
    setPending(true); setError(''); setNotice('');
    try {
      await post<{ detail: string }>('/auth/reset-password', {
        token: resetToken,
        password: values.password,
      });
      setResetToken('');
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('resetToken');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      } catch {
        /* Ignore history API limits in tests. */
      }
      setMode('login');
      setNotice(pick('密码已重置，请使用新密码登录。', 'Password updated. Please sign in with your new password.'));
    } catch (failure) { setError(errorText(failure)); }
    finally { setPending(false); }
  }

  async function enterTrial() {
    setTrialPending(true); setError(''); setNotice('');
    try {
      const session = await post<TrialSession>(`/auth/trial?lang=${lang}`, {});
      seedWorkspaceSample(session.user.id, session.sample_resume, session.sample_job_description);
      onSuccess(session.user);
    } catch (failure) { setError(errorText(failure)); }
    finally { setTrialPending(false); }
  }

  const busy = pending || trialPending;
  const trialEnabled = config?.trial_enabled !== false;

  return <LoginPage
    mode={mode}
    registrationEnabled={!!config?.registration_enabled}
    trialEnabled={trialEnabled}
    trialLimit={config?.trial_limit ?? 2}
    trialPending={trialPending}
    disabled={pending}
    onTrial={enterTrial}
    onToggle={() => {
      setError('');
      setNotice('');
      if (mode === 'login') setMode('register');
      else {
        setResetToken('');
        setMode('login');
      }
    }}
  >
    {error && <Alert type="error" showIcon message={error} className="space-bottom" />}
    {notice && <Alert type="success" showIcon message={notice} className="space-bottom" />}

    {mode === 'forgot' ? (
      <Form key="forgot" className="auth-form" layout="vertical" onFinish={submitForgot} requiredMark={false}>
        <Form.Item label={pick('注册邮箱', 'Registered Email')} name="email" rules={[{ required: true, type: 'email', message: pick('请输入有效邮箱', 'Please enter a valid email') }]}>
          <Input className="auth-input" prefix={<MailIcon size={15} className="auth-input-icon" />} placeholder="name@example.com" autoComplete="email" maxLength={254} disabled={busy} />
        </Form.Item>
        <Button className="auth-submit-btn" type="primary" htmlType="submit" block size="large" loading={pending} disabled={trialPending} icon={<ArrowRightIcon size={15} />} iconPosition="end">
          {pick('发送重置链接', 'Send Reset Link')}
        </Button>
      </Form>
    ) : mode === 'reset' ? (
      <Form key="reset" className="auth-form" layout="vertical" onFinish={submitReset} requiredMark={false}>
        <Form.Item label={pick('新密码', 'New Password')} name="password" rules={[{ required: true, min: 10, max: 128, message: pick('密码需10～128个字符', 'Password must be 10–128 characters') }]}>
          <Input.Password className="auth-input" prefix={<LockIcon size={15} className="auth-input-icon" />} placeholder={pick('请设置10位以上新密码', 'Set at least 10 characters')} autoComplete="new-password" disabled={busy} />
        </Form.Item>
        <Form.Item
          label={pick('确认新密码', 'Confirm New Password')}
          name="confirmPassword"
          dependencies={['password']}
          rules={[
            { required: true, message: pick('请再次输入新密码', 'Please confirm your new password') },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue('password') === value) return Promise.resolve();
                return Promise.reject(new Error(pick('两次输入的密码不一致', 'Passwords do not match')));
              },
            }),
          ]}
        >
          <Input.Password className="auth-input" prefix={<LockIcon size={15} className="auth-input-icon" />} placeholder={pick('再次输入新密码', 'Re-enter new password')} autoComplete="new-password" disabled={busy} />
        </Form.Item>
        <Button className="auth-submit-btn" type="primary" htmlType="submit" block size="large" loading={pending} disabled={trialPending} icon={<ArrowRightIcon size={15} />} iconPosition="end">
          {pick('确认重置密码', 'Update Password')}
        </Button>
      </Form>
    ) : (
      <Form key={mode} className="auth-form" layout="vertical" onFinish={submitAuth} requiredMark={false}>
        <Form.Item label={pick('邮箱', 'Email')} name="email" rules={[{ required: true, type: 'email', message: pick('请输入有效邮箱', 'Please enter a valid email') }]}>
          <Input className="auth-input" prefix={<MailIcon size={15} className="auth-input-icon" />} placeholder="name@example.com" autoComplete="email" maxLength={254} disabled={busy} />
        </Form.Item>
        <Form.Item label={pick('密码', 'Password')} name="password" rules={[{ required: true, min: 10, max: 128, message: pick('密码需10～128个字符', 'Password must be 10–128 characters') }]}>
          <Input.Password className="auth-input" prefix={<LockIcon size={15} className="auth-input-icon" />} placeholder={mode === 'login' ? pick('请输入登录密码', 'Enter your password') : pick('请设置10位以上密码', 'Set at least 10 characters')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} disabled={busy} />
        </Form.Item>
        {mode === 'login' && (
          <div className="auth-forgot-row">
            <button
              type="button"
              className="auth-forgot-link"
              disabled={busy}
              onClick={() => {
                setError('');
                setNotice('');
                setMode('forgot');
              }}
            >
              {pick('忘记密码？', 'Forgot password?')}
            </button>
          </div>
        )}
        {mode === 'register' && config?.invite_required && <Form.Item label={pick('邀请码', 'Invite Code')} name="invite_code" rules={[{ required: true, message: pick('请输入邀请码', 'Please enter your invite code') }]}><Input className="auth-input" prefix={<KeyIcon size={15} className="auth-input-icon" />} placeholder={pick('请输入受邀注册码', 'Enter invite code')} disabled={busy} /></Form.Item>}
        <Button className="auth-submit-btn" type="primary" htmlType="submit" block size="large" loading={pending} disabled={trialPending} icon={<ArrowRightIcon size={15} />} iconPosition="end">
          {mode === 'login' ? pick('立即登录', 'Sign In') : pick('注册并进入', 'Create Account')}
        </Button>
      </Form>
    )}
  </LoginPage>;
}
