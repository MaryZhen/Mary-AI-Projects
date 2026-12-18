import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LinearDarkProvider from '../theme/LinearDarkProvider';
import { seedWorkspaceSample, WorkspaceDraftProvider } from '../workspaceDraft';
import Workspace from './Workspace';

const sampleResume = {
  id: 'formal-1',
  title: '示例简历 · 高级前端工程师',
  content: '林知远（示例） 前端工程师，使用React与TypeScript开发业务系统。',
  confirmed: true,
  created_at: 1,
  revision: 1,
  source_document: {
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
    summary: ['5年Web前端研发经验'],
    skills: ['React / TypeScript'],
    experience: [
      {
        organization: '示例星云科技有限公司',
        title: '高级前端工程师',
        period: '2023.03 — 至今',
        role: '',
        description: '使用React与TypeScript开发业务系统。',
        achievements: '',
        degree: '',
        major: '',
        items: [],
      },
    ],
    projects: [],
    education: [],
    extras: [],
    certificates: [],
  },
};

describe('one-screen two-column workspace', { timeout: 35000 }, () => {
  beforeEach(() => {
    sessionStorage.clear();
    seedWorkspaceSample(
      'guest-1',
      sampleResume,
      '【示例岗位】资深前端开发工程师：熟悉 React、TypeScript 与前端工程化体系。',
    );
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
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
      if (input.endsWith('/auth/me')) {
        return new Response(JSON.stringify({
          id: 'guest-1',
          email: 'trial@trial.local',
          is_guest: true,
          trial_limit: 2,
          trial_remaining: 2,
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (input.includes('/resumes/formal-1')) {
        return new Response(JSON.stringify(sampleResume), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (input.endsWith('/generations')) {
        return new Response(JSON.stringify({
          id: 'gen-1',
          resume_id: 'formal-1',
          source_text: sampleResume.content,
          job_description: '【示例岗位】资深前端开发工程师',
          status: 'succeeded',
          result: null,
          generated_text: '生成内容',
          edited_text: '生成内容',
          edited_resume: sampleResume.source_document,
          revision: 1,
          error: '',
          created_at: 2,
        }), { status: 201, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ ...sampleResume, id: 'draft-1', revision: 1, parent_resume_id: 'formal-1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }));
  });

  function renderWorkspace() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <LinearDarkProvider>
          <AntApp>
            <MemoryRouter>
              <WorkspaceDraftProvider userId="guest-1">
                <Workspace />
              </WorkspaceDraftProvider>
            </MemoryRouter>
          </AntApp>
        </LinearDarkProvider>
      </QueryClientProvider>,
    );
  }

  it('renders summary card, opens detail drawer sharing state, and validates bottom generate CTA', async () => {
    renderWorkspace();

    await waitFor(() => expect(screen.getByText('已就绪')).toBeTruthy());
    expect(screen.getByText('林知远（示例）')).toBeTruthy();
    expect(screen.getByText(/JD 已填写/)).toBeTruthy();
    expect(screen.getByText('请先勾选左侧脱敏发送确认')).toBeTruthy();

    const generateBtn = screen.getByText('生成定制简历').closest('button')!;
    expect(generateBtn.disabled).toBe(true);

    // Privacy policy opens in-app Modal with desensitivity summary and official DeepSeek policy link
    fireEvent.click(screen.getByText('隐私政策'));
    await waitFor(() => expect(screen.getByText('数据脱敏与隐私政策')).toBeTruthy());
    const officialLink = screen.getByText(/查看 DeepSeek 官方隐私政策原文/).closest('a')!;
    expect(officialLink.getAttribute('href')).toBe('https://cdn.deepseek.com/policies/zh-CN/deepseek-privacy-policy.html');
    fireEvent.click(screen.getByText('我已了解'));

    // Open right-side 680px detail drawer and edit shared state
    fireEvent.click(screen.getByText('编辑简历明细'));
    const nameInput = await waitFor(() => screen.getByLabelText('姓名') as HTMLInputElement);
    expect(nameInput.value).toBe('林知远（示例）');

    // Close drawer, check privacy consent, and verify CTA becomes enabled when formalId is ready
    fireEvent.click(screen.getByText('收起抽屉'));
    fireEvent.click(screen.getByText('同意脱敏后发送至 DeepSeek API'));
    await waitFor(() => expect(screen.getByText('材料已就绪，可立即生成')).toBeTruthy());
    expect(generateBtn.disabled).toBe(false);
  });
});
