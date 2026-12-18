import { Button, Collapse, Input, Space, Tooltip } from 'antd';
import { useI18n } from '../i18n';
import type { CareerEntry, ResumeDocument } from '../resumeDocument';
import { emptyEntry } from '../resumeDocument';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  AwardIcon,
  BriefcaseIcon,
  CodeIcon,
  FileTextIcon,
  GraduationCapIcon,
  LayersIcon,
  PlusIcon,
  SparklesIcon,
  TargetIcon,
  TrashIcon,
  UserIcon,
} from './Icons';

function move<T>(items: T[], index: number, direction: number): T[] {
  const result = [...items];
  [result[index], result[index + direction]] = [result[index + direction], result[index]];
  return result;
}

function OrderButtons({ index, count, onMove, onRemove, label }: {
  index: number; count: number; onMove: (direction: number) => void; onRemove: () => void; label: string;
}) {
  const { pick } = useI18n();
  return (
    <Space size={2} className="item-icon-actions">
      <Tooltip title={pick('上移', 'Move up')}>
        <Button
          type="text"
          size="small"
          className="item-icon-btn"
          aria-label={pick(`${label}上移`, `Move ${label} up`)}
          disabled={index === 0}
          onClick={() => onMove(-1)}
          icon={<ArrowUpIcon size={13} />}
        />
      </Tooltip>
      <Tooltip title={pick('下移', 'Move down')}>
        <Button
          type="text"
          size="small"
          className="item-icon-btn"
          aria-label={pick(`${label}下移`, `Move ${label} down`)}
          disabled={index === count - 1}
          onClick={() => onMove(1)}
          icon={<ArrowDownIcon size={13} />}
        />
      </Tooltip>
      <Tooltip title={pick('删除', 'Delete')}>
        <Button
          type="text"
          size="small"
          className="item-icon-btn item-icon-btn-danger"
          aria-label={pick(`${label}删除`, `Delete ${label}`)}
          onClick={onRemove}
          icon={<TrashIcon size={13} />}
        />
      </Tooltip>
    </Space>
  );
}

function TextItems({ value, onChange, label }: { value: string[]; onChange: (value: string[]) => void; label: string }) {
  const { pick } = useI18n();
  return (
    <div className="structured-items compact-items">
      {value.map((text, index) => {
        const itemLabel = pick(`${label}条目${index + 1}`, `${label} #${index + 1}`);
        return (
          <div className="structured-item compact-text-item" key={index}>
            <div className="structured-item-header">
              <label htmlFor={`item-${label}-${index}`} className="structured-item-title">
                {itemLabel}
              </label>
              <OrderButtons
                label={itemLabel}
                index={index}
                count={value.length}
                onMove={(direction) => onChange(move(value, index, direction))}
                onRemove={() => onChange(value.filter((_, i) => i !== index))}
              />
            </div>
            <Input.TextArea
              id={`item-${label}-${index}`}
              aria-label={itemLabel}
              autoSize={{ minRows: 2, maxRows: 6 }}
              value={text}
              onChange={(event) => onChange(value.map((item, i) => (i === index ? event.target.value : item)))}
            />
          </div>
        );
      })}
      <Button
        type="dashed"
        block
        className="compact-add-btn"
        icon={<PlusIcon />}
        disabled={value.length >= 100}
        onClick={() => onChange([...value, ''])}
      >
        {pick(`添加${label}条目`, `Add ${label} item`)}
      </Button>
    </div>
  );
}

function Entries({ value, onChange, label, kind }: {
  value: CareerEntry[]; onChange: (value: CareerEntry[]) => void; label: string; kind: 'experience' | 'projects' | 'education';
}) {
  const { pick } = useI18n();
  const metadataFields = kind === 'experience'
    ? [
        ['organization', pick('公司', 'Company')],
        ['title', pick('职位', 'Title')],
        ['period', pick('年限', 'Period')],
      ]
    : kind === 'projects'
      ? [
          ['title', pick('项目名称', 'Project Name')],
          ['role', pick('职位', 'Role')],
          ['period', pick('时间段', 'Period')],
        ]
      : [
          ['organization', pick('学校', 'School')],
          ['degree', pick('学历', 'Degree')],
          ['major', pick('专业', 'Major')],
          ['period', pick('时间段', 'Period')],
        ];

  const descLabel = kind === 'experience'
    ? pick('工作内容', 'Responsibilities')
    : kind === 'projects'
      ? pick('项目简介', 'Project Summary')
      : pick('补充说明', 'Notes');

  return (
    <div className="structured-items compact-items">
      {value.map((entry, index) => {
        const change = (patch: Partial<CareerEntry>) => onChange(value.map((item, i) => (i === index ? { ...item, ...patch } : item)));
        const entryHeading = pick(`${label}${index + 1}`, `${label} #${index + 1}`);
        return (
          <section className="structured-entry compact-entry" key={index}>
            <div className="structured-entry-heading">
              <strong>{entryHeading}</strong>
              <OrderButtons
                label={entryHeading}
                index={index}
                count={value.length}
                onMove={(direction) => onChange(move(value, index, direction))}
                onRemove={() => onChange(value.filter((_, i) => i !== index))}
              />
            </div>
            <div className="structured-fields entry-metadata">
              {metadataFields.map(([key, fieldLabel]) => (
                <label key={key}>
                  <span>{fieldLabel}</span>
                  <Input
                    aria-label={pick(`${label}${index + 1}${fieldLabel}`, `${entryHeading} ${fieldLabel}`)}
                    maxLength={key === 'period' ? 120 : 200}
                    value={entry[key as keyof CareerEntry] as string}
                    onChange={(event) => change({ [key]: event.target.value })}
                  />
                </label>
              ))}
            </div>
            {kind === 'education' && entry.title && (
              <label className="structured-paragraph">
                <span>{pick('原学历/专业（请拆分到上方字段）', 'Original Degree/Major (split into fields above)')}</span>
                <Input value={entry.title} onChange={(event) => change({ title: event.target.value })} />
              </label>
            )}
            {kind === 'projects' && entry.organization && (
              <label className="structured-paragraph">
                <span>{pick('原所属单位', 'Organization')}</span>
                <Input value={entry.organization} onChange={(event) => change({ organization: event.target.value })} />
              </label>
            )}
            {(kind !== 'education' || entry.description || entry.items.length > 0) && (
              <label className="structured-paragraph">
                <span>{descLabel}</span>
                <Input.TextArea
                  aria-label={pick(`${label}${index + 1}${descLabel}`, `${entryHeading} ${descLabel}`)}
                  autoSize={{ minRows: 2, maxRows: 7 }}
                  maxLength={15000}
                  value={entry.description || entry.items.join('\n')}
                  onChange={(event) => change({ description: event.target.value, items: [] })}
                />
              </label>
            )}
            {kind !== 'education' && (
              <label className="structured-paragraph">
                <span>{pick('主要业绩', 'Key Achievements')}</span>
                <Input.TextArea
                  aria-label={pick(`${label}${index + 1}主要业绩`, `${entryHeading} Key Achievements`)}
                  placeholder={pick('仅填写真实业绩，没有可留空', 'Enter verified achievements only; leave blank if none')}
                  maxLength={15000}
                  autoSize={{ minRows: 2, maxRows: 6 }}
                  value={entry.achievements}
                  onChange={(event) => change({ achievements: event.target.value })}
                />
              </label>
            )}
          </section>
        );
      })}
      <Button
        type="dashed"
        block
        className="compact-add-btn"
        icon={<PlusIcon />}
        disabled={value.length >= 30}
        onClick={() => onChange([...value, emptyEntry()])}
      >
        {pick(`添加${label}`, `Add ${label}`)}
      </Button>
    </div>
  );
}

export default function StructuredResumeEditor({
  value,
  onChange,
  disabled,
  compact = false,
}: {
  value: ResumeDocument;
  onChange: (value: ResumeDocument) => void;
  disabled: boolean;
  compact?: boolean;
}) {
  const { pick } = useI18n();
  const personalKeys = ['name', 'work_years', 'phone', 'email', 'highest_education', 'location'] as const;
  const expectKeys = ['headline', 'job_status', 'expected_city', 'expected_salary', 'work_type'] as const;
  const personalFilled = personalKeys.filter((key) => value.personal[key]?.trim()).length;
  const expectFilled = expectKeys.filter((key) => value.personal[key]?.trim()).length;

  const defaultSingleKey = personalFilled > 0
    ? 'personal'
    : value.experience.length > 0
      ? 'experience'
      : value.projects.length > 0
        ? 'projects'
        : 'personal';

  const defaultActiveKey = compact
    ? [defaultSingleKey]
    : ['personal', 'expectations', 'summary', 'experience', 'projects', 'education', 'certificates'];

  const countItems = (n: number) => pick(`${n} 条`, `${n}`);

  return (
    <fieldset className={`structured-editor${compact ? ' is-compact-editor' : ''}`} disabled={disabled}>
      {!compact && (
        <p className="muted small">
          {pick(
            '每份任职、每个项目、每段教育经历分别填写为一个条目，可独立添加、删除和排序。新生成内容按经历归组，请核对归属及字段；空字段不编造、不导出。',
            'Each role, project, and degree is stored as an individual entry that can be added, removed, or reordered. Blank fields are never fabricated or exported.',
          )}
        </p>
      )}
      <Collapse
        className={compact ? 'minimal-resume-collapse' : undefined}
        bordered={!compact}
        ghost={compact}
        defaultActiveKey={defaultActiveKey}
        items={[
          {
            key: 'personal',
            label: <><UserIcon size={14} className="section-icon" />{pick('基本信息', 'Basic Info')}</>,
            extra: <span className="collapse-count-badge">{pick(`${personalFilled}/${personalKeys.length} 项`, `${personalFilled}/${personalKeys.length}`)}</span>,
            children: (
              <div className="structured-fields">
                {([
                  ['name', pick('姓名', 'Full Name')],
                  ['work_years', pick('工作年限', 'Experience')],
                  ['phone', pick('联系电话', 'Phone')],
                  ['email', pick('邮箱', 'Email')],
                  ['highest_education', pick('最高学历', 'Education')],
                  ['location', pick('现居城市', 'Location')],
                ] as const).map(([key, label]) => (
                  <label key={key}>
                    <span>{label}</span>
                    <Input
                      aria-label={label}
                      value={value.personal[key]}
                      onChange={(event) => onChange({ ...value, personal: { ...value.personal, [key]: event.target.value } })}
                    />
                  </label>
                ))}
              </div>
            ),
          },
          {
            key: 'expectations',
            label: <><TargetIcon size={14} className="section-icon" />{pick('求职期望', 'Career Goals')}</>,
            extra: <span className="collapse-count-badge">{pick(`${expectFilled}/${expectKeys.length} 项`, `${expectFilled}/${expectKeys.length}`)}</span>,
            children: (
              <div className="structured-fields">
                {([
                  ['headline', pick('求职意向', 'Target Role')],
                  ['job_status', pick('求职状态', 'Job Status')],
                  ['expected_city', pick('期望城市', 'Preferred City')],
                  ['expected_salary', pick('期望薪资', 'Expected Salary')],
                  ['work_type', pick('工作类型', 'Work Type')],
                ] as const).map(([key, label]) => (
                  <label key={key}>
                    <span>{label}</span>
                    <Input
                      aria-label={label}
                      value={value.personal[key] || ''}
                      onChange={(event) => onChange({ ...value, personal: { ...value.personal, [key]: event.target.value } })}
                    />
                  </label>
                ))}
              </div>
            ),
          },
          {
            key: 'summary',
            label: <><SparklesIcon size={14} className="section-icon" />{pick('个人优势', 'Summary')}</>,
            extra: <span className="collapse-count-badge">{countItems(value.summary.length)}</span>,
            children: <TextItems label={pick('个人优势', 'Summary')} value={value.summary} onChange={(summary) => onChange({ ...value, summary })} />,
          },
          {
            key: 'skills',
            label: <><CodeIcon size={14} className="section-icon" />{pick('专业技能', 'Skills')}</>,
            extra: <span className="collapse-count-badge">{countItems(value.skills.length)}</span>,
            children: <TextItems label={pick('专业技能', 'Skill')} value={value.skills} onChange={(skills) => onChange({ ...value, skills })} />,
          },
          ...([
            ['experience', pick('工作经历', 'Experience'), <BriefcaseIcon key="exp" size={14} className="section-icon" />],
            ['projects', pick('项目经验', 'Projects'), <LayersIcon key="proj" size={14} className="section-icon" />],
            ['education', pick('教育经历', 'Education'), <GraduationCapIcon key="edu" size={14} className="section-icon" />],
          ] as const).map(([key, label, icon]) => ({
            key,
            label: <>{icon}{label}</>,
            extra: <span className="collapse-count-badge">{countItems(value[key].length)}</span>,
            children: <Entries label={label} kind={key} value={value[key]} onChange={(entries) => onChange({ ...value, [key]: entries })} />,
          })),
          {
            key: 'certificates',
            label: <><AwardIcon size={14} className="section-icon" />{pick('资格证书', 'Certificates')}</>,
            extra: <span className="collapse-count-badge">{countItems(value.certificates.length)}</span>,
            children: <TextItems label={pick('资格证书', 'Certificate')} value={value.certificates} onChange={(certificates) => onChange({ ...value, certificates })} />,
          },
          ...(value.extras.length ? [{
            key: 'extras',
            label: <><FileTextIcon size={14} className="section-icon" />{pick('补充内容与待核对原文', 'Additional & Unsorted')}</>,
            extra: <span className="collapse-count-badge">{pick(`${value.extras.length} 组`, `${value.extras.length}`)}</span>,
            children: (
              <div className="structured-items compact-items">
                {value.extras.map((section, index) => {
                  const extraLabel = pick(`其他栏目${index + 1}`, `Custom Section #${index + 1}`);
                  return (
                    <section key={index} className="structured-entry compact-entry">
                      <div className="structured-entry-heading">
                        <Input
                          aria-label={pick(`其他栏目${index + 1}标题`, `${extraLabel} title`)}
                          maxLength={120}
                          value={section.heading}
                          onChange={(event) => onChange({
                            ...value,
                            extras: value.extras.map((item, i) => (i === index ? { ...item, heading: event.target.value } : item)),
                          })}
                        />
                        <OrderButtons
                          label={extraLabel}
                          index={index}
                          count={value.extras.length}
                          onMove={(direction) => onChange({ ...value, extras: move(value.extras, index, direction) })}
                          onRemove={() => onChange({ ...value, extras: value.extras.filter((_, i) => i !== index) })}
                        />
                      </div>
                      <TextItems
                        label={extraLabel}
                        value={section.items}
                        onChange={(items) => onChange({
                          ...value,
                          extras: value.extras.map((item, i) => (i === index ? { ...item, items } : item)),
                        })}
                      />
                    </section>
                  );
                })}
                <Button
                  type="dashed"
                  block
                  className="compact-add-btn"
                  icon={<PlusIcon />}
                  disabled={value.extras.length >= 30}
                  onClick={() => onChange({ ...value, extras: [...value.extras, { heading: pick('补充内容', 'Additional Information'), items: [] }] })}
                >
                  {pick('添加其他栏目', 'Add Custom Section')}
                </Button>
              </div>
            ),
          }] : []),
        ]}
      />
    </fieldset>
  );
}
