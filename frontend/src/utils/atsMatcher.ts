/**
 * Deterministic client-side ATS keyword matcher (zero LLM calls, instant live feedback).
 */

export type AtsMatchReport = {
  score: number;
  baselineScore: number | null;
  delta: number | null;
  matched: string[];
  missing: string[];
  total: number;
};

type KeywordSpec = {
  canonical: string;
  aliases: string[];
};

const CURATED_KEYWORDS: KeywordSpec[] = [
  { canonical: 'React', aliases: ['react', 'reactjs', 'react.js'] },
  { canonical: 'TypeScript', aliases: ['typescript', 'ts'] },
  { canonical: 'JavaScript', aliases: ['javascript', 'es6', 'ecmascript'] },
  { canonical: 'Next.js', aliases: ['next.js', 'nextjs'] },
  { canonical: 'Vue', aliases: ['vue', 'vue3', 'vuejs'] },
  { canonical: 'Vite', aliases: ['vite'] },
  { canonical: 'Webpack', aliases: ['webpack'] },
  { canonical: 'Node.js', aliases: ['node.js', 'nodejs', 'node'] },
  { canonical: 'Python', aliases: ['python'] },
  { canonical: 'FastAPI', aliases: ['fastapi'] },
  { canonical: 'Django', aliases: ['django'] },
  { canonical: 'Go', aliases: ['golang'] },
  { canonical: 'Java', aliases: ['java'] },
  { canonical: 'Rust', aliases: ['rust'] },
  { canonical: 'SQL', aliases: ['sql'] },
  { canonical: 'PostgreSQL', aliases: ['postgresql', 'postgres', 'pg'] },
  { canonical: 'MySQL', aliases: ['mysql'] },
  { canonical: 'Redis', aliases: ['redis'] },
  { canonical: 'MongoDB', aliases: ['mongodb'] },
  { canonical: 'Docker', aliases: ['docker', '容器化'] },
  { canonical: 'Kubernetes', aliases: ['kubernetes', 'k8s'] },
  { canonical: 'CI/CD', aliases: ['ci/cd', 'cicd', 'github actions'] },
  { canonical: 'AWS', aliases: ['aws'] },
  { canonical: 'Linux', aliases: ['linux'] },
  { canonical: 'Nginx', aliases: ['nginx'] },
  { canonical: 'GraphQL', aliases: ['graphql'] },
  { canonical: 'REST API', aliases: ['restful', 'rest api', 'openapi'] },
  { canonical: 'SSE', aliases: ['sse', 'server-sent events', '流式'] },
  { canonical: 'WebSocket', aliases: ['websocket'] },
  { canonical: 'LLM', aliases: ['llm', '大模型', '大语言模型', 'ai'] },
  { canonical: 'RAG', aliases: ['rag', '向量检索'] },
  { canonical: 'Agent', aliases: ['agent', '智能体'] },
  { canonical: 'Prompt', aliases: ['prompt', '提示词'] },
  { canonical: 'Eval', aliases: ['eval', '评测'] },
  { canonical: 'OCR', aliases: ['ocr'] },
  { canonical: 'Playwright', aliases: ['playwright'] },
  { canonical: 'Vitest', aliases: ['vitest'] },
  { canonical: 'Jest', aliases: ['jest'] },
  { canonical: 'Pytest', aliases: ['pytest'] },
  { canonical: 'Tailwind', aliases: ['tailwind', 'tailwindcss'] },
  { canonical: 'Ant Design', aliases: ['ant design', 'antd'] },
  { canonical: 'WebAssembly', aliases: ['webassembly', 'wasm'] },
  { canonical: 'XSS/CSRF', aliases: ['xss', 'csrf'] },
  { canonical: 'SaaS', aliases: ['saas'] },
  { canonical: '微前端', aliases: ['微前端', 'micro-frontend', 'micro frontend'] },
  { canonical: '组件库', aliases: ['组件库', 'design system', '组件规范'] },
  { canonical: '性能优化', aliases: ['性能优化', '首屏加载', '首屏渲染', 'performance optimization', 'web vitals'] },
  { canonical: '工程化', aliases: ['工程化', '构建体系'] },
  { canonical: '自动化测试', aliases: ['自动化测试', '单元测试', '端到端测试', 'e2e', 'unit test'] },
  { canonical: '分布式', aliases: ['分布式', '高可用', '高并发', 'distributed'] },
  { canonical: '可观测性', aliases: ['可观测', 'observability', 'telemetry', '链路追踪'] },
  { canonical: '响应式布局', aliases: ['响应式', 'responsive'] },
  { canonical: '国际化', aliases: ['国际化', 'i18n', '双语'] },
  { canonical: '安全防护', aliases: ['安全防护', '权限', '脱敏', 'security'] },
];

const STOP_EN = new Set([
  'jd', 'api', 'app', 'web', 'ui', 'ux', 'and', 'the', 'for', 'with', 'from', 'that', 'this',
  'your', 'our', 'are', 'will', 'have', 'has', 'you', 'role', 'team', 'work', 'year', 'years',
  'experience', 'skills', 'senior', 'engineer', 'developer', 'strong', 'familiar', 'plus',
  'requirements', 'responsibilities', 'preferred', 'must', 'using', 'build', 'building',
]);

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsAlias(haystackLower: string, alias: string): boolean {
  const isAscii = /^[a-z0-9_+#./ -]+$/i.test(alias);
  if (!isAscii) return haystackLower.includes(alias.toLowerCase());
  const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(alias.toLowerCase())}([^a-z0-9]|$)`, 'i');
  return pattern.test(haystackLower);
}

function extractTargetSpecs(jobDescription: string): KeywordSpec[] {
  const lower = jobDescription.toLowerCase();
  const specs: KeywordSpec[] = [];
  const seen = new Set<string>();

  for (const item of CURATED_KEYWORDS) {
    if (item.aliases.some((alias) => containsAlias(lower, alias))) {
      specs.push(item);
      seen.add(item.canonical.toLowerCase());
      for (const a of item.aliases) seen.add(a.toLowerCase());
    }
  }

  // Also capture explicit English acronyms/frameworks not in the curated table
  const englishTokens = jobDescription.match(/\b[A-Z][A-Za-z0-9+#.-]{1,22}\b/g) ?? [];
  for (const token of englishTokens) {
    const norm = token.toLowerCase();
    if (norm.length < 2 || STOP_EN.has(norm) || seen.has(norm)) continue;
    if (/^\d+$/.test(token)) continue;
    seen.add(norm);
    specs.push({ canonical: token, aliases: [norm] });
    if (specs.length >= 24) break;
  }

  return specs;
}

function evaluateSpecs(specs: KeywordSpec[], resumeText: string): { matched: string[]; missing: string[]; score: number } {
  if (!specs.length) return { matched: [], missing: [], score: 100 };
  const lower = resumeText.toLowerCase();
  const matched: string[] = [];
  const missing: string[] = [];
  for (const spec of specs) {
    if (spec.aliases.some((alias) => containsAlias(lower, alias))) matched.push(spec.canonical);
    else missing.push(spec.canonical);
  }
  const score = Math.round((matched.length / specs.length) * 100);
  return { matched, missing, score };
}

export function computeAtsMatch(
  jobDescription: string,
  currentResumeText: string,
  baselineSourceText?: string,
): AtsMatchReport {
  const specs = extractTargetSpecs(jobDescription);
  const current = evaluateSpecs(specs, currentResumeText);
  if (!specs.length) {
    return {
      score: 0,
      baselineScore: null,
      delta: null,
      matched: [],
      missing: [],
      total: 0,
    };
  }
  const baseline = baselineSourceText ? evaluateSpecs(specs, baselineSourceText) : null;
  return {
    score: current.score,
    baselineScore: baseline ? baseline.score : null,
    delta: baseline ? current.score - baseline.score : null,
    matched: current.matched,
    missing: current.missing,
    total: specs.length,
  };
}
