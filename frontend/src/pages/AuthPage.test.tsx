import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n';
import AuthPage from './AuthPage';

function renderAuth(onSuccess = vi.fn()) {
  render(
    <I18nProvider initialLang="zh">
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthPage onSuccess={onSuccess} />
      </QueryClientProvider>
    </I18nProvider>,
  );
  return onSuccess;
}

describe('authentication form', { timeout: 15000 }, () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      url.endsWith('/config')
        ? { registration_enabled: true, invite_required: false, trial_enabled: true, trial_limit: 2 }
        : { detail: '邮箱或密码不正确' },
    ), { status: url.endsWith('/config') ? 200 : 401, headers: { 'Content-Type': 'application/json' } })));
  });

  it('renders natural Chinese login copy, header trial entry with hover tooltip, and switches to registration', async () => {
    renderAuth();
    expect(screen.getByText('登录 Job Resume AI').tagName).toBe('H1');
    expect(screen.getByText(/让每一段真实经历/)).toBeTruthy();
    expect(screen.getByText('更贴合你的目标岗位')).toBeTruthy();
    expect(screen.getByText('立即登录')).toBeTruthy();
    expect(screen.getByText('免注册体验')).toBeTruthy();
    expect(screen.queryByText('注册账号')).toBeNull();
    expect(screen.queryByText(/继续优化简历/)).toBeNull();
    expect(screen.queryByText('继续登录')).toBeNull();

    fireEvent.mouseEnter(screen.getByText('免注册体验').closest('button')!);
    await waitFor(() => {
      expect(screen.getByText('一键体验，预置示例简历与岗位JD，体验限2次模型生成')).toBeTruthy();
    });

    const toggle = await waitFor(() => screen.getByText('还没有账号？去注册'));
    fireEvent.click(toggle);
    expect(screen.getByText('创建账号').tagName).toBe('H1');
    expect(screen.getByText('注册并进入')).toBeTruthy();
  });

  it('enters guest trial mode from header button and seeds sample resume and JD into workspace storage', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      url.endsWith('/config')
        ? { registration_enabled: true, invite_required: false, trial_enabled: true, trial_limit: 2 }
        : {
            user: { id: 'guest-1', email: 'trial@trial.local', is_guest: true, trial_limit: 2, trial_remaining: 2 },
            sample_resume: {
              id: 'sample-r1',
              title: '示例简历 · 高级前端工程师',
              content: '林知远（示例） 前端工程师，使用React与TypeScript开发业务系统。',
              source_document: null,
              confirmed: true,
              created_at: 1,
              revision: 1,
            },
            sample_job_description: '【示例岗位】资深前端开发工程师，精通 React 与 TypeScript。',
          },
    ), { status: 200, headers: { 'Content-Type': 'application/json' } })));

    const onSuccess = renderAuth();
    fireEvent.click(screen.getByText('免注册体验'));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(expect.objectContaining({ id: 'guest-1', is_guest: true })));
    const stored = JSON.parse(sessionStorage.getItem('job-resume:workspace:guest-1') || '{}');
    expect(stored.resumeId).toBe('sample-r1');
    expect(stored.job_description).toContain('资深前端开发工程师');
  });

  it('calls onSuccess when login succeeds', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      url.endsWith('/config') ? { registration_enabled: true, invite_required: false } : { id: 'u1', email: 'test@example.com' },
    ), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    const onSuccess = renderAuth();
    fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'test@example.com' } });
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'long-password' } });
    fireEvent.submit(screen.getByLabelText('邮箱').closest('form')!);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
  });

  it('shows a server rejection without treating login as successful', async () => {
    const onSuccess = renderAuth();
    fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'test@example.com' } });
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'long-password' } });
    fireEvent.submit(screen.getByLabelText('邮箱').closest('form')!);
    await waitFor(() => expect(screen.getByText('邮箱或密码不正确')).toBeTruthy());
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('switches cleanly between Chinese and English on the login page', () => {
    renderAuth();
    expect(screen.getByText('登录 Job Resume AI')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Switch to English'));
    expect(screen.getByText('Sign in to Job Resume AI')).toBeTruthy();
    expect(screen.getByText('Free Trial')).toBeTruthy();
    expect(screen.getByText('Sign In')).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');

    fireEvent.click(screen.getByLabelText('切换到中文'));
    expect(screen.getByText('登录 Job Resume AI')).toBeTruthy();
    expect(document.documentElement.lang).toBe('zh-CN');
  });

  it('supports forgot-password request flow with neutral confirmation copy', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      url.endsWith('/config')
        ? { registration_enabled: true, invite_required: false, trial_enabled: true, trial_limit: 2, email_reset_configured: false }
        : { detail: '如果该邮箱已注册，重置密码链接已发送至您的邮箱，请在有效期内完成重置。' },
    ), { status: 200, headers: { 'Content-Type': 'application/json' } })));

    renderAuth();
    fireEvent.click(screen.getByText('忘记密码？'));
    expect(screen.getByText('通过邮箱找回密码').tagName).toBe('H1');
    fireEvent.change(screen.getByLabelText('注册邮箱'), { target: { value: 'alice@example.com' } });
    fireEvent.submit(screen.getByLabelText('注册邮箱').closest('form')!);
    await waitFor(() => expect(screen.getByText(/如果该邮箱已注册，重置密码链接已发送至您的邮箱/)).toBeTruthy());
  });
});
