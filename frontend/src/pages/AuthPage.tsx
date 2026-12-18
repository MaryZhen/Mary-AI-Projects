import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Form, Input } from 'antd';
import { api, type Config, errorText, post, type TrialSession, type User } from '../api';
import { ArrowRightIcon, KeyIcon, LockIcon, MailIcon } from '../components/Icons';
import { useI18n } from '../i18n';
import { seedWorkspaceSample } from '../workspaceDraft';
import LoginPage from './Login';

export default function AuthPage({
  onSuccess,
  initialMode = 'login',
}: {
  onSuccess: (user?: User) => void;
  initialMode?: 'login' | 'register';
}) {
  const { lang, pick } = useI18n();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [pending, setPending] = useState(false);
  const [trialPending, setTrialPending] = useState(false);
  const [error, setError] = useState('');
  const { data: config } = useQuery({ queryKey: ['config'], queryFn: () => api<Config>('/config') });

  useEffect(() => { setMode(initialMode); }, [initialMode]);

  async function submit(values: { email: string; password: string; invite_code?: string }) {
    setPending(true); setError('');
    try {
      const user = await post<User>(`/auth/${mode}`, values);
      onSuccess(user);
    } catch (failure) { setError(errorText(failure)); }
    finally { setPending(false); }
  }

  async function enterTrial() {
    setTrialPending(true); setError('');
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
      setMode(mode === 'login' ? 'register' : 'login');
      setError('');
    }}
  >
    {error && <Alert type="error" showIcon message={error} className="space-bottom" />}
    <Form className="auth-form" layout="vertical" onFinish={submit} requiredMark={false}>
      <Form.Item label={pick('邮箱', 'Email')} name="email" rules={[{ required: true, type: 'email', message: pick('请输入有效邮箱', 'Please enter a valid email') }]}>
        <Input className="auth-input" prefix={<MailIcon size={15} className="auth-input-icon" />} placeholder="name@example.com" autoComplete="email" maxLength={254} disabled={busy} />
      </Form.Item>
      <Form.Item label={pick('密码', 'Password')} name="password" rules={[{ required: true, min: 10, max: 128, message: pick('密码需10～128个字符', 'Password must be 10–128 characters') }]}>
        <Input.Password className="auth-input" prefix={<LockIcon size={15} className="auth-input-icon" />} placeholder={mode === 'login' ? pick('请输入登录密码', 'Enter your password') : pick('请设置10位以上密码', 'Set at least 10 characters')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} disabled={busy} />
      </Form.Item>
      {mode === 'register' && config?.invite_required && <Form.Item label={pick('邀请码', 'Invite Code')} name="invite_code" rules={[{ required: true, message: pick('请输入邀请码', 'Please enter your invite code') }]}><Input className="auth-input" prefix={<KeyIcon size={15} className="auth-input-icon" />} placeholder={pick('请输入受邀注册码', 'Enter invite code')} disabled={busy} /></Form.Item>}
      <Button className="auth-submit-btn" type="primary" htmlType="submit" block size="large" loading={pending} disabled={trialPending} icon={<ArrowRightIcon size={15} />} iconPosition="end">
        {mode === 'login' ? pick('立即登录', 'Sign In') : pick('注册并进入', 'Create Account')}
      </Button>
    </Form>
  </LoginPage>;
}
