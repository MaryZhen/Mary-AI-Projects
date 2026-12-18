import type { ResumeDocument } from './resumeDocument';
export type User = {
  id: string;
  email: string;
  is_guest?: boolean;
  trial_limit?: number | null;
  trial_remaining?: number | null;
};
export type Resume = { id: string; title: string; content: string; source_document: ResumeDocument | null; confirmed: boolean; created_at: number; revision: number };
export type ResumeDraft = Omit<Resume, 'confirmed'> & { parent_resume_id: string | null };
export type TrialSession = {
  user: User;
  sample_resume: Resume;
  sample_job_description: string;
};
export type Config = {
  model_configured: boolean;
  provider_notice: string;
  registration_enabled: boolean;
  invite_required: boolean;
  daily_limit: number | null;
  trial_enabled?: boolean;
  trial_limit?: number;
  email_reset_configured?: boolean;
};
export type GenerationMetrics = {
  request_id: string;
  model_name: string;
  prompt_version: string;
  streamed: boolean;
  duration_ms: number;
  model_ms: number;
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  total_tokens?: number | null;
  source_blocks: number;
  total_items: number;
  rewritten_items: number;
  verified_quotes: number;
  numeric_restored: number;
  stage_timings_ms?: Record<string, number>;
};

export type GenerationStageName =
  | 'redacting'
  | 'calling_model'
  | 'verifying_quotes'
  | 'verifying_numbers'
  | 'assembling';

export type GenerationStageEvent = {
  stage: GenerationStageName;
  status: 'running' | 'done';
  source_blocks?: number;
  chars?: number;
  duration_ms?: number;
  verified_quotes?: number;
  total_items?: number;
  numeric_restored?: number;
  request_id?: string;
};

export type GenerationDeltaEvent = {
  chars: number;
  elapsed_ms: number;
};

export type Generation = {
  id: string;
  resume_id: string;
  source_text: string;
  job_description: string;
  status: 'generating' | 'succeeded' | 'failed';
  result: {
    sections: { heading: string; items: { text: string; source_quote: string }[] }[];
    gaps: string[];
    suggestions: string[];
  } | null;
  generated_text: string;
  edited_text: string;
  edited_resume: ResumeDocument | null;
  revision: number;
  error: string;
  metrics?: GenerationMetrics | null;
  created_at: number;
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function isEnglishUi(): boolean {
  try {
    return localStorage.getItem('job-resume:lang') === 'en';
  } catch {
    return false;
  }
}

const ERROR_TRANSLATIONS_EN: [RegExp, string][] = [
  [/^邮箱或密码不正确$/, 'Incorrect email or password.'],
  [/^当前未开放注册$/, 'Registration is currently closed.'],
  [/^邀请码不正确$/, 'Invalid invite code.'],
  [/^无法注册，请检查邮箱或改用登录$/, 'Unable to register. Check your email or sign in instead.'],
  [/^尝试过于频繁，请稍后再试$/, 'Too many attempts. Please try again later.'],
  [/^当前未开放免登录体验$/, 'Guest trial mode is currently disabled.'],
  [/^请先登录$/, 'Please sign in first.'],
  [/^请先核对并确认保存原始简历$/, 'Please review and save your confirmed resume first.'],
  [/^模型服务尚未配置，请联系维护者$/, 'AI model service is not configured yet.'],
  [/^模型响应超时，请稍后重试$/, 'AI model timed out. Please try again shortly.'],
  [/^模型服务不可用或结果格式无效，请稍后重试$/, 'AI service unavailable or returned invalid format. Please retry.'],
  [/^生成失败，请稍后重试$/, 'Generation failed. Please try again.'],
  [/^体验模式今日免费额度.*已用完/, 'Daily guest trial quota reached. Sign up for a free account to continue.'],
  [/^今日体验总名额已满/, 'Global daily trial capacity reached. Please sign up or try tomorrow.'],
  [/^今日生成额度已用完/, 'Daily generation quota reached. Please try again tomorrow.'],
  [/^记录已更新，请刷新后再编辑$/, 'This record was updated elsewhere. Refresh before editing.'],
  [/^输入不符合要求/, 'Invalid input. Please check required fields and length limits.'],
  [/^无法连接后端/, 'Cannot reach the backend server. Ensure the service is running and retry.'],
  [/^请求缺少安全标记/, 'Missing security header. Please refresh the page.'],
  [/^今日当前网络注册次数已达上限/, 'Daily signup limit reached for this network. Please try again tomorrow.'],
  [/^今日当前网络生成次数已达上限/, 'Daily generation limit reached for this network. Please try again tomorrow.'],
  [/^重置邮件请求过于频繁/, 'Too many reset email requests. Please try again later.'],
  [/^请勿重复提交，请 1 分钟后再试/, 'Please wait 1 minute before requesting another reset email.'],
  [/^重置链接无效或已过期/, 'Reset link is invalid or expired. Please request a new one.'],
  [/^邮件服务暂时不可用/, 'Email service is temporarily unavailable. Please try again later.'],
  [/^文件不能超过5MB$/, 'File must be 5MB or smaller.'],
];

function localizeError(message: string): string {
  if (!isEnglishUi()) return message;
  for (const [pattern, english] of ERROR_TRANSLATIONS_EN) {
    if (pattern.test(message)) return english;
  }
  return message;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'JobResume');
  if (typeof options.body === 'string') headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers, credentials: 'same-origin' });
  } catch {
    throw new Error(isEnglishUi()
      ? 'Cannot reach the backend server. Ensure the service is running and retry.'
      : '无法连接后端，请确认服务已启动后重试');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const rawDetail = typeof data.detail === 'string' ? data.detail
      : response.status === 422 ? (isEnglishUi() ? 'Invalid input. Please check required fields and length limits.' : '输入不符合要求，请检查字段和长度')
      : response.status >= 500 ? (isEnglishUi() ? 'Backend service error. Please try again shortly.' : '后端服务暂时异常，请稍后重试')
      : (isEnglishUi() ? 'Request failed. Please refresh and retry.' : '请求未成功，请刷新页面后重试');
    throw new ApiError(response.status, localizeError(rawDetail));
  }
  if (response.status === 204) return undefined as T;
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error(isEnglishUi()
      ? 'Expected JSON response from API. Check proxy and backend URL.'
      : '接口没有返回JSON，请检查前端代理与后端地址');
  }
  return response.json();
}

export function post<T>(path: string, data: unknown): Promise<T> {
  return api<T>(path, { method: 'POST', body: JSON.stringify(data) });
}

export async function streamGeneration(
  payload: { resume_id: string; job_description: string; consent: true; output_lang?: 'zh' | 'en' },
  options: {
    signal?: AbortSignal;
    onStage?: (event: GenerationStageEvent) => void;
    onDelta?: (event: GenerationDeltaEvent) => void;
  } = {},
): Promise<Generation> {
  let response: Response;
  try {
    response = await fetch('/api/generations/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'JobResume',
        Accept: 'text/event-stream',
      },
      credentials: 'same-origin',
      body: JSON.stringify(payload),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error(isEnglishUi()
      ? 'Cannot reach the backend server. Ensure the service is running and retry.'
      : '无法连接后端，请确认服务已启动后重试');
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const rawDetail = typeof data.detail === 'string' ? data.detail
      : response.status === 422 ? (isEnglishUi() ? 'Invalid input. Please check required fields and length limits.' : '输入不符合要求，请检查字段和长度')
      : response.status >= 500 ? (isEnglishUi() ? 'Backend service error. Please try again shortly.' : '后端服务暂时异常，请稍后重试')
      : (isEnglishUi() ? 'Request failed. Please refresh and retry.' : '请求未成功，请刷新页面后重试');
    throw new ApiError(response.status, localizeError(rawDetail));
  }

  let finished: Generation | null = null;
  let streamError = '';

  const dispatchFrame = (rawFrame: string) => {
    const lines = rawFrame.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    const parsed = JSON.parse(dataLines.join('\n'));
    if (eventName === 'stage') options.onStage?.(parsed as GenerationStageEvent);
    else if (eventName === 'delta') options.onDelta?.(parsed as GenerationDeltaEvent);
    else if (eventName === 'done') finished = parsed as Generation;
    else if (eventName === 'error') streamError = localizeError(parsed.detail || '生成失败，请稍后重试');
  };

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: !done });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = done ? '' : (parts.pop() ?? '');
      for (const frame of parts) {
        if (frame.trim()) dispatchFrame(frame);
      }
      if (done) break;
    }
    if (buffer.trim()) dispatchFrame(buffer);
  } else {
    const full = await response.text();
    for (const frame of full.split(/\r?\n\r?\n/)) {
      if (frame.trim()) dispatchFrame(frame);
    }
  }

  if (streamError) throw new Error(streamError);
  if (!finished) {
    throw new Error(isEnglishUi()
      ? 'Streaming connection closed unexpectedly. Check History or retry.'
      : '流式连接意外中断，请检查历史记录或重试');
  }
  return finished;
}

export const errorText = (error: unknown) => error instanceof Error
  ? localizeError(error.message)
  : (isEnglishUi() ? 'Operation failed. Please try again.' : '操作失败，请稍后重试');
