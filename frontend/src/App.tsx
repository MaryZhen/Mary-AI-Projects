import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Result, Spin } from 'antd';
import { Navigate, Route, Routes } from 'react-router-dom';
import { api, ApiError, errorText, type User } from './api';
import { clearWorkspaceDraft, WorkspaceDraftProvider } from './workspaceDraft';
import AuthPage from './pages/AuthPage';
import Workspace from './pages/Workspace';
import HistoryPage from './pages/HistoryPage';
import ResultPage from './pages/ResultPage';
import AppShell from './components/AppShell';

export default function App() {
  const client = useQueryClient();
  const session = useQuery({ queryKey: ['me'], queryFn: async () => {
    try { return await api<User>('/auth/me'); }
    catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  } });
  if (session.isPending) return <div className="center"><Spin tip="正在加载" /></div>;
  if (session.isError && !session.data) return <Result status="warning" title="暂时连接不到服务"
    subTitle={errorText(session.error)}
    extra={<Button onClick={() => session.refetch()}>重新连接</Button>} />;
  if (!session.data) return <AuthPage onSuccess={() => client.invalidateQueries({ queryKey: ['me'] })} />;

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
      await client.cancelQueries();
      clearWorkspaceDraft(session.data!.id);
      client.setQueryData(['me'], null);
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    } catch { window.alert('退出失败，请检查网络后重试'); }
  }
  return <WorkspaceDraftProvider key={session.data.id} userId={session.data.id}>
    <AppShell email={session.data.email} onLogout={logout}>
      {session.isError && <Alert type="warning" message="连接暂时中断，当前草稿仍保留"
        description={errorText(session.error)} action={<Button onClick={() => session.refetch()}>重新连接</Button>} />}
      <Routes>
        <Route path="/" element={<Workspace />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/results/:id" element={<ResultPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  </WorkspaceDraftProvider>;
}
