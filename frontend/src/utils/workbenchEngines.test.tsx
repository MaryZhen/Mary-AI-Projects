import { describe, expect, it } from 'vitest';
import { emptyDocument } from '../resumeDocument';
import { computeAtsMatch } from './atsMatcher';
import { computeWordDiff, restoreSnippetInDocument } from './textDiff';

describe('bilingual word diff & restore engine', () => {
  it('highlights bilingual CJK and English token changes accurately', () => {
    const segments = computeWordDiff(
      '使用 React 开发前端页面。',
      '使用 React 和 TypeScript 构建高性能 SaaS 前端页面。',
    );
    expect(segments.some((s) => s.type === 'insert' && s.text.includes('TypeScript'))).toBe(true);
    expect(segments.some((s) => s.type === 'delete' && s.text.includes('开发'))).toBe(true);
    expect(segments.filter((s) => s.type !== 'delete').map((s) => s.text).join('')).toBe(
      '使用 React 和 TypeScript 构建高性能 SaaS 前端页面。',
    );
  });

  it('restores a rewritten snippet back to source quote immutably', () => {
    const doc = emptyDocument();
    doc.experience = [{
      organization: 'Acme',
      title: 'Engineer',
      period: '2023-2025',
      role: '',
      description: '使用 React 与 TypeScript 构建 SaaS 工作台。',
      achievements: '',
      degree: '',
      major: '',
      items: [],
    }];
    const { next, restored } = restoreSnippetInDocument(
      doc,
      '使用 React 与 TypeScript 构建 SaaS 工作台。',
      '负责业务前端研发。',
    );
    expect(restored).toBe(true);
    expect(next.experience[0].description).toBe('负责业务前端研发。');
    expect(doc.experience[0].description).toBe('使用 React 与 TypeScript 构建 SaaS 工作台。');
  });
});

describe('deterministic live ATS keyword matcher', () => {
  it('computes matched/missing keywords and score lift vs baseline', () => {
    const jd = 'Hiring Senior AI Full-Stack Engineer: React, TypeScript, FastAPI, Docker, Kubernetes.';
    const baseline = '前端工程师，使用 React 开发业务页面。';
    const tailored = 'AI 全栈工程师，使用 React、TypeScript 与 FastAPI 开发服务，并通过 Docker 部署。';
    const report = computeAtsMatch(jd, tailored, baseline);
    expect(report.total).toBeGreaterThanOrEqual(5);
    expect(report.matched).toEqual(expect.arrayContaining(['React', 'TypeScript', 'FastAPI', 'Docker']));
    expect(report.missing).toContain('Kubernetes');
    expect(report.score).toBeGreaterThan(report.baselineScore ?? 0);
    expect((report.delta ?? 0)).toBeGreaterThan(0);
  });
});
