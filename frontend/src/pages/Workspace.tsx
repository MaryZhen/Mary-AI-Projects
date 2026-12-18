import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Checkbox, Flex, Input, Modal, Popconfirm, Space, Tabs, Tooltip, Upload } from 'antd';
import { useNavigate } from 'react-router-dom';
import {
  api,
  type Config,
  errorText,
  type GenerationStageEvent,
  type GenerationStageName,
  post,
  streamGeneration,
  type TrialSession,
  type User,
} from '../api';
import { useShellSampleLoader } from '../components/AppShell';
import {
  ActivityIcon,
  AlignLeftIcon,
  BriefcaseIcon,
  CheckCircleIcon,
  EditPenIcon,
  FileCheckIcon,
  FilePlusIcon,
  FileTextIcon,
  ImageIcon,
  InfoIcon,
  LinkIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UploadCloudIcon,
} from '../components/Icons';
import ResumeDetailDrawer from '../components/ResumeDetailDrawer';
import { useI18n } from '../i18n';
import { documentText } from '../resumeDocument';
import { useResumeEditor } from '../useResumeEditor';

const DEEPSEEK_PRIVACY_URL = 'https://cdn.deepseek.com/policies/zh-CN/deepseek-privacy-policy.html';
const DEEPSEEK_PRIVACY_URL_EN = 'https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html';

type OperationKind = '' | 'sample' | 'parse' | 'recognize' | 'saveFormal' | 'generate' | 'fork' | 'newDraft';

const PIPELINE_STAGES: { key: GenerationStageName; zh: string; en: string }[] = [
  { key: 'redacting', zh: '敏感联系方式脱敏与原文分块', en: 'Contact redaction & source indexing' },
  { key: 'calling_model', zh: '流式调用大模型生成结构化草稿', en: 'Streaming structured draft from LLM' },
  { key: 'verifying_quotes', zh: '原文片段 source_id 逐条溯源校验', en: 'Verifying source_id quote grounding' },
  { key: 'verifying_numbers', zh: '业绩数字一致性核验与防幻觉回退', en: 'Numeric consistency & anti-hallucination check' },
  { key: 'assembling', zh: '结构化经历归组与安全持久化', en: 'Structured assembly & persistence' },
];

type PipelineState = {
  open: boolean;
  stages: Partial<Record<GenerationStageName, GenerationStageEvent>>;
  chars: number;
  elapsedMs: number;
  requestId: string;
};

const EMPTY_PIPELINE: PipelineState = {
  open: false,
  stages: {},
  chars: 0,
  elapsedMs: 0,
  requestId: '',
};

export default function Workspace() {
  const { lang, pick } = useI18n();
  const editor = useResumeEditor();
  const [sourceTab, setSourceTab] = useState<'current' | 'upload'>('current');
  const [jdTab, setJdTab] = useState<'text' | 'link' | 'image'>('text');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [operationKind, setOperationKind] = useState<OperationKind>('');
  const [operation, setOperation] = useState('');
  const [pipeline, setPipeline] = useState<PipelineState>(EMPTY_PIPELINE);
  const streamAbortRef = useRef<AbortController | null>(null);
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
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<User>('/auth/me') });
  const user = me.data;
  const isGuest = !!user?.is_guest;
  const trialLimit = user?.trial_limit ?? config.data?.trial_limit ?? 2;
  const trialRemaining = user?.trial_remaining ?? trialLimit;
  const quotaExhausted = isGuest && trialRemaining <= 0;
  const busy = !!operationKind || !editor.ready;

  async function run(
    kind: OperationKind,
    label: string,
    action: () => Promise<void>,
    refreshQuota = false,
  ): Promise<boolean> {
    setOperationKind(kind);
    setOperation(label);
    editor.setPaused(true);
    editor.setError('');
    try {
      await action();
      return true;
    } catch (failure) {
      editor.setError(errorText(failure));
      return false;
    } finally {
      editor.setPaused(false);
      setOperationKind('');
      setOperation('');
      if (refreshQuota) void cache.invalidateQueries({ queryKey: ['me'] });
    }
  }

  async function loadSample() {
    await run('sample', pick('正在载入示例数据…', 'Loading sample data…'), async () => {
      const result = await post<TrialSession>(`/auth/trial?reset=true&lang=${lang}`, {});
      cache.setQueryData(['me'], result.user);
      editor.adoptFormal(result.sample_resume, result.sample_job_description);
      setFileNotice('');
      setGenerationConsent(false);
      setSourceTab('current');
      message.success(pick('已恢复示例简历与目标岗位 JD', 'Sample resume & target JD restored'));
    });
  }

  useShellSampleLoader(loadSample);

  async function parse(file: File) {
    await run('parse', pick('正在上传并自动识别…', 'Uploading & parsing resume…'), async () => {
      if (!importConsent) throw new Error(pick('请先同意上传后的自动识别', 'Please consent to AI parsing before uploading'));
      if (file.size > 5 * 1024 * 1024) throw new Error(pick('文件不能超过5MB', 'File must be 5MB or smaller'));
      const body = new FormData();
      body.append('file', file);
      const parsed = await api<{ content: string }>('/resumes/parse', { method: 'POST', body });
      await editor.saveNow();
      editor.reset({
        title: file.name.replace(/\.[^.]+$/, '').slice(0, 120),
        content: parsed.content,
        fileName: file.name,
      });
      await editor.saveNow();
      setGenerationConsent(false);
      setFileNotice(pick(`已上传 ${file.name}，正在识别结构…`, `Uploaded ${file.name}, extracting structure…`));
      await editor.recognize();
      setFileNotice(pick(
        `上传成功 · 解析完成：${file.name}。请核对明细并保存为正式版本。`,
        `Parsed ${file.name}. Review details in the drawer and save as a confirmed version.`,
      ));
      setSourceTab('current');
      setDrawerOpen(true);
      message.success(pick('已自动填入简历表单，请在抽屉中核对后保存为正式版本', 'Form filled automatically. Review in the drawer and save.'));
    }, true);
    return false;
  }

  async function recognizeRawText() {
    const ok = await run('recognize', pick('正在识别原始简历…', 'Extracting structured resume…'), async () => {
      await editor.recognize();
      message.success(pick('已完成原文识别，请核对明细后保存为正式版本', 'Extraction complete. Review details and save as confirmed version.'));
    }, true);
    if (ok) {
      setSourceTab('current');
      setDrawerOpen(true);
    }
  }

  async function saveFormal(closeDrawerOnSuccess = false) {
    const ok = await run('saveFormal', pick('正在保存正式版本…', 'Saving confirmed version…'), async () => {
      await editor.publish();
      message.success(pick('已保存为正式版本，草稿已移除', 'Saved as confirmed version; draft cleared'));
    });
    if (ok && closeDrawerOnSuccess) setDrawerOpen(false);
  }

  async function generate() {
    await run('generate', pick('正在生成定制简历…', 'Generating tailored resume…'), async () => {
      if (!editor.formalId) throw new Error(pick('请先手动保存为正式版本，再生成定制简历', 'Save a confirmed resume version before generating'));
      if (!generationConsent) throw new Error(pick('请先确认简历事实并同意模型发送', 'Please check the privacy & consent box first'));
      if (editor.draft.job_description.trim().length < 20) throw new Error(pick('请输入至少20字符的岗位要求', 'Please enter at least 20 characters for the job description'));
      const controller = new AbortController();
      streamAbortRef.current = controller;
      setPipeline({
        open: true,
        stages: { redacting: { stage: 'redacting', status: 'running' } },
        chars: 0,
        elapsedMs: 0,
        requestId: '',
      });
      try {
        const result = await streamGeneration(
          {
            resume_id: editor.formalId,
            job_description: editor.draft.job_description,
            consent: true,
            output_lang: lang,
          },
          {
            signal: controller.signal,
            onStage: (evt) => {
              setPipeline((prev) => ({
                ...prev,
                requestId: evt.request_id || prev.requestId,
                stages: { ...prev.stages, [evt.stage]: evt },
              }));
            },
            onDelta: (delta) => {
              setPipeline((prev) => ({
                ...prev,
                chars: delta.chars,
                elapsedMs: delta.elapsed_ms,
              }));
            },
          },
        );
        cache.invalidateQueries({ queryKey: ['history'] });
        setPipeline(EMPTY_PIPELINE);
        navigate(`/results/${result.id}`);
      } catch (failure) {
        setPipeline(EMPTY_PIPELINE);
        if (failure instanceof DOMException && failure.name === 'AbortError') {
          cache.invalidateQueries({ queryKey: ['history'] });
          message.info(pick('已取消本次生成', 'Generation aborted'));
          return;
        }
        throw failure;
      } finally {
        streamAbortRef.current = null;
      }
    }, true);
  }

  function acceptJob(text: string) {
    const content = appendJob && editor.draft.job_description.trim()
      ? `${editor.draft.job_description.trim()}\n\n${text}`
      : text;
    if (content.length > 15000) throw new Error(pick('合并后的岗位要求超过15000字符，请精简后再提取', 'Combined job description exceeds 15,000 characters'));
    editor.edit({ job_description: content });
    setGenerationConsent(false);
    setJobNotice(pick('已填入岗位要求，请核对提取结果；可直接修改。', 'Job description extracted. Review or edit directly below.'));
  }

  async function extractLink() {
    setJobBusy(true);
    editor.setError('');
    try {
      acceptJob((await post<{ content: string }>('/jobs/from-link', { url: jobUrl })).content);
    } catch (failure) {
      editor.setError(errorText(failure));
    } finally {
      setJobBusy(false);
    }
  }

  async function extractScreenshot(file: File) {
    setJobBusy(true);
    editor.setError('');
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error(pick('截图不能超过5MB', 'Screenshot must be 5MB or smaller'));
      const body = new FormData();
      body.append('file', file);
      acceptJob((await api<{ content: string }>('/jobs/from-screenshot', { method: 'POST', body })).content);
    } catch (failure) {
      editor.setError(errorText(failure));
    } finally {
      setJobBusy(false);
    }
    return false;
  }

  const doc = editor.document;
  const structuredText = documentText(doc).trim();
  const hasResumeContent = Boolean(structuredText || editor.draft.content.trim());
  const jdLength = editor.draft.job_description.trim().length;
  const trialHydrated = useRef(false);

  useEffect(() => {
    if (!isGuest || !editor.ready || trialHydrated.current) return;
    trialHydrated.current = true;
    if (!editor.draft.resumeId && !editor.draft.draftId && !hasResumeContent && !jdLength) {
      void post<TrialSession>(`/auth/trial?lang=${lang}`, {})
        .then((result) => {
          cache.setQueryData(['me'], result.user);
          editor.adoptFormal(result.sample_resume, result.sample_job_description);
        })
        .catch(() => {});
    }
  }, [isGuest, editor.ready, editor.draft.resumeId, editor.draft.draftId, hasResumeContent, jdLength, cache, editor]);

  const statusText = editor.formalId
    ? pick('已就绪', 'Ready')
    : editor.status === 'saving'
      ? pick('正在保存草稿…', 'Saving draft…')
      : editor.status === 'error'
        ? pick('草稿保存失败', 'Draft save failed')
        : hasResumeContent
          ? pick('草稿待保存正式版', 'Draft · Unconfirmed')
          : pick('待填写或上传', 'Empty');

  const statusDotClass = editor.formalId
    ? 'is-ready'
    : editor.status === 'saving'
      ? 'is-saving'
      : editor.status === 'error'
        ? 'is-error'
        : hasResumeContent
          ? 'is-draft'
          : '';

  const digestLines: string[] = [];
  for (const item of doc.experience.slice(0, 2)) {
    const line = [item.organization, item.title, item.period].filter(Boolean).join(' · ');
    if (line) digestLines.push(`${pick('工作：', 'Work: ')}${line}`);
  }
  for (const item of doc.projects.slice(0, 1)) {
    const line = [item.title || item.organization, item.role, item.period].filter(Boolean).join(' · ');
    if (line) digestLines.push(`${pick('项目：', 'Project: ')}${line}`);
  }
  for (const item of doc.education.slice(0, 1)) {
    const line = [item.organization, item.degree, item.major].filter(Boolean).join(' · ');
    if (line) digestLines.push(`${pick('教育：', 'Edu: ')}${line}`);
  }
  if (!digestLines.length && doc.summary.length) {
    digestLines.push(...doc.summary.slice(0, 2));
  }
  if (!digestLines.length && editor.draft.content.trim()) {
    digestLines.push(...editor.draft.content.trim().split(/\r?\n/).filter(Boolean).slice(0, 3));
  }

  const personMeta = [
    doc.personal.headline,
    doc.personal.work_years,
    doc.personal.highest_education,
    doc.personal.location,
  ].filter(Boolean).join(' · ');

  const modelConfigured = !!config.data?.model_configured;
  const canGenerate = !busy && !jobBusy && !!editor.formalId && jdLength >= 20 && generationConsent && modelConfigured && !quotaExhausted;

  const readinessHint = !modelConfigured
    ? pick('模型尚未配置，暂不可生成', 'AI model is not configured yet')
    : quotaExhausted
      ? pick('体验额度已用完，请点右上角注册账号', 'Trial quota reached — sign up at top right')
      : !editor.formalId
        ? pick('请先在左侧保存简历正式版本', 'Save a confirmed resume version on the left first')
        : jdLength < 20
          ? jdLength === 0
            ? pick('请先在右侧填写岗位描述 JD', 'Enter the target job description on the right')
            : pick(`JD 还差 ${20 - jdLength} 字（至少 20 字）`, `${20 - jdLength} more chars needed (min 20)`)
          : !generationConsent
            ? pick('请先勾选左侧脱敏发送确认', 'Check the privacy consent box on the left')
            : pick('材料已就绪，可立即生成', 'Ready to generate');

  const quotaTooltip = isGuest
    ? pick(
        `体验模式每日限 ${trialLimit} 次识别或生成调用（当前剩余 ${trialRemaining} 次）。`,
        `Trial mode includes ${trialLimit} AI calls per day (${trialRemaining} remaining).`,
      )
    : config.data?.daily_limit === null
      ? pick('本地测试环境不限制调用次数，模型调用仍按实际计费。', 'Unlimited calls in local dev environment (standard API billing still applies).')
      : pick(`正式账号每日限 ${config.data?.daily_limit ?? '—'} 次识别或生成尝试。`, `Registered accounts include ${config.data?.daily_limit ?? '—'} AI calls per day.`);

  const privacyUrl = lang === 'en' ? DEEPSEEK_PRIVACY_URL_EN : DEEPSEEK_PRIVACY_URL;

  const hasTopAlert = Boolean(
    editor.error ||
    !editor.storageAvailable ||
    config.isError ||
    (config.data && !config.data.model_configured),
  );

  return (
    <>
      <main className="workspace-viewport-main">
        <h1 className="sr-only">{pick('创建简历', 'Create Resume')}</h1>

        {hasTopAlert && (
          <div className="workspace-top-alerts">
            {editor.error && (
              <Alert
                type="error"
                showIcon
                message={editor.error}
                action={editor.status === 'error' ? (
                  <Space size={6} wrap>
                    {editor.ready && <Button size="small" onClick={() => editor.saveNow().catch(() => {})}>{pick('重试保存草稿', 'Retry Draft Save')}</Button>}
                    <Button size="small" onClick={() => void run('fork', pick('正在另存草稿…', 'Saving new draft…'), editor.forkLocal)}>{pick('另存为新草稿', 'Save as New Draft')}</Button>
                  </Space>
                ) : undefined}
              />
            )}
            {!editor.storageAvailable && (
              <Alert type="warning" showIcon message={pick('浏览器不允许暂存草稿，关闭页面前请确认自动保存成功。', 'Browser storage is unavailable. Verify auto-save completes before leaving.')} />
            )}
            {config.isError && (
              <Alert type="error" showIcon message={pick('模型配置读取失败', 'Failed to load model settings')} action={<Button size="small" onClick={() => config.refetch()}>{pick('重试', 'Retry')}</Button>} />
            )}
            {config.data && !config.data.model_configured && (
              <Alert type="warning" showIcon message={pick('模型尚未配置，可手动填写表单和保存；配置后才能自动识别或生成。', 'AI model is not configured. Manual editing & saving work; AI parse/generate require configuration.')} />
            )}
          </div>
        )}

        <div className="workspace-bento-grid">
          {/* 左栏：01 · 简历来源 */}
          <section className="workspace-pane" aria-label={pick('简历来源', 'Resume Source')}>
            <div className="pane-header">
              <span className="pane-title icon-label">
                <FileTextIcon size={15} className="icon-indigo" />
                {pick('01 · 简历来源', '01 · Resume Source')}
              </span>
              <span className="pane-status">
                <span className={`pane-dot ${statusDotClass}`} aria-hidden="true" />
                <span className={`pane-status-text ${editor.formalId ? 'is-ready' : hasResumeContent ? 'is-draft' : ''}`}>
                  {statusText}
                </span>
                {editor.formalId && <span className="sr-only">{pick('正式版本已保存', 'Confirmed version saved')}</span>}
                {hasResumeContent && (
                  <span className="pane-status-meta">
                    {pick(
                      `· ${doc.experience.length} 工作 / ${doc.projects.length} 项目 / ${doc.education.length} 教育`,
                      `· ${doc.experience.length} Exp / ${doc.projects.length} Proj / ${doc.education.length} Edu`,
                    )}
                  </span>
                )}
              </span>
            </div>

            <div className="pane-tabs-bar">
              <Tabs
                activeKey={sourceTab}
                onChange={(key) => setSourceTab(key as 'current' | 'upload')}
                items={[
                  { key: 'current', label: <span className="icon-label"><FileCheckIcon size={13} />{pick('当前简历', 'Current Resume')}</span> },
                  { key: 'upload', label: <span className="icon-label"><UploadCloudIcon size={13} />{pick('上传解析', 'Upload & Parse')}</span> },
                ]}
              />
            </div>

            <div className="pane-scroll-body">
              {sourceTab === 'current' ? (
                <div className="resume-summary-card">
                  <div className="summary-title-row">
                    <div className="summary-field-label">
                      <span>{pick('简历名称', 'Resume Title')}</span>
                      <span>
                        {editor.formalId
                          ? pick('已发布正式版本', 'Confirmed version')
                          : editor.status === 'saved'
                            ? pick('草稿已自动保存', 'Draft auto-saved')
                            : pick('编辑自动存草稿', 'Auto-saves draft')}
                      </span>
                    </div>
                    <Input
                      aria-label={pick('简历名称', 'Resume Title')}
                      value={editor.draft.title}
                      maxLength={120}
                      disabled={busy}
                      onChange={(event) => editor.edit({ title: event.target.value })}
                    />
                  </div>

                  <div className="summary-stat-pills" aria-label={pick('简历模块统计', 'Resume module counts')}>
                    <span className="summary-stat-pill">{pick('工作经历', 'Experience')} <b>{doc.experience.length}</b></span>
                    <span className="summary-stat-pill">{pick('项目经历', 'Projects')} <b>{doc.projects.length}</b></span>
                    <span className="summary-stat-pill">{pick('教育背景', 'Education')} <b>{doc.education.length}</b></span>
                    <span className="summary-stat-pill">{pick('专业技能', 'Skills')} <b>{doc.skills.length}</b></span>
                    <span className="summary-stat-pill">{pick('资格证书', 'Certificates')} <b>{doc.certificates.length}</b></span>
                  </div>

                  <div className="summary-preview-box">
                    {hasResumeContent ? (
                      <>
                        <div className="summary-person-line">
                          <strong>{doc.personal.name || pick('未填写姓名', 'Untitled Candidate')}</strong>
                          {personMeta && <span className="summary-person-meta">{personMeta}</span>}
                        </div>
                        {digestLines.length > 0 && (
                          <ul className="summary-digest-list">
                            {digestLines.map((line, index) => <li key={index} title={line}>{line}</li>)}
                          </ul>
                        )}
                      </>
                    ) : (
                      <p className="summary-empty-hint">
                        {pick(
                          '当前暂无简历内容。点击下方「编辑简历明细」可手动分项填写，或切换至顶部「上传解析」导入 PDF / DOCX 自动识别。',
                          'No resume content yet. Click "Edit Resume Details" below to enter manually, or switch to "Upload & Parse" to import a PDF / DOCX file.',
                        )}
                      </p>
                    )}
                  </div>

                  <div className="summary-actions-row">
                    <Space size={8} wrap>
                      <Button className="btn-edit-detail" icon={<EditPenIcon size={13} />} disabled={!editor.ready} onClick={() => setDrawerOpen(true)}>
                        {pick('编辑简历明细', 'Edit Resume Details')}
                      </Button>
                      {!editor.formalId && (
                        <Button
                          type="primary"
                          icon={<CheckCircleIcon size={13} />}
                          onClick={() => void saveFormal(false)}
                          loading={operationKind === 'saveFormal'}
                          disabled={(busy && operationKind !== 'saveFormal') || !structuredText}
                        >
                          {pick('保存为正式版本', 'Save Confirmed Version')}
                        </Button>
                      )}
                    </Space>
                    <Popconfirm
                      title={pick('开始一份新简历？', 'Start a new resume?')}
                      description={pick('当前修改会先保存为草稿，正式版本和历史记录保留。', 'Current edits are saved as a draft; confirmed versions and history remain intact.')}
                      onConfirm={() => void run('newDraft', pick('正在保存当前草稿…', 'Saving current draft…'), async () => {
                        await editor.saveNow();
                        editor.reset();
                        setFileNotice('');
                        setGenerationConsent(false);
                      })}
                    >
                      <Button size="small" type="text" icon={<FilePlusIcon size={13} />} className="header-ghost-btn" disabled={busy}>
                        {pick('新建草稿', 'New Draft')}
                      </Button>
                    </Popconfirm>
                  </div>
                </div>
              ) : (
                <>
                  <div className="compact-upload-dragger">
                    <Upload.Dragger
                      accept=".docx,.pdf"
                      showUploadList={false}
                      beforeUpload={parse}
                      disabled={busy || !importConsent || !modelConfigured || quotaExhausted}
                    >
                      <div className="compact-upload-icon" aria-hidden="true">
                        <UploadCloudIcon size={22} />
                      </div>
                      <p className="compact-upload-title">{operation || pick('上传简历并自动填写表单', 'Upload resume to auto-fill form')}</p>
                      <p className="compact-upload-sub">{pick('DOCX / 文字PDF · 最大 5MB', 'DOCX / Text PDF · Max 5MB')}</p>
                    </Upload.Dragger>
                  </div>

                  <Checkbox
                    className="upload-consent-line"
                    checked={importConsent}
                    disabled={busy}
                    onChange={(event) => setImportConsent(event.target.checked)}
                  >
                    {pick('同意上传后自动脱敏发送至 DeepSeek API 识别填表（消耗 1 次额度）· ', 'Consent to send masked resume text to DeepSeek API for parsing (uses 1 quota) · ')}
                    <button
                      type="button"
                      className="policy-link-btn"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setPrivacyModalOpen(true);
                      }}
                    >
                      {pick('《DeepSeek 隐私政策》', 'DeepSeek Privacy Policy')}
                    </button>
                  </Checkbox>

                  {fileNotice && (
                    <Alert
                      showIcon
                      type="success"
                      message={fileNotice}
                      closable
                      onClose={() => setFileNotice('')}
                    />
                  )}

                  <div className="raw-paste-box">
                    <span className="raw-paste-label">{pick('或粘贴简历纯文本后自动识别结构', 'Or paste plain-text resume to extract fields')}</span>
                    <Input.TextArea
                      aria-label={pick('粘贴简历原文', 'Paste raw resume text')}
                      placeholder={pick(
                        '将简历全文粘贴到此处，勾选上方隐私确认后即可自动拆解为工作、项目与教育条目…',
                        'Paste your resume text here, check consent above, then extract into structured sections…',
                      )}
                      rows={4}
                      maxLength={25000}
                      value={editor.draft.content}
                      disabled={busy}
                      onChange={(event) => editor.edit({ content: event.target.value, sourceDocumentJson: '' })}
                    />
                    <div>
                      <Button
                        size="small"
                        className="btn-ai-glow"
                        icon={<SparklesIcon size={13} />}
                        disabled={busy || !importConsent || editor.draft.content.trim().length < 20 || !modelConfigured || quotaExhausted}
                        onClick={() => void recognizeRawText()}
                      >
                        {pick('识别粘贴文本并填表', 'Parse Pasted Text')}
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* 右栏：02 · 目标岗位要求 */}
          <section className="workspace-pane" aria-label={pick('目标岗位要求', 'Target Job Description')}>
            <div className="pane-header">
              <span className="pane-title icon-label">
                <BriefcaseIcon size={15} className="icon-cyan" />
                {pick('02 · 目标岗位要求', '02 · Target Job Description')}
              </span>
              <span className="pane-status">
                <span className={`pane-dot ${jdLength >= 20 ? 'is-ready' : jdLength > 0 ? 'is-draft' : ''}`} aria-hidden="true" />
                <span className={jdLength >= 20 ? 'pane-status-text is-ready' : jdLength > 0 ? 'pane-status-text is-draft' : ''}>
                  {jdLength > 0 ? pick(`JD 已填写 ${jdLength} 字`, `${jdLength} chars entered`) : pick('待填写', 'Required')}
                </span>
              </span>
            </div>

            <div className="pane-tabs-bar">
              <Tabs
                activeKey={jdTab}
                onChange={(key) => setJdTab(key as 'text' | 'link' | 'image')}
                items={[
                  { key: 'text', label: <span className="icon-label"><AlignLeftIcon size={13} />{pick('文字输入', 'Text Input')}</span> },
                  { key: 'link', label: <span className="icon-label"><LinkIcon size={13} />{pick('链接提取', 'From Link')}</span> },
                  { key: 'image', label: <span className="icon-label"><ImageIcon size={13} />{pick('截图提取', 'From Screenshot')}</span> },
                ]}
              />
            </div>

            <div className="pane-flex-body">
              {jdTab === 'link' && (
                <Flex align="center" wrap="wrap" gap={10} className="jd-compact-toolbar">
                  <Space.Compact style={{ flex: '1 1 230px', minWidth: 190 }}>
                    <Input
                      size="small"
                      aria-label={pick('岗位链接', 'Job Posting URL')}
                      placeholder={pick('https://… 公开可访问的岗位详情链接', 'https://… public job posting URL')}
                      value={jobUrl}
                      disabled={jobBusy || busy}
                      onChange={(event) => setJobUrl(event.target.value)}
                    />
                    <Button size="small" icon={<LinkIcon size={13} />} onClick={extractLink} loading={jobBusy} disabled={busy || !jobUrl.trim()}>
                      {pick('提取链接', 'Fetch URL')}
                    </Button>
                  </Space.Compact>
                  <Checkbox
                    checked={appendJob}
                    disabled={jobBusy || busy}
                    onChange={(event) => setAppendJob(event.target.checked)}
                  >
                    {pick('提取结果追加到已有岗位要求', 'Append to existing JD')}
                  </Checkbox>
                </Flex>
              )}

              {jdTab === 'image' && (
                <Flex align="center" wrap="wrap" gap={10} className="jd-compact-toolbar">
                  <Upload
                    accept=".png,.jpg,.jpeg"
                    showUploadList={false}
                    beforeUpload={extractScreenshot}
                    disabled={jobBusy || busy}
                  >
                    <Button size="small" icon={<ImageIcon size={13} />} loading={jobBusy} disabled={busy}>{pick('上传岗位截图', 'Upload Screenshot')}</Button>
                  </Upload>
                  <span className="toolbar-hint">PNG/JPG ≤ 5MB</span>
                  <Checkbox
                    checked={appendJob}
                    disabled={jobBusy || busy}
                    onChange={(event) => setAppendJob(event.target.checked)}
                  >
                    {pick('提取结果追加到已有岗位要求', 'Append to existing JD')}
                  </Checkbox>
                </Flex>
              )}

              {jobNotice && (
                <Alert
                  style={{ flexShrink: 0, padding: '6px 12px' }}
                  type="success"
                  message={jobNotice}
                  closable
                  onClose={() => setJobNotice('')}
                />
              )}

              <div className="jd-textarea-container">
                <Input.TextArea
                  aria-label={pick('岗位描述 JD', 'Job Description (JD)')}
                  className="jd-fill-textarea"
                  placeholder={pick(
                    '直接输入或粘贴目标岗位的岗位职责、任职要求（至少 20 字）；登录墙或 App 岗位页可切换至上方「截图提取」使用本地 OCR 填入…',
                    'Paste responsibilities and requirements for the target role (min 20 chars). For login-gated pages or mobile apps, use "From Screenshot" OCR above…',
                  )}
                  value={editor.draft.job_description}
                  disabled={busy || jobBusy}
                  maxLength={15000}
                  onChange={(event) => {
                    editor.edit({ job_description: event.target.value });
                    setGenerationConsent(false);
                  }}
                />
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="workspace-action-bar">
        <div className="action-bar-privacy">
          <Checkbox
            checked={generationConsent}
            disabled={busy}
            onChange={(event) => setGenerationConsent(event.target.checked)}
          >
            {pick('同意脱敏后发送至 DeepSeek API', 'Consent to send masked data to DeepSeek API')}
          </Checkbox>
          <button
            type="button"
            className="policy-link-btn"
            onClick={() => setPrivacyModalOpen(true)}
          >
            {pick('隐私政策', 'Privacy Policy')}
          </button>
          <Tooltip
            placement="topLeft"
            title={pick(
              `发送前自动隐藏常见邮箱和大陆手机号；点击查看完整数据脱敏与隐私说明。（${quotaSummaryForTooltip(quotaTooltip)}）`,
              `Emails and mobile numbers are masked before sending. Click for full privacy & masking details. (${quotaSummaryForTooltip(quotaTooltip)})`,
            )}
          >
            <button
              type="button"
              className="policy-tooltip-btn"
              aria-label={pick('脱敏与额度说明', 'Privacy & quota details')}
              onClick={() => setPrivacyModalOpen(true)}
            >
              <InfoIcon size={14} />
            </button>
          </Tooltip>
        </div>

        <div className="action-bar-submit">
          <span className={`action-bar-hint${canGenerate ? ' is-ready' : ''}`}>
            {readinessHint}
          </span>
          <Button
            className="btn-generate-cta"
            type="primary"
            size="large"
            icon={<SparklesIcon size={15} />}
            onClick={() => void generate()}
            loading={operationKind === 'generate'}
            disabled={!canGenerate}
          >
            {pick('生成定制简历', 'Generate Tailored Resume')}
          </Button>
        </div>
      </footer>

      <ResumeDetailDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editor.draft.title}
        onTitleChange={(value) => editor.edit({ title: value })}
        document={doc}
        onDocumentChange={(document) => {
          editor.edit({ sourceDocumentJson: JSON.stringify(document) });
          setGenerationConsent(false);
        }}
        rawContent={editor.draft.content}
        onRawContentChange={(content) => editor.edit({ content, sourceDocumentJson: '' })}
        canRecognizeRaw={importConsent && editor.draft.content.trim().length >= 20 && modelConfigured && !quotaExhausted}
        onRecognizeRaw={() => void recognizeRawText()}
        isFormalSaved={!!editor.formalId}
        statusText={statusText}
        savingFormal={operationKind === 'saveFormal'}
        disabled={busy}
        onSaveFormal={() => void saveFormal(true)}
      />

      <Modal
        rootClassName="source-text-modal stream-pipeline-modal"
        open={pipeline.open}
        closable={false}
        maskClosable={false}
        width={520}
        title={
          <Flex align="center" justify="space-between" gap={8}>
            <span className="icon-label">
              <ActivityIcon size={15} className="icon-indigo" />
              {pick('AI 流式生成与护栏核验中', 'AI Streaming & Guardrail Pipeline')}
            </span>
            {pipeline.requestId && (
              <span className="collapse-count-badge">REQ {pipeline.requestId.slice(0, 8)}</span>
            )}
          </Flex>
        }
        footer={
          <Flex align="center" justify="space-between" gap={12}>
            <span className="muted small">
              {pipeline.chars > 0
                ? pick(`已接收流式输出 ${pipeline.chars} 字符 · ${(pipeline.elapsedMs / 1000).toFixed(1)}s`, `Streamed ${pipeline.chars} chars · ${(pipeline.elapsedMs / 1000).toFixed(1)}s`)
                : pick('SSE 实时通道已建立，正在推进阶段流水线…', 'SSE channel open — advancing verification stages…')}
            </span>
            <Button
              size="small"
              danger
              onClick={() => streamAbortRef.current?.abort()}
            >
              {pick('取消生成', 'Abort')}
            </Button>
          </Flex>
        }
      >
        <ol className="stream-stage-list">
          {PIPELINE_STAGES.map((item, idx) => {
            const state = pipeline.stages[item.key];
            const status = state?.status ?? 'pending';
            const meta = item.key === 'redacting' && state?.source_blocks
              ? pick(`${state.source_blocks} 个原文片段`, `${state.source_blocks} blocks`)
              : item.key === 'calling_model' && status === 'running' && pipeline.chars > 0
                ? pick(`${pipeline.chars} 字符`, `${pipeline.chars} chars`)
                : item.key === 'calling_model' && state?.duration_ms !== undefined
                  ? `${(state.duration_ms / 1000).toFixed(2)}s`
                  : item.key === 'verifying_quotes' && state?.total_items
                    ? `${state.verified_quotes}/${state.total_items}`
                    : item.key === 'verifying_numbers' && state?.numeric_restored !== undefined
                      ? state.numeric_restored === 0
                        ? pick('0 编造', '0 fabricated')
                        : pick(`回退 ${state.numeric_restored} 条`, `${state.numeric_restored} restored`)
                      : state?.duration_ms !== undefined
                        ? `${state.duration_ms}ms`
                        : '';
            return (
              <li key={item.key} className={`stream-stage-row is-${status}`}>
                <span className="stream-stage-badge" aria-hidden="true">
                  {status === 'done' ? <CheckCircleIcon size={14} /> : idx + 1}
                </span>
                <span className="stream-stage-label">{pick(item.zh, item.en)}</span>
                {meta && <span className="stream-stage-meta">{meta}</span>}
              </li>
            );
          })}
        </ol>
        <p className="stream-pipeline-note">
          <ShieldCheckIcon size={13} className="icon-emerald" />
          <span>{pick('每条改写均强制绑定原文片段编号并核验数字一致性，绝不伪造经历。', 'Every rewrite is bound to a source block ID and verified for numeric consistency.')}</span>
        </p>
      </Modal>

      <Modal
        rootClassName="source-text-modal privacy-policy-modal"
        open={privacyModalOpen}
        onCancel={() => setPrivacyModalOpen(false)}
        width={580}
        title={
          <span className="icon-label">
            <InfoIcon size={15} className="icon-indigo" />
            {pick('数据脱敏与隐私政策', 'Data Masking & Privacy Policy')}
          </span>
        }
        footer={
          <Flex align="center" justify="space-between" gap={12} wrap="wrap">
            <a
              className="policy-link"
              href={privacyUrl}
              target="_blank"
              rel="noreferrer"
            >
              {pick('查看 DeepSeek 官方隐私政策原文 ↗', 'View DeepSeek Official Privacy Policy ↗')}
            </a>
            <Space size={8}>
              <Button size="small" onClick={() => setPrivacyModalOpen(false)}>{pick('我已了解', 'Got It')}</Button>
              {!generationConsent && (
                <Button
                  size="small"
                  type="primary"
                  onClick={() => {
                    setGenerationConsent(true);
                    setPrivacyModalOpen(false);
                  }}
                >
                  {pick('了解并勾选同意', 'Agree & Check Consent')}
                </Button>
              )}
            </Space>
          </Flex>
        }
      >
        <div className="privacy-modal-body">
          <section className="privacy-section">
            <h4>{pick('1. 发送前本地脱敏与文件处理', '1. Pre-Send Masking & File Handling')}</h4>
            <ul>
              <li>{pick('发送给外部模型前，服务端会自动隐藏常见邮箱地址与中国大陆手机号，尽量减少个人联系信息外发。', 'Common email addresses and mobile numbers are automatically masked server-side before calling external AI models.')}</li>
              <li>{pick('上传的 PDF / DOCX 简历文件与岗位截图仅在临时内存/缓存中解析并立即释放，不长期保存原始文件。', 'Uploaded PDF / DOCX resumes and JD screenshots are parsed in temporary memory and immediately discarded — raw files are never retained.')}</li>
              <li>{pick('身份证号、银行卡号、家庭住址等与求职无关的敏感资料，请勿写入或先手动删除。', 'Do not include government IDs, bank numbers, home addresses, or other unrelated sensitive personal data.')}</li>
            </ul>
          </section>
          <section className="privacy-section">
            <h4>{pick('2. 模型调用范围与第三方政策', '2. AI Scope & Third-Party Policy')}</h4>
            <ul>
              <li>{pick(`当前模型服务说明：${config.data?.provider_notice || '已配置兼容模型服务'}。`, `Active provider notice: ${config.data?.provider_notice || 'Compatible AI model service configured'}.`)}</li>
              <li>{pick('「上传解析」仅发送脱敏后的简历原文用于结构拆解；「生成定制简历」仅发送脱敏后的简历内容与目标岗位 JD。', '"Upload & Parse" sends masked resume text only for structuring; "Generate Tailored Resume" sends masked resume fields plus the target JD.')}</li>
              <li>{pick(`${quotaTooltip} AI 生成草稿可能存在语义偏差，所有事实与数字请务必由本人核对确认后再使用。`, `${quotaTooltip} AI drafts may contain inaccuracies — always verify every fact and metric before using.`)}</li>
            </ul>
          </section>
        </div>
      </Modal>
    </>
  );
}

function quotaSummaryForTooltip(text: string): string {
  return text;
}
