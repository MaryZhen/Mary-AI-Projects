import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, ConfigProvider, Flex, Select, Spin, Tooltip, theme } from 'antd';
import { api, errorText } from '../api';
import { SECTION_HEADING_EN, TEMPLATE_I18N, useI18n } from '../i18n';
import { type CareerEntry, type ResumeDocument } from '../resumeDocument';
import { DownloadIcon, EyeIcon, InfoIcon, PrinterIcon } from './Icons';

type Template = {
  id: string;
  name: string;
  description: string;
  accent: string;
  secondary?: string;
  surface?: string;
  header_style?: string;
  border_style?: string;
  bullet_char?: string;
  font_family: string;
  font_size: number;
  heading_size: number;
  line_spacing: number;
  paragraph_spacing: number;
  margin_cm: number;
  heading_style: string;
};
type Catalog = { templates: Template[]; section_headings: string[] };
type ZoomMode = 'fit' | '80' | '100';

const A4_WIDTH = 794;
const A4_MIN_HEIGHT = 1123;
const CANVAS_HORIZONTAL_PADDING = 48;

const FALLBACK_STYLES: Record<string, { secondary: string; surface: string; bullet: string }> = {
  professional: { secondary: '3B82F6', surface: 'EFF6FF', bullet: '▪' },
  engineer: { secondary: '0F172A', surface: 'EEF6FF', bullet: '▸' },
  business: { secondary: 'B45309', surface: 'FEFCE8', bullet: '◆' },
  modern: { secondary: '14B8A6', surface: 'F0FDFA', bullet: '●' },
  compact: { secondary: '18181B', surface: 'F4F4F5', bullet: '–' },
};

const EXISTING_MARKER = /^\s*(?:[-*]\s+|[•●▪·▸◆–]\s*|\d{1,3}[.)、．](?!\d)\s*)/;

function splitLines(text: string): string[] {
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function SectionHeading({
  title,
  index,
  templateId,
}: {
  title: string;
  index: number;
  templateId: string;
}) {
  return (
    <div className="a4-section-heading">
      {templateId === 'engineer' && (
        <span className="a4-section-index">{String(index).padStart(2, '0')}</span>
      )}
      <span className="a4-section-title-text">{title}</span>
      {templateId === 'modern' && <span className="a4-section-rule-tail" aria-hidden="true" />}
    </div>
  );
}

function BulletParagraph({
  text,
  bulletChar,
  accentLabel,
}: {
  text: string;
  bulletChar: string;
  accentLabel?: boolean;
}) {
  const hasMarker = EXISTING_MARKER.test(text);
  const label = text.match(/^\s*[^：:\n]{1,24}(?:：|:\s)/)?.[0];
  return (
    <p className="a4-bullet-line">
      {!hasMarker && <span className="a4-bullet-glyph" aria-hidden="true">{bulletChar}</span>}
      <span>
        {label ? (
          <>
            <strong className={accentLabel ? 'a4-accent-label' : undefined}>{label}</strong>
            {text.slice(label.length)}
          </>
        ) : text}
      </span>
    </p>
  );
}

function EntryCard({
  entry,
  kind,
  bulletChar,
}: {
  entry: CareerEntry;
  kind: 'experience' | 'projects' | 'education';
  bulletChar: string;
}) {
  const { pick } = useI18n();
  const primaryTitle = kind === 'projects'
    ? entry.title || entry.organization
    : entry.organization || entry.title;
  const subParts = kind === 'experience'
    ? [entry.title]
    : kind === 'projects'
      ? [entry.role, entry.organization && entry.organization !== primaryTitle ? entry.organization : '']
      : [entry.degree || (entry.title !== primaryTitle ? entry.title : ''), entry.major];
  const subtitle = subParts.filter(Boolean).join(' · ');
  const description = entry.description || entry.items.join('\n');
  const descLines = splitLines(description);
  const achLines = splitLines(entry.achievements);
  const descLabel = kind === 'experience'
    ? pick('工作内容：', 'Responsibilities: ')
    : kind === 'projects'
      ? pick('项目简介：', 'Overview: ')
      : pick('补充说明：', 'Notes: ');
  const achLabel = pick('主要业绩：', 'Key Achievements: ');

  return (
    <div className="a4-entry">
      {(primaryTitle || subtitle || entry.period) && (
        <div className="a4-entry-head">
          <div className="a4-entry-title-group">
            {primaryTitle && <strong className="a4-entry-org">{primaryTitle}</strong>}
            {subtitle && <span className="a4-entry-role">{subtitle}</span>}
          </div>
          {entry.period && <span className="a4-entry-period">{entry.period}</span>}
        </div>
      )}

      {descLines.length > 0 && (
        <div className="a4-entry-block">
          {descLines.length === 1 ? (
            <p className="a4-entry-para">
              <strong>{descLabel}</strong>
              {descLines[0]}
            </p>
          ) : (
            <>
              <p className="a4-entry-sublabel"><strong>{descLabel}</strong></p>
              {descLines.map((line, i) => (
                <BulletParagraph key={i} text={line} bulletChar={bulletChar} />
              ))}
            </>
          )}
        </div>
      )}

      {kind !== 'education' && achLines.length > 0 && (
        <div className="a4-entry-achievements">
          {achLines.length === 1 ? (
            <p className="a4-entry-para">
              <strong className="a4-accent-label">{achLabel}</strong>
              {achLines[0]}
            </p>
          ) : (
            <>
              <p className="a4-entry-sublabel"><strong className="a4-accent-label">{achLabel}</strong></p>
              {achLines.map((line, i) => (
                <BulletParagraph key={i} text={line} bulletChar={bulletChar} accentLabel />
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function StructuredA4Content({
  doc,
  template,
  bulletChar,
}: {
  doc: ResumeDocument;
  template: Template;
  bulletChar: string;
}) {
  const { lang, pick } = useI18n();
  const p = doc.personal;
  const contactItems = [
    p.work_years && `${pick('经验 ', 'Exp ')}${p.work_years}`,
    p.highest_education,
    p.location,
    p.phone,
    p.email,
    p.job_status,
    p.expected_city && `${pick('期望 ', 'Target ')}${p.expected_city}`,
    p.expected_salary,
    p.work_type,
  ].filter(Boolean) as string[];
  const hasHeader = Boolean(p.name.trim() || p.headline.trim() || contactItems.length);

  const summaryItems = doc.summary.filter((item) => item.trim());
  const skillItems = doc.skills.filter((item) => item.trim());
  const expEntries = doc.experience.filter((e) =>
    [e.organization, e.title, e.period, e.role, e.description, e.achievements, ...e.items].some(Boolean),
  );
  const projEntries = doc.projects.filter((e) =>
    [e.organization, e.title, e.period, e.role, e.description, e.achievements, ...e.items].some(Boolean),
  );
  const eduEntries = doc.education.filter((e) =>
    [e.organization, e.title, e.period, e.degree, e.major, e.description, ...e.items].some(Boolean),
  );
  const certItems = doc.certificates.filter((item) => item.trim());
  const extraSections = doc.extras.filter((sec) => sec.items.some((item) => item.trim()));

  let sectionCounter = 0;
  const nextIndex = () => {
    sectionCounter += 1;
    return sectionCounter;
  };

  return (
    <div className="a4-structured-root">
      {hasHeader ? (
        <header className="a4-header">
          <div className="a4-header-primary">
            {p.name.trim() && <h1 className="a4-name">{p.name}</h1>}
            {p.headline.trim() && <div className="a4-headline">{p.headline}</div>}
          </div>
          {contactItems.length > 0 && (
            <div className="a4-meta-list">
              {contactItems.map((item, i) => (
                <span key={i} className="a4-meta-chip">{item}</span>
              ))}
            </div>
          )}
        </header>
      ) : (
        <div className="a4-top-accent-strip" aria-hidden="true" />
      )}

      {summaryItems.length > 0 && (
        <section className="a4-section">
          <SectionHeading title={pick('个人简介', 'Summary')} index={nextIndex()} templateId={template.id} />
          <div className="a4-section-body">
            {summaryItems.map((line, i) => (
              <BulletParagraph key={i} text={line} bulletChar={bulletChar} />
            ))}
          </div>
        </section>
      )}

      {skillItems.length > 0 && (
        <section className="a4-section">
          <SectionHeading title={pick('专业技能', 'Skills')} index={nextIndex()} templateId={template.id} />
          <div className="a4-section-body">
            {skillItems.every((s) => s.length <= 22) ? (
              <div className="a4-skill-pills">
                {skillItems.map((skill, i) => (
                  <span key={i} className="a4-skill-pill">{skill}</span>
                ))}
              </div>
            ) : (
              skillItems.map((line, i) => (
                <BulletParagraph key={i} text={line} bulletChar={bulletChar} accentLabel />
              ))
            )}
          </div>
        </section>
      )}

      {expEntries.length > 0 && (
        <section className="a4-section">
          <SectionHeading title={pick('工作经历', 'Experience')} index={nextIndex()} templateId={template.id} />
          <div className="a4-section-body a4-entries-stack">
            {expEntries.map((entry, i) => (
              <EntryCard key={i} entry={entry} kind="experience" bulletChar={bulletChar} />
            ))}
          </div>
        </section>
      )}

      {projEntries.length > 0 && (
        <section className="a4-section">
          <SectionHeading title={pick('项目经验', 'Projects')} index={nextIndex()} templateId={template.id} />
          <div className="a4-section-body a4-entries-stack">
            {projEntries.map((entry, i) => (
              <EntryCard key={i} entry={entry} kind="projects" bulletChar={bulletChar} />
            ))}
          </div>
        </section>
      )}

      {eduEntries.length > 0 && (
        <section className="a4-section">
          <SectionHeading title={pick('教育经历', 'Education')} index={nextIndex()} templateId={template.id} />
          <div className="a4-section-body a4-entries-stack">
            {eduEntries.map((entry, i) => (
              <EntryCard key={i} entry={entry} kind="education" bulletChar={bulletChar} />
            ))}
          </div>
        </section>
      )}

      {extraSections.map((section, idx) => (
        <section className="a4-section" key={`${section.heading}-${idx}`}>
          <SectionHeading
            title={lang === 'en' ? (SECTION_HEADING_EN[section.heading] ?? section.heading) : section.heading}
            index={nextIndex()}
            templateId={template.id}
          />
          <div className="a4-section-body">
            {section.items.filter((item) => item.trim()).map((line, i) => (
              <BulletParagraph key={i} text={line} bulletChar={bulletChar} />
            ))}
          </div>
        </section>
      ))}

      {certItems.length > 0 && (
        <section className="a4-section">
          <SectionHeading title={pick('资格证书', 'Certificates')} index={nextIndex()} templateId={template.id} />
          <div className="a4-section-body a4-cert-list">
            {certItems.map((line, i) => (
              <BulletParagraph key={i} text={line} bulletChar={bulletChar} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default function ResumeTemplates({
  text,
  structured,
  selected,
  onSelect,
  exportHref,
  exportDisabled = false,
  exportDisabledReason,
}: {
  text: string;
  structured?: ResumeDocument;
  selected: string;
  onSelect: (id: string) => void;
  exportHref?: string;
  exportDisabled?: boolean;
  exportDisabledReason?: string;
}) {
  const { lang, pick } = useI18n();
  const query = useQuery({
    queryKey: ['resume-templates'],
    queryFn: () => api<Catalog>('/generations/templates'),
    staleTime: Infinity,
  });
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [canvasWidth, setCanvasWidth] = useState(A4_WIDTH + CANVAS_HORIZONTAL_PADDING);
  const [sheetHeight, setSheetHeight] = useState(A4_MIN_HEIGHT);
  const canvasRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = canvasRef.current;
    if (!node) return;
    const updateWidth = () => {
      if (node.clientWidth > 0) setCanvasWidth(node.clientWidth);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? node.clientWidth;
      if (width > 0) setCanvasWidth(width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [query.isSuccess]);

  useEffect(() => {
    const node = sheetRef.current;
    if (!node) return;
    const updateHeight = () => {
      const next = Math.max(A4_MIN_HEIGHT, Math.ceil(node.offsetHeight || A4_MIN_HEIGHT));
      setSheetHeight(next);
    };
    updateHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateHeight());
    observer.observe(node);
    return () => observer.disconnect();
  }, [query.isSuccess, text, selected, lang]);

  if (query.isPending) {
    return (
      <section className="result-right-pane" aria-label={pick('简历预览与模板', 'Resume preview & templates')}>
        <div className="preview-empty-state"><Spin /></div>
      </section>
    );
  }
  if (query.isError) {
    return (
      <section className="result-right-pane" aria-label={pick('简历预览与模板', 'Resume preview & templates')}>
        <div className="preview-empty-state">
          <Alert
            type="error"
            message={errorText(query.error)}
            action={<Button size="small" onClick={() => query.refetch()}>{pick('重试加载模板', 'Retry Templates')}</Button>}
          />
        </div>
      </section>
    );
  }

  const template = query.data.templates.find((item) => item.id === selected) ?? query.data.templates[0];
  const fallback = FALLBACK_STYLES[template.id] ?? FALLBACK_STYLES.professional;
  const secondary = template.secondary || fallback.secondary;
  const surface = template.surface || fallback.surface;
  const bulletChar = template.bullet_char || fallback.bullet;
  const templateLabel = (item: Template) => {
    const localized = TEMPLATE_I18N[item.id];
    return {
      name: localized ? localized.name[lang === 'en' ? 1 : 0] : item.name,
      desc: localized ? localized.desc[lang === 'en' ? 1 : 0] : item.description,
    };
  };
  const activeTemplateName = templateLabel(template).name;

  const availableWidth = Math.max(260, canvasWidth - CANVAS_HORIZONTAL_PADDING);
  const scale = zoomMode === 'fit'
    ? Math.min(1, availableWidth / A4_WIDTH)
    : zoomMode === '80'
      ? 0.8
      : 1;
  const scaledWidth = Math.round(A4_WIDTH * scale);
  const scaledHeight = Math.round(sheetHeight * scale);
  const pageCount = Math.max(1, Math.ceil((sheetHeight - 10) / A4_MIN_HEIGHT));
  const pageBreakIndices = Array.from({ length: Math.max(0, pageCount - 1) }, (_, idx) => idx + 1);

  const sheetCssVars = {
    '--tpl-accent': `#${template.accent}`,
    '--tpl-secondary': `#${secondary}`,
    '--tpl-surface': `#${surface}`,
    '--tpl-margin': `${template.margin_cm}cm`,
    '--tpl-heading-size': `${template.heading_size}pt`,
    '--tpl-para-gap': `${template.paragraph_spacing}pt`,
  } as CSSProperties;

  const exportButton = exportDisabled || !exportHref ? (
    <Tooltip placement="bottomRight" title={exportDisabledReason || pick('请先保存版本后再导出 Word', 'Save version before exporting Word')}>
      <span>
        <Button
          type="primary"
          size="small"
          className="btn-export-word"
          disabled
          icon={<DownloadIcon />}
        >
          {pick('导出 Word', 'Export Word')}
        </Button>
      </span>
    </Tooltip>
  ) : (
    <Button
      type="primary"
      size="small"
      className="btn-export-word"
      href={exportHref}
      icon={<DownloadIcon />}
    >
      {pick('导出 Word', 'Export Word')}
    </Button>
  );

  return (
    <section className="result-right-pane" aria-label={pick('简历预览与模板', 'Resume preview & templates')}>
      <div className="preview-toolbar">
        <Flex align="center" gap={8} className="preview-toolbar-left">
          <span className="preview-toolbar-title icon-label">
            <EyeIcon size={14} className="icon-indigo" />
            {pick('简历预览', 'Preview')}
          </span>
          <Select
            size="small"
            className="preview-template-select"
            aria-label={pick('切换简历模板', 'Select resume template')}
            popupMatchSelectWidth={268}
            listHeight={340}
            optionLabelProp="shortLabel"
            value={template.id}
            onChange={onSelect}
            options={query.data.templates.map((item) => {
              const fb = FALLBACK_STYLES[item.id] ?? FALLBACK_STYLES.professional;
              const sec = item.secondary || fb.secondary;
              const t = templateLabel(item);
              return {
                value: item.id,
                shortLabel: (
                  <span className="template-select-option">
                    <span
                      className="template-select-swatch"
                      style={{ background: `linear-gradient(135deg, #${item.accent}, #${sec})` }}
                      aria-hidden="true"
                    />
                    <span>{t.name}</span>
                  </span>
                ),
                label: (
                  <div className="template-dropdown-item">
                    <span
                      className="template-select-swatch is-lg"
                      style={{ background: `linear-gradient(135deg, #${item.accent}, #${sec})` }}
                      aria-hidden="true"
                    />
                    <div className="template-dropdown-text">
                      <strong>{t.name}</strong>
                      <span>{t.desc}</span>
                    </div>
                  </div>
                ),
              };
            })}
          />
          <Select
            size="small"
            className="preview-zoom-select"
            aria-label={pick('预览缩放比例', 'Preview zoom level')}
            value={zoomMode}
            onChange={(value) => setZoomMode(value as ZoomMode)}
            options={[
              { value: 'fit', label: pick('适应宽度', 'Fit Width') },
              { value: '80', label: '80%' },
              { value: '100', label: '100%' },
            ]}
          />
        </Flex>

        <Flex align="center" gap={8} className="preview-toolbar-right">
          <Tooltip
            placement="bottomRight"
            title={
              pageCount > 1
                ? pick(
                    `当前内容约占 ${pageCount} 页 A4，建议精简篇幅以保证一页完整呈现（以实际导出文件为准）`,
                    `Estimated ${pageCount} A4 pages — consider trimming for a crisp 1-page resume`,
                  )
                : pick('当前内容可完整落入 1 页 A4（实际分页以导出文件为准）', 'Fits cleanly on 1 A4 page (final breaks depend on Word/print margins)')
            }
          >
            <span className={`preview-page-badge${pageCount > 1 ? ' is-overflow' : ''}`}>
              {pageCount > 1 ? pick(`${pageCount} 页 · 超出 1 页`, `${pageCount}p · Overflow`) : pick('1 页 A4', '1p A4')}
            </span>
          </Tooltip>
          <Tooltip placement="bottomRight" title={pick('A4 尺寸预览，实际分页以导出文件为准', 'A4 preview — actual pagination depends on exported Word file')}>
            <button type="button" className="policy-tooltip-btn" aria-label={pick('预览分页说明', 'Pagination note')}>
              <InfoIcon size={14} />
            </button>
          </Tooltip>
          <Tooltip placement="bottomRight" title={pick('调用浏览器矢量打印导出高清可选文字 PDF', 'Export crisp vector PDF with selectable text via browser print')}>
            <Button
              size="small"
              className="btn-export-pdf"
              icon={<PrinterIcon size={13} />}
              onClick={() => window.print()}
            >
              {pick('导出 PDF', 'Export PDF')}
            </Button>
          </Tooltip>
          {exportButton}
        </Flex>
      </div>

      <div
        ref={canvasRef}
        className="result-preview-canvas"
        tabIndex={0}
        aria-label={pick('简历纸张滚动区域', 'Resume preview canvas')}
      >
        <div
          className="a4-scale-placeholder"
          style={{ width: `${scaledWidth}px`, height: `${scaledHeight}px` }}
        >
          <ConfigProvider theme={{
            inherit: false,
            algorithm: theme.defaultAlgorithm,
            token: {
              colorTextBase: '#111827',
              colorBgBase: '#FFFFFF',
              colorBgContainer: '#FFFFFF',
              fontFamily: 'system-ui, sans-serif',
            },
          }}>
            <div
              ref={sheetRef}
              className={`resume-preview resume-a4-paper a4-scaled-sheet tpl-${template.id}`}
              aria-label={pick(`${activeTemplateName}样式示意`, `${activeTemplateName} preview`)}
              style={{
                ...sheetCssVars,
                width: `${A4_WIDTH}px`,
                minHeight: `${A4_MIN_HEIGHT}px`,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
                fontFamily: `${template.font_family}, "Microsoft YaHei", "PingFang SC", sans-serif`,
                fontSize: `${template.font_size}pt`,
                lineHeight: template.line_spacing,
                padding: `${template.margin_cm}cm`,
              }}
            >
              {structured ? (
                <StructuredA4Content doc={structured} template={template} bulletChar={bulletChar} />
              ) : (
                text.split(/\r?\n/).map((line, index) => {
                  const trimmedKey = line.trim().replace(/[:：]+$/, '');
                  const isHeading = query.data.section_headings.includes(trimmedKey);
                  const displayHeading = lang === 'en' ? (SECTION_HEADING_EN[trimmedKey] ?? line.trim()) : line.trim();
                  return isHeading ? (
                    <SectionHeading key={index} title={displayHeading} index={index + 1} templateId={template.id} />
                  ) : line.trim() ? (
                    <BulletParagraph key={index} text={line} bulletChar={bulletChar} />
                  ) : <div key={index} style={{ height: 8 }} />;
                })
              )}
              {pageBreakIndices.map((pageIndex) => (
                <div
                  key={pageIndex}
                  className="a4-page-break-guide"
                  style={{ top: `${pageIndex * A4_MIN_HEIGHT}px` }}
                  aria-hidden="true"
                >
                  <span>
                    {pick(
                      `第 ${pageIndex} 页底线 · 第 ${pageIndex + 1} 页起始`,
                      `Page ${pageIndex} break · Page ${pageIndex + 1}`,
                    )}
                  </span>
                </div>
              ))}
            </div>
          </ConfigProvider>
        </div>

        <p className="preview-canvas-footnote">
          {pick(
            'AI 草稿请核对后再使用 · 模板仅改变排版，切换不消耗模型额度',
            'Review AI drafts carefully before use · Switching templates does not consume AI quota',
          )}
        </p>
      </div>
    </section>
  );
}
