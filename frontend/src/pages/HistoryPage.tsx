import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Empty, Input, List, Popconfirm, Space, Tabs, Tag } from 'antd';
import { Link } from 'react-router-dom';
import { api, errorText, type Generation, type Resume, type ResumeDraft } from '../api';
import { EditPenIcon, FileCheckIcon, SparklesIcon, TrashIcon } from '../components/Icons';
import { useI18n } from '../i18n';
import { useWorkspaceDraft } from '../workspaceDraft';

type HistoryTab = 'generations' | 'resumes' | 'drafts';

export default function HistoryPage() {
  const { lang, pick } = useI18n();
  const cache = useQueryClient();
  const { draft, resetDraft } = useWorkspaceDraft();
  const { message } = App.useApp();
  const [activeTab, setActiveTab] = useState<HistoryTab>('generations');
  const [userPickedTab, setUserPickedTab] = useState(false);
  const [keyword, setKeyword] = useState('');

  const records = useQuery({ queryKey: ['history', 'generations'], queryFn: () => api<Generation[]>('/generations') });
  const resumes = useQuery({ queryKey: ['history', 'resumes'], queryFn: () => api<Resume[]>('/resumes?confirmed_only=true') });
  const drafts = useQuery({ queryKey: ['history', 'drafts'], queryFn: () => api<ResumeDraft[]>('/resume-drafts') });
  const fmtTime = (ts: number) => new Date(ts * 1000).toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN');

  const genList = records.data ?? [];
  const resumeList = resumes.data ?? [];
  const draftList = drafts.data ?? [];

  // Smart default tab: if no tailored generations exist yet but drafts exist, surface drafts immediately.
  useEffect(() => {
    if (userPickedTab) return;
    if (records.isPending || drafts.isPending) return;
    if (genList.length === 0 && draftList.length > 0) {
      setActiveTab('drafts');
    } else if (genList.length === 0 && draftList.length === 0 && resumeList.length > 0) {
      setActiveTab('resumes');
    }
  }, [draftList.length, drafts.isPending, genList.length, records.isPending, resumeList.length, userPickedTab]);

  const queryTerm = keyword.trim().toLowerCase();
  const filteredGenerations = useMemo(
    () => (queryTerm ? genList.filter((item) => item.job_description.toLowerCase().includes(queryTerm)) : genList),
    [genList, queryTerm],
  );
  const filteredResumes = useMemo(
    () => (queryTerm ? resumeList.filter((item) => item.title.toLowerCase().includes(queryTerm)) : resumeList),
    [queryTerm, resumeList],
  );
  const filteredDrafts = useMemo(
    () => (queryTerm ? draftList.filter((item) => item.title.toLowerCase().includes(queryTerm)) : draftList),
    [draftList, queryTerm],
  );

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
    <section className="page-heading history-heading-row">
      <div>
        <span className="eyebrow">{pick('每一个版本，都有来处', 'Every version has a clear source')}</span>
        <h1>{pick('历史记录', 'History')}</h1>
        <p>{pick('保留有用的版本，删除不再需要的资料。当前展示最近 100 条记录。', 'Keep useful versions and remove outdated records. Showing up to 100 recent entries.')}</p>
      </div>
      <Input
        allowClear
        className="history-search-input"
        aria-label={pick('搜索历史记录', 'Filter history records')}
        placeholder={pick('按岗位 JD 或简历名称筛选…', 'Filter by JD or resume title…')}
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
      />
    </section>

    {(records.isError || resumes.isError || drafts.isError) && (
      <Alert
        type="error"
        className="space-bottom"
        message={pick('记录加载失败', 'Failed to load history')}
        action={<Button onClick={() => { records.refetch(); resumes.refetch(); drafts.refetch(); }}>{pick('重试', 'Retry')}</Button>}
      />
    )}

    <Card className="history-tabs-card">
      <Tabs
        activeKey={activeTab}
        onChange={(key) => {
          setUserPickedTab(true);
          setActiveTab(key as HistoryTab);
        }}
        items={[
          {
            key: 'generations',
            label: (
              <span className="history-tab-label">
                <SparklesIcon size={14} className="icon-indigo" />
                <span>{pick('定制简历', 'Tailored Resumes')}</span>
                <span className="history-tab-count">{filteredGenerations.length}</span>
              </span>
            ),
            children: (
              <List
                loading={records.isPending}
                dataSource={filteredGenerations}
                locale={{ emptyText: <Empty description={pick('还没有生成记录', 'No tailored generations yet')} /> }}
                renderItem={(item) => (
                  <List.Item
                    actions={[
                      <Link key="view" to={`/results/${item.id}`}>{pick('查看', 'Open')}</Link>,
                      <Popconfirm key="delete" title={pick('删除这条生成记录？', 'Delete this generation record?')} onConfirm={() => remove(`/generations/${item.id}`)}>
                        <Button type="text" size="small" danger icon={<TrashIcon size={13} />}>{pick('删除', 'Delete')}</Button>
                      </Popconfirm>,
                    ]}
                  >
                    <List.Item.Meta
                      title={
                        <Space wrap>
                          <span>{item.job_description.slice(0, 68)}</span>
                          <Tag color={item.status === 'succeeded' ? 'green' : 'orange'}>
                            {item.status === 'succeeded' ? pick('已生成', 'Ready') : item.status === 'failed' ? pick('失败', 'Failed') : pick('未完成', 'Pending')}
                          </Tag>
                        </Space>
                      }
                      description={fmtTime(item.created_at)}
                    />
                  </List.Item>
                )}
              />
            ),
          },
          {
            key: 'resumes',
            label: (
              <span className="history-tab-label">
                <FileCheckIcon size={14} className="icon-emerald" />
                <span>{pick('正式简历', 'Confirmed Resumes')}</span>
                <span className="history-tab-count">{filteredResumes.length}</span>
              </span>
            ),
            children: (
              <List
                loading={resumes.isPending}
                dataSource={filteredResumes}
                locale={{ emptyText: <Empty description={pick('还没有保存的简历', 'No saved resumes yet')} /> }}
                renderItem={(item) => (
                  <List.Item
                    actions={[
                      <Link key="open" to={`/?resumeId=${item.id}`}>{pick('查看 / 继续编辑', 'View / Edit')}</Link>,
                      <Popconfirm key="delete" title={pick('删除简历及其全部生成记录？', 'Delete this resume and all its generations?')} description={pick('删除后无法在应用内恢复。', 'This cannot be undone inside the app.')} onConfirm={() => remove(`/resumes/${item.id}`)}>
                        <Button type="text" size="small" danger icon={<TrashIcon size={13} />}>{pick('删除', 'Delete')}</Button>
                      </Popconfirm>,
                    ]}
                  >
                    <List.Item.Meta
                      title={
                        <Space wrap>
                          <span>{item.title}</span>
                          <Tag color={item.confirmed ? 'green' : 'orange'}>
                            {item.confirmed ? pick('已确认', 'Confirmed') : pick('待确认草稿', 'Pending Draft')}
                          </Tag>
                        </Space>
                      }
                      description={fmtTime(item.created_at)}
                    />
                  </List.Item>
                )}
              />
            ),
          },
          {
            key: 'drafts',
            label: (
              <span className="history-tab-label">
                <EditPenIcon size={14} className="icon-amber" />
                <span>{pick('简历草稿', 'Resume Drafts')}</span>
                <span className={`history-tab-count${filteredDrafts.length > 0 ? ' is-amber' : ''}`}>{filteredDrafts.length}</span>
              </span>
            ),
            children: (
              <List
                loading={drafts.isPending}
                dataSource={filteredDrafts}
                locale={{ emptyText: <Empty description={pick('没有待保存的草稿', 'No unsaved drafts')} /> }}
                renderItem={(item) => (
                  <List.Item
                    actions={[
                      <Link key="open" to={`/?draftId=${item.id}`}>{pick('继续编辑草稿', 'Continue Editing')}</Link>,
                      <Popconfirm key="delete" title={pick('删除草稿？', 'Delete draft?')} description={pick('正式简历不会被删除。', 'Confirmed resumes will not be affected.')} onConfirm={() => remove(`/resume-drafts/${item.id}`)}>
                        <Button type="text" size="small" danger icon={<TrashIcon size={13} />}>{pick('删除', 'Delete')}</Button>
                      </Popconfirm>,
                    ]}
                  >
                    <List.Item.Meta
                      title={
                        <Space wrap>
                          <span>{item.title}</span>
                          <Tag color="orange">{item.parent_resume_id ? pick('编辑草稿', 'Edit Draft') : pick('新建草稿', 'New Draft')}</Tag>
                        </Space>
                      }
                      description={fmtTime(item.created_at)}
                    />
                  </List.Item>
                )}
              />
            ),
          },
        ]}
      />
    </Card>

    <p className="muted small space-top">{pick('删除会移除应用数据库中的记录。部署备份可能保留至备份周期结束；已经发送给模型服务的数据遵循该供应商的数据策略。', 'Deletion removes records from the app database. Deployment backups may persist until rotation; data already sent to the model provider follows its privacy policy.')}</p>
  </>;
}
