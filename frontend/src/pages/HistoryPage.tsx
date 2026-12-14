import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Empty, List, Popconfirm, Space, Tag, Alert } from 'antd';
import { Link } from 'react-router-dom';
import { api, errorText, type Generation, type Resume, type ResumeDraft } from '../api';
import { useWorkspaceDraft } from '../workspaceDraft';

export default function HistoryPage() {
  const cache = useQueryClient();
  const { draft, resetDraft } = useWorkspaceDraft();
  const { message } = App.useApp();
  const records = useQuery({ queryKey: ['history', 'generations'], queryFn: () => api<Generation[]>('/generations') });
  const resumes = useQuery({ queryKey: ['history', 'resumes'], queryFn: () => api<Resume[]>('/resumes?confirmed_only=true') });
  const drafts = useQuery({ queryKey: ['history', 'drafts'], queryFn: () => api<ResumeDraft[]>('/resume-drafts') });
  async function remove(path: string) {
    try {
      await api(path, { method: 'DELETE' });
      if (path === `/resumes/${draft.resumeId}` || path === `/resume-drafts/${draft.draftId}`) resetDraft();
      cache.removeQueries({ queryKey: ['resume', path.split('/').at(-1)] });
      await cache.invalidateQueries({ queryKey: ['history'] });
      message.success('已删除');
    } catch (error) { message.error(errorText(error)); }
  }
  return <>
    <section className="page-heading"><span className="eyebrow">每一个版本，都有来处</span><h1>历史记录</h1><p>保留有用的版本，删除不再需要的资料。当前展示最近100条记录。</p></section>
    {(records.isError || resumes.isError || drafts.isError) && <Alert type="error" message="记录加载失败" action={<Button onClick={() => { records.refetch(); resumes.refetch(); drafts.refetch(); }}>重试</Button>} />}
    <Card title="简历草稿" className="space-bottom">
      <List loading={drafts.isPending} dataSource={drafts.data || []} locale={{ emptyText: <Empty description="没有待保存的草稿" /> }} renderItem={(item) => <List.Item actions={[
        <Link key="open" to={`/?draftId=${item.id}`}>继续编辑草稿</Link>,
        <Popconfirm key="delete" title="删除草稿？" description="正式简历不会被删除。" onConfirm={() => remove(`/resume-drafts/${item.id}`)}><Button type="text" danger>删除</Button></Popconfirm>,
      ]}><List.Item.Meta title={<Space>{item.title}<Tag color="orange">{item.parent_resume_id ? '编辑草稿' : '新建草稿'}</Tag></Space>} description={new Date(item.created_at * 1000).toLocaleString()} /></List.Item>} />
    </Card>
    <Card title="定制简历" className="space-bottom">
      <List loading={records.isPending} dataSource={records.data || []} locale={{ emptyText: <Empty description="还没有生成记录" /> }}
        renderItem={(item) => <List.Item actions={[
          <Link key="view" to={`/results/${item.id}`}>查看</Link>,
          <Popconfirm key="delete" title="删除这条生成记录？" onConfirm={() => remove(`/generations/${item.id}`)}><Button type="text" danger>删除</Button></Popconfirm>,
        ]}><List.Item.Meta title={<Space><span>{item.job_description.slice(0, 45)}</span><Tag color={item.status === 'succeeded' ? 'green' : 'orange'}>{item.status === 'succeeded' ? '已生成' : item.status === 'failed' ? '失败' : '未完成'}</Tag></Space>}
          description={new Date(item.created_at * 1000).toLocaleString()} /></List.Item>} />
    </Card>
    <Card title="正式简历">
      <List loading={resumes.isPending} dataSource={resumes.data || []} locale={{ emptyText: <Empty description="还没有保存的简历" /> }} renderItem={(item) =>
        <List.Item actions={[
          <Link key="open" to={`/?resumeId=${item.id}`}>查看 / 继续编辑</Link>,
          <Popconfirm key="delete" title="删除简历及其全部生成记录？" description="删除后无法在应用内恢复。" onConfirm={() => remove(`/resumes/${item.id}`)}><Button type="text" danger>删除</Button></Popconfirm>,
        ]}>
          <List.Item.Meta title={<Space>{item.title}<Tag color={item.confirmed ? 'green' : 'orange'}>{item.confirmed ? '已确认' : '待确认草稿'}</Tag></Space>}
            description={new Date(item.created_at * 1000).toLocaleString()} />
        </List.Item>} />
    </Card>
    <p className="muted small space-top">删除会移除应用数据库中的记录。部署备份可能保留至备份周期结束；已经发送给模型服务的数据遵循该供应商的数据策略。</p>
  </>;
}
