import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AppShell from '../components/AppShell';
import { I18nProvider } from '../i18n';
import LinearDarkProvider from '../theme/LinearDarkProvider';
import ResultPage from './ResultPage';

const initialRecord = {
  id: 'gen-1',
  resume_id: 'res-1',
  source_text: '林知远（示例）\n高级前端开发工程师\n2023.03 — 至今 示例星云科技有限公司',
  job_description: '招聘资深前端开发工程师，精通 React 与 TypeScript。',
  status: 'succeeded' as const,
  result: {
    sections: [
      {
        heading: '工作经历',
        items: [{ text: '使用 React 与 TypeScript 构建 SaaS 工作台。', source_quote: '2023.03 — 至今 示例星云科技有限公司' }],
      },
    ],
    gaps: ['原文未体现微前端架构经验'],
    suggestions: ['可补充真实性能指标上下文'],
  },
  generated_text: '林知远（示例）',
  edited_text: '林知远（示例）',
  edited_resume: {
    personal: {
      name: '林知远（示例）',
      headline: '高级前端开发工程师',
      email: 'lin.demo@example.com',
      phone: '13800138000',
      location: '上海',
      work_years: '5年',
      highest_education: '本科',
      job_status: '',
      expected_city: '',
      expected_salary: '',
      work_type: '',
    },
    summary: ['5年 Web 前端研发经验'],
    skills: ['React / TypeScript'],
    experience: [
      {
        organization: '示例星云科技有限公司',
        title: '高级前端工程师',
        period: '2023.03 — 至今',
        role: '',
        description: '负责 SaaS 工作台研发',
        achievements: '首屏渲染耗时降至 1.0 秒',
        degree: '',
        major: '',
        items: [],
      },
    ],
    projects: [],
    education: [],
    extras: [],
    certificates: ['软件设计师', '大学英语六级（CET-6）'],
  },
  revision: 1,
  error: '',
  metrics: {
    request_id: 'req-demo-12345678',
    model_name: 'deepseek-chat',
    prompt_version: 'resume-v5-online-form',
    streamed: true,
    duration_ms: 1420,
    model_ms: 1380,
    prompt_tokens: 420,
    completion_tokens: 210,
    total_tokens: 630,
    source_blocks: 6,
    total_items: 1,
    rewritten_items: 1,
    verified_quotes: 1,
    numeric_restored: 0,
    stage_timings_ms: { redacting: 4, calling_model: 1380, verifying: 6, assembling: 8 },
  },
  created_at: 1797557201,
};

const templateCatalog = {
  templates: [
    {
      id: 'professional',
      name: '简洁专业',
      description: '通用结构化单栏',
      accent: '1E3A8A',
      font_family: 'Microsoft YaHei',
      font_size: 10.5,
      heading_size: 12,
      line_spacing: 1.45,
      paragraph_spacing: 4,
      margin_cm: 1.6,
      heading_style: 'line',
    },
    {
      id: 'engineer',
      name: '技术工程师',
      description: '技术岗位紧凑排版',
      accent: '0F766E',
      font_family: 'Microsoft YaHei',
      font_size: 10,
      heading_size: 11.5,
      line_spacing: 1.4,
      paragraph_spacing: 3,
      margin_cm: 1.5,
      heading_style: 'shade',
    },
  ],
  section_headings: ['个人简介', '技能', '工作经历', '项目经历', '教育经历', '资格证书'],
};

describe('result two-column refinement workbench', { timeout: 60000 }, () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (input.endsWith('/config')) {
        return new Response(JSON.stringify({
          model_configured: true,
          provider_notice: 'DeepSeek API',
          registration_enabled: true,
          invite_required: false,
          daily_limit: 5,
          trial_enabled: true,
          trial_limit: 2,
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (input.endsWith('/generations/templates')) {
        return new Response(JSON.stringify(templateCatalog), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (input.endsWith('/generations/gen-1') && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body || '{}'));
        return new Response(JSON.stringify({
          ...initialRecord,
          edited_resume: body.edited_resume,
          revision: initialRecord.revision + 1,
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (input.endsWith('/generations/gen-1')) {
        return new Response(JSON.stringify(initialRecord), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
  });

  function renderResult() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <I18nProvider initialLang="zh">
        <QueryClientProvider client={client}>
          <LinearDarkProvider>
            <AntApp>
              <MemoryRouter initialEntries={['/results/gen-1']}>
                <AppShell
                  user={{ id: 'guest-1', email: 'trial@trial.local', is_guest: true, trial_limit: 2, trial_remaining: 0 }}
                  onLogout={async () => {}}
                  onSwitchAuth={async () => {}}
                >
                  <Routes>
                    <Route path="/results/:id" element={<ResultPage />} />
                  </Routes>
                </AppShell>
              </MemoryRouter>
            </AntApp>
          </LinearDarkProvider>
        </QueryClientProvider>
      </I18nProvider>,
    );
  }

  it('auto-collapses sidebar, merges status into top bar, and supports inline icon reorder & save', async () => {
    renderResult();

    await waitFor(() => expect(screen.getByText('草稿已生成 · 版本 1')).toBeTruthy());
    expect(screen.getByLabelText('展开侧边栏')).toBeTruthy();
    expect(screen.getByText('体验模式 · 剩 0/2')).toBeTruthy();
    expect(screen.getByText('返回')).toBeTruthy();
    expect(screen.getByText('保存版本')).toBeTruthy();

    // Right preview toolbar & white A4 paper
    await waitFor(() => expect(screen.getByLabelText('简洁专业样式示意')).toBeTruthy());
    const exportLink = screen.getByText('导出 Word').closest('a')!;
    expect(exportLink.getAttribute('href')).toBe('/api/generations/gen-1/export?template=professional');

    // Expand certificates accordion and test inline icon reorder, undo/redo, and save version
    fireEvent.click(screen.getByText('资格证书', { selector: '.ant-collapse-header-text' }));
    const cert1 = await waitFor(() => screen.getByLabelText('资格证书条目1') as HTMLTextAreaElement);
    expect(cert1.value).toBe('软件设计师');
    fireEvent.click(screen.getByLabelText('资格证书条目2上移'));
    expect((screen.getByLabelText('资格证书条目1') as HTMLTextAreaElement).value).toBe('大学英语六级（CET-6）');

    // Undo restores previous order; Redo reapplies it
    fireEvent.click(screen.getByLabelText('撤销'));
    expect((screen.getByLabelText('资格证书条目1') as HTMLTextAreaElement).value).toBe('软件设计师');
    fireEvent.click(screen.getByLabelText('重做'));
    expect((screen.getByLabelText('资格证书条目1') as HTMLTextAreaElement).value).toBe('大学英语六级（CET-6）');

    // Preview toolbar shows page indicator and vector PDF export button
    expect(screen.getByText('1 页 A4')).toBeTruthy();
    expect(screen.getByText('导出 PDF')).toBeTruthy();

    const saveBtn = screen.getByText('保存版本').closest('button')!;
    expect(saveBtn.disabled).toBe(false);
    fireEvent.click(saveBtn);
    await waitFor(() => expect(screen.getByText('草稿已生成 · 版本 2')).toBeTruthy());
  });

  it('highlights AI rewrites in 对比原文 with raw text Modal and renders 匹配分析', async () => {
    renderResult();

    await waitFor(() => expect(screen.getByText('对比原文')).toBeTruthy());
    fireEvent.click(screen.getByText('对比原文'));
    await waitFor(() => expect(screen.getByText('AI 优化与原文对照')).toBeTruthy());
    expect(screen.getByText('使用 React 与 TypeScript 构建 SaaS 工作台。')).toBeTruthy();
    expect(screen.getByText('优化后')).toBeTruthy();
    expect(screen.getByText('词级差异')).toBeTruthy();
    expect(screen.getByText('原文依据')).toBeTruthy();

    fireEvent.click(screen.getByText('查看原始全文'));
    await waitFor(() => expect(screen.getByText('原始确认文本')).toBeTruthy());
    expect(screen.getByText(/示例星云科技有限公司/, { selector: 'pre.result-source-pre' })).toBeTruthy();
    fireEvent.click(screen.getByText(/^关\s*闭$/));

    fireEvent.click(screen.getByText('匹配分析'));
    await waitFor(() => expect(screen.getByText('原文未体现微前端架构经验')).toBeTruthy());
    expect(screen.getByText('实时 ATS 关键词匹配度')).toBeTruthy();
    expect(screen.getByText('可补充真实性能指标上下文')).toBeTruthy();
    expect(screen.getByText('AI 质量护栏与运行指标')).toBeTruthy();
    expect(screen.getByText('100%', { selector: '.telemetry-value' })).toBeTruthy();
    expect(screen.getByText('100%', { selector: '.ats-score-num' })).toBeTruthy();
    expect(screen.getByText('630')).toBeTruthy();
    expect(screen.getByText('本次目标岗位 JD')).toBeTruthy();
    fireEvent.click(screen.getByText('展开查看'));
    expect(screen.getByText(/招聘资深前端开发工程师/, { selector: 'pre.analysis-jd-body' })).toBeTruthy();
    fireEvent.click(screen.getByText('去编辑补充 →'));
    await waitFor(() => expect(screen.getByText('基本信息')).toBeTruthy());

    // Toggle to English and verify UI + A4 headings + export URL update
    fireEvent.click(screen.getByLabelText('Switch to English'));
    await waitFor(() => expect(screen.getByText('Draft Ready · v1')).toBeTruthy());
    expect(screen.getByText('Edit Resume')).toBeTruthy();
    expect(screen.getByText('Compare Source')).toBeTruthy();
    expect(screen.getByText('Match Analysis')).toBeTruthy();
    expect(screen.getByText('Export Word').closest('a')?.getAttribute('href')).toBe('/api/generations/gen-1/export?template=professional&lang=en');
    expect(screen.getByText('Experience', { selector: '.a4-section-title-text' })).toBeTruthy();
  });
});
