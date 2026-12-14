export type CareerEntry = { organization: string; title: string; period: string; role: string; description: string; achievements: string; degree: string; major: string; items: string[] };
export type ResumeDocument = {
  personal: { name: string; headline: string; email: string; phone: string; location: string; work_years: string; highest_education: string; job_status: string; expected_city: string; expected_salary: string; work_type: string };
  summary: string[]; skills: string[]; certificates: string[];
  experience: CareerEntry[]; projects: CareerEntry[]; education: CareerEntry[];
  extras: { heading: string; items: string[] }[];
};
export const emptyEntry = (): CareerEntry => ({ organization: '', title: '', period: '', role: '', description: '', achievements: '', degree: '', major: '', items: [] });
export const emptyDocument = (): ResumeDocument => ({ personal: { name: '', headline: '', email: '', phone: '', location: '', work_years: '', highest_education: '', job_status: '', expected_city: '', expected_salary: '', work_type: '' }, summary: [], skills: [], experience: [], projects: [], education: [], extras: [], certificates: [] });
export type ResumeRow = { text: string; kind: 'name' | 'heading' | 'paragraph' | 'entry' | 'entry-gap' | 'certificate' };
export function documentRows(document: ResumeDocument): ResumeRow[] {
  const rows: ResumeRow[] = [];
  const add = (text: string, kind: ResumeRow['kind'] = 'paragraph') => { if (text.trim()) rows.push({ text, kind }); };
  const labeled = (label: string, value: string) => value.trim() ? `${label}：${value}` : '';
  const p = document.personal;
  add(p.name, 'name');
  const info = [['求职意向', p.headline], ['工作年限', p.work_years], ['联系电话', p.phone], ['邮箱', p.email], ['最高学历', p.highest_education], ['所在地', p.location], ['求职状态', p.job_status], ['期望城市', p.expected_city], ['期望薪资', p.expected_salary], ['工作类型', p.work_type]].map(([label, value]) => labeled(label, value || ''));
  const legacy = document.summary.filter((item) => item.trim());
  if (document.skills.some(Boolean)) legacy.push(labeled('专业技能', document.skills.join('；')));
  document.extras.forEach((section) => { if (section.items.some(Boolean)) legacy.push(labeled(section.heading, section.items.join('\n'))); });
  if (info.some(Boolean) || legacy.some(Boolean)) { add('个人简介', 'heading'); [...info, ...legacy].forEach((text) => add(text)); }
  for (const [key, heading] of [['experience', '工作经历'], ['projects', '项目经验'], ['education', '教育经历']] as const) {
    const entries = document[key].filter((e) => [e.organization, e.title, e.period, e.role, e.description, e.achievements, e.degree, e.major, ...e.items].some(Boolean));
    if (!entries.length) continue;
    add(heading, 'heading');
    entries.forEach((e) => {
      const fields = key === 'experience' ? [e.organization, e.title, e.period] : key === 'projects' ? [e.title, e.role, e.period] : [e.organization, e.degree || e.title, e.major, e.period];
      const title = fields.filter(Boolean).join(' | ');
      const description = e.description || e.items.join('\n');
      if (title) add(title, 'entry'); else if (description || e.achievements) rows.push({ text: '', kind: 'entry-gap' });
      if (key === 'projects') add(labeled('所属单位', e.organization));
      add(labeled(key === 'experience' ? '工作内容' : key === 'projects' ? '项目简介' : '补充说明', description));
      if (key !== 'education') add(labeled('主要业绩', e.achievements));
    });
  }
  if (document.certificates.some((item) => item.trim())) { add('资格证书', 'heading'); document.certificates.forEach((text) => add(text, 'certificate')); }
  return rows;
}
export const documentText = (document: ResumeDocument) => documentRows(document).map((row) => row.text).filter(Boolean).join('\n');
