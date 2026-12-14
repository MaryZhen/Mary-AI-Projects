import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AuthPage from './AuthPage';

describe('authentication form', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      url.endsWith('/config') ? { registration_enabled: true, invite_required: false } : { detail: '邮箱或密码不正确' },
    ), { status: url.endsWith('/config') ? 200 : 401, headers: { 'Content-Type': 'application/json' } })));
  });
  it('shows a server rejection without treating login as successful', async () => {
    const onSuccess = vi.fn();
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthPage onSuccess={onSuccess} />
    </QueryClientProvider>);
    fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'test@example.com' } });
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'long-password' } });
    fireEvent.submit(screen.getByLabelText('邮箱').closest('form')!);
    await waitFor(() => expect(screen.getByText('邮箱或密码不正确')).toBeTruthy());
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
