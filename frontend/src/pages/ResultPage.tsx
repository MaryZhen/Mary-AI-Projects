import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Modal, Result, Segmented, Spin, Tooltip } from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import { api, errorText, type Generation, post } from '../api';
import { useShellResultHeader } from '../components/AppShell';
import {
  ActivityIcon,
  AlertTriangleIcon,
  BriefcaseIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  EditPenIcon,
  FileDiffIcon,
  FileTextIcon,
  LightbulbIcon,
  RedoIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TargetIcon,
  UndoIcon,
} from '../components/Icons';
import ResumeTemplates from '../components/ResumeTemplates';
import StructuredResumeEditor from '../components/StructuredResumeEditor';
import { SECTION_HEADING_EN, useI18n } from '../i18n';
import { documentText, emptyDocument } from '../resumeDocument';
import { useUndoRedo } from '../useUndoRedo';
import { computeAtsMatch } from '../utils/atsMatcher';
import { computeWordDiff, restoreSnippetInDocument } from '../utils/textDiff';

export default function ResultPage() {
  const { pick } = useI18n();
  const { id } = useParams();
  const query = useQuery({ queryKey: ['generation', id], queryFn: () => api<Generation>(`/generations/${id}`) });
  if (query.isPending) return <main className="result-workbench-main"><div className="center"><Spin /></div></main>;
  if (query.isError) {
    return (
      <main className="result-workbench-main">
        <div className="center">
          <Result
            status="warning"
            title={errorText(query.error)}
            extra={<Button onClick={() => query.refetch()}>{pick('重新加载', 'Reload')}</Button>}
          />
        </div>
      </main>
    );
  }
  return <Editor key={query.data.id} initial={query.data} />;
}

function Editor({ initial }: { initial: Generation }) {
  const { lang, pick } = useI18n();
  const [record, setRecord] = useState(initial);
  const history = useUndoRedo(initial.edited_resume ?? emptyDocument(), { maxHistory: 50, coalesceMs: 500 });
  const document = history.value;
  const setDocument = useCallback(
    (next: typeof document) => history.set(next, { coalesce: true }),
    [history.set],
  );
  const text = documentText(document);
  const [leftView, setLeftView] = useState<'edit' | 'source' | 'analysis'>(initial.status === 'succeeded' ? 'edit' : 'source');
  const [jdExpanded, setJdExpanded] = useState(!initial.result);
  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [template, setTemplate] = useState('professional');
  const cache = useQueryClient();
  const navigate = useNavigate();
  const { message } = App.useApp();

  const dirty = JSON.stringify(document) !== JSON.stringify(record.edited_resume ?? emptyDocument());
  const numericNotice = record.result?.suggestions.find((item) => item.startsWith('数字核验：'));
  const gaps = record.result?.gaps ?? [];
  const suggestions = record.result?.suggestions ?? [];
  const jdLength = record.job_description.trim().length;
  const ats = useMemo(
    () => computeAtsMatch(record.job_description, text, record.source_text),
    [record.job_description, record.source_text, text],
  );

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = useCallback(async () => {
    setPending(true);
    setError('');
    try {
      const updated = await api<Generation>(`/generations/${record.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ edited_resume: document, revision: record.revision }),
      });
      setRecord(updated);
      cache.setQueryData(['generation', record.id], updated);
      history.reset(updated.edited_resume ?? emptyDocument());
      message.success(pick('编辑已保存', 'Edits saved'));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }, [cache, document, history.reset, message, pick, record.id, record.revision]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod || pending || record.status !== 'succeeded') return;
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        if (dirty && text.trim()) void save();
      } else if (key === 'z' && !event.shiftKey && history.canUndo) {
        event.preventDefault();
        history.undo();
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        if (history.canRedo) {
          event.preventDefault();
          history.redo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dirty, history, pending, record.status, save, text]);

  function handleRestoreItem(rewrittenText: string, sourceQuote: string) {
    const { next, restored } = restoreSnippetInDocument(document, rewrittenText, sourceQuote);
    if (restored) {
      history.set(next, { coalesce: false });
      message.success(pick('已将该条恢复为原文（可 Ctrl+Z 撤销）', 'Restored item to source text (Ctrl+Z to undo)'));
    } else {
      message.info(pick('当前编辑稿中该条已是原文或已被手动修改', 'This snippet is already restored or manually edited'));
    }
  }

  const handleBack = useCallback(() => {
    if (dirty && !window.confirm(pick('编辑尚未保存，确认返回？', 'Unsaved edits will be lost. Go back?'))) return;
    navigate('/');
  }, [dirty, navigate, pick]);

  const headerMeta = useMemo(() => ({
    status: record.status,
    revision: record.revision,
    createdAt: record.created_at,
    dirty,
    saving: pending,
    canSave: !!text.trim(),
    onSave: () => { void save(); },
    onBack: handleBack,
  }), [dirty, handleBack, pending, record.created_at, record.revision, record.status, save, text]);

  useShellResultHeader(headerMeta);

  async function retry() {
    setPending(true);
    setError('');
    try {
      const result = await post<Generation>('/generations', {
        resume_id: record.resume_id,
        job_description: record.job_description,
        consent: true,
        output_lang: lang,
      });
      cache.invalidateQueries({ queryKey: ['history'] });
      navigate(`/results/${result.id}`);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
      void cache.invalidateQueries({ queryKey: ['me'] });
    }
  }

  async function copyText(content: string, label: string) {
    try {
      await navigator.clipboard.writeText(content);
      message.success(pick(`已复制${label}`, `Copied ${label}`));
    } catch {
      message.warning(pick('当前浏览器不支持自动复制，请手动选择复制', 'Clipboard access unavailable — please copy manually'));
    }
  }

  const totalChanges = record.result
    ? record.result.sections.reduce((acc, section) => acc + section.items.length, 0)
    : 0;
  const rewrittenCount = record.result
    ? record.result.sections.reduce(
      (acc, section) => acc + section.items.filter((item) => item.text.trim() !== item.source_quote.trim()).length,
      0,
    )
    : 0;

  const metrics = record.metrics ?? null;
  const quoteGroundRate = metrics && metrics.total_items > 0
    ? Math.round((metrics.verified_quotes / metrics.total_items) * 100)
    : record.result && totalChanges > 0
      ? 100
      : null;

  const exportHref = `/api/generations/${record.id}/export?template=${encodeURIComponent(template)}${lang === 'en' ? '&lang=en' : ''}`;

  return (
    <main className="result-workbench-main">
      <h1 className="sr-only">{pick('定制结果', 'Tailored Result')}</h1>

      <div className="result-split-grid">
        {/* 左栏：全高编辑器 / 对比原文 / 匹配分析 */}
        <section className="result-left-pane" aria-label={pick('简历编辑与匹配分析', 'Resume editor & match analysis')}>
          <div className="result-pane-header">
            <Segmented
              size="small"
              className="result-view-segmented"
              value={leftView}
              onChange={(value) => setLeftView(value as 'edit' | 'source' | 'analysis')}
              options={[
                { value: 'edit', label: <span className="icon-label"><EditPenIcon size={13} />{pick('编辑简历', 'Edit Resume')}</span> },
                { value: 'source', label: <span className="icon-label"><FileDiffIcon size={13} />{pick('对比原文', 'Compare Source')}</span> },
                { value: 'analysis', label: <span className="icon-label"><TargetIcon size={13} />{pick('匹配分析', 'Match Analysis')}</span> },
              ]}
            />
            <div className="result-pane-header-right">
              {record.status === 'succeeded' && (
                <div className="history-btn-group" role="group" aria-label={pick('撤销与重做', 'Undo and redo')}>
                  <Tooltip title={pick('撤销 (Ctrl+Z)', 'Undo (Ctrl+Z)')}>
                    <Button
                      size="small"
                      type="text"
                      className="item-icon-btn"
                      aria-label={pick('撤销', 'Undo')}
                      disabled={!history.canUndo || pending}
                      onClick={history.undo}
                      icon={<UndoIcon size={13} />}
                    />
                  </Tooltip>
                  <Tooltip title={pick('重做 (Ctrl+Shift+Z)', 'Redo (Ctrl+Shift+Z)')}>
                    <Button
                      size="small"
                      type="text"
                      className="item-icon-btn"
                      aria-label={pick('重做', 'Redo')}
                      disabled={!history.canRedo || pending}
                      onClick={history.redo}
                      icon={<RedoIcon size={13} />}
                    />
                  </Tooltip>
                </div>
              )}
              {ats.total > 0 && (
                <Tooltip title={pick(`实时 ATS 关键词覆盖 ${ats.matched.length}/${ats.total}（点击查看详情）`, `Live ATS keyword match ${ats.matched.length}/${ats.total} (click for details)`)}>
                  <button
                    type="button"
                    className={`ats-live-pill${ats.score >= 70 ? ' is-high' : ats.score >= 45 ? ' is-mid' : ' is-low'}`}
                    onClick={() => setLeftView('analysis')}
                  >
                    ATS {ats.score}%
                  </button>
                </Tooltip>
              )}
              <span className="pane-status">
                <span className={`pane-dot ${dirty ? 'is-draft' : 'is-ready'}`} aria-hidden="true" />
                <span className={dirty ? 'pane-status-text is-draft' : 'pane-status-meta'}>
                  {pick(`版本 ${record.revision}`, `v${record.revision}`)}{dirty ? pick(' · 未保存', ' · Unsaved') : ''}
                </span>
              </span>
            </div>
          </div>

          <div className="result-left-scroll" role="region" aria-label={pick('简历编辑区域', 'Resume editor region')} tabIndex={0}>
            {error && <Alert type="error" showIcon message={error} className="result-inline-alert" />}
            {numericNotice && (
              <Alert
                type="warning"
                showIcon
                message={pick('部分条目已使用原文保留', 'Some items kept verbatim from source')}
                description={numericNotice}
                className="result-inline-alert"
              />
            )}
            {record.status === 'failed' && (
              <Alert
                type="error"
                showIcon
                message={record.error}
                description={pick(
                  '原简历和已有成功版本不受影响。重试会创建一条新记录并使用一次额度。',
                  'Your original resume and previous versions are unaffected. Retrying creates a new record and uses 1 quota.',
                )}
                action={<Button size="small" className="btn-ai-glow" loading={pending} onClick={() => void retry()}>{pick('重试生成', 'Retry')}</Button>}
                className="result-inline-alert"
              />
            )}
            {record.status === 'generating' && (
              <Alert
                type="warning"
                showIcon
                message={pick('任务可能仍在处理或曾被服务重启中断', 'Task may still be running or interrupted by a restart')}
                description={pick(
                  '请稍后刷新查看。若长期无结果，可返回首页重新生成；本记录不会伪装成成功。',
                  'Refresh shortly to check. If it stalls, return home and regenerate; this record will never fake success.',
                )}
                className="result-inline-alert"
              />
            )}

            {leftView === 'edit' ? (
              record.status === 'succeeded' ? (
                <StructuredResumeEditor
                  compact
                  value={document}
                  onChange={setDocument}
                  disabled={pending}
                />
              ) : (
                <p className="muted small">{pick('生成成功后可在此分栏目精修简历内容。', 'Once generated, refine each resume section here.')}</p>
              )
            ) : leftView === 'source' ? (
              /* Future upgrade slot: inline word-level diff highlighter inside each rewrite card. */
              <div className="result-source-panel">
                <div className="diff-summary-bar">
                  <div className="diff-summary-info">
                    <div className="diff-summary-title icon-label">
                      <SparklesIcon size={14} className="icon-indigo" />
                      <span>{pick('AI 优化与原文对照', 'AI Rewrites vs Source')}</span>
                      {record.result && (
                        <span className="collapse-count-badge">
                          {pick(`优化 ${rewrittenCount} 处 · 共 ${totalChanges} 条`, `${rewrittenCount} rewritten · ${totalChanges} total`)}
                        </span>
                      )}
                    </div>
                    <p className="diff-summary-note">
                      {pick(
                        '逐条核对每处改写与原文依据；引用可追溯不等于语义绝对正确。',
                        'Review each rewrite alongside its source quote; traceability does not guarantee accuracy.',
                      )}
                    </p>
                  </div>
                  <Button
                    size="small"
                    icon={<FileTextIcon size={13} />}
                    className="btn-view-raw-source"
                    onClick={() => setSourceModalOpen(true)}
                  >
                    {pick('查看原始全文', 'View Full Source')}
                  </Button>
                </div>

                {record.result ? (
                  <div className="diff-section-list">
                    {record.result.sections.map((section, sectionIndex) => (
                      <section className="diff-section-group" key={`${section.heading}-${sectionIndex}`}>
                        <div className="diff-section-head">
                          <span>{lang === 'en' ? (SECTION_HEADING_EN[section.heading] ?? section.heading) : section.heading}</span>
                          <span className="collapse-count-badge">{pick(`${section.items.length} 条`, `${section.items.length}`)}</span>
                        </div>
                        <div className="diff-card-stack">
                          {section.items.map((item, itemIndex) => {
                            const unchanged = item.text.trim() === item.source_quote.trim();
                            const segments = unchanged ? [] : computeWordDiff(item.source_quote, item.text);
                            const canRestore = !unchanged && record.status === 'succeeded' && text.includes(item.text.trim());
                            return (
                              <article className="diff-compare-card" key={`${sectionIndex}-${itemIndex}`}>
                                {unchanged ? (
                                  <div className="diff-row is-verbatim">
                                    <span className="diff-pill is-verbatim">{pick('原文保留', 'Verbatim')}</span>
                                    <p className="diff-row-text">{item.text}</p>
                                  </div>
                                ) : (
                                  <>
                                    <div className="diff-row is-after">
                                      <span className="diff-pill is-after">{pick('优化后', 'Rewritten')}</span>
                                      <p className="diff-row-text">{item.text}</p>
                                      {canRestore && (
                                        <Tooltip title={pick('将该条一键恢复为原文', 'Restore this item to source text')}>
                                          <Button
                                            size="small"
                                            type="text"
                                            className="diff-restore-btn"
                                            icon={<RotateCcwIcon size={12} />}
                                            onClick={() => handleRestoreItem(item.text, item.source_quote)}
                                          >
                                            {pick('还原原文', 'Restore')}
                                          </Button>
                                        </Tooltip>
                                      )}
                                    </div>
                                    <div className="diff-row is-inline-diff" aria-label={pick('词级差异高亮', 'Inline word diff')}>
                                      <span className="diff-pill is-diff">{pick('词级差异', 'Diff')}</span>
                                      <p className="diff-inline-tokens">
                                        {segments.map((seg, segIdx) =>
                                          seg.type === 'delete' ? (
                                            <del key={segIdx} className="diff-tok-del">{seg.text}</del>
                                          ) : seg.type === 'insert' ? (
                                            <ins key={segIdx} className="diff-tok-ins">{seg.text}</ins>
                                          ) : (
                                            <span key={segIdx}>{seg.text}</span>
                                          ),
                                        )}
                                      </p>
                                    </div>
                                    <div className="diff-row is-before">
                                      <span className="diff-pill is-before">{pick('原文依据', 'Source')}</span>
                                      <blockquote className="diff-row-quote">{item.source_quote}</blockquote>
                                    </div>
                                  </>
                                )}
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                  </div>
                ) : (
                  <p className="muted small">
                    {pick(
                      '生成成功后将在此逐条展示 AI 改写与原文依据；您可点击右上角「查看原始全文」核对本次提交的原始文本。',
                      'Item-by-item AI rewrites and source quotes will appear here once generated. Click "View Full Source" above to inspect the submitted resume text.',
                    )}
                  </p>
                )}
              </div>
            ) : (
              <div className="analysis-panel" aria-label={pick('岗位匹配分析', 'Job match analysis')}>
                {ats.total > 0 && (
                  <section className="analysis-section-card ats-card" aria-label={pick('实时 ATS 关键词匹配度', 'Live ATS Keyword Match')}>
                    <div className="analysis-section-head">
                      <div className="analysis-section-title">
                        <TargetIcon size={14} className="icon-indigo" />
                        <span>{pick('实时 ATS 关键词匹配度', 'Live ATS Keyword Match')}</span>
                        <span className="collapse-count-badge">
                          {ats.matched.length}/{ats.total} {pick('命中', 'matched')}
                        </span>
                      </div>
                      <div className="ats-score-wrap">
                        <strong className={`ats-score-num${ats.score >= 70 ? ' is-high' : ats.score >= 45 ? ' is-mid' : ' is-low'}`}>
                          {ats.score}%
                        </strong>
                        {ats.delta !== null && ats.delta !== 0 && (
                          <span className={`ats-delta-badge${ats.delta > 0 ? ' is-up' : ' is-down'}`}>
                            {ats.delta > 0 ? `+${ats.delta}%` : `${ats.delta}%`}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="ats-progress-track" role="progressbar" aria-valuenow={ats.score} aria-valuemin={0} aria-valuemax={100}>
                      <div
                        className={`ats-progress-fill${ats.score >= 70 ? ' is-high' : ats.score >= 45 ? ' is-mid' : ' is-low'}`}
                        style={{ width: `${ats.score}%` }}
                      />
                    </div>
                    <div className="ats-chips-group">
                      {ats.matched.map((kw) => (
                        <span key={`m-${kw}`} className="ats-chip is-matched">✓ {kw}</span>
                      ))}
                      {ats.missing.map((kw) => (
                        <span key={`x-${kw}`} className="ats-chip is-missing">{kw}</span>
                      ))}
                    </div>
                    <p className="ats-footnote">
                      {pick(
                        '纯前端实时计算（不消耗模型额度）：左侧改字即实时更新分数。缺失词请仅在具备真实经验时补充。',
                        'Real-time client-side scoring (0 AI tokens): updates live as you edit. Only add missing keywords you genuinely have experience with.',
                      )}
                    </p>
                  </section>
                )}

                {record.result && (
                  <div className="analysis-kpi-grid">
                    <div className="analysis-kpi-card is-gap">
                      <span className="analysis-kpi-label icon-label">
                        <AlertTriangleIcon size={13} className="icon-amber" />
                        {pick('岗位差距', 'Role Gaps')}
                      </span>
                      <div className="analysis-kpi-value">
                        <strong>{gaps.length}</strong>
                        <span>{pick('项待补齐', 'to address')}</span>
                      </div>
                      <p className="analysis-kpi-desc">{pick('原简历暂无直接证据，未编造写入', 'No direct evidence in source; never fabricated')}</p>
                    </div>
                    <div className="analysis-kpi-card is-suggestion">
                      <span className="analysis-kpi-label icon-label">
                        <LightbulbIcon size={13} className="icon-indigo" />
                        {pick('待确认建议', 'Suggestions')}
                      </span>
                      <div className="analysis-kpi-value">
                        <strong>{suggestions.length}</strong>
                        <span>{pick('条可优化', 'to verify')}</span>
                      </div>
                      <p className="analysis-kpi-desc">{pick('建议结合真实项目经历补充核对', 'Verify and supplement with real project metrics')}</p>
                    </div>
                  </div>
                )}

                {record.result ? (
                  <>
                    <section className="analysis-section-card" aria-label={pick('岗位差距', 'Role Gaps')}>
                      <div className="analysis-section-head">
                        <div className="analysis-section-title">
                          <AlertTriangleIcon size={14} className="icon-amber" />
                          <span>{pick('岗位差距', 'Role Gaps')}</span>
                          <span className="collapse-count-badge">{pick(`${gaps.length} 项`, `${gaps.length}`)}</span>
                        </div>
                        <span className="analysis-section-hint">{pick('严格基于原文事实', 'Strictly source-grounded')}</span>
                      </div>
                      {gaps.length > 0 ? (
                        <ol className="analysis-item-list">
                          {gaps.map((item, index) => (
                            <li key={index} className="analysis-item is-gap">
                              <span className="analysis-item-index">{String(index + 1).padStart(2, '0')}</span>
                              <span className="analysis-item-text">{item}</span>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="analysis-empty-text">{pick('原简历已较好覆盖目标岗位核心要求，暂无明显硬性缺口。', 'Your resume covers the core requirements well with no major gaps.')}</p>
                      )}
                    </section>

                    <section className="analysis-section-card" aria-label={pick('待确认建议', 'Suggestions')}>
                      <div className="analysis-section-head">
                        <div className="analysis-section-title">
                          <LightbulbIcon size={14} className="icon-indigo" />
                          <span>{pick('待确认建议', 'Suggestions')}</span>
                          <span className="collapse-count-badge">{pick(`${suggestions.length} 条`, `${suggestions.length}`)}</span>
                        </div>
                        {record.status === 'succeeded' && (
                          <Button
                            size="small"
                            type="link"
                            className="analysis-jump-btn"
                            onClick={() => setLeftView('edit')}
                          >
                            {pick('去编辑补充 →', 'Go to Editor →')}
                          </Button>
                        )}
                      </div>
                      {suggestions.length > 0 ? (
                        <ol className="analysis-item-list">
                          {suggestions.map((item, index) => {
                            const isNumeric = item.startsWith('数字核验：');
                            return (
                              <li key={index} className={`analysis-item ${isNumeric ? 'is-gap' : 'is-suggestion'}`}>
                                <span className="analysis-item-index">{String(index + 1).padStart(2, '0')}</span>
                                <span className="analysis-item-text">
                                  {isNumeric && <span className="analysis-inline-tag">{pick('数字核验', 'Metric Check')}</span>}
                                  {isNumeric ? item.replace(/^数字核验：/, '') : item}
                                </span>
                              </li>
                            );
                          })}
                        </ol>
                      ) : (
                        <p className="analysis-empty-text">{pick('当前暂无额外补充建议。', 'No additional suggestions at this time.')}</p>
                      )}
                    </section>
                  </>
                ) : (
                  <p className="muted small">{pick('生成成功后将在此展示岗位差距与待确认修改建议。', 'Role gaps and verification suggestions will appear here once generated.')}</p>
                )}

                {metrics && (
                  <section className="analysis-section-card telemetry-card" aria-label={pick('AI 质量护栏与运行指标', 'AI Guardrail & Telemetry')}>
                    <div className="analysis-section-head">
                      <div className="analysis-section-title">
                        <ShieldCheckIcon size={14} className="icon-emerald" />
                        <span>{pick('AI 质量护栏与运行指标', 'AI Guardrail & Telemetry')}</span>
                        <span className="collapse-count-badge">
                          {metrics.streamed ? 'SSE Stream' : pick('同步模式', 'Sync')}
                        </span>
                      </div>
                      {metrics.request_id && (
                        <Button
                          size="small"
                          type="text"
                          className="header-ghost-btn telemetry-req-btn"
                          icon={<CopyIcon size={12} />}
                          onClick={() => void copyText(metrics.request_id, 'Request ID')}
                        >
                          REQ {metrics.request_id.slice(0, 8)}
                        </Button>
                      )}
                    </div>

                    <div className="telemetry-grid">
                      <div className="telemetry-cell">
                        <span className="telemetry-label">{pick('引用溯源率', 'Quote Grounding')}</span>
                        <strong className="telemetry-value is-good">
                          {quoteGroundRate !== null ? `${quoteGroundRate}%` : '—'}
                        </strong>
                        <span className="telemetry-sub">
                          {metrics.verified_quotes}/{metrics.total_items} {pick('条验证通过', 'verified')}
                        </span>
                      </div>
                      <div className="telemetry-cell">
                        <span className="telemetry-label">{pick('数字防编造护栏', 'Numeric Guardrail')}</span>
                        <strong className={`telemetry-value${metrics.numeric_restored > 0 ? ' is-warn' : ' is-good'}`}>
                          {metrics.numeric_restored === 0 ? pick('0 编造', '0 Fabricated') : pick(`回退 ${metrics.numeric_restored} 条`, `${metrics.numeric_restored} Restored`)}
                        </strong>
                        <span className="telemetry-sub">
                          {pick(`${metrics.source_blocks} 原文片段索引`, `${metrics.source_blocks} source blocks`)}
                        </span>
                      </div>
                      <div className="telemetry-cell">
                        <span className="telemetry-label">{pick('全链路耗时', 'Total Latency')}</span>
                        <strong className="telemetry-value">
                          {metrics.duration_ms >= 1000 ? `${(metrics.duration_ms / 1000).toFixed(2)}s` : `${metrics.duration_ms}ms`}
                        </strong>
                        <span className="telemetry-sub">
                          {pick(`模型 ${metrics.model_ms}ms`, `LLM ${metrics.model_ms}ms`)}
                        </span>
                      </div>
                      <div className="telemetry-cell">
                        <span className="telemetry-label">{pick('Token 消耗', 'Token Usage')}</span>
                        <strong className="telemetry-value">
                          {metrics.total_tokens != null ? metrics.total_tokens : '—'}
                        </strong>
                        <span className="telemetry-sub">
                          {metrics.prompt_tokens != null && metrics.completion_tokens != null
                            ? `${metrics.prompt_tokens} in / ${metrics.completion_tokens} out`
                            : pick('本地替身未计费', 'Stub / not reported')}
                        </span>
                      </div>
                    </div>

                    <div className="telemetry-footer-row">
                      <span className="icon-label">
                        <ActivityIcon size={12} className="icon-indigo" />
                        <code>{metrics.model_name}</code>
                        <span>·</span>
                        <code>{metrics.prompt_version}</code>
                      </span>
                      {metrics.stage_timings_ms && (
                        <span className="telemetry-stages-text">
                          {pick('脱敏', 'Redact')} {metrics.stage_timings_ms.redacting ?? 0}ms · {pick('核验', 'Verify')} {metrics.stage_timings_ms.verifying ?? 0}ms · {pick('装配', 'Build')} {metrics.stage_timings_ms.assembling ?? 0}ms
                        </span>
                      )}
                    </div>
                  </section>
                )}

                <section className="analysis-section-card analysis-jd-card" aria-label={pick('本次目标岗位 JD', 'Target Job Description')}>
                  <div className="analysis-section-head">
                    <div className="analysis-section-title">
                      <BriefcaseIcon size={14} className="icon-cyan" />
                      <span>{pick('本次目标岗位 JD', 'Target Job Description')}</span>
                      <span className="collapse-count-badge">{pick(`${jdLength} 字`, `${jdLength} chars`)}</span>
                    </div>
                    <div className="analysis-jd-actions">
                      <Button size="small" type="text" icon={<CopyIcon size={13} />} className="header-ghost-btn" onClick={() => void copyText(record.job_description, pick('目标岗位 JD', 'target JD'))}>
                        {pick('复制 JD', 'Copy JD')}
                      </Button>
                      <Button
                        size="small"
                        type="text"
                        icon={jdExpanded ? <ChevronUpIcon size={13} /> : <ChevronDownIcon size={13} />}
                        className="header-ghost-btn"
                        aria-expanded={jdExpanded}
                        onClick={() => setJdExpanded((value) => !value)}
                      >
                        {jdExpanded ? pick('收起', 'Collapse') : pick('展开查看', 'Expand')}
                      </Button>
                    </div>
                  </div>
                  {jdExpanded ? (
                    <pre className="source-text result-source-pre analysis-jd-body">{record.job_description}</pre>
                  ) : (
                    <div
                      className="analysis-jd-preview"
                      onClick={() => setJdExpanded(true)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setJdExpanded(true);
                        }
                      }}
                    >
                      <span className="analysis-jd-preview-text">
                        {record.job_description.replace(/\s+/g, ' ').trim()}
                      </span>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </section>

        {/* 右栏：实时 A4 预览画布（居中、自适应缩放、工具栏内置模板与导出） */}
        {record.status === 'succeeded' ? (
          <ResumeTemplates
            text={text}
            structured={document}
            selected={template}
            onSelect={setTemplate}
            exportHref={exportHref}
            exportDisabled={dirty || pending}
            exportDisabledReason={dirty ? pick('有未保存修改，请先点击右上角「保存版本」再导出 Word', 'You have unsaved edits — click "Save Version" above before exporting') : undefined}
          />
        ) : (
          <section className="result-right-pane" aria-label={pick('简历预览', 'Resume Preview')}>
            <div className="preview-toolbar">
              <span className="preview-toolbar-title">{pick('简历预览', 'Resume Preview')}</span>
            </div>
            <div className="result-preview-canvas">
              <div className="preview-empty-state">
                <p className="muted">{pick('生成成功后将在此实时展示 A4 排版预览并支持导出 Word。', 'Live A4 layout preview and Word export will appear here once generated.')}</p>
              </div>
            </div>
          </section>
        )}
      </div>

      <Modal
        rootClassName="source-text-modal"
        open={sourceModalOpen}
        onCancel={() => setSourceModalOpen(false)}
        width={680}
        title={
          <span className="icon-label">
            <FileTextIcon size={15} className="icon-cyan" />
            {pick('原始确认文本', 'Confirmed Source Text')}
            <span className="collapse-count-badge">{pick(`${record.source_text.trim().length} 字`, `${record.source_text.trim().length} chars`)}</span>
          </span>
        }
        footer={
          <div className="source-modal-footer">
            <Button
              size="small"
              icon={<CopyIcon size={13} />}
              onClick={() => void copyText(record.source_text, pick('原始确认文本', 'source text'))}
            >
              {pick('复制原文', 'Copy Source')}
            </Button>
            <Button size="small" type="primary" onClick={() => setSourceModalOpen(false)}>
              {pick('关闭', 'Close')}
            </Button>
          </div>
        }
      >
        <div className="source-modal-scroll">
          <pre className="source-text result-source-pre">{record.source_text}</pre>
        </div>
      </Modal>
    </main>
  );
}
