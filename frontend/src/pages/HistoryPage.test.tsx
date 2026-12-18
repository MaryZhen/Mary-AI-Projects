import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n';
import LinearDarkProvider from '../theme/LinearDarkProvider';
import { WorkspaceDraftProvider } from '../workspaceDraft';
import HistoryPage from './HistoryPage';

describe('tabbed history workbench', { timeout: 25000 }, () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      if (input.endsWith('/generations')) {
        return new Response(JSON.stringify([
          {
            id: 'g1',
            resume_id: 'r1',
            source_text: 'source',
            job_description: 'Senior AI Full-Stack Engineer — React & FastAPI',
            status: 'succeeded',
            result: null,
            generated_text: 'text',
            edited_text: 'text',
            edited_resume: null,
            revision: 1,
            error: '',
            created_at: 1797557201,
          },
        ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (input.includes('/resumes?confirmed_only=true')) {
        return new Response(JSON.stringify([
          { id: 'r1', title: '正式版前端简历', content: 'x', source_document: null, confirmed: true, created_at: 1797557200, revision: 1 },
        ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (input.endsWith('/resume-drafts')) {
        return new Response(JSON.stringify([
          { id: 'd1', title: '未发布草稿', content: 'x', source_document: null, parent_resume_id: null, created_at: 1797557202, revision: 1 },
        ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
  });

  it('switches across tabs with counts and filters entries by keyword', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <I18nProvider initialLang="zh">
        <QueryClientProvider client={client}>
          <LinearDarkProvider>
            <AntApp>
              <MemoryRouter>
                <WorkspaceDraftProvider userId="u1">
                  <HistoryPage />
                </WorkspaceDraftProvider>
              </MemoryRouter>
            </AntApp>
          </LinearDarkProvider>
        </QueryClientProvider>
      </I18nProvider>,
    );

    await waitFor(() => expect(screen.getByText(/Senior AI Full-Stack Engineer/)).toBeTruthy());

    fireEvent.click(screen.getByText('正式简历'));
    await waitFor(() => expect(screen.getByText('正式版前端简历')).toBeTruthy());

    fireEvent.click(screen.getByText('简历草稿'));
    await waitFor(() => expect(screen.getByText('未发布草稿')).toBeTruthy());

    fireEvent.change(screen.getByLabelText('搜索历史记录'), { target: { value: '不存在关键词' } });
    await waitFor(() => expect(screen.getByText('没有待保存的草稿')).toBeTruthy());
  });
});
