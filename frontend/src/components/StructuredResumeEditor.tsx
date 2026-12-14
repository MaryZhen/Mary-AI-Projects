import { Button, Collapse, Input, Space } from 'antd';
import type { CareerEntry, ResumeDocument } from '../resumeDocument';
import { emptyEntry } from '../resumeDocument';

function move<T>(items: T[], index: number, direction: number): T[] {
  const result = [...items];
  [result[index], result[index + direction]] = [result[index + direction], result[index]];
  return result;
}

function OrderButtons({ index, count, onMove, onRemove, label }: {
  index: number; count: number; onMove: (direction: number) => void; onRemove: () => void; label: string;
}) {
  return <Space size="small" wrap>
    <Button size="small" aria-label={`${label}上移`} disabled={index === 0} onClick={() => onMove(-1)}>上移</Button>
    <Button size="small" aria-label={`${label}下移`} disabled={index === count - 1} onClick={() => onMove(1)}>下移</Button>
    <Button size="small" danger aria-label={`${label}删除`} onClick={onRemove}>删除</Button>
  </Space>;
}

function TextItems({ value, onChange, label }: { value: string[]; onChange: (value: string[]) => void; label: string }) {
  return <div className="structured-items">
    {value.map((text, index) => <div className="structured-item" key={index}>
      <label><span>{label}条目{index + 1}</span><Input.TextArea aria-label={`${label}条目${index + 1}`} autoSize={{ minRows: 2, maxRows: 8 }} value={text}
        onChange={(event) => onChange(value.map((item, i) => i === index ? event.target.value : item))} /></label>
      <OrderButtons label={`${label}条目${index + 1}`} index={index} count={value.length} onMove={(direction) => onChange(move(value, index, direction))} onRemove={() => onChange(value.filter((_, i) => i !== index))} />
    </div>)}
    <Button type="dashed" disabled={value.length >= 100} onClick={() => onChange([...value, ''])}>添加{label}条目</Button>
  </div>;
}

function Entries({ value, onChange, label, kind }: {
  value: CareerEntry[]; onChange: (value: CareerEntry[]) => void; label: string; kind: 'experience' | 'projects' | 'education';
}) {
  return <div className="structured-items">
    {value.map((entry, index) => {
      const change = (patch: Partial<CareerEntry>) => onChange(value.map((item, i) => i === index ? { ...item, ...patch } : item));
      return <section className="structured-entry" key={index}>
        <div className="structured-entry-heading"><strong>{label}{index + 1}</strong>
          <OrderButtons label={`${label}${index + 1}`} index={index} count={value.length} onMove={(direction) => onChange(move(value, index, direction))} onRemove={() => onChange(value.filter((_, i) => i !== index))} /></div>
        <div className="structured-fields entry-metadata">
          {(kind === 'experience' ? [['organization', '公司'], ['title', '职位'], ['period', '年限']] : kind === 'projects' ? [['title', '项目名称'], ['role', '职位'], ['period', '时间段']] : [['organization', '学校'], ['degree', '学历'], ['major', '专业'], ['period', '时间段']]).map(([key, fieldLabel]) =>
            <label key={key}>{fieldLabel}<Input aria-label={`${label}${index + 1}${fieldLabel}`} maxLength={key === 'period' ? 120 : 200} value={entry[key as keyof CareerEntry] as string} onChange={(event) => change({ [key]: event.target.value })} /></label>)}
        </div>
        {kind === 'education' && entry.title && <label className="structured-paragraph">原学历/专业（请拆分到上方字段）<Input value={entry.title} onChange={(event) => change({ title: event.target.value })} /></label>}
        {kind === 'projects' && entry.organization && <label className="structured-paragraph">原所属单位<Input value={entry.organization} onChange={(event) => change({ organization: event.target.value })} /></label>}
        {(kind !== 'education' || entry.description || entry.items.length > 0) && <label className="structured-paragraph">
          {kind === 'experience' ? '工作内容' : kind === 'projects' ? '项目简介' : '补充说明'}
          <Input.TextArea aria-label={`${label}${index + 1}${kind === 'experience' ? '工作内容' : kind === 'projects' ? '项目简介' : '补充说明'}`} autoSize={{ minRows: 3, maxRows: 8 }} maxLength={15000} value={entry.description || entry.items.join('\n')} onChange={(event) => change({ description: event.target.value, items: [] })} />
        </label>}
        {kind !== 'education' && <label className="structured-paragraph">主要业绩<Input.TextArea aria-label={`${label}${index + 1}主要业绩`} placeholder="仅填写真实业绩，没有可留空" maxLength={15000} autoSize={{ minRows: 3, maxRows: 8 }} value={entry.achievements} onChange={(event) => change({ achievements: event.target.value })} /></label>}
      </section>;
    })}
    <Button type="dashed" disabled={value.length >= 30} onClick={() => onChange([...value, emptyEntry()])}>添加{label}</Button>
  </div>;
}

export default function StructuredResumeEditor({ value, onChange, disabled }: {
  value: ResumeDocument; onChange: (value: ResumeDocument) => void; disabled: boolean;
}) {
  return <fieldset className="structured-editor" disabled={disabled}>
    <p className="muted small">每份任职、每个项目、每段教育经历分别填写为一个条目，可独立添加、删除和排序。新生成内容按经历归组，请核对归属及字段；空字段不编造、不导出。旧记录保留原文字，不自动重新生成。</p>
    <Collapse defaultActiveKey={['personal', 'expectations', 'summary', 'experience', 'projects', 'education', 'certificates']} items={[
      { key: 'personal', label: '基本信息', children: <div className="structured-fields">
        {([['name', '姓名'], ['work_years', '工作年限'], ['phone', '联系电话'], ['email', '邮箱'], ['highest_education', '最高学历'], ['location', '现居城市']] as const).map(([key, label]) =>
          <label key={key}>{label}<Input aria-label={label} value={value.personal[key]} onChange={(event) => onChange({ ...value, personal: { ...value.personal, [key]: event.target.value } })} /></label>)}
      </div> },
      { key: 'expectations', label: '求职期望', children: <div className="structured-fields">
        {([['headline', '求职意向'], ['job_status', '求职状态'], ['expected_city', '期望城市'], ['expected_salary', '期望薪资'], ['work_type', '工作类型']] as const).map(([key, label]) =>
          <label key={key}>{label}<Input aria-label={label} value={value.personal[key] || ''} onChange={(event) => onChange({ ...value, personal: { ...value.personal, [key]: event.target.value } })} /></label>)}
      </div> },
      { key: 'summary', label: '个人优势', children: <TextItems label="个人优势" value={value.summary} onChange={(summary) => onChange({ ...value, summary })} /> },
      { key: 'skills', label: '专业技能', children: <TextItems label="专业技能" value={value.skills} onChange={(skills) => onChange({ ...value, skills })} /> },
      ...([['experience', '工作经历'], ['projects', '项目经验'], ['education', '教育经历']] as const).map(([key, label]) => ({
        key, label, children: <Entries label={label} kind={key} value={value[key]} onChange={(entries) => onChange({ ...value, [key]: entries })} />,
      })),
      { key: 'certificates', label: '资格证书', children: <TextItems label="资格证书" value={value.certificates} onChange={(certificates) => onChange({ ...value, certificates })} /> },
      ...(value.extras.length ? [{ key: 'extras', label: '补充内容与待核对原文', children: <div className="structured-items">
        {value.extras.map((section, index) => <section key={index} className="structured-entry">
          <Input aria-label={`其他栏目${index + 1}标题`} maxLength={120} value={section.heading} onChange={(event) => onChange({ ...value, extras: value.extras.map((item, i) => i === index ? { ...item, heading: event.target.value } : item) })} />
          <TextItems label={`其他栏目${index + 1}`} value={section.items} onChange={(items) => onChange({ ...value, extras: value.extras.map((item, i) => i === index ? { ...item, items } : item) })} />
          <OrderButtons label={`其他栏目${index + 1}`} index={index} count={value.extras.length} onMove={(direction) => onChange({ ...value, extras: move(value.extras, index, direction) })} onRemove={() => onChange({ ...value, extras: value.extras.filter((_, i) => i !== index) })} />
        </section>)}
        <Button type="dashed" disabled={value.extras.length >= 30} onClick={() => onChange({ ...value, extras: [...value.extras, { heading: '补充内容', items: [] }] })}>添加其他栏目</Button>
      </div> }] : []),
    ]} />
  </fieldset>;
}
