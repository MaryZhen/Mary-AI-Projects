import { lazy, Suspense, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Result, Spin } from 'antd';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api, ApiError, errorText, type User } from './api';
import { useI18n } from './i18n';
import { clearWorkspaceDraft, WorkspaceDraftProvider } from './workspaceDraft';
import AppShell from './components/AppShell';

const AuthPage = lazy(() => import('./pages/AuthPage'));
const Workspace = lazy(() => import('./pages/Workspace'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const ResultPage = lazy(() => import('./pages/ResultPage'));

export default function App() {
  const { pick } = useI18n();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const session = useQuery({ queryKey: ['me'], queryFn: async () => {
    try { return await api<User>('/auth/me'); }
    catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  } });
  if (session.isPending) return <div className="center"><Spin /></div>;
  if (session.isError && !session.data) return <Result status="warning" title={pick('暂时连接不到服务', 'Unable to reach the server')}
    subTitle={errorText(session.error)}
    extra={<Button onClick={() => session.refetch()}>{pick('重新连接', 'Reconnect')}</Button>} />;
  if (!session.data) return (
    <Suspense fallback={<div className="center"><Spin /></div>}>
      <AuthPage
        initialMode={authMode}
        onSuccess={(user) => {
          setAuthMode('login');
          if (user) client.setQueryData(['me'], user);
          else void client.invalidateQueries({ queryKey: ['me'] });
        }}
      />
    </Suspense>
  );

  async function exitSession(targetMode: 'login' | 'register' = 'login') {
    try {
      await api('/auth/logout', { method: 'POST' });
      await client.cancelQueries();
      clearWorkspaceDraft(session.data!.id);
      setAuthMode(targetMode);
      navigate('/', { replace: true });
      client.setQueryData(['me'], null);
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    } catch { window.alert(pick('退出失败，请检查网络后重试', 'Sign out failed. Check your connection and retry.')); }
  }
  return <WorkspaceDraftProvider key={session.data.id} userId={session.data.id}>
    <AppShell user={session.data} onLogout={() => exitSession('login')} onSwitchAuth={exitSession}>
      {session.isError && <Alert type="warning" message={pick('连接暂时中断，当前草稿仍保留', 'Connection interrupted; your draft is preserved')}
        description={errorText(session.error)} action={<Button onClick={() => session.refetch()}>{pick('重新连接', 'Reconnect')}</Button>} />}
      <Suspense fallback={<div className="center"><Spin /></div>}>
        <Routes>
          <Route path="/" element={<Workspace />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/results/:id" element={<ResultPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  </WorkspaceDraftProvider>;
}
