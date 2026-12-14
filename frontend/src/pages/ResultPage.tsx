import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Collapse, Result, Space, Spin, Tag } from 'antd';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorText, type Generation, post } from '../api';
import ResumeTemplates from '../components/ResumeTemplates';
import StructuredResumeEditor from '../components/StructuredResumeEditor';
import { documentText, emptyDocument } from '../resumeDocument';

export default function ResultPage() {
  const { id } = useParams();
  const query = useQuery({ queryKey: ['generation', id], queryFn: () => api<Generation>(`/generations/${id}`) });
  if (query.isPending) return <Spin />;
  if (query.isError) return <Result status="warning" title={errorText(query.error)} extra={<Button onClick={() => query.refetch()}>重新加载</Button>} />;
  return <Editor key={query.data.id} initial={query.data} />;
}

function Editor({ initial }: { initial: Generation }) {
  const [record, setRecord] = useState(initial);
  const [document, setDocument] = useState(initial.edited_resume ?? emptyDocument());
  const text = documentText(document);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [template, setTemplate] = useState('professional');
  const cache = useQueryClient();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const dirty = JSON.stringify(document) !== JSON.stringify(record.edited_resume ?? emptyDocument());
  const numericNotice = record.result?.suggestions.find((item) => item.startsWith('数字核验：'));
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save() {
    setPending(true); setError('');
    try {
      const updated = await api<Generation>(`/generations/${record.id}`, {
        method: 'PATCH', body: JSON.stringify({ edited_resume: document, revision: record.revision }),
      });
      setRecord(updated); cache.setQueryData(['generation', record.id], updated);
      setDocument(updated.edited_resume ?? emptyDocument());
      message.success('编辑已保存');
    } catch (error) { setError(errorText(error)); }
    finally { setPending(false); }
  }

  async function retry() {
    setPending(true); setError('');
    try {
      const result = await post<Generation>('/generations', {
        resume_id: record.resume_id, job_description: record.job_description, consent: true,
      });
      cache.invalidateQueries({ queryKey: ['history'] });
      navigate(`/results/${result.id}`);
    } catch (error) { setError(errorText(error)); }
    finally { setPending(false); }
  }

  return <>
    <section className="space-bottom"><h1 className="sr-only">定制结果</h1>
      <Space><Tag color={record.status === 'succeeded' ? 'green' : 'orange'}>{record.status === 'succeeded' ? '草稿已生成' : record.status === 'failed' ? '本次生成失败' : '生成尚未完成'}</Tag>
        <span className="muted">{new Date(record.created_at * 1000).toLocaleString()}</span></Space>
    </section>
    {error && <Alert type="error" message={error} className="space-bottom" />}
    {numericNotice && <Alert type="warning" showIcon message="部分条目已使用原文保留"
      description={numericNotice} className="space-bottom" />}
    {record.status === 'failed' && <Alert type="error" showIcon message={record.error}
      description="原简历和已有成功版本不受影响。重试会创建一条新记录并使用一次额度。"
      action={<Button loading={pending} onClick={retry}>重试生成</Button>} className="space-bottom" />}
    {record.status === 'generating' && <Alert type="warning" message="任务可能仍在处理或曾被服务重启中断"
      description="请稍后刷新查看。若长期无结果，可回首页重新生成；本记录不会伪装成成功。" />}
    <div className="workspace-grid resume-comparison">
      <Card title="原始确认文本" className="resume-source-card"><pre className="source-text resume-source-scroll" tabIndex={0}>{record.source_text}</pre></Card>
      <Card title="可编辑的简历" className="resume-editor-card" extra={<span className="muted">版本 {record.revision}</span>}>
        <div className="resume-editor-scroll" role="region" aria-label="简历编辑区域" tabIndex={0}>
          {record.status === 'succeeded' ? <StructuredResumeEditor value={document} onChange={setDocument} disabled={pending} /> : <p className="muted">生成成功后可分栏目编辑简历。</p>}
        </div>
        {record.status === 'succeeded' && <div className="resume-editor-actions"><Space wrap>
          <Button type="primary" loading={pending} disabled={!dirty || !text.trim()} onClick={save}>保存编辑</Button>
          <Button disabled={dirty || pending} href={`/api/generations/${record.id}/export?template=${encodeURIComponent(template)}`}>下载 DOCX</Button>
          {dirty && <span className="muted">请先保存，再导出</span>}
        </Space></div>}
      </Card>
    </div>
    {record.status === 'succeeded' && <ResumeTemplates text={text} structured={document} selected={template} onSelect={setTemplate} />}
    {record.result && <div className="space-top">
      <Alert type="warning" showIcon message="引用可追溯不等于内容绝对正确，请核对每条事实。" className="space-bottom" />
      <Collapse items={[
        { key: 'evidence', label: '查看生成内容与原文依据', children: record.result.sections.flatMap((section, i) =>
          section.items.map((item, j) => <div className="evidence" key={`${i}-${j}`}><b>{section.heading}</b><p>{item.text}</p><blockquote>{item.source_quote}</blockquote></div>)) },
        { key: 'gaps', label: `岗位差距（${record.result.gaps.length}）`, children: <ul>{record.result.gaps.map((item, i) => <li key={i}>{item}</li>)}</ul> },
        { key: 'suggestions', label: '待确认建议', children: <ul>{record.result.suggestions.map((item, i) => <li key={i}>{item}</li>)}</ul> },
        { key: 'job', label: '本次目标岗位', children: <pre className="source-text">{record.job_description}</pre> },
      ]} />
    </div>}
    <p className="space-top"><Link to="/history" onClick={(event) => {
      if (dirty && !window.confirm('编辑尚未保存，确认离开？')) event.preventDefault();
    }}>返回历史记录</Link></p>
  </>;
}
