import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Empty, List, Popconfirm, Space, Tag, Alert } from 'antd';
import { Link } from 'react-router-dom';
import { api, errorText, type Generation, type Resume, type ResumeDraft } from '../api';
import { EditPenIcon, FileCheckIcon, SparklesIcon, TrashIcon } from '../components/Icons';
import { useI18n } from '../i18n';
import { useWorkspaceDraft } from '../workspaceDraft';

export default function HistoryPage() {
  const { lang, pick } = useI18n();
  const cache = useQueryClient();
  const { draft, resetDraft } = useWorkspaceDraft();
  const { message } = App.useApp();
  const records = useQuery({ queryKey: ['history', 'generations'], queryFn: () => api<Generation[]>('/generations') });
  const resumes = useQuery({ queryKey: ['history', 'resumes'], queryFn: () => api<Resume[]>('/resumes?confirmed_only=true') });
  const drafts = useQuery({ queryKey: ['history', 'drafts'], queryFn: () => api<ResumeDraft[]>('/resume-drafts') });
  const fmtTime = (ts: number) => new Date(ts * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN');

  async function remove(path: string) {
    try {
      await api(path, { method: 'DELETE' });
      if (path === `/resumes/${draft.resumeId}` || path === `/resume-drafts/${draft.draftId}`) resetDraft();
      cache.removeQueries({ queryKey: ['resume', path.split('/').at(-1)] });
      await cache.invalidateQueries({ queryKey: ['history'] });
      message.success(pick('已删除', 'Deleted'));
    } catch (error) { message.error(errorText(error)); }
  }
  return <>
    <section className="page-heading">
      <span className="eyebrow">{pick('每一个版本，都有来处', 'Every version has a clear source')}</span>
      <h1>{pick('历史记录', 'History')}</h1>
      <p>{pick('保留有用的版本，删除不再需要的资料。当前展示最近100条记录。', 'Keep useful versions and remove outdated records. Showing up to 100 recent entries.')}</p>
    </section>
    {(records.isError || resumes.isError || drafts.isError) && (
      <Alert
        type="error"
        message={pick('记录加载失败', 'Failed to load history')}
        action={<Button onClick={() => { records.refetch(); resumes.refetch(); drafts.refetch(); }}>{pick('重试', 'Retry')}</Button>}
      />
    )}
    <Card title={<span className="icon-label"><EditPenIcon size={15} className="icon-amber" />{pick('简历草稿', 'Resume Drafts')}</span>} className="space-bottom">
      <List loading={drafts.isPending} dataSource={drafts.data || []} locale={{ emptyText: <Empty description={pick('没有待保存的草稿', 'No unsaved drafts')} /> }} renderItem={(item) => <List.Item actions={[
        <Link key="open" to={`/?draftId=${item.id}`}>{pick('继续编辑草稿', 'Continue Editing')}</Link>,
        <Popconfirm key="delete" title={pick('删除草稿？', 'Delete draft?')} description={pick('正式简历不会被删除。', 'Confirmed resumes will not be affected.')} onConfirm={() => remove(`/resume-drafts/${item.id}`)}><Button type="text" size="small" danger icon={<TrashIcon size={13} />}>{pick('删除', 'Delete')}</Button></Popconfirm>,
      ]}><List.Item.Meta title={<Space>{item.title}<Tag color="orange">{item.parent_resume_id ? pick('编辑草稿', 'Edit Draft') : pick('新建草稿', 'New Draft')}</Tag></Space>} description={fmtTime(item.created_at)} /></List.Item>} />
    </Card>
    <Card title={<span className="icon-label"><SparklesIcon size={15} className="icon-indigo" />{pick('定制简历', 'Tailored Resumes')}</span>} className="space-bottom">
      <List loading={records.isPending} dataSource={records.data || []} locale={{ emptyText: <Empty description={pick('还没有生成记录', 'No tailored generations yet')} /> }}
        renderItem={(item) => <List.Item actions={[
          <Link key="view" to={`/results/${item.id}`}>{pick('查看', 'Open')}</Link>,
          <Popconfirm key="delete" title={pick('删除这条生成记录？', 'Delete this generation record?')} onConfirm={() => remove(`/generations/${item.id}`)}><Button type="text" size="small" danger icon={<TrashIcon size={13} />}>{pick('删除', 'Delete')}</Button></Popconfirm>,
        ]}><List.Item.Meta title={<Space><span>{item.job_description.slice(0, 45)}</span><Tag color={item.status === 'succeeded' ? 'green' : 'orange'}>{item.status === 'succeeded' ? pick('已生成', 'Ready') : item.status === 'failed' ? pick('失败', 'Failed') : pick('未完成', 'Pending')}</Tag></Space>}
          description={fmtTime(item.created_at)} /></List.Item>} />
    </Card>
    <Card title={<span className="icon-label"><FileCheckIcon size={15} className="icon-emerald" />{pick('正式简历', 'Confirmed Resumes')}</span>}>
      <List loading={resumes.isPending} dataSource={resumes.data || []} locale={{ emptyText: <Empty description={pick('还没有保存的简历', 'No saved resumes yet')} /> }} renderItem={(item) =>
        <List.Item actions={[
          <Link key="open" to={`/?resumeId=${item.id}`}>{pick('查看 / 继续编辑', 'View / Edit')}</Link>,
          <Popconfirm key="delete" title={pick('删除简历及其全部生成记录？', 'Delete this resume and all its generations?')} description={pick('删除后无法在应用内恢复。', 'This cannot be undone inside the app.')} onConfirm={() => remove(`/resumes/${item.id}`)}><Button type="text" size="small" danger icon={<TrashIcon size={13} />}>{pick('删除', 'Delete')}</Button></Popconfirm>,
        ]}>
          <List.Item.Meta title={<Space>{item.title}<Tag color={item.confirmed ? 'green' : 'orange'}>{item.confirmed ? pick('已确认', 'Confirmed') : pick('待确认草稿', 'Pending Draft')}</Tag></Space>}
            description={fmtTime(item.created_at)} />
        </List.Item>} />
    </Card>
    <p className="muted small space-top">{pick('删除会移除应用数据库中的记录。部署备份可能保留至备份周期结束；已经发送给模型服务的数据遵循该供应商的数据策略。', 'Deletion removes records from the app database. Deployment backups may persist until rotation; data already sent to the model provider follows its privacy policy.')}</p>
  </>;
}
