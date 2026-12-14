import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Spin } from 'antd';
import { api, errorText } from '../api';
import { documentRows, type ResumeDocument } from '../resumeDocument';

type Template = {
  id: string; name: string; description: string; accent: string;
  font_family: string; font_size: number; heading_size: number;
  line_spacing: number; paragraph_spacing: number; margin_cm: number;
  heading_style: string;
};
type Catalog = { templates: Template[]; section_headings: string[] };

export default function ResumeTemplates({ text, structured, selected, onSelect }: {
  text: string; structured?: ResumeDocument; selected: string; onSelect: (id: string) => void;
}) {
  const query = useQuery({ queryKey: ['resume-templates'], queryFn: () => api<Catalog>('/generations/templates'), staleTime: Infinity });
  if (query.isPending) return <Spin />;
  if (query.isError) return <Alert type="error" message={errorText(query.error)} action={<Button onClick={() => query.refetch()}>重试加载模板</Button>} />;
  const template = query.data.templates.find((item) => item.id === selected) ?? query.data.templates[0];
  return <Card title="选择导出模板" className="space-top">
    <div className="template-options" role="group" aria-label="简历模板">
      {query.data.templates.map((item) => <button key={item.id} type="button"
        className="template-option" aria-pressed={selected === item.id} onClick={() => onSelect(item.id)}>
        <span className="template-swatch" style={{ background: `#${item.accent}` }} aria-hidden="true" />
        <strong>{item.name}</strong><span>{item.description}</span>
      </button>)}
    </div>
    <p className="muted small">固定栏目依次排版；每段经历的基本信息同一行，内容与业绩分别成段，经历之间增加留白。下方为样式示意，实际换行与分页以 Word 为准。切换模板不消耗模型额度。</p>
    <div className="resume-preview" aria-label={`${template.name}样式示意`} style={{
      fontFamily: `${template.font_family}, "Microsoft YaHei", serif`,
      fontSize: `${template.font_size}pt`, lineHeight: template.line_spacing,
      padding: `${template.margin_cm * 16}px`,
    }}>
      {(structured ? documentRows(structured) : text.split(/\r?\n/).map((line) => ({ text: line, kind: query.data.section_headings.includes(line.trim().replace(/[:：]+$/, '')) ? 'heading' : 'item' }))).map((row, index) => {
        const line = row.text;
        const heading = row.kind === 'heading';
        const item = !!line.trim() && (row.kind === 'item' || row.kind === 'certificate');
        const needsBullet = item && !/^\s*(?:[-*]\s+|[•●▪·]\s*|\d{1,3}[.)、．](?!\d)\s*)/.test(line);
        const label = item || row.kind === 'paragraph' ? line.match(/^\s*[^：:\n]{1,24}(?:：|:\s)/)?.[0] : undefined;
        return <p key={index} className={item ? 'resume-preview-item' : undefined} style={{
          margin: `${heading ? 14 : row.kind === 'entry' ? 16 : row.kind === 'certificate' ? 8 : 0}pt 0 ${item ? Math.max(template.paragraph_spacing, 6) : template.paragraph_spacing}pt`,
          ...(heading ? {
            color: `#${template.accent}`, fontWeight: 700, fontSize: `${template.heading_size}pt`,
            background: template.heading_style === 'shade' ? '#EDF2F7' : undefined,
            borderBottom: template.heading_style === 'line' ? `1px solid #${template.accent}` : undefined,
          } : {}),
          ...(row.kind === 'name' ? { fontSize: '20pt', fontWeight: 700 } : {}),
          ...(row.kind === 'entry' ? { fontWeight: 700 } : {}),
          ...(row.kind === 'entry-gap' ? { margin: '0 0 12pt', fontSize: 0, lineHeight: 0 } : {}),
        }}>{needsBullet && <span className="resume-item-marker" aria-hidden="true">•</span>}
          <span>{label ? <><strong>{label}</strong>{line.slice(label.length)}</> : line || '\u00a0'}</span>
        </p>;
      })}
    </div>
  </Card>;
}
