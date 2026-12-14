import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Card, Checkbox, Collapse, Input, Popconfirm, Space, Steps, Tabs, Tag, Upload } from 'antd';
import { useNavigate } from 'react-router-dom';
import { api, type Config, errorText, type Generation, post } from '../api';
import StructuredResumeEditor from '../components/StructuredResumeEditor';
import { useResumeEditor } from '../useResumeEditor';

export default function Workspace() {
  const editor = useResumeEditor();
  const [operation, setOperation] = useState('');
  const [importConsent, setImportConsent] = useState(false);
  const [generationConsent, setGenerationConsent] = useState(false);
  const [fileNotice, setFileNotice] = useState('');
  const [jobUrl, setJobUrl] = useState('');
  const [jobBusy, setJobBusy] = useState(false);
  const [appendJob, setAppendJob] = useState(false);
  const [jobNotice, setJobNotice] = useState('');
  const { message } = App.useApp();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const config = useQuery({ queryKey: ['config'], queryFn: () => api<Config>('/config') });
  const busy = !!operation || !editor.ready;

  async function run(label: string, action: () => Promise<void>) {
    setOperation(label); editor.setPaused(true); editor.setError('');
    try { await action(); }
    catch (failure) { editor.setError(errorText(failure)); }
    finally { editor.setPaused(false); setOperation(''); }
  }
  async function parse(file: File) {
    await run('正在上传并自动识别…', async () => {
      if (!importConsent) throw new Error('请先同意上传后的自动识别');
      if (file.size > 5 * 1024 * 1024) throw new Error('文件不能超过5MB');
      const body = new FormData(); body.append('file', file);
      const parsed = await api<{ content: string }>('/resumes/parse', { method: 'POST', body });
      await editor.saveNow();
      editor.reset({ title: file.name.replace(/\.[^.]+$/, '').slice(0, 120), content: parsed.content, fileName: file.name });
      await editor.saveNow();
      setGenerationConsent(false);
      setFileNotice(`已上传${file.name}，原文草稿已保存。`);
      await editor.recognize();
      setFileNotice(`上传成功 · 解析完成：${file.name}。内容已填入下方表单，修改会自动保存草稿。`);
      message.success('已自动填入简历表单，请核对后保存为正式版本');
    });
    return false;
  }
  async function saveFormal() {
    await run('正在保存正式版本…', async () => {
      await editor.publish();
      message.success('已保存为正式版本，草稿已移除');
    });
  }
  async function generate() {
    await run('正在生成定制简历…', async () => {
      if (!editor.formalId) throw new Error('请先手动保存为正式版本，再生成定制简历');
      if (!generationConsent) throw new Error('请先确认简历事实并同意模型发送');
      if (editor.draft.job_description.trim().length < 20) throw new Error('请输入至少20字符的岗位要求');
      const result = await post<Generation>('/generations', { resume_id: editor.formalId, job_description: editor.draft.job_description, consent: true });
      cache.invalidateQueries({ queryKey: ['history'] });
      navigate(`/results/${result.id}`);
    });
  }
  function acceptJob(text: string) {
    const content = appendJob && editor.draft.job_description.trim()
      ? `${editor.draft.job_description.trim()}\n\n${text}` : text;
    if (content.length > 15000) throw new Error('合并后的岗位要求超过15000字符，请精简后再提取');
    editor.edit({ job_description: content });
    setGenerationConsent(false);
    setJobNotice('已填入岗位要求，请核对提取结果；可直接修改。');
  }
  async function extractLink() {
    setJobBusy(true); editor.setError('');
    try { acceptJob((await post<{ content: string }>('/jobs/from-link', { url: jobUrl })).content); }
    catch (failure) { editor.setError(errorText(failure)); }
    finally { setJobBusy(false); }
  }
  async function extractScreenshot(file: File) {
    setJobBusy(true); editor.setError('');
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('截图不能超过5MB');
      const body = new FormData(); body.append('file', file);
      acceptJob((await api<{ content: string }>('/jobs/from-screenshot', { method: 'POST', body })).content);
    } catch (failure) { editor.setError(errorText(failure)); }
    finally { setJobBusy(false); }
    return false;
  }
  const status = editor.formalId ? '正式版本已保存' : editor.status === 'saving' ? '正在自动保存草稿…'
    : editor.status === 'error' ? '草稿保存失败，当前输入仍保留' : editor.status === 'saved' ? '草稿已自动保存' : '修改后自动保存草稿';

  return <>
    <h1 className="sr-only">创建简历</h1>
    <Steps size="small" current={operation.includes('生成') ? 2 : editor.formalId ? 1 : 0} className="steps" items={[
      { title: '上传并核对在线简历' }, { title: '保存正式版本与岗位要求' }, { title: '生成定制简历' },
    ]} />
    {editor.error && <Alert type="error" showIcon message={editor.error} className="space-bottom"
      action={editor.status === 'error' ? <Space wrap>
        {editor.ready && <Button onClick={() => editor.saveNow().catch(() => {})}>重试保存草稿</Button>}
        <Button onClick={() => run('正在另存草稿…', editor.forkLocal)}>另存当前输入为新草稿</Button>
      </Space> : undefined} />}
    {!editor.ready && !editor.error && <Alert type="info" message="正在读取简历…" />}
    {!editor.storageAvailable && <Alert type="warning" message="浏览器不允许暂存草稿，关闭页面前请确认自动保存成功。" />}
    {config.isError && <Alert type="error" message="模型配置读取失败" action={<Button onClick={() => config.refetch()}>重试</Button>} />}
    {config.data && !config.data.model_configured && <Alert type="warning" message="模型尚未配置，可以手动填写表单和保存；配置后才能自动识别或生成。" />}
    <div className="workspace-grid">
      <Card title="01 · 在线简历" extra={<Tag color={editor.formalId ? 'green' : editor.status === 'error' ? 'red' : 'orange'}>{status}</Tag>}>
        <p className="muted small">上传一次，自动填入固定表单。公司、项目、学校分别成条目，可修改、增删和排序。正式保存后才用于岗位匹配。</p>
        <Checkbox checked={importConsent} disabled={busy} onChange={(event) => setImportConsent(event.target.checked)}>
          同意上传后自动将隐藏常见联系方式的简历发送至{config.data?.provider_notice || '已配置模型'}，识别并填入表单（一次模型调用）。
        </Checkbox>
        <Upload.Dragger className="space-top" accept=".docx,.pdf" showUploadList={false} beforeUpload={parse}
          disabled={busy || !importConsent || !config.data?.model_configured}>
          <p className="upload-label">{operation || '上传简历并自动填写表单'}</p>
          <p className="muted">DOCX / 文字PDF · 最大5MB · 也可直接填写下方表单</p>
        </Upload.Dragger>
        {fileNotice && <Alert className="space-top" showIcon type="success" message={fileNotice} closable onClose={() => setFileNotice('')} />}
        <label className="structured-paragraph space-top">简历名称<Input aria-label="简历名称" value={editor.draft.title} maxLength={120} disabled={busy} onChange={(event) => editor.edit({ title: event.target.value })} /></label>
        <div className="source-form-scroll">
          <StructuredResumeEditor value={editor.document} disabled={busy} onChange={(document) => { editor.edit({ sourceDocumentJson: JSON.stringify(document) }); setGenerationConsent(false); }} />
        </div>
        <Collapse className="space-top" items={[{ key: 'raw', label: '查看上传原文 / 粘贴原文', children: <>
          <p className="muted small">原文与表单分开保留。修改原文后请重新识别并核对；不会覆盖正式版本。</p>
          <Input.TextArea aria-label="确认简历文本（也可直接粘贴）" value={editor.draft.content} rows={6} maxLength={25000} showCount disabled={busy}
            onChange={(event) => editor.edit({ content: event.target.value, sourceDocumentJson: '' })} />
          <Button className="space-top" disabled={busy || !importConsent || !editor.draft.content.trim() || !config.data?.model_configured}
            onClick={() => run('正在识别原始简历…', () => editor.recognize())}>重新识别并填写表单</Button>
        </> }]} />
        <Space className="space-top" wrap>
          <Button type="primary" onClick={saveFormal} loading={operation.includes('保存正式')} disabled={busy && !operation.includes('保存正式')}>保存为正式版本</Button>
          <Popconfirm title="开始一份新简历？" description="当前修改会先保存为草稿，正式版本和历史记录保留。" onConfirm={() => run('正在保存当前草稿…', async () => { await editor.saveNow(); editor.reset(); setFileNotice(''); setGenerationConsent(false); })}>
            <Button disabled={busy}>新建草稿</Button>
          </Popconfirm>
        </Space>
        <p className="muted small">编辑停止约1秒后自动保存到账号。手动保存成功后，草稿从草稿列表移除；修改正式简历会自动创建编辑草稿。</p>
      </Card>
      <Card title="02 · 目标岗位要求">
        <Tabs items={[
          { key: 'text', label: '文字输入', children: <p className="muted small">直接在下方输入或粘贴岗位职责、任职要求。</p> },
          { key: 'link', label: '链接提取', children: <Space.Compact block>
            <Input aria-label="岗位链接" placeholder="https://… 公开岗位详情页" value={jobUrl} disabled={jobBusy || busy} onChange={(event) => setJobUrl(event.target.value)} />
            <Button onClick={extractLink} loading={jobBusy} disabled={busy || !jobUrl.trim()}>提取链接</Button>
          </Space.Compact> },
          { key: 'image', label: '截图提取', children: <Upload accept=".png,.jpg,.jpeg" showUploadList={false} beforeUpload={extractScreenshot} disabled={jobBusy || busy}>
            <Button loading={jobBusy} disabled={busy}>上传岗位截图</Button><span className="muted small"> PNG / JPG，最大5MB，本地识别文字</span>
          </Upload> },
        ]} />
        <Checkbox className="space-bottom" checked={appendJob} disabled={jobBusy || busy} onChange={(event) => setAppendJob(event.target.checked)}>提取结果追加到已有岗位要求</Checkbox>
        {jobNotice && <Alert type="success" message={jobNotice} closable onClose={() => setJobNotice('')} className="space-bottom" />}
        <label className="structured-paragraph">岗位描述 JD<Input.TextArea aria-label="岗位描述 JD" rows={18} value={editor.draft.job_description} disabled={busy || jobBusy} maxLength={15000} showCount
          onChange={(event) => { editor.edit({ job_description: event.target.value }); setGenerationConsent(false); }} /></label>
        <p className="muted small">链接需能直接读取岗位正文。登录、验证码或仅能在App打开的页面，请使用文字或截图。提取结果请核对后使用。</p>
      </Card>
    </div>
    <Card className="space-top">
      <p className="muted small">模型服务：{config.data?.provider_notice || '正在读取配置…'}。常见邮箱和大陆手机号发送前隐藏。
        {config.data?.daily_limit === null ? '测试环境不限制次数，模型调用仍计费。' : `每日共${config.data?.daily_limit ?? '—'}次识别或生成尝试。`}</p>
      <Checkbox checked={generationConsent} disabled={busy} onChange={(event) => setGenerationConsent(event.target.checked)}>我已确认原文和正式表单，并同意将处理后的简历和JD发送给上述模型服务生成草稿。</Checkbox>
      <Space className="space-top" wrap>
        <Button type="primary" size="large" onClick={generate} loading={operation.includes('生成')} disabled={busy || jobBusy || !editor.formalId || !generationConsent || !config.data?.model_configured}>生成定制简历</Button>
        <span className="muted small">{editor.formalId ? '生成后核对、编辑，再导出。' : '请先点击“保存为正式版本”。'}</span>
      </Space>
    </Card>
  </>;
}
